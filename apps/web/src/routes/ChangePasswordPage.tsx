import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PASSWORD_MIN } from '@stridewise/shared';
import { useAuth } from '../auth/AuthContext';
import { api, errorMessage } from '../api/client';
import { Field } from '../components/ui';
import { LogoutButton } from '../components/Layout';
import { useDocumentTitle } from '../lib/useAsync';

export function ChangePasswordPage() {
  useDocumentTitle('Change password');
  const { user, setUser } = useAuth();
  const nav = useNavigate();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ next?: string; confirm?: string; form?: string }>({});
  const [busy, setBusy] = useState(false);
  const forced = !!user?.mustChangePassword;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const errs: typeof errors = {};
    if (next.length < PASSWORD_MIN) errs.next = `Use at least ${PASSWORD_MIN} characters.`;
    if (next !== confirm) errs.confirm = 'The two new passwords don’t match.';
    if (next && next === current) errs.next = 'Choose a password different from the current one.';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    setBusy(true);
    try {
      const u = await api.changePassword(current, next);
      setUser(u);
      nav(u.role === 'admin' ? '/admin' : '/athletes', { replace: true });
    } catch (err) {
      setErrors({ form: errorMessage(err) });
      setBusy(false);
    }
  };

  return (
    <div className="app">
      <header className="plainbar">
        <span className="brand">Stridewise</span>
        <span className="bar-title" />
        <LogoutButton />
      </header>
      <main className="page page-form" id="main">
        <div className="stack-2">
          <h1 className="title">{forced ? 'Set your own password' : 'Change password'}</h1>
          <p className="small">
            {forced
              ? 'You signed in with a one-time password. Choose your own before you continue.'
              : 'Other devices signed in to this account will be logged out.'}
          </p>
        </div>
        <form className="card card-gap" onSubmit={submit} noValidate>
          <Field
            label={forced ? 'One-time password' : 'Current password'}
            type="password"
            autoComplete="current-password"
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            required
          />
          <Field
            label="New password"
            type="password"
            autoComplete="new-password"
            value={next}
            onChange={(e) => setNext(e.target.value)}
            hint={`At least ${PASSWORD_MIN} characters. A short phrase is easier to remember.`}
            error={errors.next}
            required
          />
          <Field label="New password again" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} error={errors.confirm} required />
          {errors.form && (
            <p className="error-text" role="alert">
              {errors.form}
            </p>
          )}
          <div className="row">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'Saving…' : 'Save password'}
            </button>
            {!forced && (
              <Link to={user?.role === 'admin' ? '/admin' : '/account'} className="btn btn-quiet">
                Cancel
              </Link>
            )}
          </div>
        </form>
      </main>
    </div>
  );
}
