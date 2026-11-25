/**
 * API keys entered in Admin › AI settings: write-only, encrypted at rest, audited without the value,
 * admin only, used in preference to the environment key, and never sent back to the browser.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { makeTestApp, type TestCtx } from './helpers';

const KEY = 'sk-ant-api03-TESTKEY-abcdefghijklmnop-WXYZ';
let t: TestCtx;
afterEach(() => t?.close());

describe('API keys through the admin UI', () => {
  it('saves a key write-only: status shows source and last 4, never the key', async () => {
    t = await makeTestApp();
    const admin = await t.adminCookie();
    const put = await t.req('PUT', '/api/admin/settings/keys/anthropic', { cookie: admin, json: { apiKey: `  ${KEY}  ` } });
    expect(put.status).toBe(200);
    const putText = await put.text();
    expect(putText).not.toContain(KEY);
    const j = JSON.parse(putText);
    expect(j.keyInfo.anthropic).toEqual({ set: true, source: 'app', last4: 'WXYZ' });
    expect(j.keys.anthropic).toBe(true);
    const get = await (await t.req('GET', '/api/admin/settings', { cookie: admin })).text();
    expect(get).not.toContain(KEY);
  });

  it('stores the key encrypted and audits without the value', async () => {
    t = await makeTestApp();
    const admin = await t.adminCookie();
    await t.req('PUT', '/api/admin/settings/keys/anthropic', { cookie: admin, json: { apiKey: KEY } });
    const rows = t.sqlite.prepare('select key, value_json from settings').all() as { key: string; value_json: string }[];
    const row = rows.find((r) => r.key === 'api_key:anthropic');
    expect(row).toBeDefined();
    expect(row!.value_json).not.toContain('TESTKEY');
    expect(JSON.parse(row!.value_json).enc).toMatch(/^v1\./);
    const audits = t.sqlite.prepare("select action, target_id from audit_log where action like 'settings_key%'").all() as { action: string; target_id: string }[];
    expect(audits).toEqual([{ action: 'settings_key_set', target_id: 'anthropic' }]);
    expect(JSON.stringify(t.sqlite.prepare('select * from audit_log').all())).not.toContain('TESTKEY');
  });

  it('uses the saved key for insights, ahead of the environment key', async () => {
    t = await makeTestApp({ ANTHROPIC_API_KEY: 'env-key-should-not-be-used-1234' });
    const admin = await t.adminCookie();
    await t.req('PUT', '/api/admin/settings', { cookie: admin, json: { llmProvider: 'anthropic', llmModel: 'claude-haiku-5-5', visionEnabled: false } });
    await t.req('PUT', '/api/admin/settings/keys/anthropic', { cookie: admin, json: { apiKey: KEY } });
    let used: string | undefined;
    t.deps.provider = (_name, key) => {
      used = key;
      return { name: 'anthropic', generate: async () => ({ output: {}, tokensIn: 0, tokensOut: 0 }) };
    };
    const c = (await t.coach('Cora Coach', 'cora@club.test')).cookie;
    const a = await t.athlete(c);
    const an = await t.analysis(c, a.id);
    await t.req('POST', `/api/analyses/${an.id}/insights`, { cookie: c, json: {} });
    expect(used).toBe(KEY);
  });

  it('falls back to the environment key after the saved key is removed', async () => {
    t = await makeTestApp({ ANTHROPIC_API_KEY: 'env-key-from-dotenv-7890' });
    const admin = await t.adminCookie();
    await t.req('PUT', '/api/admin/settings/keys/anthropic', { cookie: admin, json: { apiKey: KEY } });
    const del = await t.req('DELETE', '/api/admin/settings/keys/anthropic', { cookie: admin });
    expect(del.status).toBe(200);
    expect((await del.json()).keyInfo.anthropic).toEqual({ set: true, source: 'env', last4: '7890' });
  });

  it('tests a pasted key with the injected checker and does not echo it', async () => {
    t = await makeTestApp();
    const admin = await t.adminCookie();
    const seen: string[] = [];
    t.deps.testApiKey = async (p, key, model) => {
      seen.push(`${p}:${key}:${model}`);
      return { ok: true, message: 'Key works.' };
    };
    const res = await t.req('POST', '/api/admin/settings/keys/anthropic/test', { cookie: admin, json: { apiKey: KEY } });
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ ok: true, message: 'Key works.' });
    expect(text).not.toContain(KEY);
    expect(seen[0]).toContain(KEY);
    const none = await t.req('POST', '/api/admin/settings/keys/gemini/test', { cookie: admin, json: {} });
    expect((await none.json()).ok).toBe(false);
  });

  it('rejects malformed keys and unknown providers', async () => {
    t = await makeTestApp();
    const admin = await t.adminCookie();
    expect((await t.req('PUT', '/api/admin/settings/keys/anthropic', { cookie: admin, json: { apiKey: 'has spaces in it ok' } })).status).toBe(400);
    expect((await t.req('PUT', '/api/admin/settings/keys/anthropic', { cookie: admin, json: { apiKey: 'short' } })).status).toBe(400);
    expect((await t.req('PUT', '/api/admin/settings/keys/openai', { cookie: admin, json: { apiKey: KEY } })).status).toBe(404);
  });

  it('is admin only', async () => {
    t = await makeTestApp();
    await t.adminCookie();
    const c = (await t.coach('Cora Coach', 'cora@club.test')).cookie;
    expect((await t.req('PUT', '/api/admin/settings/keys/anthropic', { cookie: c, json: { apiKey: KEY } })).status).toBe(403);
    expect((await t.req('DELETE', '/api/admin/settings/keys/anthropic', { cookie: c })).status).toBe(403);
    expect((await t.req('POST', '/api/admin/settings/keys/anthropic/test', { cookie: c, json: {} })).status).toBe(403);
    expect((await t.req('PUT', '/api/admin/settings/keys/anthropic', { json: { apiKey: KEY } })).status).toBe(401);
  });
});
