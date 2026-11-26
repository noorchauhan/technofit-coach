"""
Fukuchi et al. 2017 (CC BY 4.0) treadmill running -> Stridewise keypoints + force-plate ground truth.

Joint centres come from the static calibration (knee = mean of knee markers, ankle = mean of malleoli,
hip = greater trochanter), carried into each running frame by a rigid (Kabsch) fit of the thigh / shank
clusters. Foot points are measured directly (heel bottom; toe = mean of MT1 and MT5).
A side camera is simulated: image x = anterior (X), image y = -vertical (Y), 0.35 px/mm, plus 2 px noise.
Ground truth: contacts = vertical GRF (Fy) above 20 N at 300 Hz; foot = the lower foot at contact onset;
foot strike angle = heel->toe angle at contact minus the same angle standing (Altman & Davis).
"""
import json, sys
import numpy as np

PX_PER_MM = 0.35
NOISE_PX = 2.0
rng = np.random.default_rng(7)


def load(path):
    with open(path) as f:
        head = f.readline().rstrip('\n').split('\t')
        data = np.loadtxt(f, delimiter='\t', ndmin=2)
    cols = {}
    for i, c in enumerate(head):
        if i == 0:
            continue
        cols.setdefault(c[:-1], [None, None, None])['XYZ'.index(c[-1])] = i
    m = {k: data[:, v] for k, v in cols.items() if None not in v}
    return data[:, 0], m


def kabsch(S, P):
    """R, t with R @ S_i + t ~= P_i (S, P: n x 3)."""
    cs, cp = S.mean(0), P.mean(0)
    H = (S - cs).T @ (P - cp)
    U, _, Vt = np.linalg.svd(H)
    d = np.sign(np.linalg.det(Vt.T @ U.T))
    D = np.diag([1, 1, d])
    R = Vt.T @ D @ U.T
    return R, cp - R @ cs


def joint_track(static, run, cluster, joint_static):
    S = np.array([static[c].mean(0) for c in cluster])
    out = np.full((len(next(iter(run.values()))), 3), np.nan)
    for i in range(len(out)):
        P = np.array([run[c][i] for c in cluster])
        if np.isnan(P).any() or np.allclose(P, 0):
            continue
        R, t = kabsch(S, P)
        out[i] = R @ joint_static + t
    return out


