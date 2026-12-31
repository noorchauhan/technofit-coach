# Long jump and triple jump

How a jump is filmed, measured and judged, and what is not known yet. Code: `packages/biomech/src/jumps`, `apps/web/src/engine/jump.ts`, `apps/web/src/engine/zoom.ts`, `apps/web/src/components/JumpReview.tsx`.

## Filming

One phone on a tripod, landscape, square-on to the runway, never turned to follow the athlete.

| | Long jump | Triple jump |
| --- | --- | --- |
| Level with | the take-off board | the middle of the jump |
| Distance back | 10 to 15 m | 18 to 25 m |
| In the picture | last three steps to the landing | last two steps to the landing |
| Two marks, measured apart, in line with the run | about 5 m | about 10 m |

120 fps or more is best, 60 fps the minimum. Trim the clip to one jump. The distances back are our working guide for a normal phone lens, not a published protocol.

A panned camera is not supported. The Ottawa thesis [1] tried to undo panning from the picture and got poor accuracy.

## Steps

1. **Track.** The athlete is a small part of the picture, so what moves against the still background shows where they are, and that square is searched at full detail. Watching someone who stands still while something else moves is noticed and corrected.
2. **Find contacts.** A planted toe does not move. Touch-down and take-off are read from the foot's height just before and after each plant. Smoothing is 14 Hz (10, 14 and 20 compared).
3. **The coach checks.** Each touch-down, take-off and the landing is shown close up and can be moved a frame at a time. This step is always shown: Cronin et al. [2] compared automatic tracking (OpenPose) with hand digitising in long jump and found an average ICC of 0.17, not suitable without a person checking.
4. **Scale.** Two marks a known distance apart. Without them the scale comes from how fast the body falls in flight; distances and speeds are then marked low confidence. Shares, times and angles do not need a scale.
5. **Measure, then judge** (`metrics.ts`, `bands.ts`).

Clips saved in slow motion (2, 4 or 8 times) are recognised from the fall of the body, and times are corrected.

No report is made when the person followed moves less than their own height between the board and the landing: that is a bystander, or a panned phone.

## Measures

- **Both:** distance (toe at the board to the landing mark), distance from the board line when it is marked, run-up speed, last step length and last step against the one before.
- **Long jump:** board contact time, take-off speed and angle, speed kept, knee bend, landing reach.
- **Triple jump, for hop, step and jump:** share, distance, contact time, flight time, speed, speed kept, take-off angle, knee bend, trunk lean. A phase leads when it is at least 2 points longer than the next (Hay's rule, in [1]).

The distance is measured from video. It is not an official distance. Jumps have no form score.

## Ranges

Starting guides that blend championship values with room for club athletes. The admin can edit them. They need a jumps coach's review.

| Measure | Range | Published values |
| --- | --- | --- |
| Hop / step / jump share | 34–39 / 28–32 / 31–37% | about 36 / 29–30 / 34–35% at world level [1]; club jumpers often have a shorter step |
| Contact: hop, step, jump | up to 165, 200, 210 ms | 120–130, 160, 170–180 ms at world level [1] |
| Speed kept into step, jump | 81% or more | 87–91%, 83–84%, from horizontal speeds in [1] |
| Long jump board contact | up to 150 ms | 120–130 ms [3][5] |
| Take-off angle | 17–26° | 20.2–26.3° [3][5] |
| Last step against the one before | 78–100% | the last step is usually shorter [3][5] |

There is no single best split of hop, step and jump [4].

## What has been tested

- **Synthetic jumpers with known answers**, 60 to 240 fps, both directions, up to 2 px of noise: every contact found; at 14 Hz the mean timing error was 3 to 8 ms, 95% within 9 to 20 ms.
- **The whole flow in a browser** at 390 and 1280 px (`e2e/jumps.spec.ts`).
- **Following a small athlete with the real pose model:** one open-licence competition clip, shrunk and moved across a still background. The athlete was followed through all three phases. Contacts were not found automatically (25 fps, a composite), so they were set by hand.

**Not tested: accuracy on real jumps.** That needs clips filmed as above, with the taped distance and ideally a second way of timing contacts. Until then no accuracy figure may be shown in the app. Body position in the sand is the weakest part: tracking there is poor in [1] and in our own trial.

## Sources

1. Triple jump analysis with computer vision, University of Ottawa thesis. https://ruor.uottawa.ca/bitstreams/96351124-5c14-41dd-bd81-c0ff0c578b76/download
2. Cronin et al. 2024, Frontiers in Sports and Active Living. https://www.frontiersin.org/journals/sports-and-active-living/articles/10.3389/fspor.2023.1298003
3. Long jump take-off, Liverpool John Moores University thesis. https://researchonline.ljmu.ac.uk/id/eprint/6021/1/536680.pdf
4. Yu, triple jump phase ratio theory. https://ojs.ub.uni-konstanz.de/cpa/article/view/4043/3742
5. London 2017 World Championships, men's long jump report. https://lida.sport-iat.de/twm/Record/4049026?lng=en
