import { Router } from 'express';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, HttpError, notFound } from '../lib/errors';
import { hasRole, requireRole } from '../middleware/auth';
import { annotationSchema, chapterSchema, overlaySchema, projectMetaSchema, subtitleSchema } from '../lib/schemas';
import { newId, randomSlug } from '../lib/util';
import { serializeVideo } from './videos';

const r = Router();

export const DEFAULT_SETTINGS = {
  theme: 'dark',
  accentColor: '#2196f3',
  autoplay: false,
  muted: false,
  loop: false,
  showControls: true,
  showTitle: true,
  showChapterMarkers: true,
  showAnnotationMarkers: true,
  panels: { chapters: true, transcript: true, annotations: true },
  panelPosition: 'right',
  defaultSubtitle: '',
  clip: { in: 0, out: null },
  startTime: 0,
  endAction: { type: 'none', target: '', targetTime: 0 },
  allowEmbed: true,
  collectEmail: false,
};

const full = {
  video: true,
  overlays: { orderBy: [{ start: 'asc' }, { zIndex: 'asc' }] },
  chapters: { orderBy: { start: 'asc' } },
  subtitles: { orderBy: { language: 'asc' } },
  annotations: { orderBy: { start: 'asc' }, include: { user: { select: { id: true, name: true, color: true } } } },
} satisfies Prisma.ProjectInclude;

type FullProject = Prisma.ProjectGetPayload<{ include: typeof full }>;

export const serializeProject = (p: FullProject) => ({
  ...p,
  settings: { ...DEFAULT_SETTINGS, ...(p.settings as object) },
  video: p.video ? serializeVideo(p.video) : null,
});

async function findOwned(orgId: string, id: string) {
  const p = await prisma.project.findFirst({ where: { id, organizationId: orgId } });
  if (!p) throw notFound('Interactive video');
  return p;
}

async function assertVideo(orgId: string, videoId?: string | null) {
  if (!videoId) return;
  const v = await prisma.video.findFirst({ where: { id: videoId, organizationId: orgId } });
  if (!v) throw new HttpError(400, 'Video not found in your organization');
}

r.get('/', ah(async (req, res) => {
  const q = z.object({ search: z.string().optional(), status: z.enum(['DRAFT', 'PUBLISHED']).optional() }).parse(req.query);
  const where: Prisma.ProjectWhereInput = { organizationId: req.user!.orgId };
  if (q.status) where.status = q.status;
  if (q.search) where.title = { contains: q.search, mode: 'insensitive' };
  const items = await prisma.project.findMany({
    where, orderBy: { updatedAt: 'desc' },
    include: { video: true, createdBy: { select: { id: true, name: true } }, _count: { select: { overlays: true, chapters: true, annotations: true } } },
  });
  const views = await prisma.analyticsEvent.groupBy({ by: ['projectId'], where: { organizationId: req.user!.orgId, type: 'VIEW' }, _count: true });
  const vm = new Map(views.map((v) => [v.projectId, v._count]));
  res.json(items.map((p) => ({ ...p, settings: { ...DEFAULT_SETTINGS, ...(p.settings as object) }, video: p.video ? serializeVideo(p.video) : null, views: vm.get(p.id) ?? 0 })));
}));

