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
import { config } from '../lib/config';
import { enqueueConversion, playbackSources, probe, Rendition } from '../lib/transcode';

const r = Router();
const VIDEO_MIME = ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'];

const youtubeWatchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;

export const serializeVideo = (v: Prisma.VideoGetPayload<{ include: { uploadedBy: true; _count: { select: { projects: true } } } }> | Prisma.VideoGetPayload<object>) => ({
  ...v,
  ...(v.sourceType === 'youtube' && v.externalId
    ? { url: youtubeWatchUrl(v.externalId), sources: [], originalUrl: youtubeWatchUrl(v.externalId) }
    : playbackSources(v)),
  thumbnailUrl: v.thumbnailKey ? storage.publicUrl(v.thumbnailKey) : v.externalThumbnailUrl ?? null,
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

r.post('/', requireRole('EDITOR'), checkUploadSize, upload.single('file'), ah(async (req, res) => {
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
  // Check the real file: its size against the storage limit, its length against the maximum.
  const info = await probe(file.path);
  try {
    if (!info) throw new HttpError(400, 'This file could not be read as a video.');
    if (config.maxVideoMinutes > 0 && info.durationSec > config.maxVideoMinutes * 60 + 1) {
      const len = `${Math.floor(info.durationSec / 60)}:${String(Math.round(info.durationSec % 60)).padStart(2, '0')}`;
      throw new HttpError(400, `Video too long (${len}). The limit is ${config.maxVideoMinutes} minute${config.maxVideoMinutes === 1 ? '' : 's'}.`);
    }
    await assertCanStore(orgId, file.size);
  } catch (e) {
    await fsp.unlink(file.path).catch(() => undefined);
    throw e;
  }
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
      mimeType: file.mimetype, sizeBytes: BigInt(stored.size), durationSec: info?.durationSec || body.durationSec || 0,
      width: info?.width ?? body.width, height: info?.height ?? body.height,
      processingStatus: config.transcode ? 'queued' : 'none',
      tags: body.tags ? body.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
    },
  });
  enqueueConversion(v.id);
  res.status(201).json(serializeVideo(v));
}));

/**
 * Record a video the browser uploaded straight to Blob storage (Vercel). The file's real size and
 * type come from storage; its length comes from the browser (no ffprobe on Vercel), checked against the limit.
 */
r.post('/from-blob', requireRole('EDITOR'), ah(async (req, res) => {
  const body = z.object({
    key: z.string().min(5), name: z.string().min(1).max(300),
    title: z.string().optional(), description: z.string().optional(), tags: z.string().optional(), thumbnail: z.string().optional(),
    durationSec: z.coerce.number().min(0), width: z.coerce.number().int().optional(), height: z.coerce.number().int().optional(),
  }).parse(req.body);
  const orgId = req.user!.orgId;
  const m = /^([\w-]+)\/videos\/([\w-]{8,64})\.[a-z0-9]{1,6}$/.exec(body.key);
  if (!m || m[1] !== orgId) throw new HttpError(403, 'Not your upload');
  if (await prisma.video.findFirst({ where: { storageKey: body.key } })) throw new HttpError(409, 'This upload is already in the library');
  const st = await storage.stat(body.key) as { size: number; contentType?: string } | null;
  if (!st) throw new HttpError(400, 'Upload not found in storage. Please upload the file again.');
  const mime = st.contentType && VIDEO_MIME.includes(st.contentType) ? st.contentType : null;
  try {
    if (!mime) throw new HttpError(400, `Unsupported video type ${st.contentType ?? ''}. Upload MP4 or WebM.`);
    if (config.maxVideoMinutes > 0 && body.durationSec > config.maxVideoMinutes * 60 + 1) {
      const len = `${Math.floor(body.durationSec / 60)}:${String(Math.round(body.durationSec % 60)).padStart(2, '0')}`;
      throw new HttpError(400, `Video too long (${len}). The limit is ${config.maxVideoMinutes} minute${config.maxVideoMinutes === 1 ? '' : 's'}.`);
    }
    await assertCanStore(orgId, st.size);
  } catch (e) {
    await storage.delete(body.key);
    throw e;
  }
  const id = newId();
  let thumbnailKey: string | null = null;
  const thumb = decodeDataUrl(body.thumbnail);
  if (thumb) thumbnailKey = (await storage.putBuffer(thumb.buf, `${orgId}/thumbs/${id}${thumb.ext}`, thumb.mime)).key;
  const v = await prisma.video.create({
    data: {
      id, organizationId: orgId, uploadedById: req.user!.id,
      title: body.title?.trim() || body.name.replace(/\.[^.]+$/, ''), description: body.description ?? '', originalName: body.name,
      storageKey: body.key, thumbnailKey, mimeType: mime!, sizeBytes: BigInt(st.size), durationSec: body.durationSec,
      width: body.width, height: body.height, processingStatus: 'none',
      tags: body.tags ? body.tags.split(',').map((t) => t.trim()).filter(Boolean) : [],
    },
  });
  res.status(201).json(serializeVideo(v));
}));

