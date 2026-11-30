import { Hono } from 'hono';
import { secureHeaders } from 'hono/secure-headers';
import { serveStatic } from '@hono/node-server/serve-static';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import type { AppEnv, Deps } from './context';
import { readEnv, type Env } from './env';
import { openDb, resolveDbPath, API_ROOT } from './db/client';
import { migrate } from './db/migrate';
import { LocalStorage } from './storage';
import { HttpError, newId } from './util';
import { auth } from './routes/auth';
import { admin } from './routes/admin';
import { athletesRoute } from './routes/athletes';
import { analysesRoute } from './routes/analyses';
import { shareRoute } from './routes/share';
import { referenceRoute } from './routes/reference';
import { loadSystemPrompt } from './llm/prompt';
import type { InsightProvider } from './llm/provider';
import { openrouterProvider } from './llm/openrouter';
import { geminiProvider } from './llm/gemini';
import { anthropicProvider } from './llm/anthropic';
import { testApiKey } from './llm/keytest';
import { loadSecretKey } from './secrets';

const memo = <T>(f: () => T) => {
  let v: T | undefined;
  return () => (v ??= f());
};

export function providerFactory(env: Env) {
  // key: one saved in the admin UI (resolved by the caller) wins over the environment
  return (name: Env['llmProvider'], uiKey?: string): InsightProvider | null => {
    const key = uiKey || env.keys[name];
    if (!key) return null;
    if (name === 'openrouter') return openrouterProvider(key);
    if (name === 'gemini') return geminiProvider(key);
    return anthropicProvider(key);
  };
}

/** The key that encrypts saved API keys lives beside the database (apps/api/data in the repo). */
function secretKeyPath(databaseUrl: string): string {
  const db = resolveDbPath(databaseUrl);
  return db === ':memory:' ? resolve(API_ROOT, 'data/secret.key') : resolve(dirname(db), 'secret.key');
}

/** Builds dependencies from the environment. Tests pass overrides (in-memory DB, temp storage, mock provider). */
export function createDeps(overrides: Partial<Deps> & { env?: Env } = {}): Deps {
  const env = overrides.env ?? readEnv();
  let db = overrides.db,
    sqlite = overrides.sqlite;
  if (!db || !sqlite) {
    const h = openDb(env.databaseUrl);
    migrate(h.sqlite);
    db = h.db;
    sqlite = h.sqlite;
  }
  return {
    db,
    sqlite,
    env,
    storage: overrides.storage ?? new LocalStorage(env.filesDir ? resolve(API_ROOT, env.filesDir) : resolve(API_ROOT, 'data/files')),
    now: overrides.now ?? (() => Date.now()),
    provider: overrides.provider ?? providerFactory(env),
    secretKey: overrides.secretKey ?? memo(() => loadSecretKey(env.settingsSecret, secretKeyPath(env.databaseUrl))),
    testApiKey: overrides.testApiKey ?? testApiKey,
    systemPrompt: overrides.systemPrompt ?? loadSystemPrompt(),
  };
}

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

export function createApp(deps: Deps = createDeps()) {
  const app = new Hono<AppEnv>();

  app.use('*', async (c, next) => {
    c.set('deps', deps);
    await next();
  });
  app.use(
    '*',
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
        workerSrc: ["'self'", 'blob:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
      },
      crossOriginEmbedderPolicy: false,
      referrerPolicy: 'same-origin',
    }),
  );

  // CSRF: mutating API calls must be JSON (forms cannot send it cross-site) and same-origin when an Origin is sent.
  app.use('/api/*', async (c, next) => {
    if (MUTATING.has(c.req.method)) {
      const isVideo = c.req.method === 'POST' && /^\/api\/analyses\/[^/]+\/video$/.test(c.req.path);
      const type = (c.req.header('content-type') ?? '').split(';')[0].trim().toLowerCase();
      const hasBody = c.req.method !== 'DELETE' || (c.req.header('content-length') ?? '0') !== '0';
      if (!isVideo && hasBody && type !== 'application/json' && c.req.method !== 'DELETE')
        throw new HttpError(415, 'Send requests as JSON');
      const origin = c.req.header('origin');
      if (origin) {
        const host = c.req.header('host');
        const allowed = origin === deps.env.webOrigin || (host && (origin === `http://${host}` || origin === `https://${host}`));
        if (!allowed) throw new HttpError(403, 'Cross-site request blocked');
      }
    }
    await next();
  });

  app.get('/api/health', (c) => c.json({ ok: true }));
  app.route('/api/auth', auth);
  app.route('/api/admin', admin);
  app.route('/api/athletes', athletesRoute);
  app.route('/api/analyses', analysesRoute);
  app.route('/api/share', shareRoute);
  app.route('/api', referenceRoute);
  app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404));

  if (deps.env.webDist) {
    const dist = isAbsolute(deps.env.webDist) ? deps.env.webDist : resolve(API_ROOT, deps.env.webDist);
    const root = relative(process.cwd(), dist) || '.';
    const indexPath = resolve(dist, 'index.html');
    // the service worker must always be re-checked, or an old one keeps serving an old app
    app.use('/sw.js', async (c, next) => {
      await next();
      c.header('cache-control', 'no-cache');
    });
    app.use('/manifest.webmanifest', async (c, next) => {
      await next();
      c.header('content-type', 'application/manifest+json');
    });
    // file names under /assets carry a content hash, so browsers may keep them for a year
    app.use('/assets/*', async (c, next) => {
      await next();
      if (c.res.status === 200) c.header('cache-control', 'public, max-age=31536000, immutable');
    });
    app.use('*', serveStatic({ root }));
    app.get('*', (c) => (existsSync(indexPath) ? c.html(readFileSync(indexPath, 'utf8')) : c.text('Not found', 404)));
  }

  app.onError((err, c) => {
    if (err instanceof HttpError) return c.json({ error: err.message }, err.status as 400);
    const status = (err as { status?: number }).status;
    if (status === 413) return c.json({ error: 'Upload is too large' }, 413);
    console.error('[api] unhandled error:', err instanceof Error ? err.message : 'unknown');
    // also visible to admins in Activity (path and message only; no request data)
    try {
      deps.sqlite
        .prepare('INSERT INTO audit_log (id, actor_id, action, target_type, target_id, ip, created_at) VALUES (?, NULL, ?, ?, ?, NULL, ?)')
        .run(newId(), 'server_error', 'route', `${c.req.method} ${c.req.path}: ${err instanceof Error ? err.message : 'unknown'}`.slice(0, 160), deps.now());
    } catch {
      /* never fail the error response */
    }
    return c.json({ error: 'Something went wrong' }, 500);
  });

  return app;
}

let _app: ReturnType<typeof createApp> | null = null;
/** Lazily-built default app (avoids opening the database on import). */
export const getApp = () => (_app ??= createApp());
