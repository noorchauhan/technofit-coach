/** Screen E: one run, measures by area. Only what needs work is open by default. */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { METRIC_INFO, formatValue, metricName, sidesUneven, type MetricResultT } from '@stridewise/shared';
import { AREA_LABEL, METRIC_AREA } from '@stridewise/biomech';
import { BandScale, SymmetryCard, scaleDomain } from '../../components/metrics';
import { CycleCurvesCard, FormScoreCard } from '../../components/insights';
import { FocusCard, sortMetrics } from '../../components/report';
import { Chip, ChipGroup, ListRow, Status, type Tone } from '../../components/v2';
import { useRun } from './context';
import { stateLabel, toneOf } from './RunSummary';

type Filter = 'work' | 'within' | 'info';
const AREA_ORDER = ['landing', 'legs', 'posture', 'rhythm', 'arms', 'hips', 'distance', 'runup', 'takeoff', 'hop', 'step', 'jump'] as const;
const inFilter = (m: MetricResultT, f: Filter) => (f === 'work' ? m.state === 'close' || m.state === 'outside' : m.state === f);

/** One measure inside a group card: name and value, the scale, the state, and confidence only when not high. */
function MeasureItem({ m, href }: { m: MetricResultT; href: string }) {
  const info = METRIC_INFO[m.key];
  const name = info?.name ?? metricName(m.key);
  const [min, max] = scaleDomain(m.value, m.band);
  const unit = m.key === 'foot_strike_pattern' || m.key === 'running_style' ? '' : (info?.unitLabel ?? '');
  return (
    <Link to={href} className="measure-item">
      <span className="measure-top">
        <span className="measure-name">{name}</span>
        <span className="measure-value">
          <span className="v2-row-value">{formatValue(m.key, m.value, m.label)}</span>
          {unit && <span className="v2-row-detail"> {unit}</span>}
        </span>
      </span>
      {m.band && <BandScale min={min} max={max} low={m.band[0]} high={m.band[1]} value={m.value} state={m.state} label={name} />}
      <Status tone={toneOf(m.state)} label={stateLabel(m.state, m.direction)} />
      {m.confidence !== 'high' && <span className="small">confidence {m.confidence}</span>}
    </Link>
  );
}

function groupSummary(list: MetricResultT[]): { tone: Tone; label: string } {
  const out = list.filter((m) => m.state === 'outside').length;
  const close = list.filter((m) => m.state === 'close').length;
  const within = list.filter((m) => m.state === 'within').length;
  if (out) return { tone: 'outside', label: `${out} to work on` };
  if (close) return { tone: 'close', label: `${close} close` };
  if (within) return { tone: 'within', label: `${within} in range` };
  return { tone: 'neutral', label: `${list.length} for context` };
}

