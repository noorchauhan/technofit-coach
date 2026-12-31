/**
 * One run (UX rebuild screens D, E, Video, Drills): a shared run header with the tab bar, and the tab content
 * from nested routes /analyses/:id/{summary,measures,video,drills}. /analyses/:id redirects to summary
 * (an old "#drills" link lands on the Drills tab).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate, Outlet, useLocation, useNavigate, useParams } from 'react-router-dom';
import { EVENT_LABEL, type InsightRecord, type PlanStatus } from '@stridewise/shared';
import { api, errorMessage } from '../api/client';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { MobileBar } from '../components/Layout';
import { ErrorState, Loading } from '../components/ui';
import { useKeypoints } from '../components/report';
import { ShareDialog } from '../components/ShareDialog';
import { Status, TabBar, type Tone } from '../components/v2';
import { PdfButton } from '../pdf/PdfButton';
import { fmtDate, fmtDateTime, firstName, useAsync, useDocumentTitle } from '../lib/useAsync';
import type { RunCtx } from './run/context';
import { useWorkspace } from './Workspace';

const QUALITY: Record<'good' | 'fair' | 'poor', { tone: Tone; word: string }> = {
  good: { tone: 'within', word: 'Good video' },
  fair: { tone: 'close', word: 'Fair video' },
  poor: { tone: 'outside', word: 'Poor video' },
};

/** /analyses/:id → the Summary tab, or the Drills tab for old "#drills" links. */
export function RunIndex() {
  const { hash } = useLocation();
  return <Navigate to={hash === '#drills' ? 'drills' : 'summary'} replace />;
}

