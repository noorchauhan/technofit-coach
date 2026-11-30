import { NavLink, Link, Outlet, useNavigate } from 'react-router-dom';
import { InstallPrompt } from './InstallPrompt';
import type { ReactNode } from 'react';
import { useAuth } from '../auth/AuthContext';
import { BackIcon } from './ui';
import { TabBar } from './v2';

function LogoutButton({ className }: { className?: string }) {
  const { logout } = useAuth();
  const nav = useNavigate();
  return (
    <button
      type="button"
      className={className ?? 'link-btn'}
      onClick={async () => {
        await logout();
        nav('/login', { replace: true });
      }}
    >
      Log out
    </button>
  );
}

/** Desktop top nav for coaches (hidden below 900 px). */
export function AppNav() {
  const { user } = useAuth();
  return (
    <nav className="topnav" aria-label="Main">
      <Link to="/athletes" className="brand">
        Stridewise
      </Link>
      <NavLink to="/athletes">Athletes</NavLink>
      <span className="spacer" />
      <Link to="/analyse" className="btn btn-primary btn-small">
        New analysis
      </Link>
      <NavLink to="/account" className="small">
        Coach {user?.name}
      </NavLink>
      <LogoutButton />
    </nav>
  );
}

/** Mobile bottom tab bar: Athletes, Analyse, Account. */
export function MobileTabBar() {
  return (
    <nav className="tabbar" aria-label="Main">
      <NavLink to="/athletes">Athletes</NavLink>
      <NavLink to="/analyse">Analyse</NavLink>
      <NavLink to="/account">Account</NavLink>
    </nav>
  );
}

/** Mobile top bar: back arrow, title, optional action (hidden from 900 px). */
export function MobileBar({ back, backLabel, title, action }: { back?: string; backLabel?: string; title?: string; action?: ReactNode }) {
  return (
    <header className="mobilebar">
      {back ? (
        <Link to={back} className="icon-btn" aria-label={backLabel ?? 'Back'}>
          <BackIcon />
        </Link>
      ) : (
        <Link to="/athletes" className="brand">
          Stridewise
        </Link>
      )}
      <span className="bar-title">{back ? title : ''}</span>
      {action}
    </header>
  );
}

export function CoachShell() {
  return (
    <div className="app">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <AppNav />
      <InstallPrompt />
      <Outlet />
      <MobileTabBar />
    </div>
  );
}

export function AdminShell() {
  return (
    <div className="app">
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <nav className="topnav topnav-dark admin-nav" aria-label="Admin">
        <span className="brand">Stridewise</span>
        <span className="chip chip-volt">Admin</span>
        <NavLink to="/admin" end>
          Coaches
        </NavLink>
        <NavLink to="/admin/plans">Plans</NavLink>
        <NavLink to="/admin/bands">Reference ranges</NavLink>
        <NavLink to="/admin/drills">Drill library</NavLink>
        <NavLink to="/admin/settings">AI settings</NavLink>
        <NavLink to="/admin/activity">Activity</NavLink>
        <span className="spacer" />
        <LogoutButton />
      </nav>
      <AdminMobileNav />
      <Outlet />
    </div>
  );
}

function AdminMobileNav() {
  return (
    <div className="admin-mobile-group">
      <header className="mobilebar admin-mobilebar">
        <span className="brand">Stridewise</span>
        <span className="chip chip-volt">Admin</span>
        <span className="bar-title" />
        <LogoutButton />
      </header>
      <TabBar
        ariaLabel="Admin sections"
        items={[
          { label: 'Coaches', to: '/admin', end: true },
          { label: 'Plans', to: '/admin/plans' },
          { label: 'Ranges', to: '/admin/bands' },
          { label: 'Drills', to: '/admin/drills' },
          { label: 'AI', to: '/admin/settings' },
          { label: 'Activity', to: '/admin/activity' },
        ]}
      />
    </div>
  );
}

export { LogoutButton };
