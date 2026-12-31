/**
 * The coach's check before a jump is measured. Tracking a small, fast athlete is not reliable enough to trust alone
 * (docs/JUMPS.md), so each touch-down and take-off is shown close up and can be moved a frame at a time. Then two
 * marks a known distance apart set the scale. Video stage first, one job at a time.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { contactsProblem, type JumpCalibration, type JumpContact, type JumpEvent } from '@stridewise/biomech';
import type { TrackedJump } from '../engine/jump';
import type { Box } from '../engine/zoom';
import { clearStage, drawSkeleton, smoothAt, token } from '../lib/draw';
import { closeUp, intoView } from '../lib/follow';
import { Field, Notice, Segmented } from './ui';

type Foot = 'L' | 'R';
type Moment = { role: 'hop' | 'step' | 'jump' | 'landing'; edge: 'td' | 'to'; tMs: number | null };
export type JumpReviewResult = { contacts: JumpContact[]; calibration: JumpCalibration | null; boardX: number | null };
type Spot = { x: number; y: number };
type Mark = 'a' | 'b' | 'board';

const PHASES: Record<JumpEvent, ('hop' | 'step' | 'jump')[]> = { long_jump: ['jump'], triple_jump: ['hop', 'step', 'jump'] };
const other = (f: Foot): Foot => (f === 'L' ? 'R' : 'L');
const footOf = (role: Moment['role'], board: Foot, event: JumpEvent): Foot => (event === 'triple_jump' && role === 'jump' ? other(board) : board);

export function momentLabel(m: Pick<Moment, 'role' | 'edge'>, event: JumpEvent) {
  if (m.role === 'landing') return 'Lands in the sand';
  const first = event === 'long_jump' || m.role === 'hop';
  if (m.edge === 'td') return first ? 'On the board' : m.role === 'step' ? 'Hop lands' : 'Step lands';
  return first ? 'Leaves the board' : m.role === 'step' ? 'Step takes off' : 'Jump takes off';
}
const HELP: Record<'td' | 'to' | 'landing', string> = {
  td: 'Stop on the first frame where the foot touches the ground.',
  to: 'Stop on the first frame where the toe is clear of the ground.',
  landing: 'Stop on the first frame where a heel breaks the sand.',
};
const MARK_NAME: Record<Mark, string> = { a: 'First mark', b: 'Second mark', board: 'Take-off line' };

export function JumpReview({
  tracked,
  event,
  found,
  problem,
  onDone,
  onCancel,
}: {
  tracked: TrackedJump;
  event: JumpEvent;
  /** contacts found automatically, or null when they could not be */
  found: JumpContact[] | null;
  problem?: string | null;
  onDone: (r: JumpReviewResult) => void;
  onCancel: () => void;
}) {
  const { frames, width: W, height: H, file } = tracked;
  const [step, setStep] = useState<'moments' | 'marks'>('moments');
  const [boardFoot, setBoardFoot] = useState<Foot>(found?.find((c) => c.role !== 'approach')?.foot ?? 'L');
  const [moments, setMoments] = useState<Moment[]>(() => {
    const at = (role: Moment['role']) => found?.find((c) => c.role === role);
    return [
      ...PHASES[event].flatMap((role): Moment[] => [
        { role, edge: 'td', tMs: at(role)?.tdMs ?? null },
        { role, edge: 'to', tMs: at(role)?.toMs ?? null },
      ]),
      { role: 'landing', edge: 'td', tMs: at('landing')?.tdMs ?? null },
    ];
  });
  const [sel, setSel] = useState(0);
  const nearest = (ms: number) => {
    let best = 0;
    frames.forEach((f, i) => (Math.abs(f.tMs - ms) < Math.abs(frames[best].tMs - ms) ? (best = i) : null));
    return best;
  };
  const [frame, setFrame] = useState(() => nearest(moments[0].tMs ?? frames[Math.floor(frames.length / 2)].tMs));
  const [marks, setMarks] = useState<Partial<Record<Mark, Spot>>>({});
  const [mark, setMark] = useState<Mark>('a');
  const [near, setNear] = useState<Spot | null>(null); // where the marks view is zoomed in
  const [metres, setMetres] = useState('');
  const [error, setError] = useState('');
  const canvas = useRef<HTMLCanvasElement>(null);
  const video = useRef<HTMLVideoElement | null>(null);
  const [tick, redraw] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    window.scrollTo({ top: 0 });
  }, [step]);

  // the coach's own file, read on this device only
  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    const go = () => redraw((n) => n + 1);
    v.addEventListener('loadeddata', go);
    v.addEventListener('seeked', go);
    v.src = url;
    video.current = v;
    return () => {
      video.current = null;
      v.removeAttribute('src');
      v.load();
      URL.revokeObjectURL(url);
    };
  }, [file]);
  const halfFrameS = frames.length > 1 ? (frames[frames.length - 1].tMs - frames[0].tMs) / (frames.length - 1) / 2000 : 0.008;
  const targetS = (frames[frame]?.tMs ?? 0) / 1000 + halfFrameS * 0.5;

  const view = useMemo<Box>(() => {
    const whole = { x: 0, y: 0, w: W, h: H };
    if (step === 'marks') {
      if (!near) return whole;
      const w = W / 5,
        h = H / 5;
      return { x: Math.min(Math.max(near.x - w / 2, 0), W - w), y: Math.min(Math.max(near.y - h / 2, 0), H - h), w, h };
    }
    // follow the nearest frame that has a body, so the picture does not jump out when one frame is missed
    for (let d = 0; d < 20; d++) for (const i of [frame - d, frame + d]) {
      const r = closeUp(frames[i]?.pts, W, H, 16 / 10, 1.7);
      if (r) return r;
    }
    return whole;
  }, [step, near, frame, frames, W, H]);

  useEffect(() => {
    const v = video.current;
    if (v && v.readyState >= 1 && Math.abs(v.currentTime - targetS) > halfFrameS * 0.25) v.currentTime = targetS;
  }, [targetS, halfFrameS, tick]);

  useEffect(() => {
    const c = canvas.current;
    const v = video.current;
    if (!c || (v && v.seeking)) return; // keep the last picture until the new one is ready
    const k = Math.min(4, 1200 / view.w);
    c.width = Math.round(view.w * k);
    c.height = Math.round(view.h * k);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    clearStage(ctx);
    if (v && v.readyState >= 2) ctx.drawImage(v, -view.x * k, -view.y * k, W * k, H * k);
    if (step === 'moments' || !v) drawSkeleton(ctx, intoView(smoothAt(frames, frame), view, k), { look: 'lines', highlightLeg: footOf(moments[sel].role, boardFoot, event), lineWidth: 5 });
    if (step !== 'marks') return;
    const ink = token('--ink'),
      volt = token('--volt'),
      chalk = token('--chalk');
    const at = (s: Spot) => ({ x: (s.x - view.x) * k, y: (s.y - view.y) * k });
    const line = (p: Spot, q: Spot, dash: number[] = []) => {
      for (const [style, w] of [[ink, 7], [volt, 3]] as const) {
        ctx.strokeStyle = style;
        ctx.lineWidth = w;
        ctx.setLineDash(dash);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(q.x, q.y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    };
    if (marks.a && marks.b) line(at(marks.a), at(marks.b), [14, 10]);
    if (marks.board) {
      const p = at(marks.board);
      line({ x: p.x, y: p.y - 70 }, { x: p.x, y: p.y + 40 });
    }
    for (const m of ['a', 'b'] as const) {
      const s = marks[m];
      if (!s) continue;
      const p = at(s);
      line({ x: p.x - 18, y: p.y }, { x: p.x + 18, y: p.y });
      line({ x: p.x, y: p.y - 18 }, { x: p.x, y: p.y + 18 });
      ctx.font = token('--text-heading');
      ctx.lineWidth = 6;
      ctx.strokeStyle = ink;
      ctx.fillStyle = chalk;
      ctx.strokeText(m === 'a' ? '1' : '2', p.x + 14, p.y - 14);
      ctx.fillText(m === 'a' ? '1' : '2', p.x + 14, p.y - 14);
    }
  });

  const setMoment = (i: number, f: number) => {
    const g = Math.min(Math.max(f, 0), frames.length - 1);
    setFrame(g);
    setMoments((ms) => ms.map((m, j) => (j === i ? { ...m, tMs: frames[g].tMs } : m)));
  };
  const pick = (i: number) => {
    setSel(i);
    const m = moments[i];
    // a moment still to be set starts from the one before it
    const from = m.tMs ?? moments.slice(0, i).reverse().find((x) => x.tMs !== null)?.tMs;
    if (from !== undefined && from !== null) setFrame(nearest(from));
  };

  const contacts = (): JumpContact[] => {
    const t = (role: Moment['role'], edge: 'td' | 'to') => moments.find((m) => m.role === role && m.edge === edge)?.tMs ?? NaN;
    const main: JumpContact[] = [
      ...PHASES[event].map((role): JumpContact => ({ role, foot: footOf(role, boardFoot, event), tdMs: t(role, 'td'), toMs: t(role, 'to') })),
      { role: 'landing', foot: boardFoot, tdMs: t('landing', 'td'), toMs: t('landing', 'td') },
    ];
    return [...(found ?? []).filter((c) => c.role === 'approach' && c.toMs < main[0].tdMs), ...main];
  };
  const unset = moments.filter((m) => m.tMs === null);

  const next = () => {
    const p = unset.length ? `Still to set: ${unset.map((m) => momentLabel(m, event).toLowerCase()).join(', ')}.` : contactsProblem(contacts(), event);
    setError(p ?? '');
    if (p) return;
    setFrame(nearest(moments[0].tMs!));
    setStep('marks');
  };
  const finish = (withMarks: boolean) => {
    if (!withMarks) return onDone({ contacts: contacts(), calibration: null, boardX: marks.board?.x ?? null });
    const m = Number(metres.replace(',', '.'));
    if (!marks.a || !marks.b) return setError('Tap both marks on the picture.');
    if (Math.hypot(marks.a.x - marks.b.x, marks.a.y - marks.b.y) < W * 0.03) return setError('The two marks are too close together. Use marks at least 2 m apart.');
    if (!(m >= 0.5 && m <= 50)) return setError('Enter the distance between the marks in metres, for example 5.');
    onDone({ contacts: contacts(), calibration: { x1: marks.a.x, y1: marks.a.y, x2: marks.b.x, y2: marks.b.y, metres: m }, boardX: marks.board?.x ?? null });
  };

  const place = (s: Spot, refine: boolean) => {
    setError('');
    setMarks((m) => ({ ...m, [mark]: s }));
    if (!refine) setNear(s); // first tap: come closer, so the next one can be exact
  };
  const onTap = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (step !== 'marks') return;
    const r = e.currentTarget.getBoundingClientRect();
    place({ x: view.x + ((e.clientX - r.left) / r.width) * view.w, y: view.y + ((e.clientY - r.top) / r.height) * view.h }, !!near);
  };
  const nudge = (dx: number, dy: number) => {
    const s = marks[mark] ?? { x: W / 2, y: H * 0.75 };
    place({ x: Math.min(Math.max(s.x + dx, 0), W), y: Math.min(Math.max(s.y + dy, 0), H) }, !!near);
  };
  const chooseMark = (m: Mark) => {
    setMark(m);
    setNear(marks[m] ?? null);
  };

  const m = moments[sel];
  return (
    <section className="stack" aria-labelledby="review-h">
      <div className="stage jump-stage">
        <canvas
          ref={canvas}
          role="img"
          aria-label={step === 'moments' ? `${momentLabel(m, event)}, frame ${frame + 1} of ${frames.length}` : `The runway. ${near ? 'Close view' : 'Whole picture'}. Placing: ${MARK_NAME[mark].toLowerCase()}`}
          data-placing={step === 'marks'}
          onPointerDown={onTap}
          data-testid="jump-stage"
        />
        {step === 'moments' ? (
          <>
            <div className="scrubber">
              <input type="range" min={0} max={frames.length - 1} value={frame} aria-label={`Move ${momentLabel(m, event).toLowerCase()}`} aria-valuetext={`frame ${frame + 1}`} onChange={(e) => setMoment(sel, Number(e.target.value))} />
              <div className="s-track" />
              <div className="s-fill" style={{ width: `${(frame / Math.max(1, frames.length - 1)) * 100}%` }} />
              {moments.map((x, i) => x.tMs !== null && <div key={i} className="s-tick" aria-hidden="true" style={{ left: `${(nearest(x.tMs) / Math.max(1, frames.length - 1)) * 100}%` }} />)}
              <div className="s-head" style={{ left: `${(frame / Math.max(1, frames.length - 1)) * 100}%` }} />
            </div>
            <div className="jump-steps">
              <button type="button" className="btn-chip" aria-label="One frame back" onClick={() => setMoment(sel, frame - 1)}>
                − 1 frame
              </button>
              <span className="mono">
                {frame + 1} / {frames.length}
              </span>
              <button type="button" className="btn-chip" aria-label="One frame on" onClick={() => setMoment(sel, frame + 1)}>
                + 1 frame
              </button>
            </div>
          </>
        ) : (
          <div className="jump-steps">
            <span className="row jump-nudge" role="group" aria-label={`Move ${MARK_NAME[mark].toLowerCase()} a little`}>
              {(
                [
                  ['left', '←', -1, 0],
                  ['right', '→', 1, 0],
                  ['up', '↑', 0, -1],
                  ['down', '↓', 0, 1],
                ] as const
              ).map(([name, sign, dx, dy]) => (
                <button key={name} type="button" className="btn-chip" aria-label={`Move ${name}`} onClick={() => nudge(dx, dy)}>
                  {sign}
                </button>
              ))}
            </span>
            <button type="button" className="btn-chip" disabled={!near} onClick={() => setNear(null)}>
              Whole picture
            </button>
          </div>
        )}
      </div>

      {step === 'moments' ? (
        <div className="card card-gap">
          <h2 id="review-h" ref={heading} tabIndex={-1} className="heading">
            Check each moment
          </h2>
          {problem ? <Notice>{problem} You can still set each moment by hand.</Notice> : <p>These were found automatically. Tap each one and move it if the frame is wrong.</p>}
          <ol className="moment-list" aria-label="Moments">
            {moments.map((x, i) => (
              <li key={`${x.role}${x.edge}`}>
                <button type="button" className="moment" aria-pressed={i === sel} onClick={() => pick(i)}>
                  <span>{momentLabel(x, event)}</span>
                  <span className="mono">{x.tMs === null ? 'not set' : `${(x.tMs / 1000).toFixed(2)} s`}</span>
                </button>
              </li>
            ))}
          </ol>
          <p className="small">{HELP[m.role === 'landing' ? 'landing' : m.edge]}</p>
          <Segmented label="Take-off foot on the board" value={boardFoot} onChange={setBoardFoot} options={[{ value: 'L', label: 'Left' }, { value: 'R', label: 'Right' }]} />
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={next}>
              Next: set the scale
            </button>
            <button type="button" className="btn btn-quiet" onClick={onCancel}>
              Start over
            </button>
          </div>
        </div>
      ) : (
        <div className="card card-gap">
          <h2 id="review-h" ref={heading} tabIndex={-1} className="heading">
            Set the scale
          </h2>
          <p>Tap two marks on the runway that you know the distance between, such as two cones or the board and the edge of the pit. Tap once to come closer, then again to be exact.</p>
          <div className="seg-group" role="radiogroup" aria-label="What to place">
            {(['a', 'b', 'board'] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={mark === k} className="seg" onClick={() => chooseMark(k)}>
                {MARK_NAME[k]}
                {k === 'board' ? ' (optional)' : ''}
                {marks[k] ? ' · set' : ''}
              </button>
            ))}
          </div>
          <Field label="Distance between the marks, m" inputMode="decimal" value={metres} onChange={(e) => setMetres(e.target.value)} hint="The marks should be in line with where the athlete runs, not at the near edge of the runway." />
          {error && (
            <p className="error-text" role="alert">
              {error}
            </p>
          )}
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => finish(true)}>
              Make the report
            </button>
            <button type="button" className="btn" onClick={() => finish(false)}>
              I have no marks
            </button>
            <button type="button" className="btn btn-quiet" onClick={() => setStep('moments')}>
              Back
            </button>
          </div>
          <p className="small">Without marks, times, angles and shares still work. Distances and speeds are then only a rough guide.</p>
        </div>
      )}
    </section>
  );
}
