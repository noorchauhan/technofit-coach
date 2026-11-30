// Builds a self-contained release for a plain Linux server (deploy/bookmyhost):
//   release/stridewise-<commit>.tar.gz  holding  stridewise/{server,seed,reset-admin}.mjs, web/, drizzle/, seed/,
//   deploy/, package.json (only the native password hasher, installed on the server), VERSION.
// The server needs Node 22.16+ and nothing else: no pnpm, no TypeScript, no build step.
//   node scripts/build-release.mjs            (build the web app, bundle the API, pack)
//   node scripts/build-release.mjs --no-web   (reuse apps/web/dist as it is)
import { execFileSync, execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'release/stridewise');
const sh = (cmd) => execSync(cmd, { cwd: root, stdio: 'inherit' });
const step = (s) => console.log(`\n== ${s}`);

const commit = execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim();
const dirty = execSync('git status --porcelain', { cwd: root }).toString().trim() !== '';
const version = `${commit}${dirty ? '-dirty' : ''}`;
if (dirty) console.warn('!! The working tree has uncommitted changes; the release is marked "-dirty".');

step('1/5 Pose models');
const models = resolve(root, 'apps/web/public/models');
const haveModels = existsSync(models) && readdirSync(models).some((f) => f.endsWith('.task'));
const haveWasm = existsSync(resolve(root, 'apps/web/public/mediapipe/wasm')) && readdirSync(resolve(root, 'apps/web/public/mediapipe/wasm')).length > 0;
if (!haveModels || !haveWasm) sh('node scripts/fetch-models.mjs lite full');
else console.log('present');

step('2/5 Web app');
if (!process.argv.includes('--no-web')) sh('pnpm --filter @stridewise/web build');
if (!existsSync(resolve(root, 'apps/web/dist/index.html'))) throw new Error('apps/web/dist is missing; build the web app first.');

step('3/5 API bundle');
rmSync(resolve(root, 'release'), { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await build({
  entryPoints: {
    server: resolve(root, 'apps/api/src/server.ts'),
    seed: resolve(root, 'apps/api/src/seed.ts'),
    'reset-admin': resolve(root, 'apps/api/src/resetAdmin.ts'),
  },
  outdir: out,
  outExtension: { '.js': '.mjs' },
  bundle: true,
  splitting: true,
  chunkNames: 'chunks/[name]-[hash]',
  format: 'esm',
  platform: 'node',
  target: 'node22.16',
  // native: installed on the server for its own CPU and libc
  external: ['@node-rs/argon2'],
  // a few bundled CommonJS modules call require() for Node built-ins
  banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
  legalComments: 'none',
  logLevel: 'warning',
});

step('4/5 Files');
cpSync(resolve(root, 'apps/web/dist'), join(out, 'web'), { recursive: true });
cpSync(resolve(root, 'apps/api/drizzle'), join(out, 'drizzle'), { recursive: true });
mkdirSync(join(out, 'seed'));
for (const f of ['drills.json', 'reference-bands.json', 'system-prompt.md']) cpSync(resolve(root, 'seed', f), join(out, 'seed', f));
mkdirSync(join(out, 'deploy'));
for (const f of readdirSync(resolve(root, 'deploy/bookmyhost'))) {
  const src = resolve(root, 'deploy/bookmyhost', f);
  if (!statSync(src).isFile()) continue;
  // scripts must reach Linux with LF line endings, whatever the checkout uses
  writeFileSync(join(out, 'deploy', f), readFileSync(src, 'utf8').replace(/\r\n/g, '\n'));
}
const argon = JSON.parse(readFileSync(resolve(root, 'node_modules/.pnpm/node_modules/@node-rs/argon2/package.json'), 'utf8')).version;
writeFileSync(
  join(out, 'package.json'),
  JSON.stringify({ name: 'stridewise-release', private: true, type: 'module', engines: { node: '>=22.16' }, dependencies: { '@node-rs/argon2': argon } }, null, 2) + '\n',
);
writeFileSync(join(out, 'VERSION'), `${version} ${new Date().toISOString()}\n`);

step('5/5 Pack');
const tarball = `stridewise-${version}.tar.gz`;
execFileSync('tar', ['-czf', tarball, 'stridewise'], { cwd: resolve(root, 'release'), stdio: 'inherit' });
const mb = (statSync(resolve(root, 'release', tarball)).size / 1e6).toFixed(1);
console.log(`\nRelease: release/${tarball} (${mb} MB)\nNext: see deploy/bookmyhost/README.md`);
