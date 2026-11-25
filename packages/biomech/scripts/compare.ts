/**
 * Compare engine output with hand labels (from /lab/label) or wearable reference values.
 * Prints bias, 95% limits of agreement and mean absolute error per metric, plus event timing errors.
 *
 * Usage (from the repo root):
 *   pnpm compare manifest.json
 *   pnpm compare --keypoints clip.keypoints.json --labels clip.labels.json --height 175 [--speed 10] [--view side] [--surface treadmill]
 *
 * manifest.json:
 *   { "csv": "optional/wearable.csv",            // columns: clip,metric,value
 *     "clips": [ { "name": "riya-1", "keypoints": "riya-1.keypoints.json", "labels": "riya-1.labels.json",
 *                  "heightCm": 165, "speedKmh": 10.5, "view": "side", "surface": "treadmill",
 *                  "reference": { "cadence": 168 } } ] }
 * Paths are relative to the manifest.
 */
import { readFileSync } from 'node:fs';
import { dirname, resolve, basename } from 'node:path';
import { analyse, decodeKeypoints, DEFAULT_BANDS } from '../src/index';
import { agreement, matchEvents, metricsFromLabels, target, type LabelsFile } from '../src/validation';

type Clip = {
  name?: string;
  keypoints: string;
  labels?: string;
  heightCm: number;
  speedKmh?: number;
  view?: 'side' | 'back';
  surface?: 'treadmill' | 'overground';
  reference?: Record<string, number>;
};

function args() {
  const a = process.argv.slice(2);
  const get = (k: string) => {
    const i = a.indexOf(`--${k}`);
    return i >= 0 ? a[i + 1] : undefined;
  };
  if (get('keypoints')) {
    return {
      base: process.cwd(),
      csv: undefined as string | undefined,
      clips: [
        {
          keypoints: get('keypoints')!,
          labels: get('labels'),
          heightCm: Number(get('height') ?? 175),
          speedKmh: get('speed') ? Number(get('speed')) : undefined,
          view: (get('view') as 'side' | 'back') ?? 'side',
          surface: (get('surface') as 'treadmill' | 'overground') ?? 'treadmill',
        },
      ] as Clip[],
    };
  }
  if (!a[0]) {
    console.error('Usage: pnpm compare manifest.json  |  pnpm compare --keypoints k.json --labels l.json --height 175');
    process.exit(2);
  }
  const path = resolve(a[0]);
  const m = JSON.parse(readFileSync(path, 'utf8')) as { csv?: string; clips: Clip[] };
  return { base: dirname(path), csv: m.csv, clips: m.clips };
}

function readCsv(path: string): Map<string, Record<string, number>> {
  const out = new Map<string, Record<string, number>>();
  const lines = readFileSync(path, 'utf8').split(/\r?\n/).filter(Boolean);
  const head = lines.shift()!.split(',').map((s) => s.trim().toLowerCase());
  const ci = head.indexOf('clip'),
    mi = head.indexOf('metric'),
    vi = head.indexOf('value');
  for (const l of lines) {
    const c = l.split(',');
    const rec = out.get(c[ci].trim()) ?? {};
    rec[c[mi].trim()] = Number(c[vi]);
    out.set(c[ci].trim(), rec);
  }
  return out;
}

const f = (x: number, d = 1) => (Number.isFinite(x) ? x.toFixed(d) : '—');

const { base, csv, clips } = args();
const wearable = csv ? readCsv(resolve(base, csv)) : new Map<string, Record<string, number>>();
const pairs = new Map<string, { e: number[]; r: number[]; fps: number[] }>();
const evErr = { strike: [] as number[], toeoff: [] as number[] };
let missed = 0;

for (const c of clips) {
  const name = c.name ?? basename(c.keypoints).replace(/\.keypoints\.json$|\.json$/, '');
  const { frames } = decodeKeypoints(JSON.parse(readFileSync(resolve(base, c.keypoints), 'utf8')));
  const res = analyse(frames, { heightCm: c.heightCm, speedKmh: c.speedKmh }, DEFAULT_BANDS, { view: c.view ?? 'side', surface: c.surface ?? 'treadmill' });
  const ref: Record<string, number> = { ...(wearable.get(name) ?? {}), ...(c.reference ?? {}) };
  if (c.labels) {
    const labels = JSON.parse(readFileSync(resolve(base, c.labels), 'utf8')) as LabelsFile;
    const fromLabels = metricsFromLabels(labels.labels);
    for (const [k, v] of Object.entries(fromLabels)) if (!(k in ref) && v !== undefined) ref[k] = v;
    const m = matchEvents(res.events, labels.labels);
    missed += m.missed;
    for (const x of m.matched) evErr[x.type].push(x.errMs);
  }
  console.log(`\n${name}: ${res.fps} fps, ${res.strideCount} strides, quality ${res.quality.overall}${res.blocked ? `, BLOCKED: ${res.blocked}` : ''}`);
  for (const [k, v] of Object.entries(ref)) {
    const e = res.metrics.find((m) => m.key === k)?.value;
    console.log(`  ${k.padEnd(26)} engine ${f(e ?? NaN)}  reference ${f(v)}  diff ${f((e ?? NaN) - v)}`);
    const p = pairs.get(k) ?? { e: [], r: [], fps: [] };
    p.e.push(e ?? NaN);
    p.r.push(v);
    p.fps.push(res.fps);
    pairs.set(k, p);
  }
}

console.log('\nAgreement across clips (engine − reference)');
console.log('metric'.padEnd(26), 'n'.padStart(3), 'bias'.padStart(8), 'LoA low'.padStart(9), 'LoA high'.padStart(9), 'MAE'.padStart(7), 'RMSE'.padStart(7), '  target');
for (const [k, p] of pairs) {
  const a = agreement(p.e, p.r);
  const t = target(k, Math.min(...p.fps));
  const pass = t ? ((t.stat === 'mae' ? a.mae : a.rmse) <= t.limit ? 'PASS' : 'FAIL') : '';
  console.log(k.padEnd(26), String(a.n).padStart(3), f(a.bias, 2).padStart(8), f(a.loaLow, 2).padStart(9), f(a.loaHigh, 2).padStart(9), f(a.mae, 2).padStart(7), f(a.rmse, 2).padStart(7), `  ${t ? `${t.text} ${pass}` : ''}`);
}
if (evErr.strike.length || evErr.toeoff.length) {
  console.log('\nEvent timing (engine − label, ms)');
  for (const k of ['strike', 'toeoff'] as const) {
    const a = agreement(evErr[k], evErr[k].map(() => 0));
    console.log(`  ${k.padEnd(8)} n ${a.n}  bias ${f(a.bias)}  LoA ${f(a.loaLow)} to ${f(a.loaHigh)}  MAE ${f(a.mae)}`);
  }
  console.log(`  labels with no engine event within 100 ms: ${missed}`);
  console.log('  Use the strike and toe-off bias to set fsOffsetS / toOffsetS in packages/biomech/src/events.ts (then bump ENGINE_VERSION).');
}
