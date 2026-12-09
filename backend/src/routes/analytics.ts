import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, notFound } from '../lib/errors';
import { serializeVideo } from './videos';

const r = Router();
const INTERACTIONS = ['CLICK', 'INTERACTION', 'QUIZ_ANSWER', 'BRANCH'];

function daysBack(n: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (n - 1));
  return d;
}

async function perDay(where: { organizationId: string; projectId?: string }, types: string[], days: number) {
  const since = daysBack(days);
  const rows = await prisma.analyticsEvent.findMany({ where: { ...where, type: { in: types }, createdAt: { gte: since } }, select: { type: true, createdAt: true } });
  const out: { date: string; views: number; interactions: number }[] = [];
  for (let i = 0; i < days; i++) {
    const d = new Date(since); d.setDate(since.getDate() + i);
    out.push({ date: d.toISOString().slice(0, 10), views: 0, interactions: 0 });
  }
  const idx = new Map(out.map((o, i) => [o.date, i]));
  for (const row of rows) {
    const k = new Date(row.createdAt); k.setHours(0, 0, 0, 0);
    const i = idx.get(new Date(k.getTime() - k.getTimezoneOffset() * 60000).toISOString().slice(0, 10)) ?? idx.get(row.createdAt.toISOString().slice(0, 10));
    if (i === undefined) continue;
    if (row.type === 'VIEW') out[i].views++; else out[i].interactions++;
  }
  return out;
}

r.get('/dashboard', ah(async (req, res) => {
  const orgId = req.user!.orgId;
  const days = z.coerce.number().int().min(7).max(90).default(30).parse(req.query.days ?? 30);
  const [videos, projects, published, views, interactions, clicks, quiz, recentVideos, recentProjects, recentEvents] = await Promise.all([
    prisma.video.count({ where: { organizationId: orgId } }),
    prisma.project.count({ where: { organizationId: orgId } }),
    prisma.project.count({ where: { organizationId: orgId, status: 'PUBLISHED' } }),
    prisma.analyticsEvent.count({ where: { organizationId: orgId, type: 'VIEW' } }),
    prisma.analyticsEvent.count({ where: { organizationId: orgId, type: { in: INTERACTIONS } } }),
    prisma.analyticsEvent.count({ where: { organizationId: orgId, type: 'CLICK' } }),
    prisma.analyticsEvent.count({ where: { organizationId: orgId, type: 'QUIZ_ANSWER' } }),
    prisma.video.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'desc' }, take: 5, include: { uploadedBy: true } }),
    prisma.project.findMany({ where: { organizationId: orgId }, orderBy: { updatedAt: 'desc' }, take: 5, include: { video: true, createdBy: { select: { name: true } } } }),
    prisma.analyticsEvent.findMany({ where: { organizationId: orgId }, orderBy: { createdAt: 'desc' }, take: 15, include: { project: { select: { title: true } } } }),
  ]);
  const top = await prisma.analyticsEvent.groupBy({ by: ['projectId'], where: { organizationId: orgId, type: 'VIEW' }, _count: true, orderBy: { _count: { projectId: 'desc' } }, take: 5 });
  const topProjects = await prisma.project.findMany({ where: { id: { in: top.map((t) => t.projectId) } }, select: { id: true, title: true } });
  const activity = [
    ...recentVideos.map((v) => ({ kind: 'upload', at: v.createdAt, title: v.title, by: v.uploadedBy?.name ?? null, id: v.id })),
    ...recentProjects.map((p) => ({ kind: p.status === 'PUBLISHED' && p.publishedAt && p.publishedAt >= p.updatedAt ? 'publish' : 'edit', at: p.updatedAt, title: p.title, by: p.createdBy?.name ?? null, id: p.id })),
    ...recentEvents.map((e) => ({ kind: `event:${e.type}`, at: e.createdAt, title: e.project.title, by: null, id: e.projectId })),
  ].sort((a, b) => +new Date(b.at) - +new Date(a.at)).slice(0, 15);
  res.json({
    totals: { videos, projects, published, views, interactions, clicks, quizAnswers: quiz },
    series: await perDay({ organizationId: orgId }, ['VIEW', ...INTERACTIONS], days),
    topProjects: top.map((t) => ({ id: t.projectId, title: topProjects.find((p) => p.id === t.projectId)?.title ?? '?', views: t._count })),
    recentVideos: recentVideos.map(serializeVideo),
    recentProjects: recentProjects.map((p) => ({ ...p, video: p.video ? serializeVideo(p.video) : null })),
    activity,
  });
}));