def main(subject, speed, fps_out):
    _, st = load(f'{subject}static.txt')
    t, run = load(f'{subject}runT{speed}markers.txt')
    t = t - t[0]
    joints = {}
    for side in 'RL':
        thigh = [f'{side}.Thigh.{a}.{b}' for a in ('Top', 'Bottom') for b in ('Lateral', 'Medial')]
        shank = [f'{side}.Shank.{a}.{b}' for a in ('Top', 'Bottom') for b in ('Lateral', 'Medial')]
        knee_s = (st[f'{side}.Knee'].mean(0) + st[f'{side}.Knee.Medial'].mean(0)) / 2
        ankle_s = (st[f'{side}.Ankle'].mean(0) + st[f'{side}.Ankle.Medial'].mean(0)) / 2
        hip_s = st[f'{side}.GTR'].mean(0)
        joints[side] = {
            'hip': joint_track(st, run, thigh, hip_s),
            'knee': joint_track(st, run, thigh, knee_s),
            'ankle': joint_track(st, run, shank, ankle_s),
            'heel': run[f'{side}.Heel.Bottom'],
            'toe': (run[f'{side}.MT1'] + run[f'{side}.MT5']) / 2,
        }
    # standing foot angle (for Altman & Davis) and leg length (for the athlete height input)
    def foot_angle(heel, toe):  # degrees, positive = heel lower than toe, in the X-Y (sagittal) plane
        return np.degrees(np.arctan2(toe[..., 1] - heel[..., 1], np.abs(toe[..., 0] - heel[..., 0])))
    static_angle = {s: float(foot_angle(st[f'{s}.Heel.Bottom'].mean(0), (st[f'{s}.MT1'].mean(0) + st[f'{s}.MT5'].mean(0)) / 2)) for s in 'RL'}
    leg_mm = float(np.mean([np.linalg.norm(st[f'{s}.GTR'].mean(0) - st[f'{s}.Knee'].mean(0)) + np.linalg.norm(st[f'{s}.Knee'].mean(0) - st[f'{s}.Ankle'].mean(0)) for s in 'RL']))
    height_cm = leg_mm / 0.491 / 10

    # ground truth from force plate
    F = np.loadtxt(f'{subject}runT{speed}forces.txt', delimiter='\t', skiprows=1)
    tf = np.arange(len(F)) / 300.0
    on = F[:, 2] > 20.0
    edges = np.flatnonzero(np.diff(on.astype(int)))
    contacts = []
    i = 0
    while i < len(edges) - 1:
        a, b = edges[i] + 1, edges[i + 1] + 1
        if on[a] and 0.1 <= tf[b] - tf[a] <= 0.5:
            contacts.append((float(tf[a]), float(tf[b])))
        i += 1
    events = []
    for s0, s1 in contacts:
        k = int(np.argmin(np.abs(t - s0)))
        low = {s: min(joints[s]['heel'][k, 1], joints[s]['toe'][k, 1]) for s in 'RL'}
        foot = min(low, key=low.get)
        h, tt = joints[foot]['heel'][k], joints[foot]['toe'][k]
        fsa = float(foot_angle(h, tt) - static_angle[foot])
        events.append({'foot': 'L' if foot == 'L' else 'R', 'type': 'strike', 'tMs': s0 * 1000, 'fsa': fsa})
        events.append({'foot': 'L' if foot == 'L' else 'R', 'type': 'toeoff', 'tMs': s1 * 1000})

    # side camera projection at fps_out (linear interpolation from 150 Hz), MediaPipe 33-point layout
    tout = np.arange(0, t[-1], 1.0 / fps_out)
    def interp(a):
        return np.stack([np.interp(tout, t, a[:, j]) for j in range(3)], 1)
    pelvis_y = np.nanmean([joints[s]['hip'][:, 1] for s in 'RL'], 0)
    x0 = np.nanmedian(np.concatenate([joints[s]['hip'][:, 0] for s in 'RL']))
    y0 = np.nanmedian(np.concatenate([np.fmin(joints[s]['heel'][:, 1], joints[s]['toe'][:, 1]) for s in 'RL']))
    def px(p):  # mm -> image px (x right = anterior, y down)
        return (640 + (p[:, 0] - x0) * PX_PER_MM, 700 - (p[:, 1] - y0) * PX_PER_MM)
    idx = {'hip': (23, 24), 'knee': (25, 26), 'ankle': (27, 28), 'heel': (29, 30), 'toe': (31, 32)}
    n = len(tout)
    X = np.zeros((n, 33)); Y = np.zeros((n, 33)); V = np.zeros((n, 33))
    for name, (li, ri) in idx.items():
        for side, j in (('L', li), ('R', ri)):
            x, y = px(interp(joints[side][name]))
            X[:, j], Y[:, j], V[:, j] = x, y, 0.97 if side == 'L' else 0.85
    # no upper-body markers: a vertical trunk and head above the hips (trunk metrics are not evaluated)
    hipx = (X[:, 23] + X[:, 24]) / 2; hipy = (Y[:, 23] + Y[:, 24]) / 2
    trunk = 0.288 * height_cm * 10 * PX_PER_MM
    for j in (11, 12):
        X[:, j], Y[:, j], V[:, j] = hipx, hipy - trunk, 0.95
    for j, dy in ((0, 1.38), (7, 1.35), (8, 1.35), (13, 0.6), (14, 0.6), (15, 0.35), (16, 0.35)):
        X[:, j], Y[:, j], V[:, j] = hipx + (8 if j in (0,) else 0), hipy - trunk * dy, 0.9
    X += rng.normal(0, NOISE_PX, X.shape); Y += rng.normal(0, NOISE_PX, Y.shape)
    missing = ~np.isfinite(X) | ~np.isfinite(Y)  # marker gaps -> not visible, like a keypoint the pose model lost
    X[missing] = 0; Y[missing] = 0; V[missing] = 0
    frames = [[round(float(tout[i] * 1000), 1)] + [v for j in range(33) for v in (round(float(X[i, j]), 1), round(float(Y[i, j]), 1), round(float(V[i, j]), 2))] for i in range(n)]
    out = f'{subject}_T{speed}_{fps_out}fps'
    json.dump({'format': 'stridewise-keypoints', 'version': 1, 'width': 1280, 'height': 800, 'frames': frames,
               'meta': {'source': 'Fukuchi 2017 (CC BY 4.0), markers projected to a side camera', 'fps': fps_out}}, open(out + '.keypoints.json', 'w'))
    json.dump({'heightCm': round(height_cm, 1), 'speedKmh': float(speed) / 10 * 3.6, 'events': events}, open(out + '.truth.json', 'w'))
    gct = [e1 - e0 for e0, e1 in contacts]
    print(out, f'frames {n}, contacts {len(contacts)}, true GCT median {np.median(gct)*1000:.0f} ms, height {height_cm:.0f} cm')


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], int(sys.argv[3]))
