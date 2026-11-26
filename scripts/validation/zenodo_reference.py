"""Zenodo 19720803 reference contacts: belt-speed strike (-6 ms) and 18 mm toe-rise toe-off, the rule that
matched Fukuchi force plates within +-6 ms on contact time (.scratch/beltref2.py)."""
import os
import json, sys, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from beltref import lp, belt_contacts
Z = os.environ.get('ZENODO_DIR', 'sample-clips/zenodo') + '/'
def load_trc(p):
    lines = open(p).read().splitlines()
    names = [n for n in lines[3].split('\t')[2:] if n.strip()]
    rows = [l.split('\t') for l in lines[5:] if l.strip()]
    data = np.array([[float(v) if v.strip() else np.nan for v in (r + [''] * (2 + 3 * len(names) - len(r)))[:2 + 3 * len(names)]] for r in rows])
    return data[:, 1] - data[0, 1], {n.strip(): data[:, 2 + 3 * i: 5 + 3 * i] for i, n in enumerate(names)}
subj = sys.argv[1]
t, m = load_trc(Z + f'02_markerbased_data__{subj}__Walk_8km.trc')
fs, belt = 120.0, 8 / 3.6
pel = np.nanmean([m['LASI'], m['RASI'], m['LPSI'], m['RPSI']], 0)
# treadmill axis = principal horizontal direction of heel motion relative to the pelvis (the belt is diagonal in the lab)
rel = np.stack([m['LHEE'][:, 0] - pel[:, 0], m['LHEE'][:, 2] - pel[:, 2]], 1); rel = rel[np.isfinite(rel).all(1)]
w, V = np.linalg.eigh(np.cov((rel - rel.mean(0)).T)); u = V[:, -1]
proj = lambda P: P[:, 0] * u[0] + P[:, 2] * u[1]
v = np.gradient(lp(proj(m['LHEE']), 10, fs)) * fs
low = lp(m['LHEE'][:, 1], 10, fs); low = low < np.percentile(low, 30)
if np.median(v[low]) > 0: u = -u; v = -v  # make the belt run toward negative
hist, edges = np.histogram(v[low], bins=np.arange(-4, 0, 0.05)); belt = -float(edges[np.argmax(hist)] + 0.025)
sign = 1
ev = []
for s in 'LR':
    ty = lp(m[s + 'TOE'][:, 1], 15, fs)
    for a, b in belt_contacts(proj(m[s + 'HEE']), proj(m[s + 'TOE']), m[s + 'HEE'][:, 1], m[s + 'TOE'][:, 1], fs, belt):
        ia, ib = int(round(a * fs)), int(round(b * fs))
        j = ia + int(np.argmin(ty[ia:ib + 1])); mn = ty[j]
        while j < min(len(ty) - 1, ib + int(0.1 * fs)) and ty[j] < mn + 0.018: j += 1
        ev += [{'foot': s, 'type': 'strike', 'tMs': a * 1000 - 6}, {'foot': s, 'type': 'toeoff', 'tMs': j / fs * 1000}]
ev.sort(key=lambda e: e['tMs'])
st = [e for e in ev if e['type'] == 'strike']
g = [next((x['tMs'] for x in ev if x['type'] == 'toeoff' and x['foot'] == e['foot'] and x['tMs'] > e['tMs']), np.nan) - e['tMs'] for e in st]
json.dump({'events': ev, 'pelvisY': [round(float(v), 4) if np.isfinite(v) else None for v in pel[:, 1]], 'fs': fs}, open(Z + f'ref2_{subj}.json', 'w'))
print(subj, f'belt {belt:.2f} m/s', 'contacts', len(st), 'GCT median', round(float(np.nanmedian(g))), 'ms, cadence', round(60000 / np.mean(np.diff([e['tMs'] for e in st])), 1))
