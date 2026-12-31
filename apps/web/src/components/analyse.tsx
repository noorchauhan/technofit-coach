import { useEffect, useRef, useState } from 'react';
import type { QualityCheck } from '@stridewise/biomech';
import type { AnalysisEvent } from '@stridewise/shared';
import type { LiveFrame, Progress } from '../engine/run';
import { clearStage, drawSkeleton, nearSideOf } from '../lib/draw';

const GUIDE = {
  side: [
    'Camera square-on to the runner, at hip height, 3 to 4 m away.',
    'Keep it still: tripod, or rest it on a bench.',
    'Slow-motion mode, 120 fps or more. 60 fps is the minimum.',
    'Whole body in frame, feet included, for at least 6 strides.',
    'One person in shot, even light, fitted clothing if possible.',
  ],
  back: [
    'Camera directly behind the runner, at hip height.',
    'Keep it still: tripod, or rest it on a bench.',
    '60 fps or more.',
    'Whole body in frame, both feet included, for 8 to 15 seconds.',
    'One person in shot, even light, fitted clothing if possible.',
  ],
};

const JUMP_GUIDE = {
  long_jump: [
    'Phone on a tripod, landscape, level with the take-off board and square-on to the runway.',
    'Stand 10 to 15 m back, so the last three steps and the whole landing fit in the picture.',
    'Do not turn or move the phone to follow the athlete.',
    'Slow-motion mode, 120 fps or more, in HD or 4K. 60 fps is the minimum.',
    'Put two cones a measured distance apart, in line with the run. 5 m works well.',
    'Trim the clip to one jump, a few seconds long.',
  ],
  triple_jump: [
    'Phone on a tripod, landscape, level with the middle of the jump and square-on to the runway.',
    'Stand 18 to 25 m back, so the last two steps, all three phases and the landing fit in the picture.',
    'Do not turn or move the phone to follow the athlete.',
    'Slow-motion mode, 120 fps or more, in 4K if you can: the athlete is small from here.',
    'Put two cones a measured distance apart, in line with the run. 10 m works well.',
    'Trim the clip to one jump, a few seconds long.',
  ],
};

