import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { decodeKeypoints, DEFAULT_BANDS, type KeypointsFile, type QualityCheck } from '@stridewise/biomech';
import type { Band } from '@stridewise/biomech';
import { api, errorMessage } from '../api/client';
import { MobileBar } from '../components/Layout';
import { ErrorState, Field, Loading, Notice, Segmented, SelectField } from '../components/ui';
import { FilmingGuide, ProgressPanel, QualityChecks, type AfterStage } from '../components/analyse';
import { runAnalysis, type LiveFrame, type Progress, type RunOutput } from '../engine/run';
import { useAsync, useDocumentTitle } from '../lib/useAsync';

type Source = { kind: 'video'; file: File } | { kind: 'keypoints'; file: KeypointsFile; name: string };
type Stage = 'setup' | 'running' | 'blocked' | 'saving' | 'uploading' | 'done' | 'save-error';

/** Engine and decoder errors are technical; say what happened and what to do instead. Detail goes to the console. */
function friendlyRunError(e: unknown): string {
  const raw = e instanceof Error ? e.message : String(e);
  console.warn('[analysis]', raw);
  if (/codec|decode|samples|video track|read the video|frames decoded|Timed out waiting/i.test(raw))
    return 'This video couldn’t be read. Try an MP4 or MOV straight from the phone camera, 8 to 15 seconds long.';
  if (/not installed on this server/i.test(raw)) return 'Analysis isn’t available right now. Ask your admin to check the setup.';
  if (/pose|worker|took too long|stopped responding|memory/i.test(raw))
    return 'The analysis stopped before it finished. Close other apps and try again. On an older phone, set Detail to “Faster”.';
  return 'Something went wrong during the analysis. Try again.';
}

