import { serve } from '@hono/node-server';
import { createApp, createDeps } from './app';
import { purgeExpiredSessions } from './auth/sessions';
import { refundStaleTries } from './plans';

const deps = createDeps(); // opens the database and applies migrations
const app = createApp(deps);
await purgeExpiredSessions(deps);
// AI notes tries reserved by a process that stopped mid-call are given back (plans.ts)
const refunded = refundStaleTries(deps);
if (refunded) console.info(`[plans] gave back ${refunded} unfinished AI notes tries`);
setInterval(() => void purgeExpiredSessions(deps), 6 * 3600 * 1000).unref();

serve({ fetch: app.fetch, port: deps.env.port, hostname: deps.env.host }, (info) => {
  console.log(`API listening on http://${deps.env.host ?? 'localhost'}:${info.port}${deps.env.webDist ? ' (serving web build)' : ''}`);
});