r.get('/projects/:id', ah(async (req, res) => {
  const orgId = req.user!.orgId;
  const p = await prisma.project.findFirst({ where: { id: req.params.id, organizationId: orgId }, include: { overlays: true, video: true } });
  if (!p) throw notFound('Interactive video');
  const where = { organizationId: orgId, projectId: p.id };
  const [views, sessions, completes, byType, byOverlay, quizEvents, progress, branches] = await Promise.all([
    prisma.analyticsEvent.count({ where: { ...where, type: 'VIEW' } }),
    prisma.analyticsEvent.groupBy({ by: ['sessionId'], where }).then((x) => x.length),
    prisma.analyticsEvent.count({ where: { ...where, type: 'COMPLETE' } }),
    prisma.analyticsEvent.groupBy({ by: ['type'], where, _count: true }),
    prisma.analyticsEvent.groupBy({ by: ['overlayId', 'type'], where: { ...where, overlayId: { not: null } }, _count: true }),
    prisma.analyticsEvent.findMany({ where: { ...where, type: 'QUIZ_ANSWER' }, select: { overlayId: true, data: true } }),
    prisma.analyticsEvent.findMany({ where: { ...where, type: 'PROGRESS' }, select: { data: true, sessionId: true } }),
    prisma.analyticsEvent.findMany({ where: { ...where, type: 'BRANCH' }, select: { data: true } }),
  ]);
  // Retention: highest percent milestone reached per session.
  const maxPct = new Map<string, number>();
  for (const e of progress) {
    const pct = Number((e.data as Record<string, unknown>)?.percent ?? 0);
    maxPct.set(e.sessionId, Math.max(maxPct.get(e.sessionId) ?? 0, pct));
  }
  const milestones = [0, 25, 50, 75, 100].map((m) => ({ percent: m, sessions: m === 0 ? views : [...maxPct.values()].filter((v) => v >= m).length }));
  const ovName = new Map(p.overlays.map((o) => [o.id, { name: o.name || o.type, type: o.type }]));
  const overlays = new Map<string, { overlayId: string; name: string; type: string; clicks: number; interactions: number; answers: number }>();
  for (const g of byOverlay) {
    const id = g.overlayId!;
    const row = overlays.get(id) ?? { overlayId: id, name: ovName.get(id)?.name ?? '(deleted)', type: ovName.get(id)?.type ?? '?', clicks: 0, interactions: 0, answers: 0 };
    if (g.type === 'CLICK') row.clicks += g._count; else if (g.type === 'QUIZ_ANSWER') row.answers += g._count; else row.interactions += g._count;
    overlays.set(id, row);
  }
  const quiz: Record<string, { overlayId: string; question: string; answers: Record<string, number>; correct: number; total: number }> = {};
  for (const e of quizEvents) {
    const id = e.overlayId ?? '?';
    const d = e.data as { question?: string; answers?: string[]; answer?: string | number; correct?: boolean };
    quiz[id] ??= { overlayId: id, question: d.question ?? ovName.get(id)?.name ?? '', answers: {}, correct: 0, total: 0 };
    const list = Array.isArray(d.answers) ? d.answers : [String(d.answer ?? '')];
    for (const a of list) quiz[id].answers[a] = (quiz[id].answers[a] ?? 0) + 1;
    quiz[id].total++;
    if (d.correct) quiz[id].correct++;
  }
  const branchCounts: Record<string, number> = {};
  for (const b of branches) { const t = String((b.data as Record<string, unknown>)?.targetTitle ?? (b.data as Record<string, unknown>)?.target ?? '?'); branchCounts[t] = (branchCounts[t] ?? 0) + 1; }
  res.json({
    project: { id: p.id, title: p.title, video: p.video ? serializeVideo(p.video) : null },
    totals: { views, sessions, completes, completionRate: views ? completes / views : 0 },
    byType: Object.fromEntries(byType.map((b) => [b.type, b._count])),
    overlays: [...overlays.values()].sort((a, b) => b.clicks + b.interactions + b.answers - (a.clicks + a.interactions + a.answers)),
    quiz: Object.values(quiz),
    retention: milestones,
    branches: Object.entries(branchCounts).map(([target, count]) => ({ target, count })),
    series: await perDay(where, ['VIEW', ...INTERACTIONS], 30),
  });
}));

export default r;
