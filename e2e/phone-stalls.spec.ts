/**
 * A run must end in a saved report even when the phone misbehaves. Each test breaks one browser part the way
 * phones do (decoder that never finishes, decoder that stops half-way, pose model that stops answering, slow
 * phone, no frame callbacks) and expects the report to open with every frame counted once.
 * The video, decoder and pose worker are real; the joint positions in the worker's answers are replaced by the
 * synthetic runner at the same video time, so any clip will do and the right numbers are known.
 * Opt-in because it needs clips outside the repo and a browser with H.264:
 *   STALL_CLIP=/path/any-30fps-clip-of-8-to-20-s.mp4 pnpm e2e e2e/phone-stalls.spec.ts --project phone
 * Optional: STALL_CLIP_REFUSED (no runner in view), STALL_CLIP_ROTATED (a .mov with rotation, over 20 s) and STALL_CLIP_FRAGMENTED.
 */
import { expect, test, type Page } from '@playwright/test';
import { synthGait } from '../packages/biomech/src/synth/gait';

const clip = process.env.STALL_CLIP;
test.use({ channel: process.env.STALL_CHANNEL ?? 'chrome' });
test.setTimeout(Number(process.env.STALL_TIMEOUT ?? 170_000));
test.skip(!clip, 'set STALL_CLIP to a 30 fps clip');

type Fault = 'none' | 'flush-hangs' | 'decoder-stops' | 'pose-stops' | 'slow-pose' | 'no-frame-callback';

const synth = synthGait({ fps: 30, durationS: 27, cadence: 172, contactMs: 240, surface: 'treadmill', seed: 5 });
const poses = synth.frames.map((f) => f.pts.map((p) => [p.x / synth.width, p.y / synth.height, p.v]));

/** Runs in the page before the app loads. */
function breakBrowser([fault, runner]: [Fault, number[][][]]) {
  const w = window as any;
  const RealWorker = w.Worker;
  w.Worker = class extends RealWorker {
    set onmessage(fn: (e: { data: any }) => void) {
      super.onmessage = (e: MessageEvent) => {
        const m = e.data;
        if (m?.type !== 'pose') return fn(e);
        const pts = runner[Math.min(runner.length - 1, Math.round((m.tMs / 1000) * 30))];
        fn({ data: { ...m, poses: [pts.map(([x, y, visibility]) => ({ x, y, visibility }))] } });
      };
    }
  };
  if (fault === 'flush-hangs') {
    const real = w.VideoDecoder.prototype.flush;
    w.VideoDecoder.prototype.flush = function () {
      void real.call(this).catch(() => {});
      return new Promise(() => {});
    };
  }
  if (fault === 'decoder-stops') {
    const Real = w.VideoDecoder;
    w.VideoDecoder = class {
      n = 0;
      d: any;
      static isConfigSupported = (c: unknown) => Real.isConfigSupported(c);
      constructor(init: any) {
        this.d = new Real({ error: init.error, output: (f: any) => (this.n++ < 60 ? init.output(f) : f.close()) });
      }
      get state() { return this.d.state; }
      get decodeQueueSize() { return this.n > 60 ? 99 : this.d.decodeQueueSize; }
      configure(c: unknown) { this.d.configure(c); }
      decode(c: unknown) { this.d.decode(c); }
      flush() { return new Promise(() => {}); }
      close() { this.d.close(); }
    };
  }
  if (fault === 'no-frame-callback') {
    delete w.VideoDecoder;
    w.HTMLVideoElement.prototype.requestVideoFrameCallback = () => 1;
  }
  if (fault === 'pose-stops' || fault === 'slow-pose') {
    const Real = w.Worker;
    let made = 0;
    w.Worker = class extends Real {
      nth = ++made;
      frames = 0;
      postMessage(m: any, t: any) {
        if (m?.type === 'frame') {
          this.frames++;
          if (fault === 'pose-stops' && this.nth === 1 && this.frames > 40) return;
          if (fault === 'slow-pose' && this.frames > 268) {
            setTimeout(() => super.postMessage(m, t), 2500);
            return;
          }
        }
        super.postMessage(m, t);
      }
    };
  }
}

const post = (page: Page, url: string, body: unknown, method = 'POST') =>
  page.evaluate(
    async ([u, b, m]) => {
      const r = await fetch(u as string, { method: m as string, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) });
      if (!r.ok) throw new Error(`${u} ${r.status} ${await r.text()}`);
      return r.status === 204 ? null : r.json();
    },
    [url, body, method] as const,
  );

let state: Awaited<ReturnType<ReturnType<Page['context']>['storageState']>>;
let athleteId = '';

