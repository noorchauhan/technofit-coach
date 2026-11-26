/**
 * Screen B: coach home. Who needs attention? Search, three filters, and groups (Retest due, Recently filmed,
 * Not filmed yet). A row is a name, one date line and one status. Hidden: pace, goals, focus, totals.
 */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Athlete } from '@stridewise/shared';
import { api } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { MobileBar } from '../components/Layout';
import { EmptyState, ErrorState } from '../components/ui';
import { Chip, ChipGroup, ListRow } from '../components/v2';
import { STATUS } from '../components/athleteStatus';
import { firstName, fmtShortDate, useAsync, useDocumentTitle } from '../lib/useAsync';

type Filter = 'all' | 'retest' | 'new';

export function groupAthletes(list: Athlete[]) {
  const retest = list.filter((a) => a.analysisCount > 0 && a.retestDue);
  const recent = list.filter((a) => a.analysisCount > 0 && !a.retestDue).sort((a, b) => (b.lastRunAt ?? 0) - (a.lastRunAt ?? 0));
  const notFilmed = list.filter((a) => a.analysisCount === 0);
  return { retest, recent, notFilmed };
}

function AthleteRow({ a }: { a: Athlete }) {
  const st = STATUS[a.status];
  return (
    <ListRow
      to={`/athletes/${a.id}`}
      title={a.name}
      detail={a.lastRunAt ? `Last run ${fmtShortDate(a.lastRunAt)}` : `Added ${fmtShortDate(a.createdAt)}`}
      status={{ tone: st.tone, label: st.label }}
    />
  );
}

/** Coach home body without the page chrome, reused as column 1 of the desktop workspace. */
export function SquadList({ athletes, selectedId, compact = false }: { athletes: Athlete[]; selectedId?: string; compact?: boolean }) {
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const g = useMemo(() => groupAthletes(athletes), [athletes]);
  const match = (a: Athlete) => !q.trim() || a.name.toLowerCase().includes(q.trim().toLowerCase());
  const groups = (
    [
      ['retest', 'Retest due', g.retest],
      ['recent', 'Recently filmed', g.recent],
      ['new', 'Not filmed yet', g.notFilmed],
    ] as const
  )
    .filter(([k]) => filter === 'all' || (filter === 'retest' ? k === 'retest' : k === 'new'))
    .map(([k, label, list]) => [k, label, list.filter(match)] as const)
    .filter(([, , list]) => list.length > 0);
  const anyShown = groups.some(([, , l]) => l.length);

  return (
    <div className="stack squad">
      <div className="field">
        <label htmlFor="squad-search" className="visually-hidden">
          Search athletes
        </label>
        <input id="squad-search" type="search" placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
      </div>
      {!compact && (
        <ChipGroup label="Show athletes">
          <Chip label="All" count={athletes.length} active={filter === 'all'} onClick={() => setFilter('all')} />
          <Chip label="Retest due" count={g.retest.length} active={filter === 'retest'} onClick={() => setFilter('retest')} />
          <Chip label="Not filmed" count={g.notFilmed.length} active={filter === 'new'} onClick={() => setFilter('new')} />
        </ChipGroup>
      )}
      {!anyShown && <p className="small">{q.trim() ? `No athlete called “${q.trim()}”.` : 'Nobody in this group.'}</p>}
      {groups.map(([k, label, list]) => (
        <section key={k} aria-label={label}>
          <span className="label">{label}</span>
          <div>
            {list.map((a) =>
              selectedId !== undefined ? (
                <ListRow
                  key={a.id}
                  to={`/athletes/${a.id}`}
                  title={a.name}
                  detail={a.lastRunAt ? `Last run ${fmtShortDate(a.lastRunAt)}` : `Added ${fmtShortDate(a.createdAt)}`}
                  status={{ tone: STATUS[a.status].tone, label: STATUS[a.status].label }}
                  selected={a.id === selectedId}
                />
              ) : (
                <AthleteRow key={a.id} a={a} />
              ),
            )}
          </div>
        </section>
      ))}
    </div>
  );
}

export function AthletesPage() {
  useDocumentTitle('Athletes');
  const { user } = useAuth();
  const { data, error, loading, reload } = useAsync(() => api.athletes(), []);
  const athletes = data ?? [];

  return (
    <>
      <MobileBar
        action={
          user ? (
            <Link to="/account" className="account-chip" aria-label={`Account: ${user.name}`}>
              {firstName(user.name)}
            </Link>
          ) : null
        }
      />
      <main className="page squad-page" id="main">
        <header className="squad-head">
          <h1 className="page-title">Athletes</h1>
          {data && <span className="mono">{athletes.length} in your squad</span>}
        </header>
        {loading && !data && (
          <div aria-busy="true" aria-label="Loading athletes">
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton-row" />
            ))}
          </div>
        )}
        {error && <ErrorState message={error} onRetry={reload} />}
        {data && athletes.length === 0 && (
          <EmptyState
            title="No athletes yet"
            action={
              <Link to="/athletes/new" className="btn btn-primary">
                Add your first athlete
              </Link>
            }
          >
            <ol className="first-run" aria-label="Getting started">
              <li>
                <strong>Add an athlete</strong>
                <span>Their height and their consent.</span>
              </li>
              <li>
                <strong>Film 8 to 15 seconds</strong>
                <span>From the side, phone still at hip height, 3 to 4 m away.</span>
              </li>
              <li>
                <strong>Read the report</strong>
                <span>Start with “In plain words” and the one focus.</span>
              </li>
            </ol>
            <Link to="/help" className="small">
              Filming tips and help
            </Link>
          </EmptyState>
        )}
        {athletes.length > 0 && (
          <>
            <SquadList athletes={athletes} />
            <div className="squad-actions">
              <Link to="/analyse" className="btn btn-primary">
                New analysis
              </Link>
              <Link to="/athletes/new" className="btn">
                Add athlete
              </Link>
            </div>
          </>
        )}
      </main>
    </>
  );
}
