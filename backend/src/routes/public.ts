import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, notFound } from '../lib/errors';
import { DEFAULT_SETTINGS } from './projects';
import { serializeVideo } from './videos';

/** Unauthenticated endpoints used by the public player and embeds. */
const r = Router();

r.get('/p/:slug', ah(async (req, res) => {
  const p = await prisma.project.findUnique({
    where: { publicSlug: req.params.slug },
    include: {
      video: true,
      organization: { select: { name: true } },
      overlays: { where: { hidden: false }, orderBy: [{ start: 'asc' }, { zIndex: 'asc' }] },
      chapters: { orderBy: { start: 'asc' } },
      subtitles: true,
      annotations: { orderBy: { start: 'asc' }, include: { user: { select: { id: true, name: true, color: true } } } },
    },
  });
  if (!p || p.status !== 'PUBLISHED' || !p.video) throw notFound('Interactive video');
  // Branch targets: map project ids to their public slugs (published only).
  const siblings = await prisma.project.findMany({ where: { organizationId: p.organizationId, status: 'PUBLISHED' }, select: { id: true, publicSlug: true, title: true } });
  const tags = await prisma.tag.findMany({ where: { organizationId: p.organizationId } });
  res.json({
    id: p.id, title: p.title, description: p.description, organization: p.organization.name,
    settings: { ...DEFAULT_SETTINGS, ...(p.settings as object) }, variables: p.variables, customCss: p.customCss,
    video: serializeVideo(p.video), overlays: p.overlays, chapters: p.chapters, subtitles: p.subtitles, annotations: p.annotations,
    links: Object.fromEntries(siblings.map((s) => [s.id, { slug: s.publicSlug, title: s.title }])),
    tags,
  });
}));

/** Live poll totals: one vote per viewer session (their latest choice), by option. */
r.get('/p/:slug/poll/:overlayId', ah(async (req, res) => {
  const p = await prisma.project.findUnique({ where: { publicSlug: req.params.slug }, select: { id: true, status: true } });
  if (!p || p.status !== 'PUBLISHED') throw notFound('Interactive video');
  const overlayId = String(req.params.overlayId).slice(0, 64);
  const rows = await prisma.$queryRaw<{ option: string | null; n: bigint }[]>`
    SELECT opt AS option, COUNT(*) AS n FROM (
      SELECT DISTINCT ON ("sessionId") data->>'option' AS opt
      FROM "AnalyticsEvent"
      WHERE "projectId" = ${p.id} AND "overlayId" = ${overlayId} AND type = 'INTERACTION' AND data->>'kind' = 'poll'
      ORDER BY "sessionId", "createdAt" DESC
    ) v GROUP BY opt`;
  res.set('Cache-Control', 'no-store');
  res.json({ counts: Object.fromEntries(rows.filter((x) => x.option).map((x) => [x.option, Number(x.n)])) });
}));

const EVENT_TYPES = ['VIEW', 'PLAY', 'PROGRESS', 'COMPLETE', 'CLICK', 'INTERACTION', 'QUIZ_ANSWER', 'BRANCH'] as const;
const hits = new Map<string, { n: number; t: number }>();

r.post('/p/:slug/events', ah(async (req, res) => {
  const ip = req.ip ?? 'x';
  const now = Date.now();
  const h = hits.get(ip);
  if (h && now - h.t < 60_000) { if (++h.n > 600) return res.status(429).end(); } else hits.set(ip, { n: 1, t: now });

  const body = z.object({
    sessionId: z.string().min(4).max(64),
    events: z.array(z.object({
      type: z.enum(EVENT_TYPES), overlayId: z.string().max(64).nullable().optional(),
      videoTime: z.number().nullable().optional(), data: z.record(z.any()).optional(),
    })).max(100),
  }).parse(req.body);
  const p = await prisma.project.findUnique({ where: { publicSlug: req.params.slug }, select: { id: true, organizationId: true, status: true } });
  if (!p || p.status !== 'PUBLISHED') throw notFound('Interactive video');
  await prisma.analyticsEvent.createMany({
    data: body.events.map((e) => ({
      organizationId: p.organizationId, projectId: p.id, sessionId: body.sessionId, type: e.type,
      overlayId: e.overlayId ?? null, videoTime: e.videoTime ?? null, data: JSON.parse(JSON.stringify(e.data ?? {}).slice(0, 4000) || '{}'),
    })),
  });
  res.status(204).end();
}));

export default r;
