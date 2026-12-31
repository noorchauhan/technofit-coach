/** Public, read-only shared reports. Only the token's SHA-256 is stored; links expire. */
import { Hono } from 'hono';
import { and, desc, eq, gt, isNull, lt } from 'drizzle-orm';
import { z } from 'zod';
import { METRIC_INFO, formatValue, metricName, metricResult, sharedReport, type AnalysisDetail, type SharedReport } from '@stridewise/shared';
import type { AppEnv, Deps } from '../context';
import { analyses, athletes, shareLinks, users } from '../db/schema';
import { notFound, parseJson, sha256 } from '../util';
import { athleteStatus, toDetail, toSummary } from '../analysisView';
import { listBands } from '../repo';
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
  const d = await toDetail(deps, a, athlete, `/api/share/${token}`);
  const first = (s: string) => s.trim().split(/\s+/)[0] ?? '';
  const coach = (await deps.db.select({ name: users.name }).from(users).where(eq(users.id, a.coachId)).limit(1))[0];
  const o = d.insight?.output;
  const top = o?.focus_areas[0];
  const firstSentence = (s: string) => (s.match(/^.*?[.!?](\s|$)/)?.[0] ?? s).trim();
  // the previous run of the same view, for "Your progress" (hidden on a first run)
  const prev = (
    await deps.db
      .select()
      .from(analyses)
      .where(and(eq(analyses.athleteId, a.athleteId), eq(analyses.view, a.view), eq(analyses.event, a.event), lt(analyses.createdAt, a.createdAt)))
      .orderBy(desc(analyses.createdAt))
      .limit(1)
  )[0];
  let progress: SharedReport['progress'] = null;
  if (prev) {
    const prevSummary = toSummary(prev);
    const keys = (d.priorities.length ? d.priorities : d.metrics.filter((m) => m.state !== 'info').map((m) => m.key)).slice(0, 4);
    const changes = keys
      .map((k) => ({ k, now: d.metrics.find((m) => m.key === k), then: prevSummary.metrics.find((m) => m.key === k) }))
      .filter((x) => x.now && x.then && x.now.value !== x.then.value)
      .slice(0, 2)
      .map((x) => ({ key: x.k, label: METRIC_INFO[x.k]?.name ?? metricName(x.k), from: x.then!.value, to: x.now!.value, unit: METRIC_INFO[x.k]?.unitLabel ?? '' }));
    const st = athleteStatus(
      [
        { id: a.id, event: a.event, view: a.view, createdAt: a.createdAt, metrics: d.metrics, priorities: d.priorities },
        { id: prev.id, event: prev.event, view: prev.view, createdAt: prev.createdAt, metrics: parseJson(z.array(metricResult), prev.metricsJson, 'metrics'), priorities: prevSummary.priorities },
      ],
      await listBands(deps),
    );
    progress = { since: prev.createdAt, changes, status: st === 'improving' || st === 'slipping' ? st : 'no_change' };
  }
  const payload = {
    athleteFirstName: first(athlete.name),
    coachFirstName: first(coach?.name ?? ''),
    createdAt: d.createdAt,
    expiresAt: link.expiresAt,
    event: d.event,
    view: d.view,
    focus: o ? { headline: o.headline, why: top ? firstSentence(top.why_it_matters) : '', cue: top?.cue?.replace(/^["“]|["”]$/g, '') ?? null } : null,
    drills: chooseShareDrills(d).map((x) => ({ id: x.id, title: x.title, description: x.description })),
    progress,
    measures: d.metrics
      .filter((m) => m.state !== 'info' && m.unit !== 'class')
      .map((m) => ({ key: m.key, label: METRIC_INFO[m.key]?.name ?? metricName(m.key), value: m.value, display: formatValue(m.key, m.value, m.label), unit: METRIC_INFO[m.key]?.unitLabel ?? '', state: m.state })),
    keyframes: d.keyframes.map((k) => ({ label: k.label, foot: k.foot, url: k.url, frame: k.frame, tMs: k.tMs })),
  };
  c.header('cache-control', 'no-store');
  c.header('x-robots-tag', 'noindex');
  return c.json(sharedReport.parse(payload));
});

/** The drills the notes recommend, else those for the priorities; at most three. */
function chooseShareDrills(d: AnalysisDetail) {
  const ids = d.insight?.output.focus_areas.flatMap((f) => f.drill_ids) ?? [];
  const picked = ids.map((id) => d.drills.find((x) => x.id === id)).filter((x): x is NonNullable<typeof x> => !!x);
  const extra = d.drills.filter((x) => !picked.includes(x) && x.targets.some((t) => d.priorities.includes(t)));
  return [...picked, ...extra].slice(0, 3);
}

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
