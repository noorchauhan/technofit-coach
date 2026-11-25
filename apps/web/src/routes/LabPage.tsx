import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { DEFAULT_BANDS, decodeKeypoints, ENGINE_VERSION, type Band, type KeypointsFile } from '@stridewise/biomech';
import { METRIC_INFO, formatValue } from '@stridewise/shared';
import { api, errorMessage } from '../api/client';
import { useAuth } from '../auth/AuthContext';
import { ProgressPanel, QualityChecks } from '../components/analyse';
import { Field, Notice, Segmented, StateMark } from '../components/ui';
import { runAnalysis, type LiveFrame, type Progress, type RunOutput } from '../engine/run';
import { useDocumentTitle } from '../lib/useAsync';

function download(name: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export default function LabPage() {
  useDocumentTitle('Engine lab');
  const { user } = useAuth();
  const [height, setHeight] = useState('175');
  const [speed, setSpeed] = useState('10');
  const [seconds, setSeconds] = useState('15');
  const [method, setMethod] = useState<'stridewise' | 'ochy'>('stridewise');
  const [view, setView] = useState<'side' | 'back'>('side');
  const [surface, setSurface] = useState<'treadmill' | 'overground'>('treadmill');
  const [model, setModel] = useState<'full' | 'lite'>('full');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [live, setLive] = useState<LiveFrame | null>(null);
  const [out, setOut] = useState<RunOutput | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const [name, setName] = useState('');
  const abort = useRef<AbortController | null>(null);
  const vid = useRef<HTMLInputElement>(null);
  const kp = useRef<HTMLInputElement>(null);

  const run = async (source: { kind: 'video'; file: File } | { kind: 'keypoints'; file: KeypointsFile; name: string }) => {
    setErr(null);
    setOut(null);
    setRunning(true);
    setName(source.kind === 'video' ? source.file.name : source.name);
    const ctrl = new AbortController();
    abort.current = ctrl;
    try {
      let bands: Band[] = DEFAULT_BANDS;
      if (user?.role === 'coach') bands = (await api.bands().catch(() => DEFAULT_BANDS)) as Band[];
      const o = await runAnalysis({
        source,
        view,
        surface,
        heightCm: Number(height) || 175,
        speedKmh: Number(speed) || undefined,
        bands,
        model,
        maxDurationS: Number(seconds) || undefined,
        eventMethod: method,
        signal: ctrl.signal,
        onProgress: setProgress,
        onLive: setLive,
      });
      setOut(o);
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setErr(errorMessage(e));
    } finally {
      setRunning(false);
    }
  };

  const base = name.replace(/\.[^.]+$/, '') || 'clip';
  return (
    <div className="app">
      <header className="plainbar">
        <Link to="/" className="brand">
          Stridewise
        </Link>
        <span className="chip">Lab</span>
      </header>
      <main className="page" id="main">
        <div className="stack-2">
          <h1 className="page-title">Engine lab</h1>
          <p className="small">
            Runs the analysis engine ({ENGINE_VERSION}) on a clip without saving anything. Download the keypoints as a test fixture, or label events in the{' '}
            <Link to="/lab/label">labelling tool</Link>.
          </p>
        </div>
        <section className="card card-gap">
          <div className="form-grid">
            <Field label="Runner height, cm" inputMode="decimal" value={height} onChange={(e) => setHeight(e.target.value)} />
            <Field label="Speed, km/h" inputMode="decimal" value={speed} onChange={(e) => setSpeed(e.target.value)} />
            <Field label="Seconds to analyse, from the start" inputMode="decimal" value={seconds} onChange={(e) => setSeconds(e.target.value)} />
          </div>
          <div className="row" style={{ alignItems: 'flex-start', gap: 'var(--space-6)' }}>
            <Segmented label="View" value={view} onChange={setView} options={[{ value: 'side', label: 'Side' }, { value: 'back', label: 'Back' }]} />
            <Segmented label="Surface" value={surface} onChange={setSurface} options={[{ value: 'treadmill', label: 'Treadmill' }, { value: 'overground', label: 'Overground' }]} />
            <Segmented label="Pose model" value={model} onChange={setModel} options={[{ value: 'full', label: 'Full' }, { value: 'lite', label: 'Lite' }]} />
            <Segmented
              label="Event method"
              value={method}
              onChange={setMethod}
              options={[
                { value: 'stridewise', label: 'Stridewise (default)' },
                { value: 'ochy', label: 'Ochy published' },
              ]}
            />
          </div>
          <div className="row">
            <button type="button" className="btn btn-primary" disabled={running} onClick={() => vid.current?.click()}>
              Choose video
            </button>
            <button type="button" className="btn" disabled={running} onClick={() => kp.current?.click()}>
              Load keypoints JSON
            </button>
            {running && (
              <button type="button" className="btn btn-quiet" onClick={() => abort.current?.abort()}>
                Cancel
              </button>
            )}
          </div>
          <input ref={vid} type="file" accept="video/*" hidden onChange={(e) => e.target.files?.[0] && run({ kind: 'video', file: e.target.files[0] })} />
          <input
            ref={kp}
            type="file"
            accept=".json,application/json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                const json = JSON.parse(await f.text());
                decodeKeypoints(json);
                run({ kind: 'keypoints', file: json, name: f.name });
              } catch {
                setErr('That is not a Stridewise keypoints file.');
              }
            }}
          />
        </section>
        {err && <Notice kind="error">{err}</Notice>}
        {(running || out) && <ProgressPanel progress={progress} live={live} fileName={name} />}
        {out && (
          <>
            <section className="card card-gap">
              <div className="row-between">
                <h2 className="heading">Result</h2>
                <div className="row">
                  <button type="button" className="btn" onClick={() => download(`${base}.keypoints.json`, out.keypoints)}>
                    Download keypoints
                  </button>
                  <button type="button" className="btn btn-quiet" onClick={() => download(`${base}.result.json`, out.result)}>
                    Download result
                  </button>
                </div>
              </div>
              <p className="mono">
                {out.result.fps} fps · {out.result.strideCount} strides · {out.frames.length} frames · {out.width}×{out.height}
                {out.decode ? ` · ${out.decode.method} ${out.decode.codec}` : ''}
                {out.poseMode ? ` · pose ${out.poseMode}` : ''}
                {out.result.scale ? ` · ${(out.result.scale.mPerPx * 1000).toFixed(2)} mm/px · facing ${out.result.scale.direction > 0 ? 'right' : 'left'}` : ''}
              </p>
              {out.result.blocked && <Notice kind="error">Blocked: {out.result.blocked}</Notice>}
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Metric</th>
                      <th scope="col">Value</th>
                      <th scope="col">L · R</th>
                      <th scope="col">State</th>
                      <th scope="col">Band</th>
                      <th scope="col">Confidence</th>
                      <th scope="col">Strides</th>
                    </tr>
                  </thead>
                  <tbody>
                    {out.result.metrics.map((m) => (
                      <tr key={m.key}>
                        <td>{METRIC_INFO[m.key]?.name ?? m.key}</td>
                        <td className="mono">
                          {formatValue(m.key, m.value, m.label)} {m.unit}
                        </td>
                        <td className="mono">{m.left !== undefined ? `${m.left} · ${m.right}` : ''}</td>
                        <td>{m.state !== 'info' ? <StateMark state={m.state} direction={m.direction} /> : <span className="small">info</span>}</td>
                        <td className="mono">{m.band ? `${m.band[0]} – ${m.band[1]}` : ''}</td>
                        <td>{m.confidence}</td>
                        <td className="mono">{m.perStride.length}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="small">Priorities: {out.result.priorities.join(', ') || 'none'}</p>
            </section>
            <QualityChecks checks={out.result.quality.checks} />
            <section className="card card-gap">
              <h2 className="heading">Events</h2>
              <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th scope="col">Foot</th>
                      <th scope="col">Event</th>
                      <th scope="col">Time, ms</th>
                      <th scope="col">Frame</th>
                      <th scope="col">Quality</th>
                    </tr>
                  </thead>
                  <tbody>
                    {out.result.events.map((e, i) => (
                      <tr key={i}>
                        <td>{e.foot}</td>
                        <td>{e.type}</td>
                        <td className="mono">{e.tMs.toFixed(1)}</td>
                        <td className="mono">{e.frame}</td>
                        <td className="mono">{e.quality.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}
