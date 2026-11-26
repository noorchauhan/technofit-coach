import { useEffect, useMemo, useRef, useState } from 'react';
import { decodeKeypoints, type Frame } from '@stridewise/biomech';
import type { KeypointsFileT } from '@stridewise/shared';
import { clearStage, drawSkeleton, nearSideOf } from '../lib/draw';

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
    v.addEventListener('seeked', () => force((n) => n + 1));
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

  useEffect(() => {
    const v = videoRef.current;
    if (v && !kfAtFrame && Number.isFinite(tMs)) v.currentTime = tMs / 1000;
  }, [tMs, kfAtFrame]);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    c.width = W;
    c.height = H;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    clearStage(ctx);
    const img = kfAtFrame?.url ? images.current.get(kfAtFrame.url) : undefined;
    const v = videoRef.current;
    if (img && img.complete && img.naturalWidth) ctx.drawImage(img, 0, 0, W, H);
    else if (v && v.readyState >= 2) ctx.drawImage(v, 0, 0, W, H);
    const pts = frames[frame]?.pts;
    const label = kfAtFrame
      ? `frame ${frame} · ${FOOT[kfAtFrame.foot]} ${KF_LABEL[kfAtFrame.label].toLowerCase()}`
      : `frame ${frame} · ${(tMs / 1000).toFixed(2)} s`;
    drawSkeleton(ctx, pts, {
      nearSide,
      annotateShank: kfAtFrame?.label === 'foot_strike' && view === 'side' ? kfAtFrame.foot : undefined,
      annotateKnee: view === 'side' ? (kfAtFrame?.foot ?? nearSide) : undefined,
      highlightLeg: kfAtFrame?.foot,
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
