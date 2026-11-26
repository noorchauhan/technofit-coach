import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { api, errorMessage } from '../api/client';
import { LogoutButton, MobileBar } from '../components/Layout';
import { Field, Notice } from '../components/ui';
import { fmtDate, useDocumentTitle } from '../lib/useAsync';

const ROLE = { admin: 'Admin', coach: 'Coach' } as const;

export function AccountPage() {
  useDocumentTitle('Account');
  const { user, setUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [username, setUsername] = useState(user?.username ?? '');
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  if (!user) return null;
  const emailChanged = email.trim().toLowerCase() !== (user.email ?? '');
  const usernameChanged = username.trim().toLowerCase() !== user.username;
  const signInChanged = emailChanged || usernameChanged;
  // an admin without an email cannot be contacted or easily recovered
  const noRealEmail = user.role === 'admin' && !user.email;

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setMsg(null);
    if (!name.trim()) return setMsg({ kind: 'error', text: 'Enter your name.' });
    if (emailChanged && email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) return setMsg({ kind: 'error', text: 'Enter a valid email address, or leave it blank.' });
    if (usernameChanged && !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(username.trim().toLowerCase()))
      return setMsg({ kind: 'error', text: 'Usernames use 3 to 32 letters, numbers, dots, dashes or underscores.' });
    setBusy(true);
    try {
      const u = await api.updateMe({
        name: name.trim(),
        ...(emailChanged ? { email: email.trim() } : {}),
        ...(usernameChanged ? { username: username.trim().toLowerCase() } : {}),
        ...(signInChanged ? { currentPassword: pw } : {}),
      });
      setUser(u);
      setEditing(false);
      setPw('');
      setMsg({ kind: 'info', text: signInChanged ? 'Saved. Sign in with your new details from now on.' : 'Saved.' });
    } catch (err) {
      setMsg({ kind: 'error', text: errorMessage(err) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <MobileBar />
      <main className="page page-form" id="main">
        <h1 className="page-title">Account</h1>
        {noRealEmail && !editing && (
          <Notice kind="warn">Add a real email address to this account, so it can be recovered and you can be contacted.</Notice>
        )}
        {msg && <Notice kind={msg.kind}>{msg.text}</Notice>}
        <section className="card card-gap">
          {editing ? (
            <form className="stack" onSubmit={save} noValidate>
              <Field label="Name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required />
              <Field label="Username" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoCapitalize="none" spellCheck={false} required />
              <Field label="Email (optional)" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              {signInChanged && (
                <Field label="Current password" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" hint="Needed to change how you sign in." />
              )}
              <div className="row">
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  {busy ? 'Saving…' : 'Save'}
                </button>
                <button
                  type="button"
                  className="btn btn-quiet"
                  onClick={() => {
                    setEditing(false);
                    setName(user.name);
                    setEmail(user.email ?? '');
                    setUsername(user.username);
                    setPw('');
                  }}
                >
                  Cancel
                </button>
              </div>
            </form>
          ) : (
            <>
              <dl className="facts">
                <dt>Name</dt>
                <dd>{user.name}</dd>
                <dt>Username</dt>
                <dd>{user.username}</dd>
                <dt>Email</dt>
                <dd>{user.email ?? '—'}</dd>
                <dt>Role</dt>
                <dd>{ROLE[user.role]}</dd>
                <dt>Last sign-in</dt>
                <dd>{user.lastLoginAt ? fmtDate(user.lastLoginAt) : '—'}</dd>
              </dl>
              <div className="row">
                <button type="button" className="btn" onClick={() => setEditing(true)}>
                  Edit details
                </button>
                <Link to="/change-password" className="btn">
                  Change password
                </Link>
                <LogoutButton className="btn btn-quiet" />
              </div>
            </>
          )}
        </section>
        <section className="card card-gap">
          <h2 className="heading">About the measurements</h2>
          <p className="small">
            Stridewise is a coaching aid, not a medical device. Measurements come from a single phone camera and are approximate; each one shows how
            confident the measurement is. Video is only stored if you choose to keep it.
          </p>
          <div className="row">
            <Link to="/help" className="btn btn-quiet btn-small">
              Help and support
            </Link>
            <Link to="/privacy" className="btn btn-quiet btn-small">
              Privacy notice
            </Link>
            {user.role === 'admin' && (
              <Link to="/lab" className="btn btn-quiet btn-small">
                Engine lab (admin)
              </Link>
            )}
          </div>
        </section>
      </main>
    </>
  );
}
