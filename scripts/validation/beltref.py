"""Belt-speed contact detection from heel/toe markers, validated on Fukuchi force plates."""
import os
import sys, numpy as np
from scipy.signal import butter, filtfilt

def lp(x, fc, fs):
    x = np.asarray(x, float).copy(); i = np.arange(len(x)); ok = np.isfinite(x)
    x[~ok] = np.interp(i[~ok], i[ok], x[ok]); b, a = butter(2, fc / (fs / 2)); return filtfilt(b, a, x)

def belt_contacts(heel_h, toe_h, heel_y, toe_y, fs, belt, tol=0.25, fc=15):
    """heel_h/toe_h: horizontal position along travel (m, + = forward); *_y: height (m).
    Foot on belt = marker moving backward at belt speed (within tol m/s) while low. Strike = first such frame of
    either marker; toe-off = last such frame of the toe marker."""
    vh = np.gradient(lp(heel_h, fc, fs)) * fs; vt = np.gradient(lp(toe_h, fc, fs)) * fs
    hy, ty = lp(heel_y, fc, fs), lp(toe_y, fc, fs)
    lowh = hy < np.percentile(hy, 5) + 0.04; lowt = ty < np.percentile(ty, 5) + 0.04
    onh = (np.abs(vh + belt) < tol * belt) & lowh; ont = (np.abs(vt + belt) < tol * belt) & lowt
    on = onh | ont
    # close 1-3 frame holes, then intervals
    k = max(1, int(0.015 * fs))
    on2 = on.copy()
    for i in range(len(on)):
        if not on[i] and on[max(0, i - k): i].any() and on[i + 1: i + 1 + k].any(): on2[i] = True
    e = np.flatnonzero(np.diff(on2.astype(int)))
    out = []
    for a, b in zip(e[:-1], e[1:]):
        if on2[a + 1] and 0.1 <= (b - a) / fs <= 0.6:
            seg = np.flatnonzero(ont[a + 1: b + 1])
            to = a + 1 + seg[-1] + 1 if len(seg) else b + 1
            out.append(((a + 1) / fs, to / fs))
    return out

if __name__ == '__main__':
    d = os.environ.get('FUKUCHI_DIR', 'sample-clips/fukuchi') + '/'
    allfs, allto, allg = [], [], []
    for subj in ['RBDS001', 'RBDS002', 'RBDS003', 'RBDS004', 'RBDS005', 'RBDS006']:
        for sp in ['25', '35', '45']:
            head = open(d + f'{subj}runT{sp}markers.txt').readline().rstrip('\n').split('\t')
            M = np.loadtxt(d + f'{subj}runT{sp}markers.txt', delimiter='\t', skiprows=1)
            col = lambda n: M[:, head.index(n)] / 1000.0
            fs = 150.0; belt = int(sp) / 10
            F = np.loadtxt(d + f'{subj}runT{sp}forces.txt', delimiter='\t', skiprows=1)
            on = F[:, 2] > 20; e = np.flatnonzero(np.diff(on.astype(int)))
            truth = [((a + 1) / 300, (b + 1) / 300) for a, b in zip(e[:-1], e[1:]) if on[a + 1] and 0.1 <= (b - a) / 300 <= 0.5]
            fsE, toE, gE = [], [], []
            for s in 'RL':
                heel = f'{s}.Heel.BottomX'; toe = f'{s}.MT1X'
                c = belt_contacts(col(heel), (col(f'{s}.MT1X') + col(f'{s}.MT5X')) / 2, col(f'{s}.Heel.BottomY'), (col(f'{s}.MT1Y') + col(f'{s}.MT5Y')) / 2, fs, belt)
                for a, b in c:
                    tr = min(truth, key=lambda x: abs(x[0] - a))
                    if abs(tr[0] - a) < 0.08:
                        fsE.append((a - tr[0]) * 1000); toE.append((b - tr[1]) * 1000); gE.append(((b - a) - (tr[1] - tr[0])) * 1000)
            allfs += fsE; allto += toE; allg += gE
            print(subj, sp, f'n {len(fsE)} strike {np.mean(fsE):+.0f}±{np.std(fsE):.0f}  toeoff {np.mean(toE):+.0f}±{np.std(toE):.0f}  gct {np.mean(gE):+.0f} (MAE {np.mean(np.abs(gE)):.0f})')
    print(f'ALL strike bias {np.mean(allfs):+.1f} sd {np.std(allfs):.1f} | toe-off bias {np.mean(allto):+.1f} sd {np.std(allto):.1f} | step GCT bias {np.mean(allg):+.1f} MAE {np.mean(np.abs(allg)):.1f} ms')
