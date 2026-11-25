import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ADMIN, makeTestApp, type TestCtx } from './helpers';
import { LocalStorage } from '../src/storage';
import { openDb } from '../src/db/client';
import { migrate } from '../src/db/migrate';
import { seed } from '../src/seed';

let t: TestCtx;
beforeEach(async () => {
  t = await makeTestApp();
});
afterEach(() => t.close());

describe('csrf', () => {
  it('rejects non-JSON mutating requests', async () => {
    const res = await t.req('POST', '/api/auth/login', {
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: `email=${ADMIN.email}&password=${ADMIN.password}`,
    });
    expect(res.status).toBe(415);
  });

  it('rejects a foreign Origin and accepts the web origin', async () => {
    const bad = await t.req('POST', '/api/auth/login', { json: { email: ADMIN.email, password: ADMIN.password }, headers: { origin: 'https://evil.example' } });
    expect(bad.status).toBe(403);
    const ok = await t.req('POST', '/api/auth/login', { json: { email: ADMIN.email, password: ADMIN.password }, headers: { origin: 'http://localhost:5173' } });
    expect(ok.status).toBe(200);
  });
});

describe('storage', () => {
  it('refuses path traversal', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sw-store-'));
    const s = new LocalStorage(dir);
    await expect(s.put('../escape', Buffer.from('x'))).rejects.toThrow();
    await expect(s.put('a/../../escape', Buffer.from('x'))).rejects.toThrow();
    await s.put('analyses/abc/kf-foot_strike.jpg', Buffer.from('ok'));
    expect((await s.get('analyses/abc/kf-foot_strike.jpg'))?.toString()).toBe('ok');
    rmSync(dir, { recursive: true, force: true });
  });
});

describe('seed', () => {
  it('is idempotent and refuses a short admin password', async () => {
    const h = openDb(':memory:');
    migrate(h.sqlite);
    await expect(seed(h.db, { ADMIN_EMAIL: 'a@example.test', ADMIN_INITIAL_PASSWORD: 'short' }, () => {})).rejects.toThrow(/at least 10/);
    await expect(seed(h.db, {}, () => {})).rejects.toThrow(/ADMIN_EMAIL/);
    await seed(h.db, { ADMIN_EMAIL: 'a@example.test', ADMIN_INITIAL_PASSWORD: 'long-enough-pw' }, () => {});
    await seed(h.db, { ADMIN_EMAIL: 'a@example.test', ADMIN_INITIAL_PASSWORD: 'long-enough-pw' }, () => {});
    const count = (q: string) => (h.sqlite.prepare(q).get() as { n: number }).n;
    expect(count('SELECT COUNT(*) n FROM users')).toBe(1);
    expect(count("SELECT COUNT(*) n FROM users WHERE must_change_password = 1 AND role = 'admin'")).toBe(1);
    expect(count('SELECT COUNT(*) n FROM reference_bands')).toBe(13);
    expect(count('SELECT COUNT(*) n FROM drills')).toBe(14);
    expect(migrate(h.sqlite)).toEqual([]); // nothing left to apply
    h.close();
  });
});
