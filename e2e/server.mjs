// Starts a throwaway production-like stack for Playwright: fresh SQLite DB, seeded admin, API serving the web build.
// No .env is read, so no LLM key is set and reports use the rule-based explanations.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const api = resolve(root, 'apps/api');
const data = resolve(root, '.e2e');
rmSync(data, { recursive: true, force: true });
mkdirSync(data, { recursive: true });

const env = {
  ...process.env,
  NODE_ENV: 'test',
  PORT: process.env.E2E_PORT ?? '8799',
  WEB_ORIGIN: `http://localhost:${process.env.E2E_PORT ?? '8799'}`,
  DATABASE_URL: `file:${resolve(data, 'app.db')}`,
  FILES_DIR: resolve(data, 'files'),
  WEB_DIST: resolve(root, 'apps/web/dist'),
  ADMIN_EMAIL: 'admin@e2e.test',
  ADMIN_NAME: 'E2E Admin',
  ADMIN_INITIAL_PASSWORD: 'e2e-initial-pass-123',
  OPENROUTER_API_KEY: '',
  GEMINI_API_KEY: '',
  ANTHROPIC_API_KEY: '',
  LLM_MODEL: '',
};
// E2E_RELEASE=release/stridewise runs the bundled release (scripts/build-release.mjs) instead of the sources,
// the way the server runs it: plain node, STRIDEWISE_ROOT at the release, the web build inside it
const release = process.env.E2E_RELEASE ? resolve(root, process.env.E2E_RELEASE) : null;
if (release) Object.assign(env, { STRIDEWISE_ROOT: release, WEB_DIST: 'web' });
const tsx = resolve(root, 'node_modules/.bin/tsx' + (process.platform === 'win32' ? '.cmd' : ''));
const [cmd, seedArgs, serverArgs, cwd] = release
  ? [process.execPath, ['--disable-warning=ExperimentalWarning', 'seed.mjs'], ['--disable-warning=ExperimentalWarning', 'server.mjs'], release]
  : [tsx, ['src/seed.ts'], ['src/server.ts'], api];
const shell = !release && process.platform === 'win32';
const seed = spawnSync(cmd, seedArgs, { cwd, env, stdio: 'inherit', shell });
if (seed.status !== 0) process.exit(seed.status ?? 1);
const server = spawn(cmd, serverArgs, { cwd, env, stdio: 'inherit', shell });
const stop = () => server.kill();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
server.on('exit', (code) => process.exit(code ?? 0));
