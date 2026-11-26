import { Link, useParams } from 'react-router-dom';
import { METRIC_INFO, formatValue, metricName } from '@stridewise/shared';
import { api } from '../api/client';
import { MobileBar } from '../components/Layout';
import { EmptyState, ErrorState, Loading, StateMark } from '../components/ui';
import { TrendChart, trendFrom } from '../components/metrics';
import { dayHeading, fmtPace, fmtTime, useAsync, useDocumentTitle, firstName } from '../lib/useAsync';

const KEY_TRENDS = ['cadence', 'overstride_shank_angle', 'vertical_oscillation', 'ground_contact_time', 'trunk_lean'];

/** Newest first, grouped under "Today", "Yesterday" or the date. */
function groupByDay<T extends { createdAt: number }>(items: T[]): [string, T[]][] {
  const out = new Map<string, T[]>();
  for (const it of items.slice().sort((a, b) => b.createdAt - a.createdAt)) {
    const k = dayHeading(it.createdAt);
    out.set(k, [...(out.get(k) ?? []), it]);
  }
  return [...out.entries()];
}

export function AthletePage() {
  const { id = '' } = useParams();
  const athlete = useAsync(() => api.athlete(id), [id]);
  const history = useAsync(() => api.athleteAnalyses(id), [id]);
  const bands = useAsync(() => api.bands(), []);
  useDocumentTitle(athlete.data?.name ?? 'Athlete');
  const a = athlete.data;
  const list = history.data ?? [];
  const side = list.filter((h) => h.view === 'side');

  return (
    <>
      <MobileBar back="/athletes" title={a?.name ?? 'Athlete'} action={a ? <Link to={`/athletes/${a.id}/edit`} className="btn btn-quiet">Edit</Link> : null} />
      <main className="page" id="main">
        {athlete.loading && <Loading />}
        {athlete.error && <ErrorState message={athlete.error} onRetry={athlete.reload} />}
        {a && (
          <>
            <header className="page-head">
              <div className="stack-2">
                <span className="small">
                  <Link to="/athletes">Athletes</Link> / {a.name}
                </span>
                <h1 className="page-title">{a.name}</h1>
                <span className="unit">
                  {[`${a.heightCm} cm`, a.weightKg ? `${a.weightKg} kg` : '', fmtPace(a.typicalPaceSPerKm), a.goals ?? ''].filter(Boolean).join(' · ')}
                </span>
              </div>
              <div className="row">
                <Link to={`/athletes/${a.id}/edit`} className="btn no-mobile">
                  Edit
                </Link>
                <a href={`/api/athletes/${encodeURIComponent(a.id)}/export`} download className="btn btn-quiet no-mobile">
                  Download data
                </a>
                <Link to={`/analyse?athlete=${a.id}`} className="btn btn-primary">
                  New analysis
                </Link>
              </div>
            </header>
            {history.loading && <Loading label="Loading analyses" />}
            {history.error && <ErrorState message={history.error} onRetry={history.reload} />}
            {history.data && list.length === 0 && (
              <EmptyState
                title={`No analyses for ${firstName(a.name)} yet`}
                action={
                  <Link to={`/analyse?athlete=${a.id}`} className="btn btn-primary">
                    Film a first run
                  </Link>
                }
              >
                Film 8 to 15 seconds of steady running from the side.
              </EmptyState>
            )}
            {list.length > 0 && (
              <div className="split">
                <section className="stack" aria-labelledby="hist-h">
                  <h2 id="hist-h" className="title">
                    Analyses
                  </h2>
                  {/* newest first, grouped by day; one line per run: time, view, the one focus */}
                  {groupByDay(list).map(([day, runs]) => (
                    <section key={day} className="run-day" aria-label={day}>
                      <h3 className="label">{day}</h3>
                      <ul className="run-list" role="list">
                        {runs.map((h) => {
                          const top = h.priorities[0];
                          const tm = h.metrics.find((m) => m.key === top);
                          return (
                            <li key={h.id}>
                              <Link to={`/analyses/${h.id}`} className="run-row">
                                <span className="run-time mono">{fmtTime(h.createdAt)}</span>
                                <span className="run-main">
                                  <span className="run-view">{h.view === 'side' ? 'Side view' : 'Back view'}</span>
                                  {tm ? (
                                    <span className="run-focus">
                                      {metricName(top)} {formatValue(top, tm.value, tm.label)}
                                      {METRIC_INFO[top]?.unitLabel ? ` ${METRIC_INFO[top]?.unitLabel}` : ''} <StateMark state={tm.state} />
                                    </span>
                                  ) : (
                                    <span className="run-focus small">All scored measures within range</span>
                                  )}
                                </span>
                                <span className="run-go" aria-hidden="true">
                                  ›
                                </span>
                              </Link>
                            </li>
                          );
                        })}
                      </ul>
                    </section>
                  ))}
                </section>
                <aside className="stack" aria-label="Trends">
                  {side.length >= 2 ? (
                    KEY_TRENDS.map((k, i) => {
                      const pts = trendFrom(side, k);
                      if (pts.length < 2) return null;
                      const b = bands.data?.find((x) => x.metric_key === k && x.view === 'side');
                      return (
                        <div key={k} className="card">
                          <span className="label">{metricName(k)}</span>
                          <TrendChart metricKey={k} points={pts} band={b ? [b.low, b.high] : undefined} showKey={i === 0} />
                        </div>
                      );
                    })
                  ) : (
                    <div className="card">
                      <span className="label">Trends</span>
                      <p className="small">Trends appear after the second side-view analysis.</p>
                    </div>
                  )}
                </aside>
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
