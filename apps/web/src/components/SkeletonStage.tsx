import { useEffect, useMemo, useRef, useState } from 'react';
import { decodeKeypoints, type Frame } from '@stridewise/biomech';
import type { KeypointsFileT } from '@stridewise/shared';
import { clearStage, drawSkeleton, footPoint, nearSideOf, smoothAt } from '../lib/draw';

type KF = { label: 'foot_strike' | 'midstance' | 'toe_off'; frame: number; tMs: number; foot: 'L' | 'R'; url?: string };
type Ev = { foot: 'L' | 'R'; type: 'strike' | 'toeoff'; tMs: number; frame: number };

const KF_LABEL: Record<KF['label'], string> = { foot_strike: 'Foot strike', midstance: 'Midstance', toe_off: 'Toe-off' };
const FOOT = { L: 'left', R: 'right' } as const;

/**
 * Report stage: keyframe image (or dark stage) with the skeleton drawn from stored keypoints.
 * Works without the video: keyframe JPEGs + keypoints are enough to reopen a report.
 */
export function SkeletonStage({
  keypoints,
  keyframes,
  events,
  view,
  videoUrl,
}: {
  keypoints: KeypointsFileT | null;
  keyframes: KF[];
  events: Ev[];
  view: 'side' | 'back';
  videoUrl?: string | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const decoded = useMemo(() => (keypoints ? decodeKeypoints(keypoints) : null), [keypoints]);
  const frames: Frame[] = decoded?.frames ?? [];
  const [frame, setFrame] = useState<number>(keyframes[0]?.frame ?? 0);
  const [active, setActive] = useState<KF['label'] | null>(keyframes[0]?.label ?? null);
  const images = useRef(new Map<string, HTMLImageElement>());
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [, force] = useState(0);
  // overlay controls: what is drawn on the video
  const [look, setLook] = useState<'body' | 'lines' | 'off'>('body');
  const [showAngles, setShowAngles] = useState(true);
  const [showPath, setShowPath] = useState(true);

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
    if (v && !kfAtFrame && Number.isFinite(targetS) && Math.abs(v.currentTime - targetS) > halfFrameS * 0.25) v.currentTime = targetS;
  }, [targetS, kfAtFrame, halfFrameS]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const v = videoRef.current;
    // Keep video and skeleton in step: while the video is still seeking to this frame, keep the last
    // picture rather than drawing the new skeleton over an old video frame. 'seeked' triggers the redraw.
    const usingVideo = !!v && !kfAtFrame?.url && v.readyState >= 1;
    if (usingVideo && v.seeking) return; // the seek effect above runs first, so a new frame always starts a seek
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    clearStage(ctx);
    const img = kfAtFrame?.url ? images.current.get(kfAtFrame.url) : undefined;
    if (img && img.complete && img.naturalWidth) ctx.drawImage(img, 0, 0, W, H);
    else if (v && v.readyState >= 2) ctx.drawImage(v, 0, 0, W, H);
    const pts = look === 'off' ? undefined : smoothAt(frames, frame);
    // foot path: where the near foot has been over the last ~0.4 s
    const trail: { x: number; y: number }[] = [];
    const pathSide = kfAtFrame?.foot ?? nearSide;
    if (showPath && look !== 'off' && pathSide && frames[frame]) {
      for (let i = frame; i >= 0 && frames[frame].tMs - frames[i].tMs <= 400; i--) {
        const p = footPoint(smoothAt(frames, i), pathSide);
        if (p) trail.unshift(p);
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
    setActive(k.label);
    setFrame(k.frame);
  };

  return (
    <div className="stage">
      <div className="stage-canvas-wrap">
        <canvas ref={canvasRef} role="img" aria-label={describe} />
      </div>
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
