import { Fragment, useState, type FormEvent } from 'react';
import { PLAN_IDS, type AdminPlan, type AdminUser as User, type PlanId } from '@stridewise/shared';
import { Chip, ChipGroup } from '../../components/v2';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { ErrorState, Field, Loading, Notice, Segmented } from '../../components/ui';
import { fmtDate, useAsync, useDocumentTitle } from '../../lib/useAsync';

function Status({ u }: { u: User }) {
  const s = !u.isActive ? ['dot-outside', 'Deactivated'] : u.mustChangePassword ? ['dot-close', 'Awaiting first login'] : ['dot-within', 'Active'];
  return (
    <span className="state">
      <span className={`dot ${s[0]}`} aria-hidden="true" />
      {s[1]}
    </span>
  );
}

/** "AI 12 of 60", "AI 12 · unlimited" */
const aiText = (u: User) => (u.aiLeft === null ? `AI ${u.aiUsed} · unlimited` : `AI ${u.aiUsed} of ${u.aiUsed + u.aiLeft}`);

/** A coach's plan and their custom monthly number (blank = the plan's). Changes are recorded in Activity. */
function PlanPanel({ u, plans, onDone }: { u: User; plans: AdminPlan[]; onDone: (saved: boolean) => void }) {
  const [plan, setPlan] = useState<PlanId>(u.plan ?? 'free');
  const [custom, setCustom] = useState(u.aiAllowance === null ? '' : String(u.aiAllowance));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const planOf = (id: PlanId) => plans.find((p) => p.id === id);
  const planNumber = planOf(plan)?.aiTriesMonth ?? null;
  const bad = custom.trim() !== '' && (!/^\d+$/.test(custom.trim()) || Number(custom) > 100000);
  const save = async () => {
    if (bad) return setErr('Type a whole number from 0 to 100000, or leave it blank.');
    setBusy(true);
    setErr(null);
    try {
      await api.setCoachPlan(u.id, { plan, aiAllowance: custom.trim() === '' ? null : Number(custom) });
      onDone(true);
    } catch (e) {
      setErr(errorMessage(e));
      setBusy(false);
    }
  };
  return (
    <div className="card card-gap plan-panel" role="group" aria-label={`Plan for ${u.name}`}>
      <strong>Plan and AI notes for {u.name}</strong>
      {err && <Notice kind="error">{err}</Notice>}
      <Segmented label="Plan" value={plan} onChange={setPlan} options={PLAN_IDS.map((id) => ({ value: id, label: planOf(id)?.label ?? id }))} />
      <span className="small">
        This month: {u.aiUsed} AI notes tries used. Analyses are never limited.
      </span>
      <Field
        label="Custom number for this coach (optional)"
        inputMode="numeric"
        value={custom}
        onChange={(e) => setCustom(e.target.value.replace(/[^\d]/g, ''))}
        hint={`Leave blank to use the plan’s ${planNumber === null ? 'unlimited tries' : `${planNumber} a month`}.`}
        error={bad ? 'A whole number from 0 to 100000' : undefined}
      />
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => onDone(false)}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function OneTime({ who, password, onDone }: { who: string; password: string; onDone: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <section className="card card-gap" aria-live="polite" aria-labelledby="otp-h">
      <h2 id="otp-h" className="heading">
        One-time password for {who}
      </h2>
      <p>Give this to the coach now. It is shown once and can’t be recovered; the coach must choose their own password when they first log in.</p>
      <div className="secret" data-testid="one-time-password">
        {password}
      </div>
      <div className="row">
        <button
          type="button"
          className="btn btn-primary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(password);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? 'Copied' : 'Copy password'}
        </button>
        <button type="button" className="btn btn-quiet" onClick={onDone}>
          Done, hide it
        </button>
      </div>
    </section>
  );
}

export function CoachesPage() {
  useDocumentTitle('Coach accounts');
  const { user: me } = useAuth();
  const users = useAsync(() => api.users(), []);
  const plans = useAsync(() => api.plans(), []);
  const [newPlan, setNewPlan] = useState<PlanId>('free');
  const [planFilter, setPlanFilter] = useState<'all' | PlanId>('all');
  const [planOpen, setPlanOpen] = useState<string | null>(null);
  const planLabel = (id: PlanId | null) => (id ? (plans.data?.find((p) => p.id === id)?.label ?? id) : '');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [formErr, setFormErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [otp, setOtp] = useState<{ who: string; password: string } | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; action: 'deactivate' | 'reset_password' | 'delete' } | null>(null);
  const [deleted, setDeleted] = useState<string | null>(null);
  const [filter, setFilter] = useState<'active' | 'waiting' | 'off'>('active');

  const remove = async (u: User) => {
    setBusy(u.id);
    setActionErr(null);
    setConfirm(null);
    setDeleted(null);
    try {
      const r = await api.deleteUser(u.id);
      setDeleted(`${u.name}’s account was deleted, with ${r.athletes} athlete${r.athletes === 1 ? '' : 's'} and ${r.analyses} analys${r.analyses === 1 ? 'is' : 'es'}.`);
      users.reload();
    } catch (err) {
      setActionErr(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Enter the coach’s name.';
    if (!/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username.trim().toLowerCase())) errs.username = 'Use 3 to 32 letters, numbers, dots, dashes or underscores.';
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) errs.email = 'Enter a valid email address, or leave it blank.';
    setFormErr(errs);
    if (Object.keys(errs).length) return;
    setBusy('create');
    try {
      const r = await api.createCoach(name.trim(), username.trim().toLowerCase(), email.trim(), newPlan);
      setOtp({ who: r.user.name, password: r.oneTimePassword });
      setFilter('waiting'); // the new account waits for its first login
      setName('');
      setEmail('');
      setUsername('');
      setNewPlan('free');
      users.reload();
      plans.reload();
    } catch (err) {
      setFormErr({ form: errorMessage(err) });
    } finally {
      setBusy(null);
    }
  };

  const act = async (u: User, action: 'deactivate' | 'reactivate' | 'reset_password') => {
    setBusy(u.id);
    setActionErr(null);
    setConfirm(null);
    try {
      const r = await api.patchUser(u.id, action);
      if (r.oneTimePassword) setOtp({ who: r.user.name, password: r.oneTimePassword });
      users.reload();
    } catch (err) {
      setActionErr(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  const all = (users.data ?? []).slice().sort((a, b) => Number(b.role === 'admin') - Number(a.role === 'admin') || a.name.localeCompare(b.name));
  const groupOf = (u: User) => (!u.isActive ? 'off' : u.mustChangePassword ? 'waiting' : 'active');
  const counts = { active: all.filter((u) => groupOf(u) === 'active').length, waiting: all.filter((u) => groupOf(u) === 'waiting').length, off: all.filter((u) => groupOf(u) === 'off').length };
  const inGroup = all.filter((u) => groupOf(u) === filter);
  const list = inGroup.filter((u) => planFilter === 'all' || (u.role === 'coach' && u.plan === planFilter));
  const planCount = (id: PlanId) => inGroup.filter((u) => u.role === 'coach' && u.plan === id).length;

  return (
    <main className="page" id="main">
      <h1 className="page-title">Coach accounts</h1>
      {otp && <OneTime who={otp.who} password={otp.password} onDone={() => setOtp(null)} />}
      <div className="split">
        <section className="card card-gap" aria-labelledby="coaches-h">
          <h2 id="coaches-h" className="visually-hidden">
            Accounts
          </h2>
          {users.loading && <Loading />}
          {users.error && <ErrorState message={users.error} onRetry={users.reload} />}
          {actionErr && <Notice kind="error">{actionErr}</Notice>}
          {deleted && <Notice kind="info">{deleted}</Notice>}
          {users.data && (
            <ChipGroup label="Show accounts">
              <Chip label="Active" count={counts.active} active={filter === 'active'} onClick={() => setFilter('active')} />
              <Chip label="Awaiting first login" count={counts.waiting} active={filter === 'waiting'} onClick={() => setFilter('waiting')} />
              <Chip label="Deactivated" count={counts.off} active={filter === 'off'} onClick={() => setFilter('off')} />
            </ChipGroup>
          )}
          {users.data && (
            <ChipGroup label="Show plans">
              <Chip label="All plans" count={inGroup.filter((u) => u.role === 'coach').length} active={planFilter === 'all'} onClick={() => setPlanFilter('all')} />
              {PLAN_IDS.map((id) => (
                <Chip key={id} label={planLabel(id)} count={planCount(id)} active={planFilter === id} onClick={() => setPlanFilter(id)} />
              ))}
            </ChipGroup>
          )}
          <p className="small">You see counts only: never athletes, reports or video.</p>
          {users.data && list.length === 0 && <p className="small">No accounts in this group.</p>}
          {users.data && list.length > 0 && (
            <div className="table-wrap">
              <table className="table table-stack table-stack-768">
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col">Status</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Athletes</th>
                    <th scope="col">Runs this month</th>
                    <th scope="col">Last login</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((u) => (
                    <Fragment key={u.id}>
                      <tr>
                        <td>
                          <strong>{u.name}</strong> {u.role === 'admin' && <span className="chip">Admin</span>}
                          <br />
                          <span className="small">
                            {u.username}
                            {u.email ? ` · ${u.email}` : ''}
                          </span>
                        </td>
                        <td data-label="Status">
                          <Status u={u} />
                        </td>
                        <td data-label="Plan">
                          {u.role === 'coach' ? (
                            <span className="plan-cell">
                              <span className="chip">{planLabel(u.plan)}</span>
                              <span className="small mono">{aiText(u)}</span>
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td data-label="Athletes" className="mono">
                          {u.role === 'admin' ? '—' : u.athleteCount}
                        </td>
                        <td data-label="Runs this month" className="mono">
                          {u.role === 'admin' ? '—' : u.runsThisMonth}
                        </td>
                        <td data-label="Last login" className={u.lastLoginAt ? 'mono' : 'small'}>
                          {u.lastLoginAt ? fmtDate(u.lastLoginAt) : 'Never'}
                        </td>
                        <td data-label="Actions">
                          {u.id === me?.id ? (
                            <span className="small">You</span>
                          ) : confirm?.id === u.id ? (
                            <span className="row">
                              <span className="small">
                                {confirm.action === 'delete'
                                  ? 'Delete this account for good, with all its athletes, analyses, videos and share links? This cannot be undone.'
                                  : confirm.action === 'deactivate'
                                    ? 'Deactivate and log them out?'
                                    : 'Issue a new one-time password and log them out?'}
                              </span>
                              <button
                                type="button"
                                className="btn btn-danger"
                                disabled={busy === u.id}
                                onClick={() => (confirm.action === 'delete' ? remove(u) : act(u, confirm.action))}
                              >
                                {confirm.action === 'delete' ? 'Delete permanently' : 'Confirm'}
                              </button>
                              <button type="button" className="btn btn-quiet" onClick={() => setConfirm(null)}>
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <span className="row">
                              {u.role === 'coach' && (
                                <button type="button" className="link-btn" aria-expanded={planOpen === u.id} onClick={() => setPlanOpen(planOpen === u.id ? null : u.id)}>
                                  Change plan
                                </button>
                              )}
                              {u.isActive ? (
                                <>
                                  <button type="button" className="link-btn" onClick={() => setConfirm({ id: u.id, action: 'reset_password' })}>
                                    {u.mustChangePassword ? 'Issue new one-time password' : 'Reset password'}
                                  </button>
                                  <button type="button" className="link-btn" onClick={() => setConfirm({ id: u.id, action: 'deactivate' })}>
                                    Deactivate
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button type="button" className="link-btn" disabled={busy === u.id} onClick={() => act(u, 'reactivate')}>
                                    Reactivate
                                  </button>
                                  <button type="button" className="link-btn link-danger" disabled={busy === u.id} onClick={() => setConfirm({ id: u.id, action: 'delete' })}>
                                    Delete account
                                  </button>
                                </>
                              )}
                            </span>
                          )}
                        </td>
                      </tr>
                      {planOpen === u.id && plans.data && (
                        <tr className="plan-row">
                          <td colSpan={7}>
                            <PlanPanel
                              u={u}
                              plans={plans.data}
                              onDone={(saved) => {
                                setPlanOpen(null);
                                if (saved) {
                                  users.reload();
                                  plans.reload();
                                }
                              }}
                            />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
        <form className="card card-gap" onSubmit={create} noValidate aria-labelledby="add-h">
          <h2 id="add-h" className="heading">
            Add a coach
          </h2>
          <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} error={formErr.name} autoComplete="off" />
          <Field
            label="Username"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            error={formErr.username}
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            hint="They sign in with this. Lowercase letters, numbers, dots, dashes."
            required
          />
          <Field label="Email (optional)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} error={formErr.email} autoComplete="off" />
          <Segmented label="Plan" value={newPlan} onChange={setNewPlan} options={PLAN_IDS.map((id) => ({ value: id, label: planLabel(id) || id }))} />
          {formErr.form && (
            <p className="error-text" role="alert">
              {formErr.form}
            </p>
          )}
          <p className="small">A one-time password is created and shown once. The coach sets their own at first login. There is no public sign-up.</p>
          <div>
            <button type="submit" className="btn btn-primary" disabled={busy === 'create'}>
              {busy === 'create' ? 'Creating…' : 'Create account'}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
