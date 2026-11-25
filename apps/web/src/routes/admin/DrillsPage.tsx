import { useState, type FormEvent } from 'react';
import { METRIC_INFO, metricName, type Drill } from '@stridewise/shared';
import { api, errorMessage } from '../../api/client';
import { ErrorState, Field, Loading, Notice, SelectField, TextAreaField } from '../../components/ui';
import { useAsync, useDocumentTitle } from '../../lib/useAsync';

const TARGETS = Object.keys(METRIC_INFO).filter((k) => !['speed', 'step_length', 'foot_strike_pattern', 'foot_strike_angle', 'flight_time', 'overstride_distance', 'heel_kick', 'running_style', 'swing_time', 'rear_knee_flexion_strike', 'head_angle'].includes(k));
type Form = { title: string; description: string; targets: string[]; level: Drill['level']; videoUrl: string; active: boolean };
const EMPTY: Form = { title: '', description: '', targets: [], level: 'all', videoUrl: '', active: true };

function DrillForm({ initial, onSubmit, onCancel, busy, submitLabel }: { initial: Form; onSubmit: (f: Form) => void; onCancel?: () => void; busy: boolean; submitLabel: string }) {
  const [f, setF] = useState<Form>(initial);
  const [err, setErr] = useState<Record<string, string>>({});
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!f.title.trim()) errs.title = 'Enter a title.';
    if (!f.targets.length) errs.targets = 'Pick at least one measure this drill helps.';
    if (f.videoUrl && !/^https?:\/\//.test(f.videoUrl)) errs.videoUrl = 'Use a full link starting with https://';
    setErr(errs);
    if (!Object.keys(errs).length) onSubmit(f);
  };
  return (
    <form className="stack" onSubmit={submit} noValidate>
      <div className="form-grid">
        <Field label="Title" className="span-2" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} error={err.title} />
        <TextAreaField label="How to do it" className="span-2" value={f.description} maxLength={600} onChange={(e) => setF({ ...f, description: e.target.value })} />
        <SelectField label="Level" value={f.level} onChange={(e) => setF({ ...f, level: e.target.value as Drill['level'] })}>
          <option value="all">All runners</option>
          <option value="intermediate">Intermediate</option>
          <option value="advanced">Advanced</option>
        </SelectField>
        <Field label="Demonstration link (optional)" value={f.videoUrl} onChange={(e) => setF({ ...f, videoUrl: e.target.value })} error={err.videoUrl} />
      </div>
      <fieldset className="stack-2" style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="label">Helps with</legend>
        <div className="row">
          {TARGETS.map((t) => (
            <label key={t} className="check-row" style={{ alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={f.targets.includes(t)}
                onChange={(e) => setF({ ...f, targets: e.target.checked ? [...f.targets, t] : f.targets.filter((x) => x !== t) })}
              />
              <span>{metricName(t)}</span>
            </label>
          ))}
        </div>
        {err.targets && <span className="error-text">{err.targets}</span>}
      </fieldset>
      <label className="check-row">
        <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} />
        <span>Available to coaches and the AI</span>
      </label>
      <div className="row">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Saving…' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-quiet" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

export function DrillsPage() {
  useDocumentTitle('Drill library');
  const drills = useAsync(() => api.adminDrills(), []);
  const [editing, setEditing] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const toBody = (f: Form) => ({ title: f.title.trim(), description: f.description.trim(), targets: f.targets, level: f.level, videoUrl: f.videoUrl || null, active: f.active });

  const create = async (f: Form) => {
    setBusy(true);
    setMsg(null);
    try {
      await api.createDrill(toBody(f));
      setAdding(false);
      drills.reload();
    } catch (e) {
      setMsg(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  const update = async (id: string, f: Form) => {
    setBusy(true);
    setMsg(null);
    try {
      await api.patchDrill(id, toBody(f));
      setEditing(null);
      drills.reload();
    } catch (e) {
      setMsg(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="page" id="main">
      <header className="page-head">
        <div className="stack-2">
          <h1 className="page-title">Drill library</h1>
          <p className="small">The AI can only recommend drills from this list, and only for the measures each drill targets. Review drills with a qualified coach.</p>
        </div>
        {!adding && (
          <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
            Add drill
          </button>
        )}
      </header>
      {msg && <Notice kind="error">{msg}</Notice>}
      {adding && (
        <section className="card card-gap">
          <h2 className="heading">New drill</h2>
          <DrillForm initial={EMPTY} onSubmit={create} onCancel={() => setAdding(false)} busy={busy} submitLabel="Add drill" />
        </section>
      )}
      {drills.loading && <Loading />}
      {drills.error && <ErrorState message={drills.error} onRetry={drills.reload} />}
      <div className="grid-cards">
        {(drills.data ?? []).map((d) =>
          editing === d.id ? (
            <section key={d.id} className="card card-gap" style={{ gridColumn: '1 / -1' }}>
              <h2 className="heading">Edit {d.title}</h2>
              <DrillForm
                initial={{ title: d.title, description: d.description, targets: d.targets, level: d.level, videoUrl: d.videoUrl ?? '', active: d.active !== false }}
                onSubmit={(f) => update(d.id, f)}
                onCancel={() => setEditing(null)}
                busy={busy}
                submitLabel="Save drill"
              />
            </section>
          ) : (
            <div key={d.id} className="card">
              <div className="row-between">
                <span className="heading">{d.title}</span>
                <span className="mono">{d.id}</span>
              </div>
              <p>{d.description}</p>
              <span className="small">
                {d.level === 'all' ? 'All runners' : d.level} · {d.targets.map((t) => metricName(t)).join(', ')}
              </span>
              {d.active === false && (
                <span className="state">
                  <span className="dot dot-muted" aria-hidden="true" />
                  Hidden from coaches
                </span>
              )}
              <div>
                <button type="button" className="btn btn-quiet" onClick={() => setEditing(d.id)}>
                  Edit
                </button>
              </div>
            </div>
          ),
        )}
      </div>
    </main>
  );
}
