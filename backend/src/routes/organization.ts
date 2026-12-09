import { Router } from 'express';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah } from '../lib/errors';
import { requireRole } from '../middleware/auth';

const r = Router();

r.get('/', ah(async (req, res) => {
  res.json(await prisma.organization.findUniqueOrThrow({ where: { id: req.user!.orgId } }));
}));

r.put('/', requireRole('OWNER'), ah(async (req, res) => {
  const body = z.object({ name: z.string().min(1).optional(), settings: z.record(z.any()).optional() }).parse(req.body);
  res.json(await prisma.organization.update({ where: { id: req.user!.orgId }, data: body }));
}));

export default r;
