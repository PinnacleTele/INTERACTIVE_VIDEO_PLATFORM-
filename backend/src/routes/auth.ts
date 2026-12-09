import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, HttpError } from '../lib/errors';
import { requireAuth, signToken } from '../middleware/auth';
import { slugify, randomSlug } from '../lib/util';

const r = Router();

export const publicUser = (u: { id: string; email: string; name: string; role: string; color: string; organizationId: string; active: boolean; isSuperAdmin: boolean; createdAt: Date; lastLoginAt: Date | null }) => ({
  id: u.id, email: u.email, name: u.name, role: u.role, color: u.color, organizationId: u.organizationId,
  active: u.active, isSuperAdmin: u.isSuperAdmin, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt,
});

r.post('/register', ah(async (req, res) => {
  const body = z.object({
    name: z.string().min(1),
    email: z.string().email(),
    password: z.string().min(6),
    organizationName: z.string().min(1),
  }).parse(req.body);
  const email = body.email.toLowerCase();
  if (await prisma.user.findUnique({ where: { email } })) throw new HttpError(409, 'Email already registered');
  let slug = slugify(body.organizationName);
  if (await prisma.organization.findUnique({ where: { slug } })) slug = `${slug}-${randomSlug(5).toLowerCase()}`;
  const org = await prisma.organization.create({ data: { name: body.organizationName, slug } });
  const user = await prisma.user.create({
    data: { name: body.name, email, passwordHash: await bcrypt.hash(body.password, 10), role: 'OWNER', organizationId: org.id, lastLoginAt: new Date() },
  });
  res.status(201).json({ token: signToken(user), user: publicUser(user), organization: org });
}));

r.post('/login', ah(async (req, res) => {
  const body = z.object({ email: z.string().email(), password: z.string().min(1) }).parse(req.body);
  const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() }, include: { organization: true } });
  if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) throw new HttpError(401, 'Invalid email or password');
  if (!user.active) throw new HttpError(403, 'Account is deactivated');
  if (user.organization.suspended && !user.isSuperAdmin) throw new HttpError(403, 'This organization has been suspended');
  await prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
  res.json({ token: signToken(user), user: publicUser(user), organization: user.organization });
}));

r.get('/me', requireAuth, ah(async (req, res) => {
  const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, include: { organization: true } });
  res.json({ user: publicUser(user), organization: user.organization });
}));

r.put('/me', requireAuth, ah(async (req, res) => {
  const body = z.object({
    name: z.string().min(1).optional(),
    color: z.string().optional(),
    currentPassword: z.string().optional(),
    newPassword: z.string().min(6).optional(),
  }).parse(req.body);
  const data: Record<string, unknown> = {};
  if (body.name) data.name = body.name;
  if (body.color) data.color = body.color;
  if (body.newPassword) {
    const u = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (!body.currentPassword || !(await bcrypt.compare(body.currentPassword, u.passwordHash))) throw new HttpError(400, 'Current password is wrong');
    data.passwordHash = await bcrypt.hash(body.newPassword, 10);
  }
  const user = await prisma.user.update({ where: { id: req.user!.id }, data });
  res.json({ user: publicUser(user) });
}));

export default r;