/** Branching map: projects as nodes, jumpToHypervideo actions as edges. */
r.get('/map', ah(async (req, res) => {
  const projects = await prisma.project.findMany({ where: { organizationId: req.user!.orgId }, include: { video: true, overlays: { select: { id: true, name: true, type: true, attributes: true, events: true } } } });
  const ids = new Set(projects.map((p) => p.id));
  const edges: { from: string; to: string; overlayId: string; label: string }[] = [];
  const collect = (from: string, ov: { id: string; name: string }, v: unknown) => {
    if (!v || typeof v !== 'object') return;
    if (Array.isArray(v)) return v.forEach((x) => collect(from, ov, x));
    const o = v as Record<string, unknown>;
    if (o.action === 'jumpToHypervideo' && typeof o.actionTarget === 'string' && ids.has(o.actionTarget)) {
      edges.push({ from, to: o.actionTarget, overlayId: ov.id, label: ov.name || String(o.text ?? '') });
    }
    if (o.type === 'jumpToHypervideo' && typeof o.target === 'string' && ids.has(o.target)) {
      edges.push({ from, to: o.target, overlayId: ov.id, label: ov.name });
    }
    Object.values(o).forEach((x) => typeof x === 'object' && collect(from, ov, x));
  };
  for (const p of projects) {
    for (const ov of p.overlays) { collect(p.id, ov, ov.attributes); collect(p.id, ov, ov.events); }
    const end = (p.settings as Record<string, { type?: string; target?: string }>)?.endAction;
    if (end?.type === 'jumpToHypervideo' && end.target && ids.has(end.target)) edges.push({ from: p.id, to: end.target, overlayId: '', label: 'End' });
  }
  res.json({
    nodes: projects.map((p) => ({ id: p.id, title: p.title, status: p.status, position: p.mapPosition, thumbnailUrl: p.video ? serializeVideo(p.video).thumbnailUrl : null, durationSec: p.video?.durationSec ?? 0 })),
    edges,
  });
}));

r.post('/', requireRole('EDITOR'), ah(async (req, res) => {
  const body = z.object({ title: z.string().min(1), description: z.string().default(''), videoId: z.string().nullable().optional(), settings: z.record(z.any()).optional() }).parse(req.body);
  await assertVideo(req.user!.orgId, body.videoId);
  const p = await prisma.project.create({
    data: { title: body.title, description: body.description, videoId: body.videoId ?? null, settings: { ...DEFAULT_SETTINGS, ...(body.settings ?? {}) }, organizationId: req.user!.orgId, createdById: req.user!.id, publicSlug: randomSlug(10) },
    include: full,
  });
  res.status(201).json(serializeProject(p));
}));

r.get('/:id', ah(async (req, res) => {
  const p = await prisma.project.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId }, include: full });
  if (!p) throw notFound('Interactive video');
  res.json(serializeProject(p));
}));

r.put('/:id', requireRole('EDITOR'), ah(async (req, res) => {
  const body = projectMetaSchema.parse(req.body);
  await findOwned(req.user!.orgId, req.params.id);
  await assertVideo(req.user!.orgId, body.videoId);
  const p = await prisma.project.update({ where: { id: req.params.id }, data: body as Prisma.ProjectUpdateInput, include: full });
  res.json(serializeProject(p));
}));

/**
 * Save the editor document atomically. Uses the version as a compare-and-swap token
 * so two editors never overwrite each other's changes unseen.
 */
r.put('/:id/content', requireRole('EDITOR'), ah(async (req, res) => {
  const body = z.object({
    baseVersion: z.number().int(),
    force: z.boolean().optional(),
    overlays: z.array(overlaySchema),
    chapters: z.array(chapterSchema),
    meta: projectMetaSchema.optional(),
  }).parse(req.body);
  const orgId = req.user!.orgId;
  const existing = await findOwned(orgId, req.params.id);
  if (!body.force && existing.version !== body.baseVersion) {
    throw new HttpError(409, 'This interactive video was changed by someone else since you opened it.', { version: existing.version });
  }
  if (body.meta?.videoId !== undefined) await assertVideo(orgId, body.meta.videoId);
  const id = existing.id;
  await prisma.$transaction(async (tx) => {
    await tx.overlay.deleteMany({ where: { projectId: id } });
    await tx.chapter.deleteMany({ where: { projectId: id } });
    if (body.overlays.length) {
      await tx.overlay.createMany({
        data: body.overlays.map((o) => ({
          ...o, projectId: id,
          condition: o.condition ?? Prisma.DbNull, bindings: o.bindings ?? Prisma.DbNull, events: o.events ?? Prisma.DbNull,
        })),
      });
    }
    if (body.chapters.length) await tx.chapter.createMany({ data: body.chapters.map((c) => ({ ...c, projectId: id })) });
    await tx.project.update({ where: { id }, data: { ...(body.meta as Prisma.ProjectUpdateInput ?? {}), version: { increment: 1 } } });
  });
  const p = await prisma.project.findUniqueOrThrow({ where: { id }, include: full });
  res.json(serializeProject(p));
}));

