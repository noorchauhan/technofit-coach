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
const tsx = resolve(root, 'node_modules/.bin/tsx' + (process.platform === 'win32' ? '.cmd' : ''));
const seed = spawnSync(tsx, ['src/seed.ts'], { cwd: api, env, stdio: 'inherit', shell: process.platform === 'win32' });
if (seed.status !== 0) process.exit(seed.status ?? 1);
const server = spawn(tsx, ['src/server.ts'], { cwd: api, env, stdio: 'inherit', shell: process.platform === 'win32' });
const stop = () => server.kill();
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
server.on('exit', (code) => process.exit(code ?? 0));
