import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, HttpError, notFound } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { publicUser } from './auth';

const r = Router();
const roleEnum = z.enum(['OWNER', 'ADMIN', 'EDITOR', 'VIEWER']);

r.get('/', ah(async (req, res) => {
  const users = await prisma.user.findMany({ where: { organizationId: req.user!.orgId }, orderBy: { createdAt: 'asc' } });
  res.json(users.map(publicUser));
}));

r.post('/', requireRole('ADMIN'), ah(async (req, res) => {
  const body = z.object({ name: z.string().min(1), email: z.string().email(), password: z.string().min(6), role: roleEnum.default('EDITOR') }).parse(req.body);
  if (body.role === 'OWNER' && req.user!.role !== 'OWNER') throw new HttpError(403, 'Only owners can create owners');
  const email = body.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, 'Email already registered');
  const u = await prisma.user.create({ data: { name: body.name, email, role: body.role, passwordHash: await bcrypt.hash(body.password, 10), organizationId: req.user!.orgId } });
  res.status(201).json(publicUser(u));
}));

r.put('/:id', requireRole('ADMIN'), ah(async (req, res) => {
  const body = z.object({ name: z.string().min(1).optional(), role: roleEnum.optional(), active: z.boolean().optional(), password: z.string().min(6).optional() }).parse(req.body);
  const target = await prisma.user.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId } });
  if (!target) throw notFound('User');
  if ((target.role === 'OWNER' || body.role === 'OWNER') && req.user!.role !== 'OWNER') throw new HttpError(403, 'Only owners can change owners');
  if (target.id === req.user!.id && (body.active === false || (body.role && body.role !== target.role))) throw new HttpError(400, 'You cannot change your own role or deactivate yourself');
  const data: Record<string, unknown> = { name: body.name, role: body.role, active: body.active };
  if (body.password) data.passwordHash = await bcrypt.hash(body.password, 10);
  const u = await prisma.user.update({ where: { id: target.id }, data });
  res.json(publicUser(u));
}));

r.delete('/:id', requireRole('ADMIN'), ah(async (req, res) => {
  const target = await prisma.user.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId } });
  if (!target) throw notFound('User');
  if (target.id === req.user!.id) throw new HttpError(400, 'You cannot delete yourself');
  if (target.role === 'OWNER' && req.user!.role !== 'OWNER') throw new HttpError(403, 'Only owners can delete owners');
  await prisma.user.delete({ where: { id: target.id } });
  res.status(204).end();
}));

export default r;
