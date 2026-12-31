/**
 * Screen F: what the athlete sees at /share/:token, written to them. One thing to work on, their drills,
 * their progress, and their numbers and key moments one tap away. No surname, coach notes, ranges or
 * confidence (the server never sends them).
 */
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { EVENT_LABEL, KEYFRAME_NAME, STATE_WORD, formatValue, type SharedReport } from '@stridewise/shared';
import { api } from '../api/client';
import { ErrorState, Loading } from '../components/ui';
import { SkeletonStage } from '../components/SkeletonStage';
import { useKeypoints } from '../components/report';
import { ListRow, Status } from '../components/v2';
import { fmtDate, useAsync, useDocumentTitle } from '../lib/useAsync';
import { toneOf } from './run/RunSummary';

const KF_LABEL = KEYFRAME_NAME;
const PROGRESS = {
  improving: { tone: 'within' as const, label: 'Improving' },
  no_change: { tone: 'close' as const, label: 'Holding steady' },
  slipping: { tone: 'outside' as const, label: 'Slipping a little' },
};

/** Drill ticks live in this browser only (not an account, not sent anywhere). */
function useTicks(token: string) {
  const key = `stridewise-drills-${token.slice(0, 16)}`;
  const [ticks, setTicks] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(key) ?? '[]') as string[];
    } catch {
      return [];
    }
  });
  const toggle = (id: string) =>
    setTicks((t) => {
      const next = t.includes(id) ? t.filter((x) => x !== id) : [...t, id];
      try {
        localStorage.setItem(key, JSON.stringify(next));
      } catch {
        /* private mode: ticks last for this visit */
      }
      return next;
    });
  return { ticks, toggle };
}

/** A jump is filmed from far away: show the athlete close up, with the stills and the drawn figure to play through. */
function JumpMoments({ d, token }: { d: SharedReport; token: string }) {
  const { kp, err } = useKeypoints(`/api/share/${encodeURIComponent(token)}/keypoints`);
  const frames = d.keyframes.map((k) => ({ ...k, frame: k.frame ?? 0, tMs: k.tMs ?? 0 }));
  return (
    <>
      <SkeletonStage keypoints={kp} keyframes={frames} events={[]} view="side" close />
      {err && <p className="small">The moments could not be loaded: {err}</p>}
    </>
  );
}

function AthleteView({ d, token }: { d: SharedReport; token: string }) {
  const { ticks, toggle } = useTicks(token);
  const [numbers, setNumbers] = useState(false);
  const [moments, setMoments] = useState(false);
  return (
    <main className="page share-page" id="main">
      <header className="stack-2">
        <span className="mono">{fmtDate(d.createdAt)}</span>
        <h1 className="share-title">{d.athleteFirstName}, here is your one thing</h1>
      </header>

      {d.focus ? (
        <section className="focus-ink" aria-labelledby="month-h">
          <span className="label" id="month-h">
            This month
          </span>
          <h2 className="focus-ink-title">{d.focus.headline}</h2>
          {d.focus.why && <p className="focus-ink-cue">{d.focus.why}</p>}
          {d.focus.cue && <p className="focus-ink-cue">Think: “{d.focus.cue}”</p>}
        </section>
      ) : (
        <section className="focus-ink">
          <span className="label">This month</span>
          <h2 className="focus-ink-title">Your coach will talk you through this {d.event === 'running' ? 'run' : 'jump'}.</h2>
        </section>
      )}

      {d.drills.length > 0 && (
        <section aria-labelledby="drills-h">
          <h2 id="drills-h" className="heading">
            Your drills
          </h2>
          <ul className="drill-checklist" role="list">
            {d.drills.map((x) => (
              <li key={x.id}>
                <label className="drill-check">
                  <input type="checkbox" checked={ticks.includes(x.id)} onChange={() => toggle(x.id)} />
                  <span>
                    <strong>{x.title}</strong>
                    <span className="small">{x.description}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.progress && (
        <section className="card" aria-labelledby="prog-h">
          <h2 id="prog-h" className="heading">
            Your progress
          </h2>
          <span className="small">Since {fmtDate(d.progress.since)}</span>
          {d.progress.changes.map((c) => (
            <div key={c.key} className="row-between since-row">
              <span>{c.label}</span>
              <span className="mono">
                {formatValue(c.key, c.from)} to {formatValue(c.key, c.to)}
                {c.unit ? ` ${c.unit}` : ''}
              </span>
            </div>
          ))}
          <Status tone={PROGRESS[d.progress.status].tone} label={PROGRESS[d.progress.status].label} />
        </section>
      )}

      <section aria-label="More">
        <ListRow title="See your numbers" detail={`${d.measures.length} measures`} onClick={() => setNumbers((v) => !v)} expanded={numbers} />
        {numbers && (
          <div className="share-numbers">
            {d.measures.map((m) => (
              <div key={m.key} className="row-between since-row">
                <span>{m.label}</span>
                <span className="share-measure">
                  <span className="mono">
                    {m.display}
                    {m.unit && m.key !== 'foot_strike_pattern' ? ` ${m.unit}` : ''}
                  </span>
                  <Status tone={toneOf(m.state)} label={STATE_WORD[m.state]} />
                </span>
              </div>
            ))}
          </div>
        )}
        {d.keyframes.length > 0 && (
          <>
            <ListRow title="Watch your key moments" detail={d.event === 'running' ? 'Foot strike, midstance and toe-off' : 'Take-off and landing'} onClick={() => setMoments((v) => !v)} expanded={moments} />
            {moments && d.event !== 'running' && <JumpMoments d={d} token={token} />}
            {moments && d.event === 'running' && (
              <div className="share-moments">
                {d.keyframes.map((k) => (
                  <figure key={k.label}>
                    <img src={k.url} alt={`${KF_LABEL[k.label]}, ${k.foot === 'L' ? 'left' : 'right'} foot`} loading="lazy" />
                    <figcaption className="small">{KF_LABEL[k.label]}</figcaption>
                  </figure>
                ))}
              </div>
            )}
          </>
        )}
      </section>

      <footer className="small share-foot">
        Shared by your coach{d.coachFirstName ? `, ${d.coachFirstName}` : ''}. This link expires {fmtDate(d.expiresAt)}. A coaching aid, not medical advice.
      </footer>
    </main>
  );
}

export function SharePage() {
  const { token = '' } = useParams();
  const r = useAsync(() => api.sharedReport(token), [token]);
  useDocumentTitle(r.data ? `${r.data.athleteFirstName}, your ${r.data.event === 'running' ? 'running' : EVENT_LABEL[r.data.event].toLowerCase()}` : 'Your report');
  const d = r.data;
  return (
    <div className="app">
      <header className="plainbar">
        <span className="brand">Stridewise</span>
        <span className="bar-title" />
        {d?.coachFirstName && <span className="small">from Coach {d.coachFirstName}</span>}
      </header>
      {r.loading && (
        <main className="page" id="main">
          <Loading label="Loading" />
        </main>
      )}
      {r.error && (
        <main className="page" id="main">
          <ErrorState message={r.error.includes('not') || r.error.includes('Not') ? 'This link has expired or doesn’t exist. Ask your coach for a new one.' : r.error} />
        </main>
      )}
      {d && <AthleteView d={d} token={token} />}
    </div>
  );
}