export function RunMeasures() {
  const { d, insight, insightLoading, insightError, loadInsight, aiUsage, aiLimit } = useRun();
  const metrics = useMemo(() => sortMetrics(d), [d]);
  const counts = { work: metrics.filter((m) => inFilter(m, 'work')).length, within: metrics.filter((m) => inFilter(m, 'within')).length, info: metrics.filter((m) => inFilter(m, 'info')).length };
  const [filter, setFilter] = useState<Filter>(counts.work ? 'work' : 'within');
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const [lrOpen, setLrOpen] = useState(false);
  const [lrAll, setLrAll] = useState(false);
  const toggle = (k: string) => setOpened((s) => new Set(s.has(k) ? [...s].filter((x) => x !== k) : [...s, k]));

  const groups = [...AREA_ORDER, 'other' as const]
    .map((area) => {
      const all = metrics.filter((m) => (METRIC_AREA[m.key] ?? 'other') === area);
      return { area, label: area === 'other' ? 'Other' : AREA_LABEL[area], all, shown: all.filter((m) => inFilter(m, filter)) };
    })
    .filter((g) => g.shown.length > 0);

  const sides = d.metrics.filter((m) => m.left !== undefined && m.right !== undefined && m.symmetryPct !== undefined && m.key !== 'cadence');
  const uneven = sides.filter((m) => sidesUneven(m.key, m.left!, m.right!, m.symmetryPct!));

  return (
    <div className="stack run-measures">
      <ChipGroup label="Show measures">
        <Chip label="Needs work" count={counts.work} active={filter === 'work'} onClick={() => setFilter('work')} />
        <Chip label="In range" count={counts.within} active={filter === 'within'} onClick={() => setFilter('within')} />
        <Chip label="For context" count={counts.info} active={filter === 'info'} onClick={() => setFilter('info')} />
      </ChipGroup>

      {groups.length === 0 && <p className="small">Nothing in this group for this {d.event === 'running' ? 'run' : 'jump'}.</p>}
      {groups.map((g) => {
        const needsWork = g.all.some((m) => m.state === 'close' || m.state === 'outside');
        const open = (filter === 'work' && needsWork) || opened.has(g.area);
        const sum = groupSummary(filter === 'work' ? g.all : g.shown);
        return open ? (
          <section key={g.area} className="card measure-group" aria-label={g.label}>
            <div className="row-between">
              <h2 className="heading">{g.label}</h2>
              <Status tone={sum.tone} label={sum.label} />
            </div>
            {g.shown.map((m) => (
              <MeasureItem key={m.key} m={m} href={`/analyses/${d.id}/metric/${m.key}`} />
            ))}
            {opened.has(g.area) && (
              <button type="button" className="link-btn small" onClick={() => toggle(g.area)}>
                Close {g.label.toLowerCase()}
              </button>
            )}
          </section>
        ) : (
          <ListRow key={g.area} title={g.label} status={sum} onClick={() => toggle(g.area)} expanded={false} />
        );
      })}

      {sides.length > 0 && (
        <section className={lrOpen ? 'card' : ''}>
          <ListRow
            title="Left and right"
            status={uneven.length ? { tone: 'close', label: `${uneven.length} uneven` } : { tone: 'within', label: 'Balanced' }}
            onClick={() => setLrOpen((v) => !v)}
            expanded={lrOpen}
          />
          {lrOpen && (
            <div className="stack-2" style={{ paddingTop: 'var(--space-4)' }}>
              {lrAll || !uneven.length ? (
                <SymmetryCard metrics={d.metrics} />
              ) : (
                <>
                  {uneven.map((m) => (
                    <div key={m.key} className="row-between since-row">
                      <span>{METRIC_INFO[m.key]?.short ?? metricName(m.key)}</span>
                      <span className="mono">
                        L {formatValue(m.key, m.left!)} · R {formatValue(m.key, m.right!)} · {m.symmetryPct}%
                      </span>
                    </div>
                  ))}
                  <button type="button" className="link-btn small" onClick={() => setLrAll(true)}>
                    Show all
                  </button>
                </>
              )}
            </div>
          )}
        </section>
      )}

      <p className="small">Tap a measure for what it means, its trend and how it was measured. Confidence is shown only when it is medium or low.</p>

      <details className="more-detail">
        <summary>
          <span className="heading">More from the coach notes</span>
          <span className="small">The full notes, strengths and caveats</span>
        </summary>
        <div className="stack">
          <FocusCard
            insight={insight}
            loading={insightLoading}
            error={insightError}
            onRetry={() => loadInsight()}
            drillsCount={0}
            onTryAi={() => loadInsight(true)}
            usage={aiUsage}
            limit={aiLimit}
          />
        </div>
      </details>
      {d.event !== 'running' && (
        <p className="small">
          {d.fps} fps · {d.strideCount} ground contacts · engine {d.engineVersion}
        </p>
      )}
      {(d.score || d.curves.length > 0) && (
        <details className="more-detail">
          <summary>
            <span className="heading">More detail</span>
            <span className="small">{[d.score ? 'Form score by area' : '', d.curves.length ? 'joint angles through the stride' : ''].filter(Boolean).join(', ')}</span>
          </summary>
          <div className="stack">
            {d.score && <FormScoreCard score={d.score} />}
            {d.curves.length > 0 && <CycleCurvesCard curves={d.curves} />}
            <p className="small">
              {d.fps} fps · {d.strideCount} {d.event === 'running' ? 'strides' : 'ground contacts'} · engine {d.engineVersion}
              {d.promptVersion ? ` · notes prompt ${d.promptVersion}` : ''}
            </p>
          </div>
        </details>
      )}
    </div>
  );
}
