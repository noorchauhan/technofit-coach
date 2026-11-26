/*
 * Stridewise service worker: makes the installed app open fast and show its shell offline.
 * - Never touches /api (sessions, data and AI notes always come from the server).
 * - Pages: network first, falling back to the cached app shell when offline.
 * - Hashed build assets, fonts, icons and the pose model: cache first (their names change when they change).
 * Bump VERSION to drop old caches.
 */
const VERSION = 'sw-6';
const SHELL = `stridewise-shell-${VERSION}`;
const STATIC = `stridewise-static-${VERSION}`;

// Precache the app shell and the build files it links to: the first visit loads them before this worker
// is in control, so without this the installed app would have no code to run offline.
async function precache() {
  const shell = await caches.open(SHELL);
  await shell.addAll(['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/favicon-64.png']);
  const html = await (await shell.match('/')).text();
  const assets = [...new Set([...html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)].map((m) => m[1]))];
  const stat = await caches.open(STATIC);
  await Promise.all(assets.map((a) => stat.add(a).catch(() => {})));
  // the Latin font files the stylesheets point at, so the installed app keeps its type offline
  for (const css of assets.filter((a) => a.endsWith('.css'))) {
    const res = await stat.match(css);
    if (!res) continue;
    const fonts = [...(await res.text()).matchAll(/url\((\/assets\/[^)]*latin-[^)]*\.woff2)\)/g)].map((m) => m[1]).filter((f) => !f.includes('-ext-'));
    await Promise.all([...new Set(fonts)].map((f) => stat.add(f).catch(() => {})));
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== SHELL && k !== STATIC).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

const isStatic = (url) => url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname.startsWith('/models/') || url.pathname.startsWith('/mediapipe/');

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          if (res.ok) caches.open(SHELL).then((c) => c.put('/', res.clone()));
          return res;
        })
        .catch(() => caches.match('/', { cacheName: SHELL }).then((r) => r || Response.error())),
    );
    return;
  }

  if (!isStatic(url)) {
    // anything else from the app (manifest, favicon): network, then the cached copy when offline
    event.respondWith(fetch(req).catch(() => caches.match(req, { ignoreVary: true }).then((r) => r || Response.error())));
    return;
  }
  {
    event.respondWith(
      caches.open(STATIC).then((c) =>
        caches.match(req, { ignoreVary: true }).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok && res.status === 200) c.put(req, res.clone());
              return res;
            }),
        ),
      ),
    );
  }
});
