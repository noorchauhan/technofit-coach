import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, errorMessage } from '../api/client';
import { MobileBar } from '../components/Layout';
import { ErrorState, Field, Loading, TextAreaField } from '../components/ui';
import { useAsync, useDocumentTitle } from '../lib/useAsync';

function ageOn(dob: string): number | null {
  const d = new Date(dob + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - d.getFullYear();
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age--;
  return age;
}

const paceToSec = (s: string): number | null => {
  const m = s.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
};
const secToPace = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '');

export function AthleteFormPage() {
  const { id } = useParams();
  const editing = !!id;
  useDocumentTitle(editing ? 'Edit athlete' : 'Add athlete');
  const nav = useNavigate();
  const existing = useAsync(() => (id ? api.athlete(id) : Promise.resolve(null)), [id]);
  const [f, setF] = useState({ name: '', heightCm: '', weightKg: '', dateOfBirth: '', pace: '', goals: '', notes: '' });
  const [consent, setConsent] = useState(false);
  const [guardian, setGuardian] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    const a = existing.data;
    if (a)
      setF({
        name: a.name,
        heightCm: String(a.heightCm),
        weightKg: a.weightKg ? String(a.weightKg) : '',
        dateOfBirth: a.dateOfBirth ?? '',
        pace: secToPace(a.typicalPaceSPerKm),
        goals: a.goals ?? '',
        notes: a.notes ?? '',
      });
  }, [existing.data]);

  const age = f.dateOfBirth ? ageOn(f.dateOfBirth) : null;
  const minor = age !== null && age < 18;
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const height = Number(f.heightCm);
    if (!f.name.trim()) errs.name = 'Enter a name.';
    if (!(height >= 100 && height <= 230)) errs.heightCm = 'Enter height in centimetres, between 100 and 230.';
    const weight = f.weightKg ? Number(f.weightKg) : null;
    if (weight !== null && !(weight >= 25 && weight <= 200)) errs.weightKg = 'Enter weight in kilograms, or leave it blank.';
    const pace = f.pace ? paceToSec(f.pace) : null;
    if (f.pace && (pace === null || pace < 120 || pace > 900)) errs.pace = 'Use minutes:seconds per km, for example 5:30.';
    if (!editing && !consent) errs.consent = 'The athlete must agree before you film and analyse them.';
    if (!editing && minor && !guardian) errs.guardian = 'A parent or guardian must agree for athletes under 18.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    const body = {
      name: f.name.trim(),
      heightCm: height,
      weightKg: weight,
      dateOfBirth: f.dateOfBirth || null,
      typicalPaceSPerKm: pace,
      goals: f.goals.trim() || null,
      notes: f.notes.trim() || null,
    };
    try {
      const a = editing ? await api.patchAthlete(id!, body) : await api.createAthlete({ ...body, consent: true, guardianConsent: minor ? guardian : undefined });
      nav(`/athletes/${a.id}`, { replace: true });
    } catch (err) {
      setErrors({ form: errorMessage(err) });
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      await api.deleteAthlete(id!);
      nav('/athletes', { replace: true });
    } catch (err) {
      setErrors({ form: errorMessage(err) });
      setBusy(false);
    }
  };

  if (editing && existing.loading) return <main className="page" id="main"><Loading /></main>;
  if (editing && existing.error) return <main className="page" id="main"><ErrorState message={existing.error} onRetry={existing.reload} /></main>;

  return (
    <>
      <MobileBar back={editing ? `/athletes/${id}` : '/athletes'} title={editing ? 'Edit athlete' : 'Add athlete'} />
      <main className="page page-form" id="main">
        <h1 className="page-title">{editing ? `Edit ${existing.data?.name ?? 'athlete'}` : 'Add athlete'}</h1>
        <form className="card card-gap" onSubmit={submit} noValidate>
          <div className="form-grid">
            <Field label="Name" className="span-2" value={f.name} onChange={set('name')} error={errors.name} autoComplete="off" required />
            <Field label="Height, cm" inputMode="decimal" value={f.heightCm} onChange={set('heightCm')} error={errors.heightCm} hint="Used to turn the video into centimetres." required />
            <Field label="Weight, kg (optional)" inputMode="decimal" value={f.weightKg} onChange={set('weightKg')} error={errors.weightKg} />
            <Field label="Date of birth (optional)" type="date" value={f.dateOfBirth} onChange={set('dateOfBirth')} />
            <Field label="Typical easy pace, min:s per km" placeholder="5:30" value={f.pace} onChange={set('pace')} error={errors.pace} />
            <TextAreaField label="Goals" className="span-2" value={f.goals} onChange={set('goals')} placeholder="First half marathon in spring" maxLength={500} />
            <TextAreaField
              label="Notes"
              className="span-2"
              value={f.notes}
              onChange={set('notes')}
              maxLength={2000}
              hint="Injuries, preferences, what you are working on. Used to tailor the coaching notes, with names, emails and phone numbers removed first. Never shown on shared reports."
            />
          </div>
          {!editing && (
            <div className="stack-2">
              <label className="check-row">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} aria-describedby="consent-err" />
                <span>
                  The athlete has agreed to be filmed and to have their running analysed and stored in Stridewise, including measurements being sent to an
                  AI service to write coaching notes. See the <a href="/privacy" target="_blank" rel="noreferrer">privacy notice</a>.
                </span>
              </label>
              {errors.consent && (
                <span className="error-text" id="consent-err" role="alert">
                  {errors.consent}
                </span>
              )}
              {minor && (
                <>
                  <label className="check-row">
                    <input type="checkbox" checked={guardian} onChange={(e) => setGuardian(e.target.checked)} />
                    <span>A parent or guardian has also agreed (the athlete is under 18).</span>
                  </label>
                  {errors.guardian && (
                    <span className="error-text" role="alert">
                      {errors.guardian}
                    </span>
                  )}
                </>
              )}
            </div>
          )}
          {errors.form && (
            <p className="error-text" role="alert">
              {errors.form}
            </p>
          )}
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : editing ? 'Save changes' : 'Add athlete'}
            </button>
            <Link to={editing ? `/athletes/${id}` : '/athletes'} className="btn btn-quiet">
              Cancel
            </Link>
          </div>
        </form>
        {editing && id && (
          <section className="card card-gap">
            <h2 className="heading">Their data</h2>
            <p className="small">Everything held about this athlete, as a file, for a data request.</p>
            <div>
              <a href={`/api/athletes/${encodeURIComponent(id)}/export`} download className="btn">
                Download data
              </a>
            </div>
          </section>
        )}
        {editing && (
          <section className="card card-gap">
            <h2 className="heading">Delete athlete</h2>
            <p className="small">Removes the athlete with every analysis, keyframe, keypoint file and saved video. Share links stop working. This can’t be undone.</p>
            {!confirmDelete ? (
              <div>
                <button type="button" className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
                  Delete athlete…
                </button>
              </div>
            ) : (
              <div className="row">
                <button type="button" className="btn btn-danger" onClick={remove} disabled={busy}>
                  Yes, delete everything
                </button>
                <button type="button" className="btn btn-quiet" onClick={() => setConfirmDelete(false)}>
                  Keep athlete
                </button>
              </div>
            )}
          </section>
        )}
      </main>
    </>
  );
}
