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
import { assertCanStore, checkUploadSize } from '../lib/limits';

/** Resource library: uploaded images / audio / pdf / extra videos and URL based embeds. */
const r = Router();

const serialize = (x: Prisma.ResourceGetPayload<object>) => ({
  ...x,
  url: x.storageKey ? storage.publicUrl(x.storageKey) : x.url,
  thumbnailUrl: x.thumbnailKey ? storage.publicUrl(x.thumbnailKey) : (x.attributes as Record<string, string>)?.thumbnail ?? null,
});

const typeFromMime = (m: string) =>
  m.startsWith('image/') ? 'image' : m.startsWith('audio/') ? 'audio' : m.startsWith('video/') ? 'video' : m === 'application/pdf' ? 'pdf' : null;

r.get('/', ah(async (req, res) => {
  const q = z.object({ search: z.string().optional(), type: z.string().optional() }).parse(req.query);
  const where: Prisma.ResourceWhereInput = { organizationId: req.user!.orgId };
  if (q.type) where.type = q.type;
  if (q.search) where.name = { contains: q.search, mode: 'insensitive' };
  const items = await prisma.resource.findMany({ where, orderBy: { createdAt: 'desc' } });
  res.json(items.map(serialize));
}));

r.post('/upload', requireRole('EDITOR'), checkUploadSize, upload.single('file'), ah(async (req, res) => {
  const file = req.file;
  if (!file) throw new HttpError(400, 'No file uploaded');
  file.mimetype = effectiveMime(file);
  const type = typeFromMime(file.mimetype);
  if (!type) { await fsp.unlink(file.path).catch(() => undefined); throw new HttpError(400, `Unsupported file type ${file.mimetype}`); }
  try { await assertCanStore(req.user!.orgId, file.size); } catch (e) { await fsp.unlink(file.path).catch(() => undefined); throw e; }
  const id = newId();
  const stored = await storage.putFile(file.path, `${req.user!.orgId}/resources/${id}${safeExt(file.originalname, '')}`, file.mimetype);
  const thumb = decodeDataUrl(req.body.thumbnail);
  const thumbnailKey = thumb ? (await storage.putBuffer(thumb.buf, `${req.user!.orgId}/thumbs/r-${id}${thumb.ext}`, thumb.mime)).key : null;
  const created = await prisma.resource.create({
    data: { id, organizationId: req.user!.orgId, type, name: (req.body.name as string) || file.originalname, storageKey: stored.key, thumbnailKey, mimeType: file.mimetype, sizeBytes: BigInt(stored.size) },
  });
  res.status(201).json(serialize(created));
}));

/** Record a file the browser uploaded straight to Blob storage (Vercel). */
r.post('/from-blob', requireRole('EDITOR'), ah(async (req, res) => {
  const body = z.object({ key: z.string().min(5), name: z.string().min(1).max(300), thumbnail: z.string().optional() }).parse(req.body);
  const orgId = req.user!.orgId;
  const m = /^([\w-]+)\/resources\/([\w-]{8,64})\.[a-z0-9]{1,6}$/.exec(body.key);
  if (!m || m[1] !== orgId) throw new HttpError(403, 'Not your upload');
  if (await prisma.resource.findFirst({ where: { storageKey: body.key } })) throw new HttpError(409, 'This upload is already in the library');
  const st = await storage.stat(body.key) as { size: number; contentType?: string } | null;
  if (!st) throw new HttpError(400, 'Upload not found in storage. Please upload the file again.');
  const mime = st.contentType ?? 'application/octet-stream';
  const type = typeFromMime(mime);
  try {
    if (!type) throw new HttpError(400, `Unsupported file type ${mime}`);
    await assertCanStore(orgId, st.size);
  } catch (e) { await storage.delete(body.key); throw e; }
  const id = newId();
  const thumb = decodeDataUrl(body.thumbnail);
  const thumbnailKey = thumb ? (await storage.putBuffer(thumb.buf, `${orgId}/thumbs/r-${id}${thumb.ext}`, thumb.mime)).key : null;
  const created = await prisma.resource.create({
    data: { id, organizationId: orgId, type: type!, name: body.name, storageKey: body.key, thumbnailKey, mimeType: mime, sizeBytes: BigInt(st.size) },
  });
  res.status(201).json(serialize(created));
}));

const urlBody = z.object({
  type: z.string().min(1), name: z.string().min(1), url: z.string().optional(),
  attributes: z.record(z.any()).default({}), tags: z.array(z.string()).default([]),
});

r.post('/', requireRole('EDITOR'), ah(async (req, res) => {
  const body = urlBody.parse(req.body);
  res.status(201).json(serialize(await prisma.resource.create({ data: { ...body, organizationId: req.user!.orgId } })));
}));

r.put('/:id', requireRole('EDITOR'), ah(async (req, res) => {
  const body = urlBody.partial().parse(req.body);
  const x = await prisma.resource.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId } });
  if (!x) throw notFound('Resource');
  const thumb = decodeDataUrl(req.body.thumbnail);
  const thumbnailKey = thumb ? (await storage.putBuffer(thumb.buf, `${x.organizationId}/thumbs/r-${x.id}-${Date.now()}${thumb.ext}`, thumb.mime)).key : x.thumbnailKey;
  res.json(serialize(await prisma.resource.update({ where: { id: x.id }, data: { ...body, thumbnailKey } })));
}));

r.delete('/:id', requireRole('EDITOR'), ah(async (req, res) => {
  const x = await prisma.resource.findFirst({ where: { id: req.params.id, organizationId: req.user!.orgId } });
  if (!x) throw notFound('Resource');
  await prisma.resource.delete({ where: { id: x.id } });
  if (x.storageKey) await storage.delete(x.storageKey);
  if (x.thumbnailKey) await storage.delete(x.thumbnailKey);
  res.status(204).end();
}));

export default r;
