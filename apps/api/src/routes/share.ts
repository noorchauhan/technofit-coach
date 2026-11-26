/** Public, read-only shared reports. Only the token's SHA-256 is stored; links expire. */
import { Hono } from 'hono';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { sharedReport } from '@stridewise/shared';
import type { AppEnv, Deps } from '../context';
import { analyses, athletes, shareLinks } from '../db/schema';
import { notFound, sha256 } from '../util';
import { toDetail } from '../analysisView';
import { pickPdfDesign, readKeyframe, readKeypoints } from './analyses';

export const shareRoute = new Hono<AppEnv>();

const TOKEN_RE = /^[A-Za-z0-9_-]{20,100}$/;

async function resolveShare(deps: Deps, token: string) {
  if (!TOKEN_RE.test(token)) throw notFound('This link has expired or does not exist');
  const r = (
    await deps.db
      .select({ link: shareLinks, a: analyses, athlete: athletes })
      .from(shareLinks)
      .innerJoin(analyses, eq(analyses.id, shareLinks.analysisId))
      .innerJoin(athletes, eq(athletes.id, analyses.athleteId))
      .where(and(eq(shareLinks.tokenHash, sha256(token)), gt(shareLinks.expiresAt, deps.now()), isNull(athletes.deletedAt)))
      .limit(1)
  )[0];
  if (!r) throw notFound('This link has expired or does not exist');
  return r;
}

shareRoute.get('/:token', async (c) => {
  const deps = c.get('deps');
  const token = c.req.param('token');
  const { link, a, athlete } = await resolveShare(deps, token);
  const detail = await toDetail(deps, a, athlete, `/api/share/${token}`);
  const { athlete: _athlete, athleteId: _athleteId, ...rest } = detail;
  const firstName = athlete.name.trim().split(/\s+/)[0] ?? '';
  // goals stay private on shared reports: drop the goal line from the notes
  if (rest.insight) rest.insight = { ...rest.insight, output: { ...rest.insight.output, goal_link: '' } };
  c.header('cache-control', 'no-store');
  c.header('x-robots-tag', 'noindex');
  return c.json(sharedReport.parse({ ...rest, athleteFirstName: firstName, expiresAt: link.expiresAt }));
});

shareRoute.get('/:token/pdf-design', async (c) => {
  await resolveShare(c.get('deps'), c.req.param('token'));
  c.header('cache-control', 'no-store');
  return c.json(pickPdfDesign());
});

shareRoute.get('/:token/keypoints', async (c) => {
  const deps = c.get('deps');
  const { a } = await resolveShare(deps, c.req.param('token'));
  return c.json(await readKeypoints(deps, a.keypointsRef));
});

shareRoute.get('/:token/keyframes/:label', async (c) => {
  const deps = c.get('deps');
  const { a } = await resolveShare(deps, c.req.param('token'));
  const buf = await readKeyframe(deps, a.keyframesJson, c.req.param('label'));
  return new Response(new Uint8Array(buf), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store' } });
});