/** The id from any YouTube link: watch?v=, youtu.be/, shorts/, embed/, live/. */
export function youtubeId(raw: string): { id: string; vertical: boolean } | null {
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`); } catch { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  const seg = u.pathname.split('/').filter(Boolean);
  let id: string | null = null;
  if (host === 'youtu.be') id = seg[0] ?? null;
  else if (['youtube.com', 'youtube-nocookie.com'].includes(host)) id = u.searchParams.get('v') ?? (['embed', 'shorts', 'live', 'v'].includes(seg[0]) ? seg[1] : null);
  return id && /^[\w-]{11}$/.test(id) ? { id, vertical: seg[0] === 'shorts' } : null;
}

/** Add a YouTube video by link. It plays in YouTube's own player; nothing is downloaded or stored. */
r.post('/youtube', requireRole('EDITOR'), ah(async (req, res) => {
  const body = z.object({ url: z.string().min(5), title: z.string().optional(), tags: z.array(z.string()).optional() }).parse(req.body);
  const yt = youtubeId(body.url);
  if (!yt) throw new HttpError(400, 'That is not a YouTube video link. Paste a link like https://youtu.be/… or https://www.youtube.com/watch?v=…');
  // oEmbed only answers for public videos whose owner allows embedding.
  const oe = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(youtubeWatchUrl(yt.id))}`).catch(() => null);
  if (!oe || !oe.ok) throw new HttpError(400, 'This YouTube video cannot be used: it is private, removed, or its owner does not allow it to be embedded on other sites.');
  const info = await oe.json() as { title?: string; author_name?: string };
  // Length is not in oEmbed; read it from the public watch page (the editor can also set it).
  let durationSec = 0;
  try {
    const page = await (await fetch(youtubeWatchUrl(yt.id), { headers: { 'Accept-Language': 'en' } })).text();
    durationSec = Number(page.match(/"lengthSeconds":"(\d+)"/)?.[1] ?? 0);
  } catch { /* keep 0 */ }
  const v = await prisma.video.create({
    data: {
      id: newId(), organizationId: req.user!.orgId, uploadedById: req.user!.id,
      title: body.title?.trim() || info.title || 'YouTube video', description: info.author_name ? `From YouTube: ${info.author_name}` : '',
      originalName: youtubeWatchUrl(yt.id), storageKey: `youtube/${yt.id}`, mimeType: 'video/youtube', sizeBytes: BigInt(0),
      durationSec, width: yt.vertical ? 1080 : 1920, height: yt.vertical ? 1920 : 1080, tags: body.tags ?? ['youtube'],
      sourceType: 'youtube', externalId: yt.id, externalThumbnailUrl: `https://i.ytimg.com/vi/${yt.id}/hqdefault.jpg`, processingStatus: 'none',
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
  if (v.sourceType !== 'youtube') await storage.delete(v.storageKey);
  for (const x of (v.renditions as unknown as Rendition[]) ?? []) await storage.delete(x.key);
  if (v.thumbnailKey) await storage.delete(v.thumbnailKey);
  res.status(204).end();
}));

export default r;
