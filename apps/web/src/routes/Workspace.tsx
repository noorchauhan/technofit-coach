/**
 * Screen A: the desktop workspace (1024 px and wider). Three columns driven by the same URLs:
 *   /athletes            athletes | "Choose an athlete"
 *   /athletes/:id        athletes (selected) | runs | "Choose a run" or "No runs yet"
 *   /analyses/:id/*      athletes | runs (selected) | the run tabs
 * Below 1024 px it renders the single screens (B, C, D) unchanged. Columns 1 and 2 stay mounted while
 * you move between runs, so selecting updates them without a full reload.
 */
import { createContext, useContext, useEffect, useState } from 'react';
import { Link, Outlet, useMatch } from 'react-router-dom';
import { EVENT_LABEL, METRIC_INFO, formatValue } from '@stridewise/shared';
import { api } from '../api/client';
import { ErrorState, Loading } from '../components/ui';
import { ListRow, SectionLabel, Status } from '../components/v2';
import { QUALITY_WORD, STATUS, resultOf } from '../components/athleteStatus';
import { fmtDate, fmtPace, useAsync } from '../lib/useAsync';
import { SquadList } from './AthletesPage';

/** The run page tells the workspace whose run it is (the URL only carries the run id). */
export const WorkspaceCtx = createContext<{ setRunAthlete: (id: string | null) => void; wide: boolean }>({ setRunAthlete: () => {}, wide: false });
export const useWorkspace = () => useContext(WorkspaceCtx);

function useWideWorkspace() {
  const q = '(min-width: 1024px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return;
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

/** Column 2: one athlete's name, focus and runs. */
function RunsColumn({ athleteId, runId }: { athleteId: string; runId?: string }) {
  const athlete = useAsync(() => api.athlete(athleteId), [athleteId]);
  const runs = useAsync(() => api.athleteAnalyses(athleteId), [athleteId]);
  const a = athlete.data;
  const list = (runs.data ?? []).slice().sort((x, y) => y.createdAt - x.createdAt);
  const w = a?.workingOn;
  if (athlete.loading && !a) return <Loading />;
  if (athlete.error) return <ErrorState message={athlete.error} onRetry={athlete.reload} />;
  if (!a) return null;
  return (
    <div className="stack ws-runs">
      <div className="stack-2">
        {/* the page heading when no run is open; the run report has its own h1 */}
        {runId ? (
          <h2 className="ws-athlete-name">
            <Link to={`/athletes/${a.id}`}>{a.name}</Link>
          </h2>
        ) : (
          <h1 className="ws-athlete-name">{a.name}</h1>
        )}
        <span className="mono">{[`${a.heightCm} cm`, fmtPace(a.typicalPaceSPerKm)].filter(Boolean).join(' · ')}</span>
      </div>
      {w && (
        <section className="card working-on" aria-label="Working on">
          <span className="label">Working on</span>
          <strong>{w.title}</strong>
          {w.from !== null && (
            <span className="mono">
              {formatValue(w.metricKey, w.from)} to {formatValue(w.metricKey, w.to)}
              {METRIC_INFO[w.metricKey]?.unitLabel ? ` ${METRIC_INFO[w.metricKey]!.unitLabel}` : ''}
            </span>
          )}
          <Status tone={STATUS[w.status].tone} label={STATUS[w.status].label} />
        </section>
      )}
      <section aria-label="Runs">
        <SectionLabel right={list.some((r) => r.event !== 'running') ? 'score or distance' : 'score'}>{list.some((r) => r.event !== 'running') ? 'Videos' : 'Runs'} · {list.length}</SectionLabel>
        <div>
          {list.map((r, i) => (
            <ListRow
              key={r.id}
              to={`/analyses/${r.id}/summary`}
              title={`${fmtDate(r.createdAt)}${i === 0 ? ' · latest' : ''}`}
              detail={`${r.event === 'running' ? `${r.view === 'side' ? 'Side' : 'Back'} · ${r.surface}` : EVENT_LABEL[r.event]} · ${QUALITY_WORD[r.qualityOverall]}`}
              value={resultOf(r)}
              selected={r.id === runId}
            />
          ))}
        </div>
      </section>
      <ListRow to={`/athletes/${a.id}/edit`} title="Profile, goals and consent" />
      <Link to={`/analyse?athlete=${a.id}`} className="btn btn-primary">
        New analysis
      </Link>
    </div>
  );
}

export function Workspace() {
  const wide = useWideWorkspace();
  const onAthlete = useMatch('/athletes/:id');
  const onRun = useMatch('/analyses/:id/*');
  const [runAthlete, setRunAthlete] = useState<string | null>(null);
  const squad = useAsync(() => (wide ? api.athletes() : Promise.resolve([])), [wide]);
  const athleteId = onAthlete?.params.id && onAthlete.params.id !== 'new' ? onAthlete.params.id : onRun ? runAthlete : null;
  const runId = onRun?.params.id;
  const runsCount = (squad.data ?? []).find((a) => a.id === athleteId)?.analysisCount ?? 0;

  if (!wide)
    return (
      <WorkspaceCtx.Provider value={{ setRunAthlete, wide }}>
        <Outlet />
      </WorkspaceCtx.Provider>
    );

  return (
    <WorkspaceCtx.Provider value={{ setRunAthlete, wide }}>
      {/* the run report and the first-run guide bring their own <main>; the empty states need one */}
      <Shell main={!onRun && !(squad.data && squad.data.length === 0)}>
        <aside className="ws-col ws-col1" aria-label="Athletes">
          <SectionLabel>Athletes · {squad.data?.length ?? 0}</SectionLabel>
          {squad.data && <span className="mono">{squad.data.length} in your squad</span>}
          {squad.loading && !squad.data && <Loading />}
          {squad.data && squad.data.length > 0 && <SquadList athletes={squad.data} selectedId={athleteId ?? ''} />}
          <Link to="/athletes/new" className="btn">
            Add athlete
          </Link>
        </aside>
        {athleteId ? (
          <>
            <aside className="ws-col ws-col2" aria-label="Runs">
              <RunsColumn athleteId={athleteId} runId={runId} />
            </aside>
            <div className="ws-col ws-col3">
              {onRun ? (
                <Outlet />
              ) : runsCount === 0 ? (
                <div className="ws-empty">
                  <h2 className="title">No runs yet</h2>
                  <Link to={`/analyse?athlete=${athleteId}`} className="btn btn-primary">
                    Film a first run
                  </Link>
                </div>
              ) : (
                <div className="ws-empty">
                  <h2 className="title">Choose a run</h2>
                  <p className="small">Pick a run from the list to open its report.</p>
                </div>
              )}
            </div>
          </>
        ) : onRun ? (
          // the run page is loading and will report its athlete
          <div className="ws-col ws-col23">
            <Outlet />
          </div>
        ) : squad.data && squad.data.length === 0 ? (
          // a new coach: the coach home's first-run guide
          <div className="ws-col ws-col23">
            <Outlet />
          </div>
        ) : (
          <div className="ws-col ws-col23 ws-empty">
            <h1 className="title">Choose an athlete</h1>
            <p className="small">Pick someone from the list to see what they are working on and their runs.</p>
          </div>
        )}
      </Shell>
    </WorkspaceCtx.Provider>
  );
}

function Shell({ main, children }: { main: boolean; children: React.ReactNode }) {
  return main ? (
    <main className="workspace" id="main">
      {children}
    </main>
  ) : (
    <div className="workspace">{children}</div>
  );
}
