import { Router } from 'express';
import path from 'path';
import { storage } from '../storage';
import { ah } from '../lib/errors';

/** Streams stored files with HTTP Range support so the browser can seek in videos. */
const r = Router();

const MIME: Record<string, string> = {
  '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm', '.mov': 'video/quicktime', '.ogv': 'video/ogg',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.m4a': 'audio/mp4', '.pdf': 'application/pdf', '.vtt': 'text/vtt',
};

r.get('/*', ah(async (req, res) => {
  const key = (req.params as Record<string, string>)[0];
  const st = await storage.stat(key);
  if (!st) return res.status(404).end();
  const ext = path.extname(key).toLowerCase();
  const type = MIME[ext] ?? 'application/octet-stream';
  res.setHeader('Content-Type', type);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (ext === '.svg') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'");
  const range = req.headers.range;
  if (range) {
    const m = /bytes=(\d*)-(\d*)/.exec(range);
    let start = m && m[1] ? parseInt(m[1], 10) : 0;
    let end = m && m[2] ? parseInt(m[2], 10) : st.size - 1;
    if (m && !m[1] && m[2]) { start = st.size - parseInt(m[2], 10); end = st.size - 1; }
    if (start >= st.size || end >= st.size || start > end) {
      res.setHeader('Content-Range', `bytes */${st.size}`);
      return res.status(416).end();
    }
    res.status(206);
    res.setHeader('Content-Range', `bytes ${start}-${end}/${st.size}`);
    res.setHeader('Content-Length', String(end - start + 1));
    (await storage.openRead(key, { start, end })).on('error', () => res.destroy()).pipe(res);
  } else {
    res.setHeader('Content-Length', String(st.size));
    (await storage.openRead(key)).on('error', () => res.destroy()).pipe(res);
  }
}));

export default r;
