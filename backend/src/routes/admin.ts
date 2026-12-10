import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, HttpError, notFound } from '../lib/errors';
import { slugify, randomSlug } from '../lib/util';
import { publicUser } from './auth';
import { storageUsageByOrg } from '../lib/limits';

/**
 * Platform super-admin console. Every route here is mounted behind
 * `requireAuth` + `requireSuperAdmin`, so unlike the rest of the API these
 * queries deliberately span ALL organizations rather than filtering by the
 * caller's tenant.
 */
const r = Router();
const roleEnum = z.enum(['OWNER', 'ADMIN', 'EDITOR', 'VIEWER']);

const orgCounts = { select: { users: true, videos: true, projects: true, resources: true } } as const;
type OrgWithCounts = {
  id: string; name: string; slug: string; suspended: boolean; storageQuotaMb: number | null; createdAt: Date; updatedAt: Date;
  _count: { users: number; videos: number; projects: number; resources: number };
};
const serializeOrg = (o: OrgWithCounts, usedBytes = 0) => ({
  id: o.id, name: o.name, slug: o.slug, suspended: o.suspended, createdAt: o.createdAt, updatedAt: o.updatedAt,
  counts: { users: o._count.users, videos: o._count.videos, projects: o._count.projects, resources: o._count.resources },
  storage: { usedBytes, quotaMb: o.storageQuotaMb },
});

// ---- Platform analytics -----------------------------------------------------

r.get('/stats', ah(async (_req, res) => {
  const [organizations, suspended, users, superAdmins, videos, projects, published, resources, events, storage, recentOrgs] = await Promise.all([
    prisma.organization.count(),
    prisma.organization.count({ where: { suspended: true } }),
    prisma.user.count(),
    prisma.user.count({ where: { isSuperAdmin: true } }),
    prisma.video.count(),
    prisma.project.count(),
    prisma.project.count({ where: { status: 'PUBLISHED' } }),
    prisma.resource.count(),
    prisma.analyticsEvent.count(),
    storageUsageByOrg(),
    prisma.organization.findMany({ orderBy: { createdAt: 'desc' }, take: 5, include: { _count: orgCounts } }),
  ]);
  res.json({
    totals: {
      organizations, suspended, activeOrganizations: organizations - suspended,
      users, superAdmins, videos, projects, published, resources, events,
      storageBytes: [...storage.values()].reduce((a, b) => a + b, 0),
    },
    recentOrganizations: recentOrgs.map((o) => serializeOrg(o, storage.get(o.id))),
  });
}));

// ---- Organizations ----------------------------------------------------------

r.get('/organizations', ah(async (req, res) => {
  const q = z.object({ search: z.string().optional() }).parse(req.query);
  const where = q.search
    ? { OR: [{ name: { contains: q.search, mode: 'insensitive' as const } }, { slug: { contains: q.search, mode: 'insensitive' as const } }] }
    : {};
  const [orgs, usage] = await Promise.all([prisma.organization.findMany({ where, orderBy: { createdAt: 'desc' }, include: { _count: orgCounts } }), storageUsageByOrg()]);
  res.json(orgs.map((o) => serializeOrg(o, usage.get(o.id))));
}));

r.get('/organizations/:id', ah(async (req, res) => {
  const org = await prisma.organization.findUnique({
    where: { id: req.params.id },
    include: { _count: orgCounts, users: { orderBy: { createdAt: 'asc' } } },
  });
  if (!org) throw notFound('Organization');
  const usage = await storageUsageByOrg();
  res.json({ ...serializeOrg(org, usage.get(org.id)), users: org.users.map(publicUser) });
}));

r.post('/organizations', ah(async (req, res) => {
  const body = z.object({
    name: z.string().min(1),
    owner: z.object({ name: z.string().min(1), email: z.string().email(), password: z.string().min(6) }).optional(),
  }).parse(req.body);

  let slug = slugify(body.name);
  if (await prisma.organization.findUnique({ where: { slug } })) slug = `${slug}-${randomSlug(5).toLowerCase()}`;

  if (body.owner) {
    const email = body.owner.email.toLowerCase();
    if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, 'Email already registered');
  }

  const org = await prisma.organization.create({ data: { name: body.name, slug } });
  if (body.owner) {
    await prisma.user.create({
      data: { name: body.owner.name, email: body.owner.email.toLowerCase(), passwordHash: await bcrypt.hash(body.owner.password, 10), role: 'OWNER', organizationId: org.id },
    });
  }
  const full = await prisma.organization.findUniqueOrThrow({ where: { id: org.id }, include: { _count: orgCounts } });
  res.status(201).json(serializeOrg(full));
}));

