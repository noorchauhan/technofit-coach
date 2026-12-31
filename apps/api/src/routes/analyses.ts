import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { and, eq } from 'drizzle-orm';
import { gzipSync, gunzipSync } from 'node:zlib';
import { createAnalysisBody, createShareBody, insightRequestBody, keypointsFile, keyframeLabel, PDF_TEMPLATES, pdfDesign } from '@stridewise/shared';
import { randomInt } from 'node:crypto';
import type { AppEnv, Deps } from '../context';
import { analyses, shareLinks } from '../db/schema';
import { body, HttpError, newId, newToken, notFound, parseJson, sha256 } from '../util';
import { requireUser } from '../auth/middleware';
import { ownAnalysis, ownAthlete, removeAnalysis, storedKeyframes, toDetail } from '../analysisView';
import { ensureInsight, PLAN_LIMIT_REASON, SITE_LIMIT_REASON } from '../llm/insights';
import { planStatus } from '../plans';
import { audit } from '../audit';
import { TooLargeError } from '../storage';

export const analysesRoute = new Hono<AppEnv>();
analysesRoute.use('*', requireUser('coach'));

export const JSON_LIMIT = 25 * 1024 * 1024;
export const VIDEO_LIMIT = 300 * 1024 * 1024;

const tooLarge = () => {
  throw new HttpError(413, 'Upload is too large');
};

const JPEG_MAGIC = Buffer.from([0xff, 0xd8, 0xff]);

analysesRoute.post('/', bodyLimit({ maxSize: JSON_LIMIT, onError: tooLarge }), async (c) => {
  const deps = c.get('deps');
  const coachId = c.get('user').id;
  const b = await body(c, createAnalysisBody);
  const athlete = await ownAthlete(deps, coachId, b.athleteId);
  if (b.result.view !== b.view) throw new HttpError(400, 'View does not match the analysis result');
  const id = newId();
  const prefix = `analyses/${id}`;

  const kfs = [];
  for (const k of b.keyframes) {
    const buf = Buffer.from(k.dataUrl.slice(k.dataUrl.indexOf(',') + 1), 'base64');
    if (!buf.subarray(0, 3).equals(JPEG_MAGIC)) throw new HttpError(400, 'Keyframes must be JPEG images');
    const ref = `${prefix}/kf-${k.label}.jpg`;
    await deps.storage.put(ref, buf);
    kfs.push({ label: k.label, frame: k.frame, tMs: k.tMs, foot: k.foot, ref });
  }
  const keypointsRef = `${prefix}/keypoints.json.gz`;
  await deps.storage.put(keypointsRef, gzipSync(Buffer.from(JSON.stringify(b.keypoints))));

  const r = b.result;
  const row = {
    id,
    athleteId: athlete.id,
    coachId,
    event: b.event,
    view: b.view,
    surface: b.surface,
    speedKmh: b.speedKmh ?? null,
    fps: r.fps,
    strideCount: r.strideCount,
    engineVersion: r.engineVersion,
    promptVersion: null,
    qualityJson: JSON.stringify(r.quality),
    metricsJson: JSON.stringify(r.metrics),
    resultJson: JSON.stringify({
      events: r.events,
      priorities: r.priorities,
      blocked: r.blocked,
      stillsFromVideo: r.stillsFromVideo === true,
      scale: r.scale,
      score: r.score,
      curves: r.curves,
      eventMethod: r.eventMethod,
      jump: r.jump,
    }),
    keypointsRef,
    keyframesJson: JSON.stringify(kfs),
    videoRef: null,
    keepVideo: b.keepVideo,
    status: r.blocked ? 'blocked' : 'complete',
    createdAt: deps.now(),
  };
  await deps.db.insert(analyses).values(row);
  return c.json(await toDetail(deps, row, athlete, `/api/analyses/${id}`), 201);
});

analysesRoute.get('/:id', async (c) => {
  const deps = c.get('deps');
  const { a, athlete } = await ownAnalysis(deps, c.get('user').id, c.req.param('id'));
  return c.json(await toDetail(deps, a, athlete, `/api/analyses/${a.id}`));
});

