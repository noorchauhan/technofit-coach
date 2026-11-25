// Copies the MediaPipe WASM runtime into apps/web/public/mediapipe/wasm so the pose worker can load it locally.
import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'apps/web/node_modules/@mediapipe/tasks-vision/wasm');
const dest = resolve(root, 'apps/web/public/mediapipe/wasm');
if (!existsSync(src)) {
  console.warn('[copy-mediapipe-wasm] @mediapipe/tasks-vision not installed yet; skipping');
} else {
  mkdirSync(dest, { recursive: true });
  cpSync(src, dest, { recursive: true });
  console.log('[copy-mediapipe-wasm] copied to apps/web/public/mediapipe/wasm');
}
