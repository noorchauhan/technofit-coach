import { useEffect, useState } from 'react';
import { METRIC_INFO, formatValue, metricName, type AnalysisDetail, type InsightRecord, type KeypointsFileT, type Drill, type PlanStatus } from '@stridewise/shared';
import { api, errorMessage } from '../api/client';
import { MetricCard, SymmetryCard } from './metrics';
import { CycleCurvesCard, FormScoreCard } from './insights';
import { SkeletonStage } from './SkeletonStage';
import { Loading, QualityBadge } from './ui';
import { fmtDateTime } from '../lib/useAsync';

type Detailish = Omit<AnalysisDetail, 'athlete' | 'athleteId'> & { athleteId?: string };

const ORDER: Record<string, number> = {};
[
  'overstride_shank_angle', 'vertical_oscillation', 'cadence', 'ground_contact_time', 'knee_flexion_contact', 'knee_flexion_stance_peak',
  'trunk_lean', 'hip_extension_toeoff', 'foot_strike_pattern', 'foot_strike_angle', 'duty_factor', 'flight_time', 'overstride_distance',
  'running_style', 'swing_time', 'heel_kick', 'rear_knee_flexion_strike', 'head_angle', 'arm_carriage', 'speed', 'step_length', 'pelvic_drop', 'knee_alignment', 'step_width', 'lateral_trunk_lean',
].forEach((k, i) => (ORDER[k] = i));

export function sortMetrics(d: Pick<Detailish, 'metrics' | 'priorities'>) {
  return d.metrics.slice().sort((a, b) => {
    const pa = d.priorities.indexOf(a.key),
      pb = d.priorities.indexOf(b.key);
    if (pa !== pb) return (pa < 0 ? 99 : pa) - (pb < 0 ? 99 : pb);
    const sa = a.state === 'info' ? 1 : 0,
      sb = b.state === 'info' ? 1 : 0;
    if (sa !== sb) return sa - sb;
    return (ORDER[a.key] ?? 50) - (ORDER[b.key] ?? 50);
  });
}

export function ReportHeader({ d, title, crumb, actions }: { d: Detailish; title: string; crumb?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <header className="page-head">
      <div className="stack-2">
        {crumb && <span className="small">{crumb}</span>}
        <h1 className="page-title">{title}</h1>
        <span className="unit">
          {fmtDateTime(d.createdAt)} · {d.surface === 'treadmill' ? 'Treadmill' : 'Overground'}
          {d.speedKmh ? ` · ${d.speedKmh} km/h` : ''}
        </span>
      </div>
      <QualityBadge overall={d.qualityOverall} />
      {actions}
    </header>
  );
}

/** "1 Dec": the day the coach's AI notes tries come back */
export const resetDay = (u?: PlanStatus | null) =>
  u ? new Date(u.resetsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }) : 'the 1st';

