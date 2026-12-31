import { Link, useParams } from 'react-router-dom';
import { EVENT_LABEL, METRIC_INFO, formatValue, metricName, rangeText } from '@stridewise/shared';
import { api } from '../api/client';
import { MobileBar } from '../components/Layout';
import { ErrorState, Loading, StateMark } from '../components/ui';
import { BandScale, TrendChart, scaleDomain, trendFrom } from '../components/metrics';
import { MetricDiagram } from '../components/MetricDiagram';
import { fmtShortDate, useAsync, useDocumentTitle, firstName } from '../lib/useAsync';

const CONF_REASON: Record<string, string> = {
  high: 'High: good frame rate, clear keypoints and enough strides.',
  medium: 'Medium: one condition was not ideal (frame rate, camera angle, visibility or stride count), or this measure is rough from one camera.',
  low: 'Low: several conditions were not ideal, or this measure is hard to read from one camera. Treat it as a guide and re-film to confirm.',
};

const JUMP_CONF: Record<string, string> = {
  high: 'High: good frame rate, checked moments and a scale from your marks.',
  medium: 'Medium: one condition was not ideal (frame rate, camera angle or unchecked moments), or this measure is rough from one camera.',
  low: 'Low: several conditions were not ideal, or no marks were set for the scale. Treat it as a guide.',
};

export function MetricPage() {
  const { id = '', key = '' } = useParams();
  const detail = useAsync(() => api.analysis(id), [id]);
  const d = detail.data;
  const history = useAsync(() => (d ? api.athleteAnalyses(d.athleteId) : Promise.resolve([])), [d?.athleteId]);
  const info = METRIC_INFO[key];
  useDocumentTitle(info?.name ?? 'Measure');
  if (detail.loading && !d) return <main className="page" id="main"><Loading /></main>;
  if (detail.error || !d) return <main className="page" id="main"><ErrorState message={detail.error ?? 'Not found'} onRetry={detail.reload} /></main>;
  const m = d.metrics.find((x) => x.key === key);
  if (!m || !info)
    return (
      <main className="page" id="main">
        <p>That measure isn’t in this report.</p>
        <Link to={`/analyses/${id}/measures`}>Back to the report</Link>
      </main>
    );
  const [min, max] = scaleDomain(m.value, m.band);
  const valueStr = `${formatValue(key, m.value, m.label)}${info.unitLabel === '°' ? '°' : ''}`;
  const sameView = (history.data ?? []).filter((h) => h.view === d.view && h.event === d.event);
  const trend = trendFrom(sameView, key);
  const focus = d.insight?.output.focus_areas.find((f) => f.metric === key);
  const drills = d.drills.filter((x) => x.targets.includes(key));
  const range = m.perStride.length ? [Math.min(...m.perStride), Math.max(...m.perStride)] : null;
  const first = firstName(d.athlete.name);

  return (
    <>
      <MobileBar back={`/analyses/${id}/measures`} backLabel="Back to the measures" title={`${d.athlete.name} · ${fmtShortDate(d.createdAt)}`} />
      <main className="page page-form" id="main">
        <div className="stack-2">
          <span className="small no-mobile">
            <Link to={`/athletes/${d.athleteId}`}>{d.athlete.name}</Link> / <Link to={`/analyses/${id}/measures`}>Report {fmtShortDate(d.createdAt)}</Link>
          </span>
          <span className="label">{d.event === 'running' ? `${d.view === 'side' ? 'Side' : 'Back'} view` : EVENT_LABEL[d.event]}</span>
          <h1 className="page-title">{info.name}</h1>
          <div>
            <span className="display">{formatValue(key, m.value, m.label)}</span> <span className="unit">{info.unitLabel}</span>
          </div>
          {m.unit !== 'class' && <StateMark state={m.state} direction={m.direction} />}
          {m.unit !== 'class' && (
            <>
              <BandScale min={min} max={max} low={m.band?.[0]} high={m.band?.[1]} value={m.value} state={m.state} label={info.name} />
              <div className="band-ends unit">
                <span>{info.scaleLow}</span>
                {m.band && (
                  <span>
                    ideal {rangeText(key, m.band)}
                  </span>
                )}
                <span>{info.scaleHigh}</span>
              </div>
            </>
          )}
        </div>
        <section className="card card-gap">
          <h2 className="label">What this is</h2>
          <MetricDiagram metricKey={key} value={valueStr} />
          <p>{info.definition}</p>
        </section>
        <section className="card card-gap">
          <h2 className="label">Why it matters</h2>
          <p>{info.why}</p>
          {focus && (
            <p>
              <strong>Cue:</strong> “{focus.cue.replace(/^["“]|["”]$/g, '')}”
            </p>
          )}
        </section>
        <section className="card card-gap">
          <h2 className="label">{first}’s trend</h2>
          <TrendChart metricKey={key} points={trend} band={m.band} />
        </section>
        <section className="card card-gap">
          <h2 className="label">How it was measured</h2>
          <p className="small">{info.how}</p>
          <dl className="facts">
            {/* one word for one thing: a stride is a full left-right cycle; each has two foot contacts */}
            <dt>{d.event === 'running' ? 'Strides used' : 'From'}</dt>
            <dd>
              {d.event !== 'running' ? 'one jump' : `${d.strideCount} full left–right strides`}
              {m.perStride.length > d.strideCount ? ` · ${m.perStride.length} foot contacts measured` : ''}
            </dd>
            {range && (
              <>
                <dt>Range across the run</dt>
                <dd>
                  {formatValue(key, range[0])} to {formatValue(key, range[1])}
                </dd>
              </>
            )}
            {m.left !== undefined && m.right !== undefined && (
              <>
                <dt>Left · right</dt>
                <dd>
                  {formatValue(key, m.left)} · {formatValue(key, m.right)}
                </dd>
              </>
            )}
            {m.extra?.pct_height !== undefined && (
              <>
                <dt>Share of height</dt>
                <dd>{m.extra.pct_height}%</dd>
              </>
            )}
            <dt>Confidence</dt>
            <dd>{m.confidence}</dd>
          </dl>
          <p className="small">{(d.event === 'running' ? CONF_REASON : JUMP_CONF)[m.confidence]}</p>
        </section>
        {drills.length > 0 && (
          <section className="card card-gap">
            <h2 className="label">Drills that target this</h2>
            {drills.map((x) => (
              <p key={x.id}>
                <strong>{x.title}</strong>
                <br />
                <span className="small">{x.description}</span>
              </p>
            ))}
          </section>
        )}
        <Link to={`/analyses/${id}/measures`} className="btn btn-quiet" style={{ alignSelf: 'flex-start' }}>
          Back to the report
        </Link>
        <p className="small">Other measures: {d.metrics.filter((x) => x.key !== key).slice(0, 6).map((x, i) => (
          <span key={x.key}>
            {i > 0 && ' · '}
            <Link to={`/analyses/${id}/metric/${x.key}`}>{metricName(x.key)}</Link>
          </span>
        ))}</p>
      </main>
    </>
  );
}
