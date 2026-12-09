import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, notFound } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { slugify } from '../lib/util';

const r = Router();
const body = z.object({ label: z.string().min(1), description: z.string().optional(), color: z.string().optional(), group: z.string().nullable().optional(), key: z.string().optional() });

r.get('/', ah(async (req, res) => {
  res.json(await prisma.tag.findMany({ where: { organizationId: req.user!.orgId }, orderBy: [{ group: 'asc' }, { label: 'asc' }] }));
}));

r.post('/', requireRole('EDITOR'), ah(async (req, res) => {
  const b = body.parse(req.body);
  res.status(201).json(await prisma.tag.create({ data: { ...b, key: b.key ? slugify(b.key) : slugify(b.label), organizationId: req.user!.orgId } }));
}));

r.put('/:id', requireRole('EDITOR'), ah(async (req, res) => {
  const b = body.partial().omit({ key: true }).parse(req.body);
  const t = await prisma.tag.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId } });
  if (!t) throw notFound('Tag');
  res.json(await prisma.tag.update({ where: { id: t.id }, data: b }));
}));

r.delete('/:id', requireRole('EDITOR'), ah(async (req, res) => {
  const t = await prisma.tag.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId } });
  if (!t) throw notFound('Tag');
  await prisma.tag.delete({ where: { id: t.id } });
  res.status(204).end();
}));

export default r;
