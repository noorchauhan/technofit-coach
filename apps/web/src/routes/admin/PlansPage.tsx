/**
 * Admin › Plans (docs/PLANS_DESIGN.md): Free, Premium and Ultra. Each plan has a monthly number of AI notes
 * tries (or unlimited) and whether the key-moment photos may go to the AI. Analyses are never limited.
 * One row per plan; tapping opens its edit panel (the same pattern as Ranges).
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { AdminPlan } from '@stridewise/shared';
import { api, errorMessage } from '../../api/client';
import { ErrorState, Field, Loading, Notice } from '../../components/ui';
import { ListRow } from '../../components/v2';
import { fmtDateTime, useAsync, useDocumentTitle } from '../../lib/useAsync';

export const triesText = (n: number | null) => (n === null ? 'Unlimited AI notes' : `${n} AI notes tries a month`);

function PlanEditor({ plan, onSaved, onClose }: { plan: AdminPlan; onSaved: (all: AdminPlan[], text: string) => void; onClose: () => void }) {
  const [label, setLabel] = useState(plan.label);
  const [unlimited, setUnlimited] = useState(plan.aiTriesMonth === null);
  const [tries, setTries] = useState(String(plan.aiTriesMonth ?? 60));
  const [photos, setPhotos] = useState(plan.visionAllowed);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const n = Number(tries);
  const bad = !unlimited && (!/^\d+$/.test(tries.trim()) || n > 100000);

  const save = async () => {
    if (bad) return setErr('Type a whole number from 0 to 100000, or tick Unlimited.');
    if (!label.trim()) return setErr('Give the plan a name.');
    setBusy(true);
    setErr(null);
    try {
      const all = await api.putPlans([{ id: plan.id, label: label.trim(), aiTriesMonth: unlimited ? null : n, visionAllowed: photos }]);
      onSaved(all, `Saved. Applies now to ${plan.coaches} coach${plan.coaches === 1 ? '' : 'es'} on ${label.trim()}.`);
    } catch (e) {
      setErr(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset className="card card-gap">
      <legend className="heading">{plan.label}</legend>
      {err && <Notice kind="error">{err}</Notice>}
      <Field label="Name" value={label} maxLength={30} onChange={(e) => setLabel(e.target.value)} />
      <Field
        label="AI notes tries per month"
        inputMode="numeric"
        value={unlimited ? '' : tries}
        disabled={unlimited}
        onChange={(e) => setTries(e.target.value.replace(/[^\d]/g, ''))}
        hint="One try is one request that reaches the AI. 0 means notes always come from the reference ranges."
        error={bad ? 'A whole number from 0 to 100000' : undefined}
      />
      <label className="check-row">
        <input type="checkbox" checked={unlimited} onChange={(e) => setUnlimited(e.target.checked)} />
        <span>Unlimited</span>
      </label>
      <label className="check-row">
        <input type="checkbox" checked={photos} onChange={(e) => setPhotos(e.target.checked)} />
        <span>
          Send key-moment photos to the AI
          <br />
          <span className="small">
            Only when “Allow the vision check” is also on in <Link to="/admin/settings">AI settings</Link>.
          </span>
        </span>
      </label>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onClose}>
          Cancel
        </button>
      </div>
      <span className="small">
        {plan.updatedBy ? `Last changed by ${plan.updatedBy}, ${fmtDateTime(plan.updatedAt)}.` : 'Not changed since setup.'}
      </span>
    </fieldset>
  );
}

export function PlansPage() {
  useDocumentTitle('Plans');
  const res = useAsync(() => api.plans(), []);
  const settings = useAsync(() => api.settings(), []);
  const [open, setOpen] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const site = settings.data?.aiMonthlyLimitTotal;

  return (
    <main className="page" id="main">
      <header className="stack-2">
        <h1 className="page-title">Plans</h1>
        <p className="small">Coaches on each plan get this many AI notes tries a month. Analyses are never limited.</p>
      </header>
      {msg && <Notice kind="info">{msg}</Notice>}
      {res.loading && <Loading />}
      {res.error && <ErrorState message={res.error} onRetry={res.reload} />}
      {res.data && (
        <section aria-label="Plans">
          {res.data.map((p) =>
            open === p.id ? (
              <PlanEditor
                key={p.id}
                plan={p}
                onClose={() => setOpen(null)}
                onSaved={(all, text) => {
                  res.setData(all);
                  setMsg(text);
                  setOpen(null);
                }}
              />
            ) : (
              <ListRow
                key={p.id}
                title={p.label}
                detail={`${triesText(p.aiTriesMonth)} · ${p.visionAllowed ? 'photos' : 'no photos'}`}
                aside={`${p.coaches} coach${p.coaches === 1 ? '' : 'es'}`}
                onClick={() => {
                  setMsg(null);
                  setOpen(p.id);
                }}
              />
            ),
          )}
        </section>
      )}
      {site !== undefined && (
        <p className="small">
          Site-wide limit: {site ? `${site} AI notes a month for everyone` : 'none'} (<Link to="/admin/settings">AI settings</Link>). Coaches’ plans
          are set in <Link to="/admin">Coaches</Link>.
        </p>
      )}
    </main>
  );
}