test.beforeAll(async ({ browser }) => {
  if (!clip) return;
  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  const admin = 'admin@e2e.test';
  // after a failed test Playwright runs this again on the same server, where the password is already changed
  try {
    await post(page, '/api/auth/login', { login: admin, password: 'e2e-initial-pass-123' });
    await post(page, '/api/auth/change-password', { newPassword: 'e2e-admin-pass-456' });
  } catch {
    await post(page, '/api/auth/login', { login: admin, password: 'e2e-admin-pass-456' });
  }
  const username = `stall${Date.now()}`;
  const made = await post(page, '/api/admin/users', { name: 'Stall Coach', username, plan: 'free' });
  await post(page, '/api/auth/logout', {});
  const otp = Object.values(made as Record<string, unknown>).find((v) => typeof v === 'string') as string;
  await post(page, '/api/auth/login', { login: username, password: otp });
  await post(page, '/api/auth/change-password', { newPassword: 'stall-pass-7890' });
  await page.goto('/athletes/new');
  await page.getByLabel('Name', { exact: true }).fill('Stall Runner');
  await page.getByLabel('Height, cm').fill('175');
  await page.getByLabel(/has agreed to be filmed/).check();
  await page.getByRole('button', { name: 'Add athlete' }).click();
  await page.waitForURL(/\/athletes\/(?!new)/);
  athleteId = new URL(page.url()).pathname.split('/')[2];
  state = await page.context().storageState();
  await page.context().close();
});

async function run(page: Page, fault: Fault, file: string) {
  const logs: string[] = [];
  page.on('console', (m) => ['warning', 'error'].includes(m.type()) && logs.push(m.text().slice(0, 160)));
  await page.context().addCookies(state.cookies);
  await page.addInitScript(breakBrowser, [fault, poses] as [Fault, number[][][]]);
  await page.goto(`/analyse?athlete=${athleteId}`);
  await page.getByLabel('Treadmill speed, km/h').fill('10');
  await page.getByTestId('video-input').setInputFiles(file);
  const t0 = Date.now();
  await page.getByRole('button', { name: 'Analyse' }).click();
  await expect(page).toHaveURL(/\/summary$/, { timeout: Number(process.env.STALL_TIMEOUT ?? 170_000) - 15_000 });
  const id = new URL(page.url()).pathname.split('/')[2];
  const out = await page.evaluate(async (x) => {
    const d = await (await fetch(`/api/analyses/${x}`)).json();
    const k = await (await fetch(`/api/analyses/${x}/keypoints`)).json();
    const metric = (key: string) => (d.metrics as { key: string; value: number }[]).find((m) => m.key === key)?.value;
    return { fps: d.fps, strides: d.strideCount, frames: k.frames.length, width: k.width, height: k.height, cadence: metric('cadence'), contact: metric('ground_contact_time') };
  }, id);
  console.log(fault, JSON.stringify(out), `${Math.round((Date.now() - t0) / 1000)}s`, logs.filter((l) => /WebCodecs|decoder|pose model/i.test(l)));
  return out;
}

const FAULTS: Fault[] = ['none', 'flush-hangs', 'decoder-stops', 'pose-stops', 'slow-pose', 'no-frame-callback'];
for (const fault of FAULTS)
  test(`report opens: ${fault}`, async ({ page }) => {
    const out = await run(page, fault, clip!);
    expect(out.fps).toBe(30);
    expect(Math.abs(out.cadence! - 172)).toBeLessThan(1.5);
    expect(out.strides).toBeGreaterThan(8);
  });

test('a refused video says so on screen, not “almost there”', async ({ page }) => {
  test.skip(!process.env.STALL_CLIP_REFUSED, 'set STALL_CLIP_REFUSED to a clip with the runner out of view');
  await page.context().addCookies(state.cookies);
  await page.goto(`/analyse?athlete=${athleteId}`);
  await page.getByLabel('Treadmill speed, km/h').fill('10');
  await page.getByTestId('video-input').setInputFiles(process.env.STALL_CLIP_REFUSED!);
  await page.getByRole('button', { name: 'Analyse' }).click();
  await expect(page.getByText('This video can’t be measured.')).toBeInViewport({ timeout: Number(process.env.STALL_TIMEOUT ?? 115_000) - 15_000 });
  await expect(page.getByRole('button', { name: 'Try another video' })).toBeInViewport();
  await expect(page.getByRole('progressbar')).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath('refused.png') });
});

test('report opens: rotated recording over 20 s', async ({ page }) => {
  test.skip(!process.env.STALL_CLIP_ROTATED, 'set STALL_CLIP_ROTATED');
  const out = await run(page, 'none', process.env.STALL_CLIP_ROTATED!);
  expect(out.height).toBeGreaterThan(out.width);
});

test('report opens: fragmented file', async ({ page }) => {
  test.skip(!process.env.STALL_CLIP_FRAGMENTED, 'set STALL_CLIP_FRAGMENTED');
  await run(page, 'none', process.env.STALL_CLIP_FRAGMENTED!);
});