analysesRoute.delete('/:id', async (c) => {
  const deps = c.get('deps');
  const { a } = await ownAnalysis(deps, c.get('user').id, c.req.param('id'));
  await removeAnalysis(deps, a);
  await audit(c, 'analysis_delete', { type: 'analysis', id: a.id });
  return c.body(null, 204);
});

export async function readKeypoints(deps: Deps, ref: string | null) {
  if (!ref) throw notFound('No keypoints stored');
  const buf = await deps.storage.get(ref);
  if (!buf) throw notFound('No keypoints stored');
  return parseJson(keypointsFile, gunzipSync(buf).toString('utf8'), 'keypoints');
}

export async function readKeyframe(deps: Deps, keyframesJson: string, label: string) {
  const l = keyframeLabel.safeParse(label);
  if (!l.success) throw notFound('Keyframe not found');
  const kf = parseJson(storedKeyframes, keyframesJson, 'keyframes').find((k) => k.label === l.data);
  const buf = kf ? await deps.storage.get(kf.ref) : null;
  if (!buf) throw notFound('Keyframe not found');
  return buf;
}

const jpeg = (buf: Buffer) =>
  new Response(new Uint8Array(buf), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=3600' } });

analysesRoute.get('/:id/keypoints', async (c) => {
  const deps = c.get('deps');
  const { a } = await ownAnalysis(deps, c.get('user').id, c.req.param('id'));
  return c.json(await readKeypoints(deps, a.keypointsRef));
});

analysesRoute.get('/:id/keyframes/:label', async (c) => {
  const deps = c.get('deps');
  const { a } = await ownAnalysis(deps, c.get('user').id, c.req.param('id'));
  return jpeg(await readKeyframe(deps, a.keyframesJson, c.req.param('label')));
});

analysesRoute.post('/:id/video', bodyLimit({ maxSize: VIDEO_LIMIT, onError: tooLarge }), async (c) => {
  const deps = c.get('deps');
  const { a } = await ownAnalysis(deps, c.get('user').id, c.req.param('id'));
  if (!a.keepVideo) throw new HttpError(400, 'This analysis was saved without "keep video"');
  const type = c.req.header('content-type') ?? '';
  if (!/^video\/[\w.+-]+$/.test(type.split(';')[0].trim())) throw new HttpError(400, 'Upload a video file');
  const stream = c.req.raw.body;
  if (!stream) throw new HttpError(400, 'Empty upload');
  const ref = `analyses/${a.id}/video`;
  try {
    await deps.storage.putStream(ref, stream, VIDEO_LIMIT);
  } catch (e) {
    if (e instanceof TooLargeError) throw new HttpError(413, 'Upload is too large');
    throw e;
  }
  await deps.db.update(analyses).set({ videoRef: ref }).where(eq(analyses.id, a.id));
  return c.body(null, 204);
});

/** Container type from the first bytes (the upload's own header is not kept). */
function videoType(head: Buffer | null): string {
  if (!head) return 'video/mp4';
  if (head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))) return 'video/webm';
  if (head.subarray(4, 12).toString('latin1') === 'ftypqt  ') return 'video/quicktime';
  return 'video/mp4';
}

/**
 * Byte-range streaming (RFC 9110). Browsers seek a <video> by requesting byte ranges; without
 * 206 responses the report scrubber could not move the video, only the skeleton drawn over it.
 */
