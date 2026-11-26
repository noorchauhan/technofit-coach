import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { analyse, DEFAULT_BANDS, encodeKeypoints, synthGait } from '@stridewise/biomech';
import { createApp, createDeps } from '../src/app';
import { openDb } from '../src/db/client';
import { migrate } from '../src/db/migrate';
import { LocalStorage } from '../src/storage';
import { readEnv } from '../src/env';
import { seed } from '../src/seed';
import type { InsightProvider } from '../src/llm/provider';
import type { Deps } from '../src/context';

export const ADMIN = { email: 'admin@example.test', password: 'admin-initial-pw', newPassword: 'admin-new-password-1' };

export type TestCtx = Awaited<ReturnType<typeof makeTestApp>>;
/** Response whose json() is untyped, for terse assertions in tests. */
export type TestResponse = Omit<Response, 'json'> & { json(): Promise<any> };

export async function makeTestApp(envOverrides: Record<string, string> = {}) {
  const h = openDb(':memory:');
  migrate(h.sqlite);
  const filesDir = mkdtempSync(join(tmpdir(), 'stridewise-test-'));
  const env = readEnv({ NODE_ENV: 'test', SETTINGS_SECRET: 'test-settings-secret-0123456789', ...envOverrides });
  const clock = { now: Date.now() };
  const mock: { provider: InsightProvider | null } = { provider: null };
  const deps: Deps = createDeps({
    db: h.db,
    sqlite: h.sqlite,
    env,
    storage: new LocalStorage(filesDir),
    now: () => clock.now,
    provider: () => mock.provider,
    systemPrompt: 'test system prompt',
  });
  await seed(h.db, { ADMIN_EMAIL: ADMIN.email, ADMIN_INITIAL_PASSWORD: ADMIN.password, ADMIN_NAME: 'Ada Admin', LLM_MODEL: '' }, () => {});
  const app = createApp(deps);

  async function req(method: string, path: string, opts: { cookie?: string; json?: unknown; headers?: Record<string, string>; body?: RequestInit["body"] } = {}) {
    const headers: Record<string, string> = { ...(opts.headers ?? {}) };
    if (opts.cookie) headers.cookie = opts.cookie;
    let reqBody: RequestInit["body"] | undefined = opts.body;
    if (opts.json !== undefined) {
      headers['content-type'] = headers['content-type'] ?? 'application/json';
      reqBody = JSON.stringify(opts.json);
    }
    return (await app.request(path, { method, headers, body: reqBody })) as TestResponse;
  }

  async function login(email: string, password: string) {
    const res = await req('POST', '/api/auth/login', { json: { email, password } });
    const set = res.headers.get('set-cookie') ?? '';
    const cookie = set.split(';')[0];
    return { res, cookie };
  }

  /** Logged-in admin who has already changed the initial password. */
  async function adminCookie() {
    const first = await login(ADMIN.email, ADMIN.newPassword);
    let cookie = first.cookie;
    if (first.res.status !== 200) {
      ({ cookie } = await login(ADMIN.email, ADMIN.password));
      const r = await req('POST', '/api/auth/change-password', { cookie, json: { currentPassword: ADMIN.password, newPassword: ADMIN.newPassword } });
      if (r.status !== 200) throw new Error(`admin change-password failed: ${r.status}`);
    }
    return cookie;
  }

  /** Create a coach through the admin API, log in, change password; returns the coach's cookie and id. */
  async function coach(name: string, email: string) {
    const admin = await adminCookie();
    const r = await req('POST', '/api/admin/users', { cookie: admin, json: { name, email, username: `coach-${email.split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '')}` } });
    const created = (await r.json()) as { user: { id: string }; oneTimePassword: string };
    const { cookie } = await login(email, created.oneTimePassword);
    const newPassword = `${email}-pw-12345`;
    const ch = await req('POST', '/api/auth/change-password', { cookie, json: { currentPassword: created.oneTimePassword, newPassword } });
    if (ch.status !== 200) throw new Error('coach change-password failed');
    return { cookie, id: created.user.id, password: newPassword, email };
  }

  async function athlete(cookie: string, name = 'Riya Menon') {
    const r = await req('POST', '/api/athletes', { cookie, json: { name, heightCm: 172, weightKg: 64, consent: true, goals: 'first half marathon', notes: 'private note' } });
    if (r.status !== 201) throw new Error(`athlete create failed ${r.status} ${await r.text()}`);
    return (await r.json()) as { id: string };
  }

  async function analysis(cookie: string, athleteId: string, opts: { keepVideo?: boolean } = {}) {
    const r = await req('POST', '/api/analyses', { cookie, json: analysisBody(athleteId, opts.keepVideo) });
    if (r.status !== 201) throw new Error(`analysis create failed ${r.status} ${await r.text()}`);
    return (await r.json()) as any;
  }

  const close = () => {
    h.close();
    rmSync(filesDir, { recursive: true, force: true });
  };

  return { app, deps, req, login, adminCookie, coach, athlete, analysis, clock, mock, filesDir, sqlite: h.sqlite, close };
}

// a tiny valid JPEG (SOI ... EOI) is enough for storage round-trips
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9]);
export const JPEG_DATA_URL = `data:image/jpeg;base64,${JPEG.toString('base64')}`;

let cached: { result: ReturnType<typeof analyse>; keypoints: ReturnType<typeof encodeKeypoints> } | null = null;
export function sampleAnalysis() {
  if (!cached) {
    const r = synthGait({ fps: 60, durationS: 5, noisePx: 1, overstrideM: 0.26, verticalOscCm: 11, cadence: 160, contactMs: 280 });
    const result = analyse(r.frames, { heightCm: 172, speedKmh: 10 }, DEFAULT_BANDS, { view: 'side', surface: 'treadmill' });
    cached = { result, keypoints: encodeKeypoints(r.frames, r.width, r.height) };
  }
  return cached;
}

export function analysisBody(athleteId: string, keepVideo = false, stillsFromVideo = true) {
  const { result, keypoints } = sampleAnalysis();
  return {
    athleteId,
    view: 'side',
    surface: 'treadmill',
    speedKmh: 10,
    result: { ...JSON.parse(JSON.stringify(result)), stillsFromVideo },
    keypoints,
    keyframes: result.keyframes.map((k) => ({ ...k, dataUrl: JPEG_DATA_URL })),
    keepVideo,
  };
}
