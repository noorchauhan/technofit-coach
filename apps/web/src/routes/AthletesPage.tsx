import { Link } from 'react-router-dom';
import type { Athlete } from '@stridewise/shared';
import { api } from '../api/client';
import { MobileBar } from '../components/Layout';
import { EmptyState, ErrorState, Loading } from '../components/ui';
import { fmtDate, fmtPace, useAsync, useDocumentTitle, firstName } from '../lib/useAsync';

const DAY = 86400000;

function subtitle(a: Athlete) {
  return [a.goals?.split(/[.\n]/)[0]?.slice(0, 40), fmtPace(a.typicalPaceSPerKm)].filter(Boolean).join(' · ') || `${a.heightCm} cm`;
}

function RetestCard({ athletes }: { athletes: Athlete[] }) {
  const now = Date.now();
  const due = athletes.filter((a) => a.nextRetestAt && a.nextRetestAt <= now).sort((a, b) => (a.nextRetestAt ?? 0) - (b.nextRetestAt ?? 0));
  if (!due.length) return null;
  const a = due[0];
  const weeks = a.lastAnalysisAt ? Math.max(1, Math.round((now - a.lastAnalysisAt) / (7 * DAY))) : null;
  return (
    <div className="card card-gap">
      <span className="label">Due a retest</span>
      <p>
        <strong>{a.name}</strong> was last filmed {weeks ? `${weeks} week${weeks > 1 ? 's' : ''} ago` : 'a while ago'}. Retest to see whether the drills are
        working.
      </p>
      {due.length > 1 && <p className="small">{due.length - 1} more athletes are due.</p>}
      <Link to={`/analyse?athlete=${a.id}`} className="btn btn-primary" style={{ alignSelf: 'flex-start' }}>
        Start {firstName(a.name)}’s retest
      </Link>
    </div>
  );
}

export function AthletesPage() {
  useDocumentTitle('Athletes');
  const { data, error, loading, reload } = useAsync(() => api.athletes(), []);
  const athletes = data ?? [];
  const monthAgo = Date.now() - 30 * DAY;
  const recent = athletes.filter((a) => (a.lastAnalysisAt ?? 0) >= monthAgo);

  return (
    <>
      <MobileBar />
      <main className="page" id="main">
        <header className="page-head">
          <h1 className="page-title">Your athletes</h1>
          <div className="row">
            <Link to="/athletes/new" className="btn">
              Add athlete
            </Link>
            <Link to="/analyse" className="btn btn-primary">
              New analysis
            </Link>
          </div>
        </header>
        {loading && !data && <Loading label="Loading athletes" />}
        {error && <ErrorState message={error} onRetry={reload} />}
        {data && athletes.length === 0 && (
          <EmptyState
            title="No athletes yet"
            action={
              <Link to="/athletes/new" className="btn btn-primary">
                Add your first athlete
              </Link>
            }
          >
            <ol className="first-run" aria-label="Getting started">
              <li>
                <strong>Add an athlete</strong>
                <span>Their height and their consent.</span>
              </li>
              <li>
                <strong>Film 8 to 15 seconds</strong>
                <span>From the side, phone still at hip height, 3 to 4 m away.</span>
              </li>
              <li>
                <strong>Read the report</strong>
                <span>Start with “In plain words” and the one focus.</span>
              </li>
            </ol>
            <Link to="/help" className="small">
              Filming tips and help
            </Link>
          </EmptyState>
        )}
        {athletes.length > 0 && (
          <div className="split">
            <section aria-label="Athlete list">
              {/* desktop: table */}
              <div className="card athletes-table">
                <div className="table-wrap">
                  <table className="table">
                    <thead>
                      <tr>
                        <th scope="col">Athlete</th>
                        <th scope="col">Last analysis</th>
                        <th scope="col">Analyses</th>
                        <th scope="col">
                          <span className="visually-hidden">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {athletes.map((a) => (
                        <tr key={a.id}>
                          <td>
                            <Link to={`/athletes/${a.id}`}>{a.name}</Link>
                            <br />
                            <span className="small">{subtitle(a)}</span>
                          </td>
                          <td className={a.lastAnalysisAt ? 'mono' : 'small'}>{a.lastAnalysisAt ? fmtDate(a.lastAnalysisAt) : 'Not analysed yet'}</td>
                          <td className="mono">{a.analysisCount}</td>
                          <td>
                            <Link to={`/analyse?athlete=${a.id}`}>{a.analysisCount ? 'Retest' : 'Film a first run'}</Link>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
              {/* phone: cards */}
              <ul className="athlete-cards stack" role="list">
                {athletes.map((a) => (
                  <li key={a.id}>
                    <Link to={`/athletes/${a.id}`} className="card">
                      <span className="heading">{a.name}</span>
                      <span className="small">{subtitle(a)}</span>
                      <span className={a.lastAnalysisAt ? 'mono' : 'small'}>
                        {a.lastAnalysisAt ? `Last analysis ${fmtDate(a.lastAnalysisAt)} · ${a.analysisCount} total` : 'Not analysed yet'}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
            <aside className="stack">
              <RetestCard athletes={athletes} />
              <div className="card card-gap">
                <span className="label">This month</span>
                <div className="row" style={{ gap: 'var(--space-10)' }}>
                  <div>
                    <div className="num">{recent.length}</div>
                    <span className="small">athletes filmed</span>
                  </div>
                  <div>
                    <div className="num">{athletes.length}</div>
                    <span className="small">athletes</span>
                  </div>
                </div>
              </div>
            </aside>
          </div>
        )}
      </main>
    </>
  );
}
