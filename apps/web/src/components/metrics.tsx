import { Link } from 'react-router-dom';
import { METRIC_INFO, STATE_WORD, formatValue, metricName, rangeText, sidesUneven, type MetricResultT, type AnalysisSummary } from '@stridewise/shared';
import { StateMark } from './ui';
import { STYLE_TEXT, type RunningStyle } from '@stridewise/biomech';
import { fmtShortDate } from '../lib/useAsync';

/** Scale domain padded around the band and the value. */
export function scaleDomain(value: number, band?: [number, number]): [number, number] {
  const lo0 = band ? Math.min(band[0], value) : value - 1;
  const hi0 = band ? Math.max(band[1], value) : value + 1;
  const span = Math.max(hi0 - lo0, 1e-6);
  const pad = span * 0.3;
  let lo = lo0 - pad,
    hi = hi0 + pad;
  if (band && band[0] === 0 && value >= 0) lo = Math.min(0, lo0); // one-sided from zero
  if (lo === hi) hi = lo + 1;
  return [lo, hi];
}

/**
 * Signature component: track, ideal zone (volt-tint with ink border), one marker in the state colour.
 * The value and the state word are rendered by the caller; this element carries an accessible description.
 */
export function BandScale({
  min,
  max,
  low,
  high,
  value,
  state,
  label,
}: {
  min: number;
  max: number;
  low?: number;
  high?: number;
  value: number;
  state: 'within' | 'close' | 'outside' | 'info';
  label: string;
}) {
  const pct = (v: number) => `${Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))}%`;
  const hasBand = low !== undefined && high !== undefined;
  const desc = hasBand
    ? `${label}: ${value}, ideal range ${low} to ${high}, ${STATE_WORD[state].toLowerCase()}`
    : `${label}: ${value}`;
  return (
    <div className="band-scale" role="img" aria-label={desc}>
      <div className="track" />
      {hasBand && (
        <div className="zone" style={{ left: pct(low!), width: `calc(${pct(high!)} - ${pct(low!)})` }} />
      )}
      <div className={`mark mark-${state}`} style={{ left: pct(value) }} />
    </div>
  );
}

/** Small key under a band scale: what the box and the marker mean. */
export function ScaleKey({ state }: { state: 'within' | 'close' | 'outside' | 'info' }) {
  return (
    <span className="chart-key" aria-hidden="true">
      <span>
        <i className="k-zone" />
        ideal range
      </span>
      <span>
        <i className={`k-mark mark-${state}`} />
        this run
      </span>
      <span>left to right: lower to higher</span>
    </span>
  );
}

export function MetricValue({ m, big = true }: { m: Pick<MetricResultT, 'key' | 'value' | 'label'>; big?: boolean }) {
  const info = METRIC_INFO[m.key];
  return (
    <div>
      <span className={big ? 'num' : 'mono'}>{formatValue(m.key, m.value, m.label)}</span>{' '}
      {info?.unitLabel && <span className="unit">{info.unitLabel}</span>}
    </div>
  );
}

export function MetricCard({ m, href }: { m: MetricResultT; href?: string }) {
  const info = METRIC_INFO[m.key];
  const name = info?.name ?? metricName(m.key);
  const [min, max] = scaleDomain(m.value, m.band);
  const body = (
    <>
      <span className="label">{name}</span>
      <MetricValue m={m} />
      {m.key === 'foot_strike_pattern' ? (
        <span className="small">
          {m.extra ? `Rearfoot ${m.extra.rearfoot_pct ?? 0}% · midfoot ${m.extra.midfoot_pct ?? 0}% · forefoot ${m.extra.forefoot_pct ?? 0}% of strides` : ''}
        </span>
      ) : m.key === 'running_style' ? (
        <span className="small">{STYLE_TEXT[m.label as RunningStyle] ?? ''} Descriptive, not a score.</span>
      ) : (
        <>
          <StateMark state={m.state} direction={m.direction} />
          {m.band && <BandScale min={min} max={max} low={m.band[0]} high={m.band[1]} value={m.value} state={m.state} label={name} />}
          {m.band && <ScaleKey state={m.state} />}
        </>
      )}
      <span className="small">
        {m.band ? `Ideal ${rangeText(m.key, m.band)} · ` : ''}confidence {m.confidence}
      </span>
    </>
  );
  return href ? (
    <Link to={href} className="card" aria-label={`${name}, ${formatValue(m.key, m.value, m.label)} ${info?.unitLabel ?? ''}, ${STATE_WORD[m.state]}. Open details`}>
      {body}
    </Link>
  ) : (
    <div className="card">{body}</div>
  );
}

