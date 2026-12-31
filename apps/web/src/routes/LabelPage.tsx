import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { decodeKeypoints, type Frame } from '@stridewise/biomech';
import { decodeVideo } from '../video/decoder';
import { clearStage, drawSkeleton, token } from '../lib/draw';
import { Notice } from '../components/ui';
import { useDocumentTitle } from '../lib/useAsync';

type Label = { foot: 'L' | 'R'; type: 'strike' | 'toeoff'; frame: number; tMs: number };
const KEYS: Record<string, Omit<Label, 'frame' | 'tMs'>> = {
  '1': { foot: 'L', type: 'strike' },
  '2': { foot: 'L', type: 'toeoff' },
  '3': { foot: 'R', type: 'strike' },
  '4': { foot: 'R', type: 'toeoff' },
};
const NAME = (l: Omit<Label, 'frame' | 'tMs'>) => `${l.foot === 'L' ? 'Left' : 'Right'} ${l.type === 'strike' ? 'foot strike' : 'toe-off'}`;

/** Phase 7: step through a clip frame by frame and mark foot strike / toe-off; export labels for scripts/compare. */
export default function LabelPage() {
  useDocumentTitle('Label events');
  const [file, setFile] = useState<File | null>(null);
  const [times, setTimes] = useState<number[]>([]);
  const [kpFrames, setKpFrames] = useState<Frame[] | null>(null);
  const [frame, setFrame] = useState(0);
  const [labels, setLabels] = useState<Label[]>([]);
  const [status, setStatus] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 1280, h: 720 });
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const loadVideo = async (f: File) => {
    setFile(f);
    setLabels([]);
    setFrame(0);
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = URL.createObjectURL(f);
    v.addEventListener('seeked', () => draw());
    videoRef.current = v;
    if (kpFrames) {
      setTimes(kpFrames.map((x) => x.tMs));
      return;
    }
    setStatus('Reading frame timestamps…');
    const ts: number[] = [];
    try {
      const info = await decodeVideo(f, async ({ bitmap, tMs }) => {
        bitmap.close();
        ts.push(tMs);
        if (ts.length % 60 === 0) setStatus(`Reading frame timestamps… ${ts.length}`);
      }, { maxLongSide: 320, onRestart: () => void (ts.length = 0) });
      setSize({ w: info.width * 4, h: info.height * 4 });
      ts.sort((a, b) => a - b);
      setTimes(ts);
      setStatus(null);
    } catch (e) {
      setStatus(`Could not read the video: ${(e as Error).message}`);
    }
  };

  const loadKeypoints = async (f: File) => {
    try {
      const d = decodeKeypoints(JSON.parse(await f.text()));
      setKpFrames(d.frames);
      setSize({ w: d.width, h: d.height });
      setTimes(d.frames.map((x) => x.tMs));
    } catch {
      setStatus('That is not a Stridewise keypoints file.');
    }
  };

  const draw = useCallback(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const v = videoRef.current;
    const w = v?.videoWidth || size.w,
      h = v?.videoHeight || size.h;
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    clearStage(ctx);
    if (v && v.readyState >= 2) ctx.drawImage(v, 0, 0, w, h);
    const pts = kpFrames?.[frame]?.pts;
    if (pts) {
      ctx.save();
      ctx.scale(w / size.w, h / size.h);
      drawSkeleton(ctx, pts, { nearSide: 'L', look: 'lines' }); // raw keypoints: labelling needs the exact points
      ctx.restore();
    }
    const here = labels.filter((l) => l.frame === frame).map(NAME).join(', ');
    ctx.fillStyle = token('--chalk');
    ctx.font = '500 20px "IBM Plex Mono", monospace';
    ctx.fillText(`frame ${frame} · ${(times[frame] ?? 0).toFixed(1)} ms ${here ? '· ' + here : ''}`, 16, 32);
  }, [frame, kpFrames, labels, size, times]);

  useEffect(() => {
    const v = videoRef.current;
    const t = times[frame];
    if (v && Number.isFinite(t)) v.currentTime = t / 1000 + 0.0005;
    else draw();
  }, [frame, times, draw]);
  useEffect(() => draw(), [labels, draw]);

  const mark = useCallback(
    (k: Omit<Label, 'frame' | 'tMs'>) =>
      setLabels((ls) => [...ls.filter((l) => !(l.frame === frame && l.foot === k.foot && l.type === k.type)), { ...k, frame, tMs: times[frame] ?? 0 }].sort((a, b) => a.frame - b.frame)),
    [frame, times],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      const n = e.shiftKey ? 10 : 1;
      if (e.key === 'ArrowRight') setFrame((f) => Math.min(times.length - 1, f + n));
      else if (e.key === 'ArrowLeft') setFrame((f) => Math.max(0, f - n));
      else if (KEYS[e.key]) mark(KEYS[e.key]);
      else if (e.key === 'Delete' || e.key === 'Backspace') setLabels((ls) => ls.filter((l) => l.frame !== frame));
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [times.length, frame, mark]);

  const exportLabels = () => {
    const data = { format: 'stridewise-labels', version: 1, video: file?.name ?? '', frames: times.length, labels };
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' }));
    a.download = `${(file?.name ?? 'clip').replace(/\.[^.]+$/, '')}.labels.json`;
    a.click();
  };

  return (
    <div className="app">
      <header className="plainbar">
        <Link to="/lab" className="brand">
          Stridewise
        </Link>
        <span className="chip">Lab · labels</span>
      </header>
      <main className="page" id="main">
        <div className="stack-2">
          <h1 className="page-title">Label events</h1>
          <p className="small">
            Load a video (and optionally its keypoints file from the lab, for the skeleton and exact timestamps). Step with ← →, Shift for 10 frames. Mark
            with 1 left strike, 2 left toe-off, 3 right strike, 4 right toe-off; Delete clears the frame. Export the labels and compare them with the engine
            using <code>pnpm compare</code>.
          </p>
        </div>
        <section className="card card-gap">
          <div className="row">
            <label className="btn btn-primary">
              Choose video
              <input type="file" accept="video/*" hidden onChange={(e) => e.target.files?.[0] && loadVideo(e.target.files[0])} />
            </label>
            <label className="btn">
              Load keypoints JSON
              <input type="file" accept=".json" hidden onChange={(e) => e.target.files?.[0] && loadKeypoints(e.target.files[0])} />
            </label>
            <button type="button" className="btn btn-quiet" onClick={exportLabels} disabled={!labels.length}>
              Export {labels.length} labels
            </button>
          </div>
          {status && <Notice>{status}</Notice>}
        </section>
        {times.length > 0 && (
          <div className="split">
            <div className="stage">
              <div className="stage-canvas-wrap">
                <canvas ref={canvasRef} role="img" aria-label={`Frame ${frame}`} />
              </div>
              <input
                type="range"
                min={0}
                max={times.length - 1}
                value={frame}
                onChange={(e) => setFrame(Number(e.target.value))}
                aria-label="Frame"
                style={{ width: '100%', minHeight: 44 }}
              />
              <div className="row">
                <button type="button" className="btn-chip" onClick={() => setFrame((f) => Math.max(0, f - 1))}>
                  ← Frame
                </button>
                <button type="button" className="btn-chip" onClick={() => setFrame((f) => Math.min(times.length - 1, f + 1))}>
                  Frame →
                </button>
                {Object.entries(KEYS).map(([k, v]) => (
                  <button key={k} type="button" className="btn-chip" onClick={() => mark(v)}>
                    {k} · {NAME(v)}
                  </button>
                ))}
              </div>
            </div>
            <section className="card card-gap">
              <h2 className="heading">Labels</h2>
              {!labels.length && <p className="small">No labels yet.</p>}
              <ul className="stack-2" style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 480, overflowY: 'auto' }}>
                {labels.map((l, i) => (
                  <li key={i} className="row-between">
                    <button type="button" className="link-btn" onClick={() => setFrame(l.frame)}>
                      {NAME(l)}
                    </button>
                    <span className="mono">
                      frame {l.frame} · {l.tMs.toFixed(1)} ms
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