r.post('/:id/publish', requireRole('EDITOR'), ah(async (req, res) => {
  const existing = await findOwned(req.user!.orgId, req.params.id);
  if (!existing.videoId) throw new HttpError(400, 'Choose a video before publishing');
  const p = await prisma.project.update({ where: { id: existing.id }, data: { status: 'PUBLISHED', publishedAt: new Date() }, include: full });
  res.json(serializeProject(p));
}));

r.post('/:id/unpublish', requireRole('EDITOR'), ah(async (req, res) => {
  await findOwned(req.user!.orgId, req.params.id);
  const p = await prisma.project.update({ where: { id: req.params.id }, data: { status: 'DRAFT' }, include: full });
  res.json(serializeProject(p));
}));

r.post('/:id/regenerate-link', requireRole('EDITOR'), ah(async (req, res) => {
  await findOwned(req.user!.orgId, req.params.id);
  const p = await prisma.project.update({ where: { id: req.params.id }, data: { publicSlug: randomSlug(10) }, include: full });
  res.json(serializeProject(p));
}));

function bundleOf(p: FullProject) {
  return {
    format: 'ivp-project',
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    project: { title: p.title, description: p.description, settings: p.settings, variables: p.variables, customCss: p.customCss, tags: p.tags },
    video: p.video ? { title: p.video.title, originalName: p.video.originalName, durationSec: p.video.durationSec } : null,
    overlays: p.overlays.map(({ projectId, createdAt, updatedAt, ...o }) => o),
    chapters: p.chapters.map(({ projectId, ...c }) => c),
    subtitles: p.subtitles.map(({ language, label, vtt, isDefault }) => ({ language, label, vtt, isDefault })),
    annotations: p.annotations.map(({ projectId, user, userId, createdAt, updatedAt, ...a }) => ({ ...a, author: user?.name ?? null })),
  };
}

async function cloneInto(orgId: string, userId: string, src: ReturnType<typeof bundleOf>, title: string, videoId: string | null) {
  const idMap = new Map<string, string>();
  const overlays = src.overlays.map((o) => { const nid = newId(); idMap.set(o.id, nid); return { ...o, id: nid }; });
  return prisma.$transaction(async (tx) => {
    const p = await tx.project.create({
      data: {
        organizationId: orgId, createdById: userId, title, description: src.project.description ?? '', videoId,
        settings: (src.project.settings ?? DEFAULT_SETTINGS) as Prisma.InputJsonValue, variables: (src.project.variables ?? []) as Prisma.InputJsonValue,
        customCss: src.project.customCss ?? '', tags: src.project.tags ?? [], publicSlug: randomSlug(10),
      },
    });
    if (overlays.length) {
      await tx.overlay.createMany({
        data: overlays.map((o) => {
          const v = overlaySchema.parse(o);
          return { ...v, projectId: p.id, condition: v.condition ?? Prisma.DbNull, bindings: v.bindings ?? Prisma.DbNull, events: v.events ?? Prisma.DbNull };
        }),
      });
    }
    if (src.chapters.length) await tx.chapter.createMany({ data: src.chapters.map((c) => ({ ...chapterSchema.parse({ ...c, id: newId() }), projectId: p.id })) });
    for (const s of src.subtitles ?? []) await tx.subtitle.create({ data: { ...subtitleSchema.parse(s), projectId: p.id } });
    for (const a of src.annotations ?? []) {
      const v = annotationSchema.parse(a);
      await tx.annotation.create({ data: { ...v, id: newId(), projectId: p.id, userId, condition: v.condition ?? Prisma.DbNull } });
    }
    return p;
  });
}

r.post('/:id/duplicate', requireRole('EDITOR'), ah(async (req, res) => {
  const src = await prisma.project.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId }, include: full });
  if (!src) throw notFound('Interactive video');
  const p = await cloneInto(req.user!.orgId, req.user!.id, bundleOf(src), `${src.title} (copy)`, src.videoId);
  res.status(201).json({ id: p.id });
}));

r.get('/:id/export', ah(async (req, res) => {
  const p = await prisma.project.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId }, include: full });
  if (!p) throw notFound('Interactive video');
  res.setHeader('Content-Disposition', `attachment; filename="${p.title.replace(/[^a-z0-9-_]+/gi, '_')}.ivp.json"`);
  res.json(bundleOf(p));
}));

