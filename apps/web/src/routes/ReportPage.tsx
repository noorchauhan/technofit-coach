import { useCallback, useEffect, useRef, useState } from 'react';
import { PdfButton } from '../pdf/PdfButton';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { InsightRecord } from '@stridewise/shared';
import { api, errorMessage } from '../api/client';
import { MobileBar } from '../components/Layout';
import { ErrorState, Loading } from '../components/ui';
import { ReportBody, ReportHeader } from '../components/report';
import { fmtDate, useAsync, useDocumentTitle, firstName, fmtDateTime } from '../lib/useAsync';

function ShareDialog({ id, open, onClose }: { id: string; open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [days, setDays] = useState<1 | 7 | 14 | 30>(14);
  const [link, setLink] = useState<{ url: string; expiresAt: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [active, setActive] = useState<{ id: string; createdAt: number; expiresAt: number }[]>([]);
  const loadActive = () =>
    api
      .shares(id)
      .then(setActive)
      .catch(() => setActive([]));
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      void loadActive();
    }
    if (!open && d.open) d.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const revoke = async (shareId: string) => {
    try {
      await api.revokeShare(id, shareId);
      await loadActive();
    } catch (e) {
      setErr(errorMessage(e));
    }
  };
  const create = async () => {
    setBusy(true);
    setErr(null);
    try {
      const r = await api.share(id, days);
      setLink({ url: new URL(r.url, window.location.origin).href, expiresAt: r.expiresAt });
      void loadActive();
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const copy = async () => {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link.url);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <dialog ref={ref} className="dialog" aria-labelledby="share-h" onClose={onClose}>
      <div className="stack">
        <h2 id="share-h" className="heading">
          Share this report
        </h2>
        <p className="small">Anyone with the link can view the report until it expires. It shows the athlete’s first name only and never your notes.</p>
        {active.length > 0 && (
          <div className="stack-2">
            <span className="label">Links that work now</span>
            <ul className="share-list" role="list">
              {active.map((s) => (
                <li key={s.id}>
                  <span className="small">
                    Made {fmtDateTime(s.createdAt)} · expires {fmtDateTime(s.expiresAt)}
                  </span>
                  <button type="button" className="link-btn link-danger" onClick={() => revoke(s.id)}>
                    Revoke
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        {!link ? (
          <>
            <div className="seg-group" role="radiogroup" aria-label="Link expires after">
              {([1, 7, 14, 30] as const).map((d) => (
                <button key={d} type="button" role="radio" aria-checked={days === d} className="seg" onClick={() => setDays(d)}>
                  {d === 1 ? '1 day' : `${d} days`}
                </button>
              ))}
            </div>
            {err && <p className="error-text">{err}</p>}
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={create} disabled={busy}>
                {busy ? 'Creating…' : 'Create link'}
              </button>
              <button type="button" className="btn btn-quiet" onClick={onClose}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="secret" aria-label="Share link">
              {link.url}
            </div>
            <span className="small">Expires {fmtDateTime(link.expiresAt)}.</span>
            <div className="row" aria-live="polite">
              <button type="button" className="btn btn-primary" onClick={copy}>
                {copied ? 'Copied' : 'Copy link'}
              </button>
              <button type="button" className="btn btn-quiet" onClick={onClose}>
                Done
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}

export function ReportPage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const detail = useAsync(() => api.analysis(id), [id]);
  const d = detail.data;
  const history = useAsync(() => (d ? api.athleteAnalyses(d.athleteId) : Promise.resolve([])), [d?.athleteId]);
  useDocumentTitle(d ? `${d.athlete.name} · ${d.view}-view analysis` : 'Report');
  const [insight, setInsight] = useState<InsightRecord | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightError, setInsightError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const requested = useRef<string | null>(null);

  const loadInsight = useCallback(async (regenerate = false) => {
    setInsightLoading(true);
    setInsightError(null);
    try {
      setInsight(await api.insights(id, regenerate));
    } catch (e) {
      setInsightError(errorMessage(e));
    } finally {
      setInsightLoading(false);
    }
  }, [id]);

  useEffect(() => {
    if (!d) return;
    if (d.insight) setInsight(d.insight);
    else if (requested.current !== d.id) {
      requested.current = d.id;
      loadInsight();
    }
  }, [d, loadInsight]);

  if (detail.loading && !d) return <main className="page" id="main"><Loading label="Loading the report" /></main>;
  if (detail.error || !d)
    return (
      <main className="page" id="main">
        <ErrorState message={detail.error ?? 'Report not found.'} onRetry={detail.reload} />
        <Link to="/athletes">Back to athletes</Link>
      </main>
    );

  const otherView = (history.data ?? []).find((h) => h.view !== d.view);
  const remove = async () => {
    await api.deleteAnalysis(d.id);
    nav(`/athletes/${d.athleteId}`, { replace: true });
  };

  return (
    <>
      <MobileBar
        back={`/athletes/${d.athleteId}`}
        title={d.athlete.name}
        action={
          <button type="button" className="btn btn-quiet" onClick={() => setShareOpen(true)}>
            Share
          </button>
        }
      />
      <main className="page" id="main">
        <ReportHeader
          d={d}
          title={`${d.view === 'side' ? 'Side' : 'Back'}-view analysis`}
          crumb={
            <>
              <Link to="/athletes">Athletes</Link> / <Link to={`/athletes/${d.athleteId}`}>{d.athlete.name}</Link>
            </>
          }
          actions={
            <div className="row no-print">
              <button type="button" className="btn no-mobile" onClick={() => setShareOpen(true)}>
                Share report
              </button>
              <PdfButton d={d} firstName={firstName(d.athlete.name)} insight={insight} keypointsUrl={d.hasKeypoints ? `/api/analyses/${encodeURIComponent(d.id)}/keypoints` : null}
                apiBase={`/api/analyses/${encodeURIComponent(d.id)}`}
              />
            </div>
          }
        />
        <nav className="row no-print view-switch" aria-label="Camera view">
          <span className="seg seg-current" aria-current="page">
            {d.view === 'side' ? 'Side view' : 'Back view'}
          </span>
          {otherView ? (
            <Link to={`/analyses/${otherView.id}`} className="seg">
              {otherView.view === 'side' ? 'Side view' : 'Back view'} · {fmtDate(otherView.createdAt)}
            </Link>
          ) : (
            <Link to={`/analyse?athlete=${d.athleteId}`} className="small">
              Add a {d.view === 'side' ? 'back' : 'side'}-view analysis
            </Link>
          )}
        </nav>
        <ReportBody
          d={d}
          keypointsUrl={d.hasKeypoints ? `/api/analyses/${encodeURIComponent(d.id)}/keypoints` : null}
          videoUrl={d.hasVideo ? `/api/analyses/${encodeURIComponent(d.id)}/video` : null}
          insight={insight}
          insightLoading={insightLoading}
          insightError={insightError}
          onRetryInsight={() => loadInsight()}
          onTryAi={() => loadInsight(true)}
          metricHref={(k) => `/analyses/${d.id}/metric/${k}`}
          athleteFirst={firstName(d.athlete.name)}
        />
        <section className="card card-gap no-print" aria-labelledby="del-h">
          <h2 id="del-h" className="label">
            Remove this analysis
          </h2>
          {!confirmDelete ? (
            <div>
              <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
                Delete analysis…
              </button>
            </div>
          ) : (
            <div className="row">
              <span>Delete this analysis, its keyframes and keypoints? Share links stop working.</span>
              <button type="button" className="btn btn-danger" onClick={remove}>
                Delete
              </button>
              <button type="button" className="btn btn-quiet" onClick={() => setConfirmDelete(false)}>
                Keep it
              </button>
            </div>
          )}
        </section>
      </main>
      <ShareDialog id={d.id} open={shareOpen} onClose={() => setShareOpen(false)} />
    </>
  );
}
