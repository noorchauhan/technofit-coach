/**
 * Screen C: one athlete. What they are working on, their runs (newest first, with form score), and two actions.
 * Hidden here: frame rate, stride count, speed, engine version, per-run focus sentences.
 */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { METRIC_INFO, formatValue } from '@stridewise/shared';
import { api, errorMessage } from '../api/client';
import { MobileBar } from '../components/Layout';
import { EmptyState, ErrorState, Loading } from '../components/ui';
import { TrendChart, trendFrom } from '../components/metrics';
import { ListRow, SectionLabel, Status } from '../components/v2';
import { QUALITY_WORD, STATUS } from '../components/athleteStatus';
import { fmtDate, fmtDateTime, fmtPace, firstName, useAsync, useDocumentTitle } from '../lib/useAsync';

const KEY_TRENDS = ['cadence', 'overstride_shank_angle', 'vertical_oscillation', 'ground_contact_time', 'trunk_lean'];
const monthYear = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

export function AthletePage() {
  const { id = '' } = useParams();
  const athlete = useAsync(() => api.athlete(id), [id]);
  const history = useAsync(() => api.athleteAnalyses(id), [id]);
  const shares = useAsync(() => api.athleteShares(id), [id]);
  const bands = useAsync(() => api.bands(), []);
  useDocumentTitle(athlete.data?.name ?? 'Athlete');
  const [compare, setCompare] = useState(false);
  const [sharesOpen, setSharesOpen] = useState(false);
  const [shareErr, setShareErr] = useState<string | null>(null);
  const a = athlete.data;
  const runs = (history.data ?? []).slice().sort((x, y) => y.createdAt - x.createdAt);
  const side = runs.filter((r) => r.view === 'side');
  const back = runs.filter((r) => r.view === 'back');
  const canCompare = side.length >= 2 || back.length >= 2;
  const w = a?.workingOn;

  const revoke = async (analysisId: string, shareId: string) => {
    setShareErr(null);
    try {
      await api.revokeShare(analysisId, shareId);
      shares.reload();
    } catch (e) {
      setShareErr(errorMessage(e));
    }
  };

  return (
    <>
      <MobileBar
        back="/athletes"
        backLabel="Back to athletes"
        title="Athlete"
        action={
          a ? (
            <Link to={`/athletes/${a.id}/edit`} className="btn btn-quiet">
              Edit
            </Link>
          ) : null
        }
      />
      <main className="page athlete-page" id="main">
        {athlete.loading && <Loading />}
        {athlete.error && <ErrorState message={athlete.error} onRetry={athlete.reload} />}
        {a && (
          <>
            <header className="stack-2">
              <span className="small no-mobile">
                <Link to="/athletes">Athletes</Link> / {a.name}
              </span>
              <h1 className="athlete-name">{a.name}</h1>
              <span className="mono">
                {[`${a.heightCm} cm`, fmtPace(a.typicalPaceSPerKm), `${runs.length} run${runs.length === 1 ? '' : 's'}`].filter(Boolean).join(' · ')}
              </span>
            </header>

            {history.loading && <Loading label="Loading runs" />}
            {history.error && <ErrorState message={history.error} onRetry={history.reload} />}

            {history.data && runs.length === 0 && (
              <EmptyState
                title={`No runs for ${firstName(a.name)} yet`}
                action={
                  <Link to={`/analyse?athlete=${a.id}`} className="btn btn-primary">
                    Film a first run
                  </Link>
                }
              >
                Film 8 to 15 seconds of steady running from the side.
              </EmptyState>
            )}

            {runs.length > 0 && (
              <>
                {w && (
                  <section className="card working-on" aria-labelledby="wo-h">
                    <div className="row-between">
                      <span className="label" id="wo-h">
                        Working on
                      </span>
                      <Status tone={STATUS[w.status].tone} label={STATUS[w.status].label} />
                    </div>
                    <h2 className="heading">{w.title}</h2>
                    {w.cue && <p>“{w.cue}”</p>}
                    {w.from !== null && w.sinceDate !== null && (
                      <span className="mono">
                        {w.title} {formatValue(w.metricKey, w.from)} to {formatValue(w.metricKey, w.to)}
                        {METRIC_INFO[w.metricKey]?.unitLabel ? ` ${METRIC_INFO[w.metricKey]!.unitLabel}` : ''} since {monthYear(w.sinceDate)}
                      </span>
                    )}
                  </section>
                )}

                <section aria-labelledby="runs-h">
                  <SectionLabel right="form score / 100">
                    <span id="runs-h">Runs</span>
                  </SectionLabel>
                  <div>
                    {runs.map((r, i) => (
                      <ListRow
                        key={r.id}
                        to={`/analyses/${r.id}/summary`}
                        title={`${fmtDate(r.createdAt)}${i === 0 ? ' · latest' : ''}`}
                        detail={`${r.view === 'side' ? 'Side' : 'Back'} · ${r.surface} · ${QUALITY_WORD[r.qualityOverall]}`}
                        value={r.formScore ?? '—'}
                      />
                    ))}
                  </div>
                </section>

                <div className="two-buttons">
                  <Link to={`/analyse?athlete=${a.id}`} className="btn btn-primary">
                    New analysis
                  </Link>
                  <button type="button" className="btn" disabled={!canCompare} aria-expanded={compare} onClick={() => setCompare((v) => !v)}>
                    Compare runs
                  </button>
                </div>
                {!canCompare && <p className="small">Compare needs two runs of the same view.</p>}
                {compare && canCompare && (
                  <section className="stack" aria-label="Compare runs">
                    {(side.length >= 2 ? KEY_TRENDS : ['cadence']).map((k, i) => {
                      const pts = trendFrom(side.length >= 2 ? side : back, k);
                      if (pts.length < 2) return null;
                      const b = bands.data?.find((x) => x.metric_key === k && x.view === (side.length >= 2 ? 'side' : 'back'));
                      return (
                        <div key={k} className="card">
                          <span className="label">{METRIC_INFO[k]?.name ?? k}</span>
                          <TrendChart metricKey={k} points={pts} band={b ? [b.low, b.high] : undefined} showKey={i === 0} />
                        </div>
                      );
                    })}
                  </section>
                )}
              </>
            )}

            <section aria-label="Athlete details">
              <ListRow to={`/athletes/${a.id}/edit`} title="Profile, goals and consent" detail={a.goals ? a.goals.split(/[.\n]/)[0].slice(0, 60) : undefined} />
              <ListRow
                title="Shared links"
                aside={`${shares.data?.length ?? 0} active`}
                onClick={() => setSharesOpen((v) => !v)}
                expanded={sharesOpen}
              />
              {sharesOpen && (
                <div className="stack-2 shares-panel">
                  {shareErr && <p className="error-text">{shareErr}</p>}
                  {(shares.data ?? []).length === 0 ? (
                    <p className="small">No links are active. Share a run from its report.</p>
                  ) : (
                    <ul className="share-list" role="list">
                      {shares.data!.map((s) => (
                        <li key={s.id}>
                          <span className="small">
                            Run {fmtDate(s.runAt)} · expires {fmtDateTime(s.expiresAt)}
                          </span>
                          <button type="button" className="link-btn link-danger" onClick={() => revoke(s.analysisId, s.id)}>
                            Revoke
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </main>
    </>
  );
}
