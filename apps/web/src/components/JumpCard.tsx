/** The jump at a glance, at the top of the summary: distance, and for a triple jump how the three phases share it. */
import { METRIC_INFO, formatValue, type AnalysisDetail } from '@stridewise/shared';

const TECH = {
  'hop-dominant': 'Hop-led: the hop is at least 2 points longer than the next phase.',
  'jump-dominant': 'Jump-led: the last phase is at least 2 points longer than the next.',
  'step-dominant': 'Step-led: the step is at least 2 points longer than the next phase.',
  balanced: 'Balanced: no phase is more than 2 points longer than the next.',
} as const;

export function JumpCard({ d }: { d: Pick<AnalysisDetail, 'metrics' | 'jump'> }) {
  if (!d.jump) return null;
  const by = new Map(d.metrics.map((m) => [m.key, m]));
  const dist = by.get('jump_distance');
  const rough = d.jump.scaleFrom === 'gravity' || dist?.confidence === 'low';
  const phases = (['hop', 'step', 'jump'] as const).map((k) => ({ k, pct: by.get(`tj_${k}_pct`), m: by.get(`tj_${k}_distance`) })).filter((p) => p.pct && p.m);
  const facts = ['approach_speed', d.jump.event === 'long_jump' ? 'takeoff_angle' : '', 'board_gap'].map((k) => by.get(k)).filter((m): m is NonNullable<typeof m> => !!m);
  return (
    <section className="card card-gap" aria-labelledby="jump-h">
      <span className="label" id="jump-h">
        The jump
      </span>
      {dist && (
        <div>
          <span className="display">
            {rough ? '~' : ''}
            {formatValue('jump_distance', dist.value)}
          </span>{' '}
          <span className="unit">m, toe to landing mark{rough ? ', rough' : ''}</span>
        </div>
      )}
      {phases.length === 3 && (
        <>
          <ol className="phase-bar" aria-label="Share of the jump">
            {phases.map(({ k, pct, m }) => (
              <li key={k} style={{ flexGrow: Math.max(5, pct!.value) }}>
                <strong>{k[0].toUpperCase() + k.slice(1)}</strong>
                <span className="mono">{formatValue(pct!.key, pct!.value)}%</span>
                <span className="mono">
                  {rough ? '~' : ''}
                  {formatValue(m!.key, m!.value)} m
                </span>
              </li>
            ))}
          </ol>
          {d.jump.technique && <p className="small">{TECH[d.jump.technique]} Good jumpers use different splits.</p>}
        </>
      )}
      {facts.map((m) => (
        <div key={m.key} className="row-between since-row">
          <span>{METRIC_INFO[m.key]?.name}</span>
          <span className="mono">
            {formatValue(m.key, m.value)} {METRIC_INFO[m.key]?.unitLabel}
          </span>
        </div>
      ))}
      <p className="small">Measured from video, not an official distance.{d.jump.slowMotion > 1 ? ` The clip plays ${d.jump.slowMotion} times slower than life; times are corrected.` : ''}</p>
    </section>
  );
}
