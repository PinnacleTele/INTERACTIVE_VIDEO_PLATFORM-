import { Router } from 'express';
import { Prisma } from '@prisma/client';
import fsp from 'fs/promises';
import { z } from 'zod';
import { prisma } from '../lib/prisma';
import { ah, HttpError, notFound } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { decodeDataUrl, effectiveMime, safeExt, upload } from '../lib/upload';
import { storage } from '../storage';
import { newId } from '../lib/util';

const r = Router();
const VIDEO_MIME = ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'];

export const serializeVideo = (v: Prisma.VideoGetPayload<{ include: { uploadedBy: true; _count: { select: { projects: true } } } }> | Prisma.VideoGetPayload<object>) => ({
  ...v,
  url: storage.publicUrl(v.storageKey),
  thumbnailUrl: v.thumbnailKey ? storage.publicUrl(v.thumbnailKey) : null,
  uploadedBy: 'uploadedBy' in v && v.uploadedBy ? { id: v.uploadedBy.id, name: v.uploadedBy.name } : undefined,
});

r.get('/', ah(async (req, res) => {
  const q = z.object({
    search: z.string().optional(),
    tag: z.string().optional(),
    sort: z.enum(['createdAt', 'title', 'sizeBytes', 'durationSec']).default('createdAt'),
    order: z.enum(['asc', 'desc']).default('desc'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(200).default(24),
  }).parse(req.query);
  const where: Prisma.VideoWhereInput = { organizationId: req.user!.orgId };
  if (q.search) where.OR = [{ title: { contains: q.search, mode: 'insensitive' } }, { description: { contains: q.search, mode: 'insensitive' } }, { originalName: { contains: q.search, mode: 'insensitive' } }];
  if (q.tag) where.tags = { has: q.tag };
  const [items, total] = await Promise.all([
    prisma.video.findMany({ where, orderBy: { [q.sort]: q.order }, skip: (q.page - 1) * q.pageSize, take: q.pageSize, include: { uploadedBy: true, _count: { select: { projects: true } } } }),
    prisma.video.count({ where }),
  ]);
  res.json({ items: items.map(serializeVideo), total, page: q.page, pageSize: q.pageSize });
}));

r.get('/:id', ah(async (req, res) => {
  const v = await prisma.video.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId }, include: { uploadedBy: true, _count: { select: { projects: true } } } });
  if (!v) throw notFound('Video');
  res.json(serializeVideo(v));
}));

r.post('/', requireRole('EDITOR'), upload.single('file'), ah(async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, 'No file uploaded (field "file")');
  file.mimetype = effectiveMime(file);
  if (!VIDEO_MIME.includes(file.mimetype)) {
    await fsp.unlink(file.path).catch(() => undefined);
    throw new HttpError(400, `Unsupported video type ${file.mimetype}. Upload MP4 or WebM.`);
  }
  const body = z.object({
    title: z.string().optional(),
    description: z.string().optional(),
    durationSec: z.coerce.number().min(0).optional(),
    width: z.coerce.number().int().optional(),
    height: z.coerce.number().int().optional(),
    tags: z.string().optional(),
    thumbnail: z.string().optional(),
  }).parse(req.body);
  const orgId = req.user!.orgId;
  const id = newId();
  const stored = await storage.putFile(file.path, `${orgId}/videos/${id}${safeExt(file.originalname, '.mp4')}`, file.mimetype);
  let thumbnailKey: string | null = null;
  const thumb = decodeDataUrl(body.thumbnail);
  if (thumb) thumbnailKey = (await storage.putBuffer(thumb.buf, `${orgId}/thumbs/${id}${thumb.ext}`, thumb.mime)).key;
  const v = await prisma.video.create({
    data: {
      id, organizationId: orgId, uploadedById: req.user!.id,
      title: body.title?.trim() || file.originalname.replace(/\.[^.]+$/, ''),
      description: body.description ?? '', originalName: file.originalname, storageKey: stored.key, thumbnailKey,
      mimeType: file.mimetype, sizeBytes: BigInt(stored.size), durationSec: body.durationSec ?? 0,
      width: body.width, height: body.height,
      tags: body.tags ? body.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
    },
  });
  res.status(201).json(serializeVideo(v));
}));

r.put('/:id', requireRole('EDITOR'), ah(async (req, res) => {
  const body = z.object({
    title: z.string().min(1).optional(), description: z.string().optional(), tags: z.array(z.string()).optional(),
    durationSec: z.number().min(0).optional(), width: z.number().int().optional(), height: z.number().int().optional(),
    thumbnail: z.string().optional(),
  }).parse(req.body);
  const v = await prisma.video.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId } });
  if (!v) throw notFound('Video');
  const { thumbnail, ...data } = body;
  const thumb = decodeDataUrl(thumbnail);
  let thumbnailKey = v.thumbnailKey;
  if (thumb) {
    if (thumbnailKey) await storage.delete(thumbnailKey);
    thumbnailKey = (await storage.putBuffer(thumb.buf, `${v.organizationId}/thumbs/${v.id}-${Date.now()}${thumb.ext}`, thumb.mime)).key;
  }
  const updated = await prisma.video.update({ where: { id: v.id }, data: { ...data, thumbnailKey } });
  res.json(serializeVideo(updated));
}));

r.delete('/:id', requireRole('EDITOR'), ah(async (req, res) => {
  const v = await prisma.video.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId } });
  if (!v) throw notFound('Video');
  await prisma.video.delete({ where: { id: v.id } });
  await storage.delete(v.storageKey);
  if (v.thumbnailKey) await storage.delete(v.thumbnailKey);
  res.status(204).end();
}));

export default r;
