import { Link } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';
import { LogoutButton, MobileBar } from '../components/Layout';
import { fmtDate, useDocumentTitle } from '../lib/useAsync';

export function AccountPage() {
  useDocumentTitle('Account');
  const { user } = useAuth();
  if (!user) return null;
  return (
    <>
      <MobileBar />
      <main className="page page-form" id="main">
        <h1 className="page-title">Account</h1>
        <section className="card card-gap">
          <dl className="facts">
            <dt>Name</dt>
            <dd>{user.name}</dd>
            <dt>Email</dt>
            <dd>{user.email}</dd>
            <dt>Role</dt>
            <dd>{user.role}</dd>
            <dt>Last login</dt>
            <dd>{user.lastLoginAt ? fmtDate(user.lastLoginAt) : '—'}</dd>
          </dl>
          <div className="row">
            <Link to="/change-password" className="btn">
              Change password
            </Link>
            <LogoutButton className="btn btn-quiet" />
          </div>
        </section>
        <section className="card">
          <h2 className="heading">About the measurements</h2>
          <p className="small">
            Stridewise is a coaching aid, not a medical device. Measurements come from a single phone camera and are approximate; each one shows how
            confident the measurement is. Video is analysed on this device and is only stored if you choose to keep it.
          </p>
          <Link to="/lab" className="small">
            Open the engine lab
          </Link>
        </section>
      </main>
    </>
  );
}
