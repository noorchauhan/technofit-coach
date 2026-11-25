import { serve } from '@hono/node-server';
import { createApp, createDeps } from './app';
import { purgeExpiredSessions } from './auth/sessions';

const deps = createDeps(); // opens the database and applies migrations
const app = createApp(deps);
await purgeExpiredSessions(deps);
setInterval(() => void purgeExpiredSessions(deps), 6 * 3600 * 1000).unref();

serve({ fetch: app.fetch, port: deps.env.port }, (info) => {
  console.log(`API listening on http://localhost:${info.port}${deps.env.webDist ? ' (serving web build)' : ''}`);
});
