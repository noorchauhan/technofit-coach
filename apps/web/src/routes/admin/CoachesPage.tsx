import { useState, type FormEvent } from 'react';
import type { User } from '@stridewise/shared';
import { api, errorMessage } from '../../api/client';
import { useAuth } from '../../auth/AuthContext';
import { ErrorState, Field, Loading, Notice } from '../../components/ui';
import { fmtDate, useAsync, useDocumentTitle } from '../../lib/useAsync';

function Status({ u }: { u: User }) {
  const s = !u.isActive ? ['dot-outside', 'Deactivated'] : u.mustChangePassword ? ['dot-close', 'Must set password'] : ['dot-within', 'Active'];
  return (
    <span className="state">
      <span className={`dot ${s[0]}`} aria-hidden="true" />
      {s[1]}
    </span>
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
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [formErr, setFormErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [otp, setOtp] = useState<{ who: string; password: string } | null>(null);
  const [actionErr, setActionErr] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ id: string; action: 'deactivate' | 'reset_password' | 'delete' } | null>(null);
  const [deleted, setDeleted] = useState<string | null>(null);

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
      const r = await api.createCoach(name.trim(), username.trim().toLowerCase(), email.trim());
      setOtp({ who: r.user.name, password: r.oneTimePassword });
      setName('');
      setEmail('');
      setUsername('');
      users.reload();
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

  const list = (users.data ?? []).slice().sort((a, b) => Number(b.role === 'admin') - Number(a.role === 'admin') || a.name.localeCompare(b.name));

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
            <div className="table-wrap">
              <table className="table table-stack">
                <thead>
                  <tr>
                    <th scope="col">Account</th>
                    <th scope="col">Status</th>
                    <th scope="col">Last login</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((u) => (
                    <tr key={u.id}>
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