analysesRoute.get('/:id/video', async (c) => {
  const deps = c.get('deps');
  const { a } = await ownAnalysis(deps, c.get('user').id, c.req.param('id'));
  const whole = a.videoRef ? deps.storage.stream(a.videoRef) : null;
  if (!a.videoRef || !whole) throw notFound('No video stored');
  const size = whole.size;
  const base = { 'content-type': videoType(deps.storage.head(a.videoRef, 12)), 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=3600' };
  const m = /^bytes=(\d*)-(\d*)$/.exec(c.req.header('range') ?? '');
  if (!m || (!m[1] && !m[2])) return new Response(whole.stream, { headers: { ...base, 'content-length': String(size) } });
  await whole.stream.cancel(); // a range was asked for: open just those bytes instead
  let start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2])); // "bytes=-500" is the last 500 bytes
  let end = m[1] && m[2] ? Number(m[2]) : size - 1;
  end = Math.min(end, size - 1);
  if (start > end || start >= size) {
    return new Response(null, { status: 416, headers: { ...base, 'content-range': `bytes */${size}` } });
  }
  start = Math.max(0, start);
  const s = deps.storage.stream(a.videoRef, { start, end })!;
  return new Response(s.stream, {
    status: 206,
    headers: { ...base, 'content-length': String(end - start + 1), 'content-range': `bytes ${start}-${end}/${size}` },
  });
});

/** The server chooses the PDF report design: one of the templates at random for each download. */
export function pickPdfDesign() {
  return pdfDesign.parse({ template: PDF_TEMPLATES[randomInt(PDF_TEMPLATES.length)] });
}

analysesRoute.get('/:id/pdf-design', async (c) => {
  const deps = c.get('deps');
  await ownAnalysis(deps, c.get('user').id, c.req.param('id'));
  c.header('cache-control', 'no-store');
  return c.json(pickPdfDesign());
});

// Returns the stored coaching notes; writes them only if this analysis has none yet (see ensureInsight).
analysesRoute.post('/:id/insights', async (c) => {
  const deps = c.get('deps');
  const { a, athlete } = await ownAnalysis(deps, c.get('user').id, c.req.param('id'));
  const b = await body(c, insightRequestBody);
  const rec = await ensureInsight(deps, a, athlete, { regenerate: b.regenerate === true });
  const limit = rec.fallbackReason === PLAN_LIMIT_REASON ? 'plan' : rec.fallbackReason === SITE_LIMIT_REASON ? 'site' : null;
  return c.json({ ...rec, usage: await planStatus(deps, c.get('user')), limit });
});

/** The report's share links that still work, newest first (tokens are never shown again). */
analysesRoute.get('/:id/shares', async (c) => {
  const deps = c.get('deps');
  const { a } = await ownAnalysis(deps, c.get('user').id, c.req.param('id'));
  const rows = await deps.db.select().from(shareLinks).where(eq(shareLinks.analysisId, a.id));
  const now = deps.now();
  return c.json(
    rows
      .filter((r) => r.expiresAt > now)
      .sort((x, y) => y.createdAt - x.createdAt)
      .map((r) => ({ id: r.id, createdAt: r.createdAt, expiresAt: r.expiresAt })),
  );
});

/** Withdraw a share link: it stops working at once. */
analysesRoute.delete('/:id/shares/:shareId', async (c) => {
  const deps = c.get('deps');
  const { a } = await ownAnalysis(deps, c.get('user').id, c.req.param('id'));
  const gone = await deps.db.delete(shareLinks).where(and(eq(shareLinks.id, c.req.param('shareId')), eq(shareLinks.analysisId, a.id))).returning({ id: shareLinks.id });
  if (!gone.length) throw notFound('Share link not found');
  await audit(c, 'share_revoke', { type: 'analysis', id: a.id });
  return c.body(null, 204);
});

analysesRoute.post('/:id/share', async (c) => {
  const deps = c.get('deps');
  const { a } = await ownAnalysis(deps, c.get('user').id, c.req.param('id'));
  const b = await body(c, createShareBody);
  const token = newToken();
  const now = deps.now();
  const expiresAt = now + b.days * 24 * 3600 * 1000;
  await deps.db.insert(shareLinks).values({ id: newId(), analysisId: a.id, tokenHash: sha256(token), expiresAt, createdAt: now });
  await audit(c, 'share_create', { type: 'analysis', id: a.id });
  return c.json({ token, url: `/share/${token}`, expiresAt }, 201);
});