export function FocusCard({
  insight,
  loading,
  error,
  onRetry,
  drillsCount,
  athleteFirst,
  onTryAi,
  usage,
  limit,
}: {
  insight: InsightRecord | null;
  loading: boolean;
  error?: string | null;
  onRetry?: () => void;
  /** the coach's AI notes tries this month (plans); absent on shared pages */
  usage?: PlanStatus | null;
  limit?: 'plan' | 'site' | null;
  drillsCount: number;
  athleteFirst?: string;
  /** rule-based or older-prompt notes only: one manual rewrite (current AI notes are never rewritten) */
  onTryAi?: () => void;
}) {
  const o = insight?.output;
  const outOfTries = !!usage && usage.left === 0 && insight?.source !== 'llm';
  // a quiet line in the last fifth of the month's tries
  const lowOnTries = !!usage && usage.left !== null && usage.left > 0 && !!usage.allowance && usage.left <= Math.max(1, Math.floor(usage.allowance / 5));
  return (
    <section className="card card-gap" aria-labelledby="focus-h" aria-busy={loading}>
      <span className="label" id="focus-h">
        Focus for the next {o?.retest_in_weeks ?? 4} weeks
      </span>
      {loading && !o && <Loading label="Writing the coaching notes" />}
      {error && !o && (
        <div className="stack-2">
          <span className="error-text">{error}</span>
          {onRetry && (
            <div>
              <button type="button" className="btn" onClick={onRetry}>
                Try again
              </button>
            </div>
          )}
        </div>
      )}
      {o && (
        <>
          <h2 className="heading">{o.headline}</h2>
          {o.simple_explanation && (
            <div className="plain-box" role="group" aria-labelledby="plain-h">
              <span className="label" id="plain-h">
                In plain words
              </span>
              <p>{o.simple_explanation}</p>
              {o.goal_link && (
                <p className="plain-goal">
                  <strong>Your goal.</strong> {o.goal_link}
                </p>
              )}
            </div>
          )}
          {o.visual_notes.length > 0 && (
            <div className="stack-2" role="group" aria-labelledby="seen-h">
              <span className="label" id="seen-h">
                AI observations from the key-moment photos
              </span>
              <ul style={{ margin: 0, paddingLeft: 'var(--space-6)' }}>
                {o.visual_notes.map((v) => (
                  <li key={v}>{v}</li>
                ))}
              </ul>
            </div>
          )}
          <span className="label">For the coach</span>
          <ol className="focus-list">
            {o.focus_areas.map((f) => (
              <li key={f.metric}>
                <strong>{metricName(f.metric)}.</strong> {f.finding} {f.why_it_matters}{' '}
                <span>
                  Cue: “{f.cue.replace(/^["“]|["”]$/g, '')}”
                </span>
                {f.certainty !== 'high' && <span className="small"> ({f.certainty} certainty)</span>}
              </li>
            ))}
          </ol>
          {o.progress_note && (
            <p>
              <strong>Since last time:</strong> {o.progress_note}
            </p>
          )}
          {o.strengths.length > 0 && (
            <div className="stack-2">
              <span className="label">Going well</span>
              <ul style={{ margin: 0, paddingLeft: 'var(--space-6)' }}>
                {o.strengths.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            </div>
          )}
          {o.caveats.map((c) => (
            <p key={c} className="small">
              {c}
            </p>
          ))}
          <p className="small">
            {insight?.source === 'llm'
              ? 'Written by AI from the measurements below.'
              : limit === 'site'
                ? `AI notes are paused for everyone until ${resetDay(usage)}. These notes come from the reference ranges.`
                : outOfTries && usage?.allowance === 0
                  ? 'Written from the reference ranges. AI notes are not included in your plan.'
                  : outOfTries
                  ? `Written from the reference ranges. You’ve used this month’s ${usage?.allowance} AI notes; they come back on ${resetDay(usage)}.`
                  : 'Written from the reference ranges for the measurements below.'}{' '}
            Not medical advice{athleteFirst ? '' : ''}.
          </p>
          {lowOnTries && <p className="small">{usage?.left} AI notes left this month.</p>}
          {onTryAi && (insight?.source === 'rules' || !o.simple_explanation) && !outOfTries && limit !== 'site' && (
            <div className="row no-print">
              <button type="button" className="btn btn-quiet" onClick={onTryAi} disabled={loading}>
                {loading ? 'Writing…' : insight?.source === 'rules' ? 'Write these notes with AI' : 'Add a plain-language summary'}
              </button>
              <span className="small">
                {insight?.source === 'rules'
                  ? 'Notes are written once and kept. This asks the AI once.'
                  : 'These notes were written before plain-language summaries. This rewrites them once.'}
                {usage && usage.left !== null ? ` It uses 1 of your ${usage.left} AI notes left this month.` : ''}
              </span>
            </div>
          )}
          {error && o && <span className="error-text">{error}</span>}
          {drillsCount > 0 && (
            <a className="btn btn-primary no-print" href="#drills" style={{ alignSelf: 'flex-start' }}>
              See the {drillsCount} drill{drillsCount > 1 ? 's' : ''}
            </a>
          )}
        </>
      )}
    </section>
  );
}

export function DrillsSection({ drills }: { drills: Drill[] }) {
  if (!drills.length) return null;
  return (
    <section className="stack" id="drills" aria-labelledby="drills-h" tabIndex={-1}>
      <h2 id="drills-h" className="title">
        Drills
      </h2>
      <div className="grid-cards">
        {drills.map((d) => (
          <div key={d.id} className="card">
            <span className="heading">{d.title}</span>
            <p>{d.description}</p>
            <span className="small">For: {d.targets.map((t) => METRIC_INFO[t]?.short ?? metricName(t)).join(', ')}</span>
            {d.videoUrl && (
              <a href={d.videoUrl} target="_blank" rel="noreferrer noopener" className="small">
                Watch a demonstration
              </a>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/** Drills recommended by the insight, else those targeting the priorities. */
export function chooseDrills(d: Detailish, insight: InsightRecord | null): Drill[] {
  const byId = new Map(d.drills.map((x) => [x.id, x]));
  const ids = insight?.output.focus_areas.flatMap((f) => f.drill_ids) ?? [];
  const picked = [...new Set(ids)].map((id) => byId.get(id)).filter((x): x is Drill => !!x);
  if (picked.length) return picked.slice(0, 4);
  return d.drills.filter((x) => x.targets.some((t) => d.priorities.includes(t))).slice(0, 3);
}

export function useKeypoints(url: string | null) {
  const [kp, setKp] = useState<KeypointsFileT | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!url) return;
    let alive = true;
    api
      .keypoints(url)
      .then((k) => alive && setKp(k))
      .catch((e) => alive && setErr(errorMessage(e)));
    return () => {
      alive = false;
    };
  }, [url]);
  return { kp, err };
}

export function ReportBody({
  d,
  keypointsUrl,
  videoUrl,
  insight,
  insightLoading,
  insightError,
  onRetryInsight,
  metricHref,
  athleteFirst,
  onTryAi,
}: {
  d: Detailish;
  keypointsUrl: string | null;
  videoUrl?: string | null;
  insight: InsightRecord | null;
  insightLoading: boolean;
  insightError?: string | null;
  onRetryInsight?: () => void;
  metricHref?: (key: string) => string;
  athleteFirst?: string;
  onTryAi?: () => void;
}) {
  const { kp, err } = useKeypoints(keypointsUrl);
  const drills = chooseDrills(d, insight);
  const metrics = sortMetrics(d);
  // scored measures (with a range) first; "for context" ones live under More detail
  const scored = metrics.filter((m) => m.state !== 'info');
  const context = metrics.filter((m) => m.state === 'info');
  const blockedFoot = d.quality.checks.find((c) => c.key === 'feet_visible' && c.status === 'fail');
  return (
    <>
      <section className="split" aria-label="Video and focus">
        <div className="stack-2">
          <SkeletonStage keypoints={kp} keyframes={d.keyframes} events={d.events} close={d.event !== 'running'} view={d.view} videoUrl={videoUrl} />
          {err && <span className="small">The skeleton could not be loaded: {err}</span>}
        </div>
        <FocusCard
          insight={insight}
          loading={insightLoading}
          error={insightError}
          onRetry={onRetryInsight}
          drillsCount={drills.length}
          athleteFirst={athleteFirst}
          onTryAi={onTryAi}
        />
      </section>
      {d.quality.checks.some((c) => c.status !== 'pass') && (
        <section className="card" aria-labelledby="q-h">
          <h2 id="q-h" className="label">
            Video checks to note
          </h2>
          <ul className="checks" role="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
            {d.quality.checks
              .filter((c) => c.status !== 'pass')
              .map((c) => (
                <li key={c.key} className="check">
                  <span className={`dot ${c.status === 'fail' ? 'dot-outside' : 'dot-close'}`} aria-hidden="true" />
                  <span>{c.message}</span>
                </li>
              ))}
          </ul>
        </section>
      )}
      <section className="stack" aria-labelledby="m-h">
        <h2 id="m-h" className="title">
          Measurements
        </h2>
        <p className="small">
          The boxed zone on each scale is the ideal range for this pace.
          {blockedFoot ? ' Foot measures are left out because the feet were not clear.' : ''}
        </p>
        <div className="grid-cards">
          {scored.map((m) => (
            <MetricCard key={m.key} m={m} href={metricHref?.(m.key)} />
          ))}
        </div>
      </section>
      <DrillsSection drills={drills} />
      {/* everything else, one tap away: keeps the report short on a phone */}
      <details className="more-detail">
        <summary>
          <span className="heading">More detail</span>
          <span className="small">
            {[d.score ? 'form score' : '', d.curves.length ? 'joint angles' : '', context.length ? `${context.length} more measures` : '', 'left and right']
              .filter(Boolean)
              .join(', ')}
          </span>
        </summary>
        <div className="stack">
          {(d.score || d.curves.length > 0) && (
            <section className="split split-even" aria-label="Form score and joint curves">
              {d.score && <FormScoreCard score={d.score} />}
              {d.curves.length > 0 && <CycleCurvesCard curves={d.curves} />}
            </section>
          )}
          {context.length > 0 && (
            <section className="stack" aria-labelledby="ctx-h">
              <h3 id="ctx-h" className="heading">
                For context
              </h3>
              <p className="small">Shown for context, not scored against a range.</p>
              <div className="grid-cards">
                {context.map((m) => (
                  <MetricCard key={m.key} m={m} href={metricHref?.(m.key)} />
                ))}
              </div>
            </section>
          )}
          <SymmetryCard metrics={d.metrics} />
          <p className="small">
            {d.fps} fps · {d.strideCount} strides · engine {d.engineVersion}
            {d.eventMethod === 'stridewise' ? ' (foot-height events)' : ''}
            {d.promptVersion ? ` · notes prompt ${d.promptVersion}` : ''}
          </p>
        </div>
      </details>
      <p className="small">A coaching aid from one camera, not a medical assessment.</p>
    </>
  );
}

export function valueText(key: string, value: number, label?: string) {
  return `${formatValue(key, value, label)} ${METRIC_INFO[key]?.unitLabel ?? ''}`.trim();
}
