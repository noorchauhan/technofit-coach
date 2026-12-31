import { useEffect, useMemo, useRef, useState } from 'react';
import { decodeKeypoints, type Frame } from '@stridewise/biomech';
import { KEYFRAME_NAME, type KeyframeLabelT, type KeypointsFileT } from '@stridewise/shared';
import { clearStage, drawSkeleton, footPoint, nearSideOf, smoothAt } from '../lib/draw';
import { closeUp, intoView } from '../lib/follow';

type KF = { label: KeyframeLabelT; frame: number; tMs: number; foot: 'L' | 'R'; url?: string };
type Ev = { foot: 'L' | 'R'; type: 'strike' | 'toeoff'; tMs: number; frame: number };

const KF_LABEL = KEYFRAME_NAME;
const FOOT = { L: 'left', R: 'right' } as const;

/**
 * Report stage: keyframe image (or dark stage) with the skeleton drawn from stored keypoints.
 * Works without the video: keyframe JPEGs + keypoints are enough to reopen a report.
 */
/** True at 900 px and wider (desktop layout). */
function useWide() {
  const q = '(min-width: 900px)';
  const [wide, setWide] = useState(() => typeof window !== 'undefined' && window.matchMedia?.(q).matches);
  useEffect(() => {
    const m = window.matchMedia?.(q);
    if (!m) return;
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return !!wide;
}

function OverlayHolder({ wide, children }: { wide: boolean; children: React.ReactNode }) {
  if (wide) return <>{children}</>;
  return (
    <details className="view-menu">
      <summary>View</summary>
      <div className="view-menu-body">{children}</div>
    </details>
  );
}

export function SkeletonStage({
  keypoints,
  keyframes,
  events,
  view,
  videoUrl,
  close = false,
}: {
  keypoints: KeypointsFileT | null;
  keyframes: KF[];
  events: Ev[];
  view: 'side' | 'back';
  videoUrl?: string | null;
  /** a small, far-away athlete (jumps): start close up, with a button for the whole picture */
  close?: boolean;
}) {
  const [follow, setFollow] = useState(close);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const decoded = useMemo(() => (keypoints ? decodeKeypoints(keypoints) : null), [keypoints]);
  const frames: Frame[] = decoded?.frames ?? [];
  const [frame, setFrame] = useState<number>(keyframes[0]?.frame ?? 0);
  const [active, setActive] = useState<KF['label'] | null>(keyframes[0]?.label ?? null);
  const images = useRef(new Map<string, HTMLImageElement>());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [, force] = useState(0);
  const wide = useWide();
  // overlay controls: what is drawn on the video
  const [look, setLook] = useState<'body' | 'lines' | 'off'>('body');
  const [showAngles, setShowAngles] = useState(true);
  const [showPath, setShowPath] = useState(true);
  // playback: the video (or, without one, the keypoints alone) plays with the overlay in step
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState<1 | 0.5 | 0.25>(1);

  // preload keyframe images
  useEffect(() => {
    for (const k of keyframes) {
      if (!k.url || images.current.has(k.url)) continue;
      const img = new Image();
      img.onload = () => force((n) => n + 1);
      img.src = k.url;
      images.current.set(k.url, img);
    }
  }, [keyframes]);

  // optional saved video for scrubbing between keyframes
  useEffect(() => {
    if (!videoUrl) return;
    const v = document.createElement('video');
    v.src = videoUrl;
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    // redraw when the picture is ready: first frame loaded, and after every seek lands
    const redraw = () => force((n) => n + 1);
    v.addEventListener('loadeddata', redraw);
    v.addEventListener('seeked', redraw);
    videoRef.current = v;
    return () => {
      v.removeAttribute('src');
      v.load();
      videoRef.current = null;
    };
  }, [videoUrl]);

  const W = decoded?.width ?? 1280,
    H = decoded?.height ?? 720;
  const kfAtFrame = keyframes.find((k) => k.frame === frame);
  const tMs = frames[frame]?.tMs ?? 0;
  const nearSide = useMemo<'L' | 'R' | undefined>(
    () => (view === 'side' ? (nearSideOf((decoded?.frames ?? []).map((f) => f.pts)) ?? 'L') : undefined),
    [decoded, view],
  );

  // Half a frame interval: seeking a little past a frame's start time lands on that frame, not the one before.
  const halfFrameS = frames.length > 1 ? (frames[frames.length - 1].tMs - frames[0].tMs) / (frames.length - 1) / 2000 : 0.008;
  const targetS = tMs / 1000 + halfFrameS * 0.5;
  useEffect(() => {
    const v = videoRef.current;
    if (playing) return; // while playing, the video drives the frame, not the other way round
    if (v && !kfAtFrame && Number.isFinite(targetS) && Math.abs(v.currentTime - targetS) > halfFrameS * 0.25) v.currentTime = targetS;
  }, [targetS, kfAtFrame, halfFrameS, playing]);

  /** Nearest analysed frame to a time in ms (frames are sorted by time). */
  const frameAt = (ms: number) => {
    let lo = 0,
      hi = frames.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].tMs < ms) lo = mid + 1;
      else hi = mid;
    }
    return lo > 0 && Math.abs(frames[lo - 1].tMs - ms) < Math.abs(frames[lo].tMs - ms) ? lo - 1 : lo;
  };

  // Playback loop. With a video: play it and follow its clock, frame by frame, looping over the analysed span.
  // Without one: step through the keypoints in real time on the dark stage.
  useEffect(() => {
    if (!playing || frames.length < 2) return;
    const first = frames[0].tMs,
      last = frames[frames.length - 1].tMs;
    const v = videoRef.current;
    let stop = false,
      raf = 0;
    if (v) {
      v.playbackRate = speed;
      // start from the frame on screen (a key moment shows a still, so the video may be elsewhere)
      const from = frames[frame]?.tMs ?? first;
      const startS = (from >= last - 1 ? first : from) / 1000;
      if (Math.abs(v.currentTime - startS) > 0.02) v.currentTime = startS;
      void v.play().catch(() => setPlaying(false));
      const tick = () => {
        if (stop) return;
        const ms = v.currentTime * 1000;
        if (ms > last || v.ended) {
          v.currentTime = first / 1000; // loop the analysed part of the clip
          if (v.paused) void v.play().catch(() => setPlaying(false));
        } else setFrame(frameAt(ms));
        if ('requestVideoFrameCallback' in v) (v as HTMLVideoElement & { requestVideoFrameCallback: (cb: () => void) => number }).requestVideoFrameCallback(tick);
        else raf = requestAnimationFrame(tick);
      };
      tick();
      return () => {
        stop = true;
        cancelAnimationFrame(raf);
        v.pause();
      };
    }
    const t0 = performance.now(),
      start = frames[frame]?.tMs ?? first;
    const tick = (now: number) => {
      if (stop) return;
      let ms = start + (now - t0) * speed;
      if (ms > last) ms = first + ((ms - first) % (last - first));
      setFrame(frameAt(ms));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
    };
    // frame is read once at start; the loop owns it while playing
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, speed, frames.length]);

  const togglePlay = () => {
    setActive(null);
    setPlaying((p) => !p);
  };

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const v = videoRef.current;
    // Keep video and skeleton in step: while the video is still seeking to this frame, keep the last
    // picture rather than drawing the new skeleton over an old video frame. 'seeked' triggers the redraw.
    const usingVideo = !!v && (playing || !kfAtFrame?.url) && v.readyState >= 1;
    if (usingVideo && v.seeking) return; // the seek effect above runs first, so a new frame always starts a seek
    // close up: show only the part of the frame around the athlete, enlarged
    const r = (follow && closeUp(smoothAt(frames, frame), W, H)) || { x: 0, y: 0, w: W, h: H };
    const k = follow ? Math.min(3, 760 / r.w) : 1;
    c.width = Math.round(r.w * k);
    c.height = Math.round(r.h * k);
    const ctx = c.getContext('2d');
    if (!ctx) return;
    clearStage(ctx);
    const img = kfAtFrame?.url && !(playing && v) ? images.current.get(kfAtFrame.url) : undefined;
    if (img && img.complete && img.naturalWidth) ctx.drawImage(img, -r.x * k, -r.y * k, W * k, H * k);
    else if (v && v.readyState >= 2) ctx.drawImage(v, -r.x * k, -r.y * k, W * k, H * k);
    const pts = look === 'off' ? undefined : (intoView(smoothAt(frames, frame), r, k) ?? undefined);
    // foot path: where the near foot has been over the last ~0.4 s
    const trail: { x: number; y: number }[] = [];
    const pathSide = kfAtFrame?.foot ?? nearSide;
    if (showPath && look !== 'off' && pathSide && frames[frame]) {
      for (let i = frame; i >= 0 && frames[frame].tMs - frames[i].tMs <= 400; i--) {
        const p = footPoint(smoothAt(frames, i), pathSide);
        if (p) trail.unshift({ x: (p.x - r.x) * k, y: (p.y - r.y) * k });
      }
    }
    // the foot on the ground: between its last strike and the matching toe-off
    let contactFoot: 'L' | 'R' | undefined;
    for (const f of ['L', 'R'] as const) {
      const strike = [...events].reverse().find((e) => e.foot === f && e.type === 'strike' && e.frame <= frame);
      const off = strike && events.find((e) => e.foot === f && e.type === 'toeoff' && e.frame >= strike.frame);
      if (strike && off && frame <= off.frame) contactFoot = f;
    }
    const label = kfAtFrame
      ? `frame ${frame} · ${FOOT[kfAtFrame.foot]} ${KF_LABEL[kfAtFrame.label].toLowerCase()}`
      : `frame ${frame} · ${(tMs / 1000).toFixed(2)} s`;
    drawSkeleton(ctx, pts, {
      look: look === 'lines' ? 'lines' : 'body',
      nearSide,
      annotateShank: showAngles && kfAtFrame?.label === 'foot_strike' && view === 'side' ? kfAtFrame.foot : undefined,
      annotateKnee: showAngles && view === 'side' ? (kfAtFrame?.foot ?? nearSide) : undefined,
      highlightLeg: kfAtFrame?.foot,
      contactFoot,
      trail,
      label,
    });
  });

  const n = Math.max(1, frames.length - 1);
  const strikes = events.filter((e) => e.type === 'strike');
  const describe = kfAtFrame
    ? `${KF_LABEL[kfAtFrame.label]} of the ${FOOT[kfAtFrame.foot]} foot, frame ${frame}, with the skeleton overlaid`
    : `Frame ${frame} of ${frames.length} with the skeleton overlaid`;

  const pick = (k: KF) => {
    setPlaying(false);
    setActive(k.label);
    setFrame(k.frame);
  };

  return (
    <div className="stage">
      <div className="stage-canvas-wrap">
        <canvas ref={canvasRef} role="img" aria-label={describe} />
      </div>
      {frames.length > 1 && (
        <div className="play-bar">
          <button type="button" className="play-btn" onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'} aria-pressed={playing}>
            {playing ? (
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" />
                <rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z" fill="currentColor" />
              </svg>
            )}
            <span>{playing ? 'Pause' : 'Play'}</span>
          </button>
          <div className="overlay-seg speed-seg" role="group" aria-label="Playback speed">
            {(
              [
                [1, '1×'],
                [0.5, '½×'],
                [0.25, '¼×'],
              ] as const
            ).map(([v, t]) => (
              <button key={v} type="button" aria-pressed={speed === v} aria-label={v === 1 ? 'Normal speed' : v === 0.5 ? 'Half speed' : 'Quarter speed'} onClick={() => setSpeed(v)}>
                {t}
              </button>
            ))}
          </div>
          <span className="mono play-time" aria-hidden="true">
            {(tMs / 1000).toFixed(2)} s
          </span>
        </div>
      )}
      {frames.length > 1 && (
        <div className="scrubber">
          <input
            type="range"
            min={0}
            max={n}
            step={1}
            value={frame}
            aria-label="Scrub through the clip"
            aria-valuetext={`frame ${frame}, ${(tMs / 1000).toFixed(2)} seconds`}
            onChange={(e) => {
              setPlaying(false);
              setFrame(Number(e.target.value));
              setActive(null);
            }}
          />
          <div className="s-track" />
          <div className="s-fill" style={{ width: `${(frame / n) * 100}%` }} />
          {strikes.map((e, i) => (
            <div key={i} className="s-tick" style={{ left: `${(e.frame / n) * 100}%` }} aria-hidden="true" />
          ))}
          <div className="s-head" style={{ left: `${(frame / n) * 100}%` }} />
        </div>
      )}
      {/* on phones the overlay controls and legend fold into one "View" menu; play, speed and scrubber stay out */}
      <OverlayHolder wide={wide}>
      <div className="overlay-bar" role="toolbar" aria-label="What is drawn on the video">
        <div className="overlay-seg" role="group" aria-label="Figure">
          {(
            [
              ['body', 'Body'],
              ['lines', 'Lines'],
              ['off', 'Video only'],
            ] as const
          ).map(([k, t]) => (
            <button key={k} type="button" aria-pressed={look === k} onClick={() => setLook(k)}>
              {t}
            </button>
          ))}
        </div>
        {view === 'side' && (
          <button type="button" className="toggle" aria-pressed={showAngles} disabled={look === 'off'} onClick={() => setShowAngles((v) => !v)}>
            Angles
          </button>
        )}
        {close && (
          <button type="button" className="toggle" aria-pressed={follow} onClick={() => setFollow((v) => !v)}>
            Close up
          </button>
        )}
        <button type="button" className="toggle" aria-pressed={showPath} disabled={look === 'off'} onClick={() => setShowPath((v) => !v)}>
          Foot path
        </button>
      </div>
      {look !== 'off' && (
        <ul className="overlay-legend" aria-label="Legend">
          <li>
            <span className="sw sw-near" aria-hidden="true" />
            {view === 'side' ? 'Leg nearest the camera' : 'Left side'}
          </li>
          <li>
            <span className="sw sw-far" aria-hidden="true" />
            {view === 'side' ? 'Far leg' : 'Right side'}
          </li>
          {showPath && (
            <li>
              <span className="sw sw-path" aria-hidden="true" />
              Foot path
            </li>
          )}
          <li>
            <span className="sw sw-ground" aria-hidden="true" />
            Foot on the ground
          </li>
        </ul>
      )}
      </OverlayHolder>
      <div className="row" role="group" aria-label="Key moments">
        {keyframes.map((k) => (
          <button key={k.label} type="button" className="btn-chip" aria-pressed={active === k.label} onClick={() => pick(k)}>
            {KF_LABEL[k.label]}
          </button>
        ))}
      </div>
    </div>
  );
}
