import multer from 'multer';
import os from 'os';
import path from 'path';
import { config } from './config';
import { newId } from './util';

export const upload = multer({
  storage: multer.diskStorage({
    destination: os.tmpdir(),
    filename: (_req, file, cb) => cb(null, `${newId()}${path.extname(file.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: config.maxUploadMb * 1024 * 1024 },
});

export const safeExt = (name: string, fallback: string) => {
  const e = path.extname(name).toLowerCase().replace(/[^a-z0-9.]/g, '');
  return e.length > 1 && e.length < 8 ? e : fallback;
};

/** Decode a `data:image/...;base64,` URL from the browser (client-side generated thumbnails). */
export function decodeDataUrl(dataUrl?: string): { buf: Buffer; mime: string; ext: string } | null {
  if (!dataUrl) return null;
  const m = /^data:(image\/(png|jpeg|webp));base64,(.+)$/.exec(dataUrl);
  if (!m) return null;
  const buf = Buffer.from(m[3], 'base64');
  if (buf.length > 5 * 1024 * 1024) return null;
  return { buf, mime: m[1], ext: m[2] === 'jpeg' ? '.jpg' : `.${m[2]}` };
}

const EXT_MIME: Record<string, string> = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.ogv': 'video/ogg',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.pdf': 'application/pdf',
};

/** The client's MIME type, or one inferred from the extension when the client sent a generic one. */
export function effectiveMime(file: { mimetype: string; originalname: string }): string {
  if (file.mimetype && file.mimetype !== 'application/octet-stream') return file.mimetype;
  return EXT_MIME[path.extname(file.originalname).toLowerCase()] ?? file.mimetype;
}
