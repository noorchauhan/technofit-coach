import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const api = process.env.API_ORIGIN ?? 'http://localhost:8787';

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, strictPort: true, proxy: { '/api': { target: api, changeOrigin: false } } },
  preview: { port: 4173, proxy: { '/api': { target: api, changeOrigin: false } } },
  // Classic (IIFE) worker in production so MediaPipe's importScripts works under a strict CSP; dev uses the shim in pose.worker.ts.
  worker: { format: 'iife' },
  build: { target: 'es2022', sourcemap: false },
});
