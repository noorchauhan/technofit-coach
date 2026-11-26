import { useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '../api/client';
import { fmtDateTime } from '../lib/useAsync';

/** Create a share link for a run, copy it, and see or revoke the links that still work. */
export function ShareDialog({ id, open, onClose }: { id: string; open: boolean; onClose: () => void }) {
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
