/** Screen D: one run, summary. The one thing, the numbers behind it, how much is in range, and what changed. */
import { Link } from 'react-router-dom';
import { EVENT_LABEL, METRIC_INFO, STATE_WORD, formatValue, metricName } from '@stridewise/shared';
import { JumpCard } from '../../components/JumpCard';
import { ListRow, type Tone } from '../../components/v2';
import { Loading } from '../../components/ui';
import { fmtShortDate, firstName } from '../../lib/useAsync';
import { downloadRetest, useRun } from './context';

export const toneOf = (state: string): Tone => (state === 'within' ? 'within' : state === 'close' ? 'close' : state === 'outside' ? 'outside' : 'neutral');

export function stateLabel(state: string, direction?: string) {
  const w = STATE_WORD[state as keyof typeof STATE_WORD] ?? state;
  return direction && state !== 'within' && state !== 'info' ? `${w} · ${direction}` : w;
}

export function valueWithUnit(key: string, value: number, label?: string) {
  const unit = METRIC_INFO[key]?.unitLabel;
  const v = formatValue(key, value, label);
  return unit && key !== 'foot_strike_pattern' && key !== 'running_style' ? `${v} ${unit}` : v;
}

export function RunSummary() {
  const { d, insight, insightLoading, history, openShare } = useRun();
  const o = insight?.output;
  const first = firstName(d.athlete.name);
  const byKey = new Map(d.metrics.map((m) => [m.key, m]));
  const priorities = d.priorities.map((k) => byKey.get(k)).filter((m): m is NonNullable<typeof m> => !!m).slice(0, 3);
  const scored = d.metrics.filter((m) => m.state !== 'info');
  const inRange = scored.filter((m) => m.state === 'within').length;
  const strongAreas = (d.score?.areas ?? []).filter((a) => a.score >= 85).map((a) => a.label.toLowerCase());
  const weeks = o?.retest_in_weeks ?? 4;

  // the previous run of the same view, and up to two priority measures that changed
  const prev = history
    .filter((h) => h.view === d.view && h.event === d.event && h.createdAt < d.createdAt)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  const changes = prev
    ? (d.priorities.length ? d.priorities : scored.map((m) => m.key))
        .map((k) => ({ k, now: byKey.get(k), then: prev.metrics.find((m) => m.key === k) }))
        .filter((x) => x.now && x.then && formatValue(x.k, x.now.value) !== formatValue(x.k, x.then.value))
        .slice(0, 2)
    : [];

  // the one thing: the AI or rule-based headline and the first cue; without notes, the top measure's name
  const focus = o?.focus_areas[0];
  const headline = o?.headline ?? (priorities[0] ? `Work on ${metricName(priorities[0].key).toLowerCase()}` : scored.every((m) => m.state === 'within') ? 'Everything scored is in range' : 'Nothing clear enough to work on yet');
  const cue = focus?.cue?.replace(/^["“]|["”]$/g, '');

  return (
    <div className="stack run-summary">
      <JumpCard d={d} />
      <section className="focus-ink" aria-labelledby="one-h">
        <span className="label" id="one-h">
          One thing to work on
        </span>
        {!o && insightLoading ? (
          <Loading label="Writing the coaching notes" />
        ) : (
          <>
            <h2 className="focus-ink-title">{headline}</h2>
            {cue && <p className="focus-ink-cue">Cue: “{cue}”</p>}
          </>
        )}
      </section>

      {priorities.length > 0 && (
        <section aria-labelledby="three-h">
          <span className="label" id="three-h">
            {priorities.length === 1 ? 'The number behind it' : `The ${priorities.length === 2 ? 'two' : 'three'} numbers behind it`}
          </span>
          <div>
            {priorities.map((m) => (
              <ListRow
                key={m.key}
                to={`/analyses/${d.id}/metric/${m.key}`}
                title={METRIC_INFO[m.key]?.name ?? metricName(m.key)}
                detail={
                  <span className="v2-status">
                    <span className={`v2-dot v2-dot-${toneOf(m.state)}`} aria-hidden="true" />
                    {stateLabel(m.state, m.direction)}
                  </span>
                }
                value={valueWithUnit(m.key, m.value, m.label)}
              />
            ))}
          </div>
        </section>
      )}

      {scored.length > 0 && (
        <section className="card in-range-card">
          <div className="row-between">
            <strong>
              {inRange} of {scored.length} measures are in range
            </strong>
          </div>
          <span className="small">
            {strongAreas.length ? `${strongAreas.join(', ').replace(/^./, (c) => c.toUpperCase())} look good. ` : ''}
            <Link to={`/analyses/${d.id}/measures`}>See all</Link>
          </span>
        </section>
      )}

      {prev && changes.length > 0 && (
        <section className="card" aria-labelledby="since-h">
          <span className="label" id="since-h">
            Since {fmtShortDate(prev.createdAt)}
          </span>
          {changes.map((c) => (
            <div key={c.k} className="row-between since-row">
              <span>{METRIC_INFO[c.k]?.name ?? metricName(c.k)}</span>
              <span className="mono">
                {formatValue(c.k, c.then!.value)} to {formatValue(c.k, c.now!.value)}
                {METRIC_INFO[c.k]?.unitLabel ? ` ${METRIC_INFO[c.k]!.unitLabel}` : ''}
              </span>
            </div>
          ))}
        </section>
      )}

      <div className="summary-actions no-print">
        <button type="button" className="btn btn-primary" onClick={openShare}>
          Send to {first}
        </button>
        <button type="button" className="btn" onClick={() => downloadRetest(first, weeks, d.createdAt, d.event === 'running' ? undefined : EVENT_LABEL[d.event].toLowerCase())}>
          Plan a retest in {weeks} weeks
        </button>
      </div>
    </div>
  );
}