/** Left/right comparison; flags differences above 10%. */
export function SymmetryCard({ metrics }: { metrics: MetricResultT[] }) {
  const rows = metrics.filter((m) => m.left !== undefined && m.right !== undefined && m.symmetryPct !== undefined && m.key !== 'cadence');
  if (!rows.length) return null;
  return (
    <section className="card card-gap" aria-labelledby="sym-h">
      <h2 id="sym-h" className="heading">
        Left and right
      </h2>
      <p className="small">Flagged when one side differs by more than 10% and by a meaningful amount. Small differences are normal.</p>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Measure</th>
              <th scope="col">Left</th>
              <th scope="col">Right</th>
              <th scope="col">Difference</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const flag = sidesUneven(m.key, m.left!, m.right!, m.symmetryPct ?? 0);
              return (
                <tr key={m.key}>
                  <td>{METRIC_INFO[m.key]?.short ?? metricName(m.key)}</td>
                  <td className="mono">{formatValue(m.key, m.left!)}</td>
                  <td className="mono">{formatValue(m.key, m.right!)}</td>
                  <td>
                    <span className="state">
                      <span className={`dot ${flag ? 'dot-close' : 'dot-within'}`} aria-hidden="true" />
                      {m.symmetryPct}%{flag ? ' · uneven' : ' · even'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** Simple SVG trend across analyses with the ideal zone shaded. */
export function TrendChart({
  metricKey,
  points,
  band,
  showKey = true,
}: {
  metricKey: string;
  points: { t: number; v: number }[];
  band?: [number, number];
  /** the key is shown once when several trends are stacked */
  showKey?: boolean;
}) {
  const W = 326,
    H = 150,
    L = 40,
    R = 286,
    T = 28,
    B = 118;
  if (points.length < 2) return <p className="small">A trend appears after the second analysis.</p>;
  const vs = points.map((p) => p.v).concat(band ? band : []);
  let lo = Math.min(...vs),
    hi = Math.max(...vs);
  if (hi - lo < 1e-6) {
    lo -= 1;
    hi += 1;
  }
  const pad = (hi - lo) * 0.15;
  lo -= pad;
  hi += pad;
  const y = (v: number) => B - ((v - lo) / (hi - lo)) * (B - T);
  const x = (i: number) => (points.length === 1 ? (L + R) / 2 : L + (i * (R - L)) / (points.length - 1));
  const info = METRIC_INFO[metricKey];
  const label = `${info?.name ?? metricKey} over ${points.length} analyses: ${points.map((p) => formatValue(metricKey, p.v)).join(', ')}`;
  return (
    <div className="trend">
      {showKey && (
      <span className="chart-key" aria-hidden="true">
        <span>
          <i className="k-dot" />
          one analysis (value above, date below)
        </span>
        {band && (
          <span>
            <i className="k-zone" />
            ideal range
          </span>
        )}
        <span>oldest on the left, newest on the right</span>
      </span>
      )}
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {band && <rect className="t-zone" x={L - 10} width={R - L + 20} y={y(band[1])} height={Math.max(2, y(band[0]) - y(band[1]))} rx="6" />}
        <polyline className="t-line" points={points.map((p, i) => `${x(i)},${y(p.v)}`).join(' ')} />
        {points.map((p, i) => (
          <g key={i}>
            <circle className="t-pt" cx={x(i)} cy={y(p.v)} r="4" />
            <text x={x(i)} y={y(p.v) - 10} textAnchor="middle">
              {formatValue(metricKey, p.v)}
            </text>
            <text className="t-axis" x={x(i)} y={H - 6} textAnchor="middle">
              {fmtShortDate(p.t)}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function trendFrom(history: AnalysisSummary[], key: string) {
  return history
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((h) => ({ t: h.createdAt, v: h.metrics.find((m) => m.key === key)?.value }))
    .filter((p): p is { t: number; v: number } => typeof p.v === 'number')
    .slice(-8);
}
