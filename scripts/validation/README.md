# Validation scripts (real runners)

Python 3 with numpy and scipy. Data is not in the repo; download it and point the scripts at it.

| Script | What |
| --- | --- |
| `fukuchi_convert.py SUBJECT SPEED FPS` | Fukuchi 2017 (figshare 4543435, CC BY 4.0) markers → side-camera keypoints JSON, plus force-plate truth (vertical GRF > 20 N). Run inside the data folder. |
| `beltref_check.py` | Checks the marker-only contact rule (belt-speed strike − 6 ms, 18 mm toe-rise toe-off) against Fukuchi force plates. `FUKUCHI_DIR` = data folder. |
| `zenodo_reference.py SUBJECT` | Applies that rule to Zenodo 19720803 (CC BY 4.0) OptiTrack trials to get contact truth for the synchronised smartphone keypoints. `ZENODO_DIR` = data folder. |

The engine side of each comparison runs with `pnpm exec tsx` on the produced JSON; results are in `docs/DECISIONS.md`.