export default function AnalysePage() {
  useDocumentTitle('New analysis');
  const nav = useNavigate();
  const [params] = useSearchParams();
  const athletes = useAsync(() => api.athletes(), []);
  const bands = useAsync(() => api.bands(), []);

  const [athleteId, setAthleteId] = useState(params.get('athlete') ?? '');
  const [view, setView] = useState<'side' | 'back'>('side');
  const [surface, setSurface] = useState<'treadmill' | 'overground'>('treadmill');
  const [speed, setSpeed] = useState('');
  const [model, setModel] = useState<'full' | 'lite'>('full');
  const [keepVideo, setKeepVideo] = useState(false);
  const [source, setSource] = useState<Source | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [stage, setStage] = useState<Stage>('setup');
  const [progress, setProgress] = useState<Progress | null>(null);
  const [live, setLive] = useState<LiveFrame | null>(null);
  const [output, setOutput] = useState<RunOutput | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const chosen = athletes.data?.find((a) => a.id === athleteId);
  const busy = stage === 'running' || stage === 'saving' || stage === 'uploading' || stage === 'done';
  // leaving mid-analysis loses the work: ask first (browsers show their own wording)
  useEffect(() => {
    if (!busy || stage === 'done') return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [busy, stage]);
  const abortRef = useRef<AbortController | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recordInput = useRef<HTMLInputElement>(null);
  const kpInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!athleteId && athletes.data?.length === 1) setAthleteId(athletes.data[0].id);
  }, [athletes.data, athleteId]);
  useEffect(() => () => abortRef.current?.abort(), []);

  // The page is long on a phone. When a run starts, or ends without a report, bring that part to the top:
  // a message below the fold looks like an app that is stuck.
  const outcome = useRef<HTMLDivElement>(null);
  const ended = stage === 'blocked' || stage === 'save-error' || (stage === 'setup' && !!runError);
  useEffect(() => {
    if (stage !== 'running' && !ended) return;
    window.scrollTo({ top: 0 });
    if (ended) outcome.current?.focus({ preventScroll: true });
  }, [stage, ended]);

  const athlete = useMemo(() => athletes.data?.find((a) => a.id === athleteId), [athletes.data, athleteId]);

  const pickFile = (f: File | undefined | null) => {
    if (!f) return;
    if (!f.type.startsWith('video/') && !/\.(mp4|mov|m4v|webm)$/i.test(f.name)) {
      setErrors((e) => ({ ...e, source: 'Choose a video file (MP4 or MOV).' }));
      return;
    }
    if (f.size > 1024 * 1024 * 1024) {
      setErrors((e) => ({ ...e, source: 'That video is over 1 GB. Trim it to 8 to 15 seconds.' }));
      return;
    }
    setErrors((e) => ({ ...e, source: '' }));
    setSource({ kind: 'video', file: f });
  };

  const pickKeypoints = async (f: File | undefined | null) => {
    if (!f) return;
    try {
      const json = JSON.parse(await f.text());
      decodeKeypoints(json); // validates the format
      setSource({ kind: 'keypoints', file: json, name: f.name });
      setErrors((e) => ({ ...e, source: '' }));
    } catch {
      setErrors((e) => ({ ...e, source: 'That file is not a Stridewise keypoints file.' }));
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    const f = e.dataTransfer.files?.[0];
    if (f?.name.endsWith('.json')) pickKeypoints(f);
    else pickFile(f);
  };

  const start = async () => {
    const errs: Record<string, string> = {};
    if (!athlete) errs.athlete = 'Choose the athlete.';
    const sp = speed ? Number(speed.replace(',', '.')) : NaN;
    if (surface === 'treadmill' && !(sp > 3 && sp < 40)) errs.speed = 'Enter the treadmill speed in km/h.';
    if (surface === 'overground' && speed && !(sp > 3 && sp < 40)) errs.speed = 'Enter a speed between 3 and 40 km/h, or leave it blank.';
    if (!source) errs.source = 'Choose or record a video.';
    setErrors(errs);
    if (Object.keys(errs).length || !athlete || !source) return;

    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setStage('running');
    setRunError(null);
    setOutput(null);
    setProgress(null);
    try {
      const out = await runAnalysis({
        source,
        view,
        surface,
        heightCm: athlete.heightCm,
        speedKmh: Number.isFinite(sp) ? sp : undefined,
        bands: (bands.data as Band[] | undefined) ?? DEFAULT_BANDS,
        model,
        signal: ctrl.signal,
        onProgress: setProgress,
        onLive: setLive,
      });
      setOutput(out);
      if (out.result.blocked) {
        setStage('blocked');
        return;
      }
      await save(out, Number.isFinite(sp) ? sp : null);
    } catch (e) {
      if ((e as Error).name === 'AbortError') {
        setStage('setup');
        return;
      }
      setRunError(friendlyRunError(e));
      setStage('setup');
    }
  };

  const save = async (out: RunOutput, sp: number | null) => {
    if (!athlete) return;
    setStage('saving');
    try {
      const detail = await api.createAnalysis({
        athleteId: athlete.id,
        view,
        surface,
        speedKmh: sp,
        result: { ...JSON.parse(JSON.stringify(out.result)), stillsFromVideo: out.stillsFromVideo },
        keypoints: out.keypoints,
        keyframes: out.keyframes,
        keepVideo: keepVideo && source?.kind === 'video',
      });
      if (keepVideo && source?.kind === 'video') {
        setStage('uploading');
        setUploadPct(0);
        try {
          await api.uploadVideo(detail.id, source.file, setUploadPct);
        } catch (e) {
          console.warn(e); // the report is saved; it simply opens without the video
        }
      }
      // a short "Report ready" beat, then the report
      setStage('done');
      await new Promise((r) => setTimeout(r, 700));
      nav(`/analyses/${detail.id}`, { replace: true });
    } catch (e) {
      setRunError(errorMessage(e));
      setStage('save-error');
    }
  };

  const reset = () => {
    setStage('setup');
    setOutput(null);
    setProgress(null);
    setLive(null);
    setSource(null);
  };

  const checks: QualityCheck[] | null = output?.result.quality.checks ?? null;
  const sourceName = source ? (source.kind === 'video' ? source.file.name : source.name) : '';

  if (athletes.loading) return <main className="page" id="main"><Loading /></main>;
  if (athletes.error) return <main className="page" id="main"><ErrorState message={athletes.error} onRetry={athletes.reload} /></main>;

  if (athletes.data && athletes.data.length === 0)
    return (
      <main className="page page-form" id="main">
        <h1 className="page-title">New analysis</h1>
        <Notice>
          Add an athlete first, with their height and consent. <Link to="/athletes/new">Add athlete</Link>
        </Notice>
      </main>
    );

  return (
    <>
      <MobileBar back={athlete ? `/athletes/${athlete.id}` : '/athletes'} title="New analysis" />
      <main className="page" id="main">
        <h1 className="page-title">New analysis</h1>
        <div className="split">
          <div className="stack">
            {/* only while work is going on: left up after a refusal it reads “Almost there” for ever */}
            {busy && (
              <ProgressPanel
                progress={progress}
                live={live}
                fileName={sourceName}
                onCancel={stage === 'running' ? () => abortRef.current?.abort() : undefined}
                withUpload={keepVideo && source?.kind === 'video'}
                after={
                  (stage === 'saving'
                    ? { stage: 'saving' }
                    : stage === 'uploading'
                      ? { stage: 'uploading', pct: uploadPct }
                      : stage === 'done'
                        ? { stage: 'done' }
                        : null) as AfterStage | null
                }
              />
            )}
            {ended && (
              <div ref={outcome} tabIndex={-1} className="stack">
                {stage === 'setup' && runError && <Notice kind="error">{runError}</Notice>}
                {stage === 'blocked' && output && (
                  <Notice kind="error">
                    <div className="stack-2">
                      <strong>This video can’t be measured.</strong>
                      <span>{output.result.blocked}</span>
                      <div className="row">
                        <button type="button" className="btn btn-primary" onClick={reset}>
                          Try another video
                        </button>
                      </div>
                    </div>
                  </Notice>
                )}
                {stage === 'save-error' && output && (
                  <Notice kind="error">
                    <div className="stack-2">
                      <strong>The analysis finished but didn’t save.</strong>
                      <span>{runError}</span>
                      <div className="row">
                        <button type="button" className="btn btn-primary" onClick={() => save(output, speed ? Number(speed) : null)}>
                          Try saving again
                        </button>
                        <button type="button" className="btn btn-quiet" onClick={reset}>
                          Start over
                        </button>
                      </div>
                    </div>
                  </Notice>
                )}
              </div>
            )}

            {stage === 'setup' && (
              <>
                <section className="card card-gap" aria-labelledby="run-h">
                  <h2 id="run-h" className="label">
                    1 · Who and how
                  </h2>
                  <div className="form-grid">
                    <SelectField label="Athlete" value={athleteId} onChange={(e) => setAthleteId(e.target.value)} error={errors.athlete}>
                      <option value="">Choose…</option>
                      {athletes.data?.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.name}
                        </option>
                      ))}
                    </SelectField>
                    <Field
                      label={surface === 'treadmill' ? 'Treadmill speed, km/h' : 'Speed, km/h (optional)'}
                      inputMode="decimal"
                      value={speed}
                      onChange={(e) => setSpeed(e.target.value)}
                      error={errors.speed}
                      hint={surface === 'overground' ? 'Left blank, speed is estimated from the video.' : undefined}
                    />
                  </div>
                  <div className="row" style={{ alignItems: 'flex-start', gap: 'var(--space-6)' }}>
                    <Segmented label="Camera view" value={view} onChange={setView} options={[{ value: 'side', label: 'Side' }, { value: 'back', label: 'Back' }]} />
                    <Segmented
                      label="Surface"
                      value={surface}
                      onChange={(v) => {
                        setSurface(v);
                        setErrors((e) => ({ ...e, speed: '' })); // the rule for speed changes with the surface
                      }}
                      options={[
                        { value: 'treadmill', label: 'Treadmill' },
                        { value: 'overground', label: 'Overground' },
                      ]}
                    />
                  </div>
                </section>

                <section className="card card-gap" aria-labelledby="vid-h">
                  <h2 id="vid-h" className="label">
                    2 · The video
                  </h2>
                  <div className="only-mobile">
                    <FilmingGuide view={view} />
                  </div>
                  <div
                    className="dropzone"
                    data-over={over}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setOver(true);
                    }}
                    onDragLeave={() => setOver(false)}
                    onDrop={onDrop}
                  >
                    {source ? (
                      <p>
                        <strong>{sourceName}</strong>
                        {source.kind === 'video' && <span className="small"> · {(source.file.size / 1e6).toFixed(1)} MB</span>}
                        {source.kind === 'keypoints' && <span className="small"> · keypoints file</span>}
                      </p>
                    ) : (
                      <p>Drop a video here, or choose one</p>
                    )}
                    <div className="seg-group" style={{ justifyContent: 'center' }}>
                      <button type="button" className="btn btn-primary" onClick={() => fileInput.current?.click()}>
                        {source ? 'Choose a different video' : 'Choose video'}
                      </button>
                      <button type="button" className="btn" onClick={() => recordInput.current?.click()}>
                        Record a video
                      </button>
                    </div>
                    <input ref={fileInput} type="file" accept="video/*,.mov,.mp4,.m4v" hidden aria-label="Choose a video file" tabIndex={-1} onChange={(e) => pickFile(e.target.files?.[0])} data-testid="video-input" />
                    <input ref={recordInput} type="file" accept="video/*" capture="environment" hidden aria-label="Record a video" tabIndex={-1} onChange={(e) => pickFile(e.target.files?.[0])} />
                    <input ref={kpInput} type="file" accept="application/json,.json" hidden aria-label="Choose a keypoints file" tabIndex={-1} onChange={(e) => pickKeypoints(e.target.files?.[0])} data-testid="keypoints-input" />
                    <span className="small">MP4 or MOV, 8 to 15 seconds. Only the first 20 seconds are analysed.</span>
                  </div>
                  {errors.source && (
                    <p className="error-text" role="alert">
                      {errors.source}
                    </p>
                  )}
                  <p className="small">
                    {chosen ? `Film ${chosen.name.trim().split(/\s+/)[0]} only with their agreement: they gave it when you added them.` : 'Film only athletes who have agreed to it.'}
                  </p>
                  <details className="more-options" open={keepVideo || model !== 'full' || undefined}>
                    <summary>More options</summary>
                    <div className="stack">
                      <Segmented
                        label="Detail"
                        value={model}
                        onChange={setModel}
                        options={[
                          { value: 'full', label: 'Standard' },
                          { value: 'lite', label: 'Faster, for older phones' },
                        ]}
                      />
                      <label className="check-row">
                        <input type="checkbox" checked={keepVideo} onChange={(e) => setKeepVideo(e.target.checked)} disabled={source?.kind === 'keypoints'} />
                        <span>
                          Keep the video with this report
                          <br />
                          <span className="small">Off by default. When on, the video is stored with the report so you can play it back and scrub through it later.</span>
                        </span>
                      </label>
                      <button type="button" className="btn btn-quiet" onClick={() => kpInput.current?.click()}>
                        Import a keypoints file
                      </button>
                    </div>
                  </details>
                </section>

                <div>
                  <button type="button" className="btn btn-primary" onClick={start}>
                    Analyse
                  </button>
                </div>
              </>
            )}
          </div>
          <aside className="stack">
            {!busy && (
              <div className="no-mobile">
                <FilmingGuide view={view} />
              </div>
            )}
            <QualityChecks checks={checks} pending={stage === 'running' || !checks} />
          </aside>
        </div>
      </main>
    </>
  );
}