r.post('/import', requireRole('EDITOR'), ah(async (req, res) => {
  const body = z.object({ bundle: z.any(), videoId: z.string().nullable().optional(), title: z.string().optional() }).parse(req.body);
  const b = body.bundle;
  if (!b || b.format !== 'ivp-project' || !b.project) throw new HttpError(400, 'Not a valid project export file');
  await assertVideo(req.user!.orgId, body.videoId);
  const p = await cloneInto(req.user!.orgId, req.user!.id, { overlays: [], chapters: [], subtitles: [], annotations: [], ...b }, body.title || b.project.title || 'Imported', body.videoId ?? null);
  res.status(201).json({ id: p.id });
}));

r.delete('/:id', requireRole('EDITOR'), ah(async (req, res) => {
  await findOwned(req.user!.orgId, req.params.id);
  await prisma.project.delete({ where: { id: req.params.id } });
  res.status(204).end();
}));

/* ---------- Subtitles / transcripts ---------- */

r.put('/:id/subtitles/:lang', requireRole('EDITOR'), ah(async (req, res) => {
  const p = await findOwned(req.user!.orgId, req.params.id);
  const body = subtitleSchema.omit({ language: true }).parse(req.body);
  if (!/^\s*WEBVTT/.test(body.vtt)) throw new HttpError(400, 'Subtitles must be WebVTT (start with "WEBVTT")');
  if (body.isDefault) await prisma.subtitle.updateMany({ where: { projectId: p.id }, data: { isDefault: false } });
  const s = await prisma.subtitle.upsert({
    where: { projectId_language: { projectId: p.id, language: req.params.lang } },
    create: { ...body, language: req.params.lang, projectId: p.id },
    update: body,
  });
  res.json(s);
}));

r.delete('/:id/subtitles/:lang', requireRole('EDITOR'), ah(async (req, res) => {
  const p = await findOwned(req.user!.orgId, req.params.id);
  await prisma.subtitle.deleteMany({ where: { projectId: p.id, language: req.params.lang } });
  res.status(204).end();
}));

/* ---------- Annotations (owned by their authors) ---------- */

r.get('/:id/annotations', ah(async (req, res) => {
  const p = await findOwned(req.user!.orgId, req.params.id);
  res.json(await prisma.annotation.findMany({ where: { projectId: p.id }, orderBy: { start: 'asc' }, include: { user: { select: { id: true, name: true, color: true } } } }));
}));

r.post('/:id/annotations', requireRole('EDITOR'), ah(async (req, res) => {
  const p = await findOwned(req.user!.orgId, req.params.id);
  const b = annotationSchema.parse(req.body);
  const a = await prisma.annotation.create({
    data: { ...b, id: b.id ?? newId(), projectId: p.id, userId: req.user!.id, condition: b.condition ?? Prisma.DbNull },
    include: { user: { select: { id: true, name: true, color: true } } },
  });
  res.status(201).json(a);
}));

async function ownAnnotation(req: Parameters<Parameters<typeof ah>[0]>[0]) {
  const p = await findOwned(req.user!.orgId, req.params.id);
  const a = await prisma.annotation.findFirst({ where: { id: req.params.aid, projectId: p.id } });
  if (!a) throw notFound('Annotation');
  if (a.userId !== req.user!.id && !hasRole(req.user!, 'ADMIN')) throw new HttpError(403, 'Annotations can only be changed by their author or an admin');
  return a;
}

r.put('/:id/annotations/:aid', requireRole('EDITOR'), ah(async (req, res) => {
  const a = await ownAnnotation(req);
  const b = annotationSchema.partial().omit({ id: true }).parse(req.body);
  res.json(await prisma.annotation.update({
    where: { id: a.id }, data: { ...b, condition: b.condition === undefined ? undefined : b.condition ?? Prisma.DbNull },
    include: { user: { select: { id: true, name: true, color: true } } },
  }));
}));

r.delete('/:id/annotations/:aid', requireRole('EDITOR'), ah(async (req, res) => {
  const a = await ownAnnotation(req);
  await prisma.annotation.delete({ where: { id: a.id } });
  res.status(204).end();
}));

export default r;
