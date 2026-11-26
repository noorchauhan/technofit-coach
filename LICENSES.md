# Models and third-party licences

Rule: Apache-2.0, MIT or BSD only for models and libraries (CLAUDE.md rule 13). OpenPose and Ultralytics YOLO models are not used.

## Models

| Model | Source | Licence | Where |
| --- | --- | --- | --- |
| MediaPipe Pose Landmarker, full (`pose_landmarker_full.task`, ~9.4 MB) | Google, `storage.googleapis.com/mediapipe-models` | Apache-2.0 | downloaded by `pnpm fetch:models` into `apps/web/public/models` (not committed) |
| MediaPipe Pose Landmarker, lite (`pose_landmarker_lite.task`, ~5.8 MB) | same | Apache-2.0 | same; offered as “Faster, for older phones” |
| MediaPipe Tasks Vision WASM runtime | `@mediapipe/tasks-vision` | Apache-2.0 | copied to `apps/web/public/mediapipe/wasm` on install |

## Runtime libraries

| Package | Licence | Used by |
| --- | --- | --- |
| react, react-dom, react-router-dom | MIT | web |
| @mediapipe/tasks-vision | Apache-2.0 | web (pose worker) |
| mp4box | BSD-3-Clause | web (MP4/MOV demux for WebCodecs) |
| zod | MIT | web, api, shared |
| hono, @hono/node-server | MIT | api |
| drizzle-orm | Apache-2.0 | api |
| @node-rs/argon2 | MIT | api (Argon2id) |
| node:sqlite (Node.js built-in) | MIT (Node.js) / public domain (SQLite) | api |
| pdf-lib | MIT | web (designed PDF report, loaded on demand) |
| @pdf-lib/fontkit | MIT | web (embeds the self-hosted fonts in the PDF) |

## Fonts

| Font | Package | Licence |
| --- | --- | --- |
| Barlow Condensed 600 | @fontsource/barlow-condensed | SIL Open Font License 1.1 |
| IBM Plex Sans 400/600 | @fontsource/ibm-plex-sans | SIL Open Font License 1.1 |
| IBM Plex Mono 500 | @fontsource/ibm-plex-mono | SIL Open Font License 1.1 |

The fonts are named by the design brief (`design/README.md`) and self-hosted as the build plan requires. OFL-1.1 is a permissive font licence that allows bundling and redistribution with software; it is recorded here because it is not one of the three code licences in rule 13.

Development-only tools (TypeScript, Vite, Vitest, ESLint, Prettier, Playwright, drizzle-kit, tsx, concurrently) are MIT or Apache-2.0 and are not shipped to users.

## Test data

| Data | Licence | Where |
| --- | --- | --- |
| Zenodo record 19720803, “A Synchronized Dual-System Marker-based and Markerless Motion Capture Dataset for Gait and Fundamental Fitness Activities” (two 15 s excerpts of side-view phone keypoints) | CC BY 4.0 (attribution in the fixture README) | `packages/biomech/test/fixtures/zenodo-*.json` (tests only; not shipped) |