function JumpGuide({ event }: { event: 'long_jump' | 'triple_jump' }) {
  const triple = event === 'triple_jump';
  const feet = triple ? [70, 132, 180] : [128];
  return (
    <section className="card card-gap" aria-labelledby="guide-h">
      <h2 id="guide-h" className="label">
        Filming a {triple ? 'triple jump' : 'long jump'}
      </h2>
      <svg viewBox="0 0 320 170" role="img" aria-label={`Top-down diagram: the phone stands ${triple ? '18 to 25' : '10 to 15'} metres to the side of the runway, pointing straight at the ${triple ? 'middle of the jump' : 'take-off board'}, with the pit in view`} className="guide-diagram">
        <line x1="10" y1="40" x2="236" y2="40" className="g-lane" strokeWidth="2" strokeDasharray="8 6" />
        <rect x="238" y="22" width="72" height="36" rx="3" className="g-lane" fill="none" strokeWidth="2" />
        <text x="262" y="44" className="g-text">pit</text>
        {feet.map((x, i) => (
          <circle key={x} cx={x} cy="40" r={i ? 5 : 8} className="g-runner" />
        ))}
        <text x={feet[0] - 18} y="20" className="g-text">board</text>
        <rect x="148" y="132" width="24" height="16" rx="3" className="g-phone" />
        <line x1="160" y1="130" x2="160" y2="56" className="g-ink" strokeWidth="2" markerEnd="url(#arrow-j)" />
        <line x1="152" y1="130" x2="20" y2="58" className="g-lane" strokeWidth="1" strokeDasharray="4 4" />
        <line x1="168" y1="130" x2="304" y2="64" className="g-lane" strokeWidth="1" strokeDasharray="4 4" />
        <text x="168" y="98" className="g-text">{triple ? '18 to 25 m' : '10 to 15 m'}</text>
        <text x="180" y="145" className="g-text">phone on a tripod</text>
        <defs>
          <marker id="arrow-j" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" className="g-fill" />
          </marker>
        </defs>
      </svg>
      <ul className="checks" role="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {JUMP_GUIDE[event].map((t) => (
          <li key={t} className="check">
            <span className="dot dot-ink" aria-hidden="true" />
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FilmingGuide({ view, event = 'running' }: { view: 'side' | 'back'; event?: AnalysisEvent }) {
  return event === 'running' ? <RunGuide view={view} /> : <JumpGuide event={event} />;
}

function RunGuide({ view }: { view: 'side' | 'back' }) {
  return (
    <section className="card card-gap" aria-labelledby="guide-h">
      <h2 id="guide-h" className="label">
        Filming the {view} view
      </h2>
      <svg viewBox="0 0 320 150" role="img" aria-label={view === 'side' ? 'Top-down diagram: the phone sits 3 to 4 metres to the side of the running line, pointing straight at it' : 'Top-down diagram: the phone sits directly behind the runner on the running line'} className="guide-diagram">
        <line x1="20" y1="40" x2="300" y2="40" className="g-lane" strokeWidth="2" strokeDasharray="8 6" />
        <text x="20" y="28" className="g-text">running line</text>
        {view === 'side' ? (
          <>
            <circle cx="160" cy="40" r="10" className="g-runner" />
            <rect x="148" y="112" width="24" height="16" rx="3" className="g-phone" />
            <line x1="160" y1="110" x2="160" y2="54" className="g-ink" strokeWidth="2" markerEnd="url(#arrow)" />
            <text x="178" y="88" className="g-text">3 to 4 m</text>
            <text x="180" y="124" className="g-text">phone, hip height</text>
          </>
        ) : (
          <>
            <circle cx="200" cy="40" r="10" className="g-runner" />
            <rect x="60" y="32" width="16" height="16" rx="3" className="g-phone" />
            <line x1="80" y1="40" x2="186" y2="40" className="g-ink" strokeWidth="2" markerEnd="url(#arrow)" />
            <text x="40" y="74" className="g-text">phone behind, hip height</text>
          </>
        )}
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M0,0 L10,5 L0,10 z" className="g-fill" />
          </marker>
        </defs>
      </svg>
      <ul className="checks" role="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {GUIDE[view].map((t) => (
          <li key={t} className="check">
            <span className="dot dot-ink" aria-hidden="true" />
            <span>{t}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const CHECK_NAME: Record<string, string> = {
  frame_rate: 'Frame rate',
  person_found: 'Runner visible',
  feet_visible: 'Feet visible',
  camera_angle: 'Camera angle',
  camera_shake: 'Camera steady',
  stride_count: 'Strides',
  multiple_people: 'One person',
  camera_still: 'Phone still',
  scale: 'Distance scale',
  contacts: 'Moments',
};
const STATUS_WORD = { pass: 'Passed', warn: 'Check', fail: 'Problem' } as const;
const STATUS_DOT = { pass: 'within', warn: 'close', fail: 'outside' } as const;

export function QualityChecks({ checks, pending }: { checks: QualityCheck[] | null; pending?: boolean }) {
  return (
    <section className="card card-gap" aria-labelledby="checks-h" aria-live="polite">
      <h2 id="checks-h" className="label">
        Video checks
      </h2>
      {pending || !checks ? (
        <p className="small">Checks run once every frame has been read: frame rate, runner and feet visible, camera angle and steadiness, stride count.</p>
      ) : (
        <ul className="checks" role="list" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {checks.map((c) => (
            <li key={c.key} className="check">
              <span className={`dot dot-${STATUS_DOT[c.status]}`} aria-hidden="true" />
              <span>
                <strong>{CHECK_NAME[c.key] ?? c.key}</strong> · {STATUS_WORD[c.status]}. {c.message}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Where the run is after the measuring part: saving the report, storing the video, done. */
export type AfterStage = { stage: 'saving' } | { stage: 'uploading'; pct: number } | { stage: 'done' };

type StepKey = 'prepare' | 'track' | 'measure' | 'moments' | 'save' | 'upload';
const STEP_TEXT: Record<StepKey, string> = {
  prepare: 'Getting ready',
  track: 'Tracking the runner',
  measure: 'Measuring the stride',
  moments: 'Picking the key moments',
  save: 'Building the report',
  upload: 'Storing the video',
};
// share of the bar each step gets; tracking every frame is most of the work
const WEIGHT: Record<StepKey, number> = { prepare: 4, track: 70, measure: 8, moments: 4, save: 8, upload: 6 };

const JUMP_STEP_TEXT: Partial<Record<StepKey, string>> = { track: 'Following the athlete', measure: 'Finding the take-offs' };
const JUMP_TIPS = [
  'Run-up speed is the biggest single part of jump distance.',
  'The athlete is small from this far back, so each frame is searched close up.',
  'Next, you check each touch-down and take-off before anything is measured.',
  'Two marks a known distance apart turn pixels into metres.',
  'There is no single best split of hop, step and jump.',
];

const TIPS = [
  'Cadence counts every step, both feet, over the whole clip.',
  'Foot strike looks at how each foot meets the ground: heel, middle or front.',
  'Knee bend at landing shows how softly each step is absorbed.',
  'Vertical oscillation is how much you bounce up and down with each stride.',
  'Six or more steady strides give the most reliable numbers.',
  'Every measure comes with a confidence, so you know how far to trust it.',
];

/** Keeps the phone screen on while work is running, where the browser allows it. */
function useWakeLock(active: boolean) {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: { release: () => Promise<void> } | null = null;
    let gone = false;
    const take = async () => {
      try {
        lock = await (navigator as Navigator & { wakeLock: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }).wakeLock.request('screen');
        if (!gone) setHeld(true);
      } catch {
        if (!gone) setHeld(false);
      }
    };
    void take();
    // the lock drops when the app is hidden; take it again on return
    const onVis = () => document.visibilityState === 'visible' && void take();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', onVis);
      void lock?.release().catch(() => {});
      setHeld(false);
    };
  }, [active]);
  return held;
}

/** True for a few seconds after the app comes back from the background during the run. */
function useBackFromBackground(active: boolean) {
  const [back, setBack] = useState(false);
  useEffect(() => {
    if (!active) return;
    let hiddenAt = 0;
    let t = 0;
    const onVis = () => {
      if (document.visibilityState === 'hidden') hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > 1500) {
        setBack(true);
        window.clearTimeout(t);
        t = window.setTimeout(() => setBack(false), 7000);
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.clearTimeout(t);
    };
  }, [active]);
  return back;
}

/**
 * The processing screen: live preview with the overlay, one overall progress bar, the steps of the run
 * and what each is doing, an estimate of time left, and a rotating "what we measure" line.
 */
export function ProgressPanel({
  progress,
  live,
  fileName,
  onCancel,
  after,
  withUpload = false,
  jump = false,
}: {
  progress: Progress | null;
  live: LiveFrame | null;
  fileName?: string;
  onCancel?: () => void;
  after?: AfterStage | null;
  withUpload?: boolean;
  jump?: boolean;
}) {
  const tips = jump ? JUMP_TIPS : TIPS;
  const text = (k: StepKey) => (jump ? JUMP_STEP_TEXT[k] : undefined) ?? STEP_TEXT[k];
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shown = useRef<ImageBitmap | null>(null);
  // leg visibility over the frames seen so far decides which side faces the camera (drawn bright)
  const seen = useRef<NonNullable<LiveFrame['pts']>[]>([]);
  // display smoothing for the preview (light exponential blend)
  const smooth = useRef<NonNullable<LiveFrame['pts']> | null>(null);
  // Release a preview frame only when the next one replaces it (or on unmount). Closing it right after
  // drawing broke redraws: this effect re-runs on progress updates, and a closed bitmap cannot be drawn.
  useEffect(() => {
    const next = live?.bitmap ?? null;
    if (shown.current && shown.current !== next) shown.current.close();
    shown.current = next;
  }, [live]);
  useEffect(
    () => () => {
      shown.current?.close();
      shown.current = null;
    },
    [],
  );

  // ----- which step, and how far along -----
  const steps: StepKey[] = ['prepare', 'track', 'measure', 'moments', 'save', ...(withUpload ? (['upload'] as const) : [])];
  const activeKey: StepKey | 'done' =
    after?.stage === 'done'
      ? 'done'
      : after?.stage === 'uploading'
        ? 'upload'
        : after?.stage === 'saving' || progress?.phase === 'done'
          ? 'save'
          : progress?.phase === 'stills'
            ? 'moments'
            : progress?.phase === 'measuring'
              ? 'measure'
              : progress?.phase === 'decoding'
                ? 'track'
                : 'prepare';
  const activeIdx = activeKey === 'done' ? steps.length : steps.indexOf(activeKey);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c || !live) return;
    if (c.width !== live.width || c.height !== live.height) {
      c.width = live.width;
      c.height = live.height;
    }
    const ctx = c.getContext('2d');
    if (!ctx) return;
    clearStage(ctx);
    // a closed ImageBitmap reports width 0; never draw one
    if (live.bitmap && live.bitmap.width > 0) ctx.drawImage(live.bitmap, 0, 0, c.width, c.height);
    if (live.pts && seen.current.length < 400) seen.current.push(live.pts);
    const near = seen.current.length >= 3 ? nearSideOf(seen.current) : undefined;
    let pts = live.pts;
    if (pts && smooth.current && smooth.current.length === pts.length) {
      const prev = smooth.current;
      pts = pts.map((p, i) => (p.v >= 0.3 && prev[i].v >= 0.3 ? { x: p.x * 0.65 + prev[i].x * 0.35, y: p.y * 0.65 + prev[i].y * 0.35, v: p.v } : p));
    }
    smooth.current = pts;
    drawSkeleton(ctx, pts, { nearSide: near, annotateKnee: near, live: activeKey === 'track', label: activeKey === 'track' ? 'Tracking' : undefined });
    // the live tag shows only while frames are being tracked
  }, [live, activeKey]);

  // steps without a frame count creep forward slowly (never past 90% of the step), so the bar never looks stuck
  const [creep, setCreep] = useState(0);
  useEffect(() => {
    setCreep(0);
    if (activeKey === 'track' || activeKey === 'upload' || activeKey === 'done') return;
    const t0 = performance.now();
    const id = window.setInterval(() => setCreep(0.9 * (1 - Math.exp(-(performance.now() - t0) / 2500))), 200);
    return () => window.clearInterval(id);
  }, [activeKey]);
  const within =
    activeKey === 'track' && progress?.total ? Math.min(1, progress.frame / progress.total) : activeKey === 'upload' && after?.stage === 'uploading' ? after.pct / 100 : creep;
  const total = steps.reduce((a, s) => a + WEIGHT[s], 0);
  const doneW = steps.slice(0, Math.max(0, activeIdx)).reduce((a, s) => a + WEIGHT[s], 0);
  const pct = activeKey === 'done' ? 100 : Math.min(99, Math.round(((doneW + (activeIdx >= 0 && activeIdx < steps.length ? WEIGHT[steps[activeIdx]] * within : 0)) / total) * 100));
  const running = activeKey !== 'done';

  // the tab title carries the progress, so it is visible from other tabs too
  useEffect(() => {
    const prev = document.title;
    document.title = running ? `${pct}% · Analysing · Stridewise` : 'Report ready · Stridewise';
    return () => {
      document.title = prev;
    };
  }, [pct, running]);

  const awake = useWakeLock(running);
  const back = useBackFromBackground(running);
  const [tip, setTip] = useState(0);
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setTip((i) => (i + 1) % tips.length), 7000);
    return () => window.clearInterval(id);
  }, [running, tips.length]);

  const detail = (k: StepKey, state: 'done' | 'active' | 'todo') => {
    if (k === 'track' && state === 'active' && progress?.total) return `frame ${progress.frame} of ${progress.total}`;
    if (k === 'track' && state === 'done' && progress?.total) return `${progress.total} frames`;
    if (k === 'upload' && state === 'active' && after?.stage === 'uploading') return `${after.pct}%`;
    if (k === 'prepare' && state === 'active') return 'Opening the video';
    if (k === 'measure' && state === 'active') return jump ? 'Contacts with the ground' : 'Foot strikes, angles and timing';
    if (k === 'moments' && state === 'active') return jump ? 'Take-offs and landing' : 'Foot strike, midstance and toe-off';
    if (k === 'save' && state === 'active') return 'Saving the measurements';
    return '';
  };
  const eta =
    activeKey === 'track'
      ? progress?.etaS != null && progress.etaS > 0.5
        ? `About ${Math.max(1, Math.round(progress.etaS))} s left`
        : 'Working out the time left'
      : activeKey === 'prepare'
        ? 'A few seconds'
        : activeKey === 'upload' && after?.stage === 'uploading'
          ? `${after.pct}% stored`
          : running
            ? 'Almost there'
            : '';
  const heading = activeKey === 'done' ? 'Report ready' : text(activeKey);

  return (
    <section className="stage proc" aria-labelledby="proc-h" aria-busy={running}>
      <div className="row-between">
        <h2 id="proc-h" className="label" style={{ color: 'var(--chalk)' }}>
          {running ? (jump ? 'Analysing the jump' : 'Analysing the run') : 'Done'}
        </h2>
        {onCancel && running && (activeKey === 'prepare' || activeKey === 'track') && (
          <button type="button" className="btn-chip" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>

      <div className="stage-canvas-wrap proc-preview">
        <canvas ref={canvasRef} width={640} height={360} role="img" aria-label="Video frame with the runner’s joints being tracked" />
        {!live && (
          <div className="proc-placeholder" aria-hidden="true">
            <span className="proc-pulse" />
            <span>Preparing the preview</span>
          </div>
        )}
        {activeKey === 'done' && (
          <div className="proc-done" aria-hidden="true">
            <svg viewBox="0 0 48 48" width="64" height="64">
              <circle cx="24" cy="24" r="22" />
              <path d="M14 24.5l7 7 13-14" />
            </svg>
          </div>
        )}
      </div>

      <div className="proc-head">
        <span className="proc-pct" aria-hidden="true">
          {pct}
          <small>%</small>
        </span>
        <span className="proc-now">
          <strong>{heading}</strong>
          <span className="mono">{eta}</span>
        </span>
      </div>
      <div
        className="proc-bar"
        data-running={running}
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuetext={`${pct}%, ${heading}`}
        aria-label="Analysis progress"
      >
        <div className="proc-fill" style={{ transform: `scaleX(${pct / 100})` }} />
        {steps.slice(0, -1).map((s, i) => {
          const at = (steps.slice(0, i + 1).reduce((a, k) => a + WEIGHT[k], 0) / total) * 100;
          return <span key={s} className="proc-tick" style={{ left: `${at}%` }} />;
        })}
      </div>

      <ol className="proc-steps" aria-label="Steps">
        {steps.map((k, i) => {
          const state = i < activeIdx ? 'done' : i === activeIdx ? 'active' : 'todo';
          return (
            <li key={k} data-state={state} aria-current={state === 'active' ? 'step' : undefined}>
              <span className="proc-mark" aria-hidden="true">
                {state === 'done' && (
                  <svg viewBox="0 0 16 16" width="12" height="12">
                    <path d="M3.5 8.5l3 3 6-7" />
                  </svg>
                )}
              </span>
              <span className="proc-step-text">
                <span>{text(k)}</span>
                <span className="mono">{detail(k, state)}</span>
              </span>
              <span className="visually-hidden">{state === 'done' ? ', done' : state === 'active' ? ', in progress' : ', waiting'}</span>
            </li>
          );
        })}
      </ol>

      {back && running && (
        <p className="proc-note" role="status">
          Welcome back. The analysis slows down while the app is in the background; it has carried on from where it was.
        </p>
      )}
      {running && (
        <p className="proc-tip" aria-live="off">
          <span className="label">While you wait</span>
          <span key={tip} className="proc-tip-text">
            {tips[tip]}
          </span>
        </p>
      )}
      <p className="mono proc-foot">
        {fileName ? `${fileName} · ` : ''}
        {running ? (awake ? 'The screen stays on until it’s done.' : 'Keep the app open and the screen on until it’s done.') : 'Opening the report…'}
      </p>
    </section>
  );
}
