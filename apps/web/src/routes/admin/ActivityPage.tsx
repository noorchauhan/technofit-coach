import { api } from '../../api/client';
import { metricName } from '@stridewise/shared';
import { ErrorState, Loading } from '../../components/ui';
import { dayHeading, fmtDate, fmtTime, useAsync, useDocumentTitle } from '../../lib/useAsync';

/** Readable wording for audit-log actions. Unknown codes fall back to the code itself. */
const ACTION: Record<string, string> = {
  login: 'Signed in',
  login_failed: 'Failed sign-in',
  logout: 'Signed out',
  password_change: 'Changed password',
  weak_password_forced_change: 'Asked to replace a short password',
  email_change: 'Changed email',
  profile_update: 'Changed name',
  user_create: 'Created a coach account',
  user_deactivate: 'Deactivated an account',
  user_reactivate: 'Reactivated an account',
  user_reset_password: 'Issued a one-time password',
  user_delete: 'Deleted an account',
  admin_reset_cli: 'Admin password reset from the server',
  athlete_delete: 'Deleted an athlete',
  athlete_export: 'Downloaded an athlete’s data',
  analysis_delete: 'Deleted an analysis',
  share_create: 'Shared a report',
  share_revoke: 'Withdrew a share link',
  band_update: 'Changed a reference range',
  plan_change: 'Changed a coach’s plan',
  allowance_change: 'Changed a coach’s AI notes number',
  plan_update: 'Changed a plan',
  bands_update: 'Changed reference ranges',
  client_error: 'A screen hit an error',
  server_error: 'Server error',
};

type Usage = { id: string; name: string; email: string; active: number; lastLoginAt: number | null; athletes: number; analysesTotal: number; analysesMonth: number; aiNotesMonth: number; lastAnalysisAt: number | null };
type Event = { at: number; action: string; targetType: string | null; targetId: string | null; detail?: string | null; actor: string | null };

function target(e: Event) {
  if ((e.action === 'client_error' || e.action === 'server_error') && e.targetId) return e.targetId;
  if (e.targetType === 'reference_band' && e.targetId) {
    const [k, v] = e.targetId.split(':');
    return `${metricName(k)} (${v} view)`;
  }
  return '';
}

/** Admin: how each coach uses the app this month, and what happened recently. */
export function ActivityPage() {
  useDocumentTitle('Activity');
  const res = useAsync(() => api.activity(), []);
  const usage = (res.data?.usage ?? []) as Usage[];
  const events = (res.data?.events ?? []) as Event[];
  const days = new Map<string, Event[]>();
  for (const e of events) days.set(dayHeading(e.at), [...(days.get(dayHeading(e.at)) ?? []), e]);

  return (
    <main className="page" id="main">
      <h1 className="page-title">Activity</h1>
      {res.loading && <Loading />}
      {res.error && <ErrorState message={res.error} onRetry={res.reload} />}
      {res.data && (
        <>
          <section className="card card-gap" aria-labelledby="use-h">
            <h2 id="use-h" className="heading">
              Coaches this month
            </h2>
            {usage.length === 0 ? (
              <p className="small">No coach accounts yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="table table-stack">
                  <thead>
                    <tr>
                      <th scope="col">Coach</th>
                      <th scope="col">Athletes</th>
                      <th scope="col">Analyses this month</th>
                      <th scope="col">AI notes this month</th>
                      <th scope="col">Last analysis</th>
                    </tr>
                  </thead>
                  <tbody>
                    {usage.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <strong>{u.name}</strong>
                          {!u.active && <span className="small"> · deactivated</span>}
                          <br />
                          <span className="small">{u.email}</span>
                        </td>
                        <td data-label="Athletes" className="mono">
                          {u.athletes}
                        </td>
                        <td data-label="Analyses this month" className="mono">
                          {u.analysesMonth} <span className="small">of {u.analysesTotal}</span>
                        </td>
                        <td data-label="AI notes this month" className="mono">
                          {u.aiNotesMonth}
                        </td>
                        <td data-label="Last analysis" className={u.lastAnalysisAt ? 'mono' : 'small'}>
                          {u.lastAnalysisAt ? fmtDate(u.lastAnalysisAt) : 'None yet'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
          <section className="stack" aria-labelledby="log-h">
            <h2 id="log-h" className="title">
              Recent activity
            </h2>
            <p className="small">Who did what and when. The last 150 events; nothing here contains athlete details.</p>
            {[...days.entries()].map(([day, list]) => (
              <section key={day} className="run-day" aria-label={day}>
                <h3 className="label">{day}</h3>
                <ul className="run-list" role="list">
                  {list.map((e, i) => (
                    <li key={i} className="run-row log-row">
                      <span className="run-time mono">{fmtTime(e.at)}</span>
                      <span className="run-main">
                        <span className="run-view">
                          {ACTION[e.action] ?? e.action}
                          {target(e) ? `: ${target(e)}` : ''}
                          {e.detail ? ` (${e.detail})` : ''}
                        </span>
                        <span className="run-focus">{e.actor ?? 'System or signed-out user'}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </section>
        </>
      )}
    </main>
  );
}
