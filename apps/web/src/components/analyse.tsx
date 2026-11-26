import { useEffect, useRef } from 'react';
import type { QualityCheck } from '@stridewise/biomech';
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

export function FilmingGuide({ view }: { view: 'side' | 'back' }) {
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

/** Dark processing stage with the live skeleton, percentage and progress bar. */
export function ProgressPanel({
  progress,
  live,
  fileName,
  onCancel,
}: {
  progress: Progress | null;
  live: LiveFrame | null;
  fileName?: string;
  onCancel?: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const shown = useRef<ImageBitmap | null>(null);
  // leg visibility over the frames seen so far decides which side faces the camera (drawn bright)
  const seen = useRef<NonNullable<LiveFrame['pts']>[]>([]);
  // display smoothing for the preview (light exponential blend); preview frames are sparse, so no foot path here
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
    drawSkeleton(ctx, pts, {
      nearSide: near,
      annotateKnee: near,
      live: true,
      label: progress?.total ? `frame ${live.index + 1} of ${progress.total}` : `frame ${live.index + 1}`,
    });
  }, [live, progress?.total]);

  const pct = progress?.total ? Math.min(100, Math.round((progress.frame / progress.total) * 100)) : progress?.phase === 'done' ? 100 : 0;
  const phaseText =
    progress?.phase === 'loading-model'
      ? 'Loading the pose model. The first time can take a few seconds.'
      : progress?.phase === 'measuring'
        ? 'Working out foot strikes and angles.'
        : progress?.phase === 'stills'
          ? 'Saving the key moments.'
          : 'Finding joints in each frame. Foot strikes and angles come next, then the report opens.';
  return (
    <section className="stage" aria-labelledby="proc-h">
      <div className="row-between">
        <h2 id="proc-h" className="label" style={{ color: 'var(--chalk)' }}>
          Analysing on this device
        </h2>
        {onCancel && (
          <button type="button" className="btn-chip" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
      <div className="stage-canvas-wrap">
        <canvas ref={canvasRef} width={640} height={360} role="img" aria-label="Video frame with the runner’s joints being tracked" />
      </div>
      <div className="row-between">
        <span className="num" aria-hidden="true">
          {pct}%
        </span>
        <span className="mono">
          {progress?.etaS != null && progress.phase === 'decoding' ? `about ${Math.max(1, Math.round(progress.etaS))} s left` : ''}
        </span>
      </div>
      <div className="progress" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Analysis progress">
        <div style={{ width: `${pct}%` }} />
      </div>
      <p className="mono">
        {progress?.total ? `frame ${progress.frame} of ${progress.total}` : ''}
        {fileName ? ` · ${fileName}` : ''}
        {progress?.fps ? ` · ${Math.round(progress.fps)} fps` : ''}
      </p>
      <p>{phaseText}</p>
      <p className="mono">Keep this tab open. The video stays on this device; only the measurements are saved.</p>
    </section>
  );
}