r.put('/organizations/:id', ah(async (req, res) => {
  const body = z.object({
    name: z.string().min(1).optional(), suspended: z.boolean().optional(),
    /** MB; null = unlimited */
    storageQuotaMb: z.number().int().min(0).max(100 * 1024 * 1024).nullable().optional(),
  }).parse(req.body);
  const org = await prisma.organization.findUnique({ where: { id: req.params.id } });
  if (!org) throw notFound('Organization');
  if (body.suspended && org.id === req.user!.orgId) throw new HttpError(400, 'You cannot suspend your own organization');
  const updated = await prisma.organization.update({ where: { id: org.id }, data: body, include: { _count: orgCounts } });
  res.json(serializeOrg(updated, (await storageUsageByOrg()).get(org.id)));
}));

r.delete('/organizations/:id', ah(async (req, res) => {
  const org = await prisma.organization.findUnique({ where: { id: req.params.id } });
  if (!org) throw notFound('Organization');
  if (org.id === req.user!.orgId) throw new HttpError(400, 'You cannot delete your own organization');
  // Cascades remove the org's users, videos, projects, resources, tags and events.
  await prisma.organization.delete({ where: { id: org.id } });
  res.status(204).end();
}));

// ---- Users (across every tenant) --------------------------------------------

r.get('/users', ah(async (req, res) => {
  const q = z.object({ search: z.string().optional(), organizationId: z.string().optional() }).parse(req.query);
  const where = {
    ...(q.organizationId ? { organizationId: q.organizationId } : {}),
    ...(q.search ? { OR: [{ name: { contains: q.search, mode: 'insensitive' as const } }, { email: { contains: q.search, mode: 'insensitive' as const } }] } : {}),
  };
  const users = await prisma.user.findMany({ where, orderBy: { createdAt: 'desc' }, include: { organization: { select: { id: true, name: true, slug: true, suspended: true } } } });
  res.json(users.map((u) => ({ ...publicUser(u), organization: u.organization })));
}));

r.post('/users', ah(async (req, res) => {
  const body = z.object({
    name: z.string().min(1), email: z.string().email(), password: z.string().min(6),
    role: roleEnum.default('EDITOR'), organizationId: z.string().min(1), isSuperAdmin: z.boolean().default(false),
  }).parse(req.body);
  const org = await prisma.organization.findUnique({ where: { id: body.organizationId } });
  if (!org) throw notFound('Organization');
  const email = body.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, 'Email already registered');
  const u = await prisma.user.create({
    data: { name: body.name, email, role: body.role, isSuperAdmin: body.isSuperAdmin, passwordHash: await bcrypt.hash(body.password, 10), organizationId: body.organizationId },
  });
  res.status(201).json(publicUser(u));
}));

r.put('/users/:id', ah(async (req, res) => {
  const body = z.object({
    name: z.string().min(1).optional(), role: roleEnum.optional(), active: z.boolean().optional(),
    isSuperAdmin: z.boolean().optional(), password: z.string().min(6).optional(),
  }).parse(req.body);
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) throw notFound('User');
  if (target.id === req.user!.id && (body.active === false || body.isSuperAdmin === false)) {
    throw new HttpError(400, 'You cannot deactivate or demote yourself');
  }
  const data: Record<string, unknown> = { name: body.name, role: body.role, active: body.active, isSuperAdmin: body.isSuperAdmin };
  if (body.password) data.passwordHash = await bcrypt.hash(body.password, 10);
  const u = await prisma.user.update({ where: { id: target.id }, data });
  res.json(publicUser(u));
}));

r.delete('/users/:id', ah(async (req, res) => {
  const target = await prisma.user.findUnique({ where: { id: req.params.id } });
  if (!target) throw notFound('User');
  if (target.id === req.user!.id) throw new HttpError(400, 'You cannot delete yourself');
  await prisma.user.delete({ where: { id: target.id } });
  res.status(204).end();
}));

export default r;
