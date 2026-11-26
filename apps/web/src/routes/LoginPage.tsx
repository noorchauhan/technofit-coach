import { useState, type FormEvent } from 'react';
import { Navigate, useLocation, useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { errorMessage } from '../api/client';
import { Field } from '../components/ui';
import { useDocumentTitle } from '../lib/useAsync';

export function LoginPage() {
  useDocumentTitle('Log in');
  const { user, login } = useAuth();
  const nav = useNavigate();
  const loc = useLocation() as { state?: { from?: string } };
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user && !busy) return <Navigate to={user.mustChangePassword ? '/change-password' : user.role === 'admin' ? '/admin' : '/athletes'} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('Enter your username or email, and your password.');
      return;
    }
    setBusy(true);
    try {
      const u = await login(email.trim(), password);
      const dest = u.mustChangePassword ? '/change-password' : u.role === 'admin' ? '/admin' : loc.state?.from && !loc.state.from.startsWith('/admin') ? loc.state.from : '/athletes';
      nav(dest, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  };

  return (
    <div className="login">
      <section className="login-brand">
        <svg className="arcs" viewBox="0 0 400 400" aria-hidden="true">
          <g fill="none" strokeOpacity=".35" strokeWidth="2">
            <circle cx="400" cy="0" r="120" />
            <circle cx="400" cy="0" r="160" />
            <circle cx="400" cy="0" r="200" />
            <circle cx="400" cy="0" r="240" />
          </g>
          <circle className="sun" cx="400" cy="0" r="80" />
        </svg>
        <span className="brand-word">Stridewise</span>
        <p>Film a runner, see their form measured, and get coaching notes you can use at the next session.</p>
      </section>
      <main className="login-main" id="main">
        <form className="login-form" onSubmit={submit} noValidate>
          <h1 className="title">Log in to your coach account</h1>
          <Field
            label="Username or email"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Field
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn btn-primary btn-block" disabled={busy}>
            {busy ? 'Logging in…' : 'Log in'}
          </button>
          <p className="small">
            Accounts are created by your administrator; there is no sign-up. Forgotten your password? Ask your administrator to reset it.
          </p>
          <p className="small">
            <Link to="/help">Help</Link> · <Link to="/privacy">Privacy notice</Link>
          </p>
        </form>
      </main>
    </div>
  );
}
