import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { AdminShell, CoachShell } from './components/Layout';
import { Loading } from './components/ui';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginPage } from './routes/LoginPage';
import { ChangePasswordPage } from './routes/ChangePasswordPage';
import { AthletesPage } from './routes/AthletesPage';
import { AthleteFormPage } from './routes/AthleteFormPage';
import { AthletePage } from './routes/AthletePage';
import { ReportPage, RunIndex } from './routes/ReportPage';
import { Workspace } from './routes/Workspace';
import { RunSummary } from './routes/run/RunSummary';
import { RunMeasures } from './routes/run/RunMeasures';
import { RunVideo } from './routes/run/RunVideo';
import { RunDrills } from './routes/run/RunDrills';
import { MetricPage } from './routes/MetricPage';
import { SharePage } from './routes/SharePage';
import { AccountPage } from './routes/AccountPage';
import { HelpPage, PrivacyPage } from './routes/InfoPages';
import { ComponentsLab } from './routes/ComponentsLab';
import { NotFoundPage } from './routes/NotFoundPage';
import { CoachesPage } from './routes/admin/CoachesPage';
import { BandsPage } from './routes/admin/BandsPage';
import { DrillsPage } from './routes/admin/DrillsPage';
import { SettingsPage } from './routes/admin/SettingsPage';
import { PlansPage } from './routes/admin/PlansPage';
import { ActivityPage } from './routes/admin/ActivityPage';

// The analysis engine (pose model, decoder) loads only when a coach starts an analysis.
const AnalysePage = lazy(() => import('./routes/AnalysePage'));
const LabPage = lazy(() => import('./routes/LabPage'));
const LabelPage = lazy(() => import('./routes/LabelPage'));

function FullPageLoading() {
  return (
    <main className="page" id="main">
      <Loading />
    </main>
  );
}

function RequireAuth({ role, children }: { role?: 'admin' | 'coach'; children: ReactNode }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <FullPageLoading />;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (user.mustChangePassword && loc.pathname !== '/change-password') return <Navigate to="/change-password" replace />;
  if (role && user.role !== role) return <Navigate to={user.role === 'admin' ? '/admin' : '/athletes'} replace />;
  return <>{children}</>;
}

function Home() {
  const { user, loading } = useAuth();
  if (loading) return <FullPageLoading />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'admin' ? '/admin' : '/athletes'} replace />;
}

export function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <Suspense fallback={<FullPageLoading />}>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/share/:token" element={<SharePage />} />
              <Route path="/help" element={<HelpPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route
                path="/change-password"
                element={
                  <RequireAuth>
                    <ChangePasswordPage />
                  </RequireAuth>
                }
              />
              <Route
                element={
                  <RequireAuth role="coach">
                    <CoachShell />
                  </RequireAuth>
                }
              >
                {/* squad, athlete and run: one screen each on phones, three columns from 1024 px */}
                <Route element={<Workspace />}>
                  <Route path="/athletes" element={<AthletesPage />} />
                  <Route path="/athletes/:id" element={<AthletePage />} />
                  <Route path="/analyses/:id" element={<ReportPage />}>
                    <Route index element={<RunIndex />} />
                    <Route path="summary" element={<RunSummary />} />
                    <Route path="measures" element={<RunMeasures />} />
                    <Route path="video" element={<RunVideo />} />
                    <Route path="drills" element={<RunDrills />} />
                  </Route>
                </Route>
                <Route path="/athletes/new" element={<AthleteFormPage />} />
                <Route path="/athletes/:id/edit" element={<AthleteFormPage />} />
                <Route path="/analyse" element={<AnalysePage />} />
                <Route path="/analyses/:id/metric/:key" element={<MetricPage />} />
                <Route path="/account" element={<AccountPage />} />
              </Route>
              <Route
                element={
                  <RequireAuth role="admin">
                    <AdminShell />
                  </RequireAuth>
                }
              >
                <Route path="/admin" element={<CoachesPage />} />
                <Route path="/admin/plans" element={<PlansPage />} />
                <Route path="/admin/bands" element={<BandsPage />} />
                <Route path="/admin/drills" element={<DrillsPage />} />
                <Route path="/admin/settings" element={<SettingsPage />} />
                <Route path="/admin/activity" element={<ActivityPage />} />
              </Route>
              {/* Engine lab and labelling tools (developer tools; save nothing to the server): open during development,
                  admin-only in production so coaches never land in them. */}
              <Route path="/lab" element={import.meta.env.DEV ? <LabPage /> : <RequireAuth role="admin"><LabPage /></RequireAuth>} />
              <Route path="/lab/components/*" element={<RequireAuth role="admin"><ComponentsLab /></RequireAuth>} />
              <Route path="/lab/label" element={import.meta.env.DEV ? <LabelPage /> : <RequireAuth role="admin"><LabelPage /></RequireAuth>} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
