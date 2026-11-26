import os
import numpy as np, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beltref import lp, belt_contacts
d = os.environ.get('FUKUCHI_DIR', 'sample-clips/fukuchi') + '/'
rules = {'belt': None, 'rise15': 0.015, 'rise18': 0.018, 'rise20': 0.020, 'rise25': 0.025}
stats = {k: {25: [], 35: [], 45: []} for k in rules}; fsS = {25: [], 35: [], 45: []}
def clean(x):
    x = x.copy(); x[x == 0] = np.nan; return x
for subj in ['RBDS001', 'RBDS002', 'RBDS003', 'RBDS004', 'RBDS005', 'RBDS006']:
    for sp in [25, 35, 45]:
        head = open(d + f'{subj}runT{sp}markers.txt').readline().rstrip('\n').split('\t')
        M = np.loadtxt(d + f'{subj}runT{sp}markers.txt', delimiter='\t', skiprows=1)
        col = lambda n: clean(M[:, head.index(n)]) / 1000.0
        fs = 150.0; belt = sp / 10
        F = np.loadtxt(d + f'{subj}runT{sp}forces.txt', delimiter='\t', skiprows=1)
        on = F[:, 2] > 20; e = np.flatnonzero(np.diff(on.astype(int)))
        truth = [((a + 1) / 300, (b + 1) / 300) for a, b in zip(e[:-1], e[1:]) if on[a + 1] and 0.1 <= (b - a) / 300 <= 0.5]
        for s in 'RL':
            try:
                th = (col(f'{s}.MT1X') + col(f'{s}.MT5X')) / 2; ty = (col(f'{s}.MT1Y') + col(f'{s}.MT5Y')) / 2
                c = belt_contacts(col(f'{s}.Heel.BottomX'), th, col(f'{s}.Heel.BottomY'), ty, fs, belt)
            except ValueError:
                continue
            tyf = lp(ty, 15, fs)
            for a, b in c:
                tr = min(truth, key=lambda x: abs(x[0] - a))
                if abs(tr[0] - a) > 0.08: continue
                fsS[sp].append((a - tr[0]) * 1000)
                ia, ib = int(round(a * fs)), int(round(b * fs))
                stance_min = np.min(tyf[ia:ib + 1]) if ib > ia else tyf[ia]
                for k, dz in rules.items():
                    if dz is None: to = b
                    else:
                        j = ia + int(np.argmin(tyf[ia:ib + 1]))
                        while j < min(len(tyf) - 1, ib + int(0.1 * fs)) and tyf[j] < stance_min + dz: j += 1
                        to = j / fs
                    stats[k][sp].append((to - tr[1]) * 1000)
print('strike  ' + '  '.join(f'{sp}: {np.mean(v):+5.1f}±{np.std(v):4.1f}' for sp, v in fsS.items()))
for k, v in stats.items():
    print(f'{k:7s} ' + '  '.join(f'{sp}: {np.mean(x):+5.1f}±{np.std(x):4.1f}' for sp, x in v.items()))
