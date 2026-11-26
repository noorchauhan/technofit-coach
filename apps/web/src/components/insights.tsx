import { useState } from 'react';
import type { CycleCurve, FormScoreT } from '@stridewise/shared';

const scoreState = (s: number) => (s >= 85 ? 'within' : s >= 60 ? 'close' : 'outside');
const scoreWord = (s: number) => (s >= 85 ? 'Strong' : s >= 60 ? 'Room to improve' : 'Main focus');

/** Overall form score and per-area scores (percentages, like Ochy's report). Never colour alone: word + bar length. */
export function FormScoreCard({ score }: { score: FormScoreT }) {
  return (
    <section className="card card-gap" aria-labelledby="score-h">
      <span className="label" id="score-h">
        Form score
      </span>
      <div className="row" style={{ alignItems: 'baseline' }}>
        <span className="display">{score.overall}</span>
        <span className="unit">/ 100</span>
        <span className="state">
          <span className={`dot dot-${scoreState(score.overall)}`} aria-hidden="true" />
          {scoreWord(score.overall)}
        </span>
      </div>
      <span className="chart-key" aria-hidden="true">
        <span>
          <i className="k-bar" />
          score out of 100 for each area, longer is better
        </span>
        <span>
          <i className="k-mark mark-within" />
          strong
        </span>
        <span>
          <i className="k-mark mark-close" />
          room to improve
        </span>
        <span>
          <i className="k-mark mark-outside" />
          main focus
        </span>
      </span>
      <ul className="stack-2 plain">
        {score.areas.map((a) => (
          <li key={a.key} className="stack-2">
            <div className="row-between">
              <span>{a.label}</span>
              <span className="mono">{a.score}</span>
            </div>
            <div className="score-bar" role="img" aria-label={`${a.label}: ${a.score} out of 100, ${scoreWord(a.score).toLowerCase()}`}>
              <span className={`mark-${scoreState(a.score)}`} style={{ width: `${a.score}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="small">From the scored measures, weighted by how strong the evidence is and how confident each measure is. A summary, not a grade.</p>
    </section>
  );
}

const CURVE_LABEL = { knee: 'Knee bend', hip: 'Hip flexion', elbow: 'Elbow bend' } as const;
/** What a line on each graph shows, in plain words, plus what "higher" means. */
const CURVE_MEANING = {
  knee: { limb: 'leg', up: 'more bent', what: 'How bent the knee is. 0° is a straight leg. The big hump is the leg folding up to swing through.' },
  hip: { limb: 'leg', up: 'thigh forward', what: 'Where the thigh points. Above 0° the thigh is in front of the body; below 0° it is behind, pushing off.' },
  elbow: { limb: 'arm', up: 'more bent', what: 'How bent the elbow is. 0° is a straight arm; a steady line means a relaxed, even arm swing.' },
} as const;

/** Joint angle over the gait cycle, foot strike to the next foot strike; left solid, right dashed. */
export function CycleCurvesCard({ curves }: { curves: CycleCurve[] }) {
  const [key, setKey] = useState<CycleCurve['key']>(curves[0]?.key ?? 'knee');
  const c = curves.find((x) => x.key === key) ?? curves[0];
  if (!c) return null;
  const W = 326,
    H = 190,
    L = 34,
    R = 316,
    T = 30, // room above the plot for the "↑ more bent" hint
    B = 160;
  const all = [...c.L, ...c.R].filter(Number.isFinite);
  let lo = Math.min(...all),
    hi = Math.max(...all);
  if (hi - lo < 5) {
    hi += 2.5;
    lo -= 2.5;
  }
  const y = (v: number) => B - ((v - lo) / (hi - lo)) * (B - T);
  const path = (arr: number[]) => arr.map((v, i) => `${i ? 'L' : 'M'}${(L + (i * (R - L)) / (arr.length - 1)).toFixed(1)},${y(v).toFixed(1)}`).join('');
  const peak = (arr: number[]) => (arr.length ? Math.round(Math.max(...arr)) : null);
  return (
    <section className="card card-gap" aria-labelledby="curves-h">
      <span className="label" id="curves-h">
        Joint angles through the stride
      </span>
      <div className="seg-group" role="radiogroup" aria-label="Joint">
        {curves.map((x) => (
          <button key={x.key} type="button" role="radio" aria-checked={x.key === key} className="seg" onClick={() => setKey(x.key)}>
            {CURVE_LABEL[x.key]}
          </button>
        ))}
      </div>
      <div className="curve-key" aria-hidden="true">
        <span>
          <svg viewBox="0 0 28 8" className="curve-swatch">
            <line x1="1" x2="27" y1="4" y2="4" className="t-line" />
          </svg>
          Left {CURVE_MEANING[c.key].limb}
        </span>
        <span>
          <svg viewBox="0 0 28 8" className="curve-swatch">
            <line x1="1" x2="27" y1="4" y2="4" className="t-line t-dashed" />
          </svg>
          Right {CURVE_MEANING[c.key].limb}
        </span>
      </div>
      <p className="small curve-what">{CURVE_MEANING[c.key].what}</p>
      <div className="trend">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`${CURVE_LABEL[c.key]} over one stride, from foot strike to the next foot strike. Peak left ${peak(c.L) ?? 'n/a'} degrees, right ${peak(c.R) ?? 'n/a'} degrees.`}
        >
          <line x1={L} x2={R} y1={B} y2={B} className="t-axis-line" />
          {lo < 0 && hi > 0 && <line x1={L} x2={R} y1={y(0)} y2={y(0)} className="t-axis-line t-zero" />}
          {lo < 0 && hi > 0 && (
            <text x={L - 6} y={y(0) + 4} textAnchor="end" className="t-axis">
              0°
            </text>
          )}
          <text x={L} y={12} className="t-axis t-up">
            ↑ {CURVE_MEANING[c.key].up}
          </text>
          {c.L.length > 0 && <path d={path(c.L)} className="t-line" />}
          {c.R.length > 0 && <path d={path(c.R)} className="t-line t-dashed" />}
          <text x={L} y={H - 8} className="t-axis">
            strike
          </text>
          <text x={(L + R) / 2} y={H - 8} textAnchor="middle" className="t-axis">
            50%
          </text>
          <text x={R} y={H - 8} textAnchor="end" className="t-axis">
            next strike
          </text>
          <text x={L - 6} y={y(hi) + 4} textAnchor="end" className="t-axis">
            {Math.round(hi)}°
          </text>
          <text x={L - 6} y={y(lo) + 4} textAnchor="end" className="t-axis">
            {Math.round(lo)}°
          </text>
        </svg>
      </div>
      <p className="small">
        Left to right is one full stride, from a foot strike to the same foot’s next strike. Averaged over every full stride. When the two lines sit close together, both sides move alike. Elbow and hip angles from one camera are rough.
      </p>
    </section>
  );
}