/** The "…" menu: Download PDF and Delete analysis. */
function RunMenu({ ctx, onDelete }: { ctx: RunCtx; onDelete: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && (setOpen(false), setConfirm(false));
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && (setOpen(false), setConfirm(false));
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  const { d, insight } = ctx;
  return (
    <div className="run-menu no-print" ref={ref}>
      <button type="button" className="run-menu-btn" aria-haspopup="true" aria-expanded={open} aria-label="More actions" onClick={() => setOpen((v) => !v)}>
        …
      </button>
      {open && (
        <div className="run-menu-pop" role="menu">
          <PdfButton d={d} firstName={firstName(d.athlete.name)} insight={insight} keypointsUrl={d.hasKeypoints ? `/api/analyses/${encodeURIComponent(d.id)}/keypoints` : null} apiBase={`/api/analyses/${encodeURIComponent(d.id)}`} />
          {!confirm ? (
            <button type="button" className="btn btn-danger" role="menuitem" onClick={() => setConfirm(true)}>
              Delete analysis…
            </button>
          ) : (
            <div className="stack-2">
              <span className="small">Delete this {d.event === 'running' ? 'run' : 'jump'}, its stills and keypoints? Share links stop working.</span>
              <div className="row">
                <button type="button" className="btn btn-danger" onClick={() => void onDelete()}>
                  Delete
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => setConfirm(false)}>
                  Keep it
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function ReportPage() {
  const { id = '' } = useParams();
  const location = useLocation();
  const nav = useNavigate();
  const detail = useAsync(() => api.analysis(id), [id]);
  const d = detail.data;
  const history = useAsync(() => (d ? api.athleteAnalyses(d.athleteId) : Promise.resolve([])), [d?.athleteId]);
  useDocumentTitle(d ? `${firstName(d.athlete.name)} · ${d.event === 'running' ? 'run' : EVENT_LABEL[d.event].toLowerCase()} ${fmtDate(d.createdAt)}` : 'Report');
  const [insight, setInsight] = useState<InsightRecord | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightError, setInsightError] = useState<string | null>(null);
  const [aiUsage, setAiUsage] = useState<PlanStatus | null>(null);
  const [aiLimit, setAiLimit] = useState<'plan' | 'site' | null>(null);
  // the coach's tries this month; each notes request below returns the fresh count
  useEffect(() => {
    let live = true;
    api
      .me()
      .then((m) => live && setAiUsage((u) => u ?? m.planStatus))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  const [shareOpen, setShareOpen] = useState(false);
  const requested = useRef<string | null>(null);
  // the desktop workspace shows this athlete's runs beside the report
  const { setRunAthlete } = useWorkspace();
  useEffect(() => {
    if (d?.athleteId) setRunAthlete(d.athleteId);
  }, [d?.athleteId, setRunAthlete]);
  const { kp, err: kpError } = useKeypoints(d?.hasKeypoints ? `/api/analyses/${encodeURIComponent(id)}/keypoints` : null);

  const loadInsight = useCallback(
    async (regenerate = false) => {
      setInsightLoading(true);
      setInsightError(null);
      try {
        const r = await api.insights(id, regenerate);
        setInsight(r);
        setAiUsage(r.usage);
        setAiLimit(r.limit);
      } catch (e) {
        setInsightError(errorMessage(e));
      } finally {
        setInsightLoading(false);
      }
    },
    [id],
  );

  useEffect(() => {
    if (!d) return;
    if (d.insight) setInsight(d.insight);
    else if (requested.current !== d.id) {
      requested.current = d.id;
      void loadInsight();
    }
  }, [d, loadInsight]);

  if (detail.loading && !d)
    return (
      <main className="page" id="main">
        <Loading label="Loading the run" />
      </main>
    );
  if (detail.error || !d)
    return (
      <main className="page" id="main">
        <ErrorState message={detail.error ?? 'Run not found.'} onRetry={detail.reload} />
        <Link to="/athletes" className="btn">
          Back to athletes
        </Link>
      </main>
    );

  const otherView = (history.data ?? []).find((h) => d.event === 'running' && h.event === 'running' && h.view !== d.view);
  const q = QUALITY[d.qualityOverall];
  const warnings = d.quality.checks.filter((c) => c.status !== 'pass').map((c) => c.message);
  const ctx: RunCtx = {
    d,
    insight,
    insightLoading,
    insightError,
    loadInsight: (r) => void loadInsight(r),
    aiUsage,
    aiLimit,
    kp,
    kpError,
    history: history.data ?? [],
    openShare: () => setShareOpen(true),
  };
  const base = `/analyses/${encodeURIComponent(d.id)}`;

  return (
    <>
      <MobileBar
        back={`/athletes/${d.athleteId}`}
        backLabel={`Back to ${firstName(d.athlete.name)}`}
        title={d.athlete.name}
        action={
          <button type="button" className="btn btn-quiet" onClick={() => setShareOpen(true)}>
            Share
          </button>
        }
      />
      <main className="page run-page" id="main">
        <header className="run-head">
          <span className="small no-mobile">
            <Link to="/athletes">Athletes</Link> / <Link to={`/athletes/${d.athleteId}`}>{d.athlete.name}</Link>
          </span>
          <div className="run-meta">
            <span className="mono">
              {fmtDateTime(d.createdAt)} · {d.event === 'running' ? `${d.view} view · ${d.surface}` : EVENT_LABEL[d.event].toLowerCase()}
              {d.speedKmh ? ` ${d.speedKmh} km/h` : ''}
            </span>
            {otherView && (
              <Link to={`/analyses/${otherView.id}/summary`} className="run-view-switch">
                {otherView.view === 'side' ? 'Side view' : 'Back view'} · {fmtDate(otherView.createdAt)}
              </Link>
            )}
          </div>
          <div className="run-title-row">
            <h1 className="page-title">{d.event === 'running' ? 'Run' : EVENT_LABEL[d.event]} report</h1>
            <div className="row no-print">
              <button type="button" className="btn no-mobile" onClick={() => setShareOpen(true)}>
                Share
              </button>
              <RunMenu
                ctx={ctx}
                onDelete={async () => {
                  await api.deleteAnalysis(d.id);
                  nav(`/athletes/${d.athleteId}`, { replace: true });
                }}
              />
            </div>
          </div>
          <Status tone={q.tone} label={d.event === 'running' ? `${q.word} · ${d.strideCount} strides` : `${q.word} · ${d.strideCount} contacts${d.jump?.reviewed ? ', checked' : ''}`} />
        </header>
        {d.qualityOverall !== 'good' && warnings.length > 0 && (
          <div className="run-strip" role="note">
            {warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        )}
        <TabBar
          ariaLabel="Run sections"
          items={[
            { label: 'Summary', to: `${base}/summary` },
            { label: 'Measures', to: `${base}/measures` },
            { label: 'Video', to: `${base}/video` },
            { label: 'Drills', to: `${base}/drills` },
          ]}
        />
        <div className="run-body">
          <ErrorBoundary inline resetKey={location.pathname}>
            <Outlet context={ctx} />
          </ErrorBoundary>
        </div>
      </main>
      <ShareDialog id={d.id} open={shareOpen} onClose={() => setShareOpen(false)} />
    </>
  );
}
