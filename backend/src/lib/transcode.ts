import { execFile, spawn } from 'child_process';
import fsp from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { Prisma } from '@prisma/client';
import { prisma } from './prisma';
import { config } from './config';
import { storage } from '../storage';

const run = promisify(execFile);

export interface ProbeResult { durationSec: number; width: number | null; height: number | null; hasAudio: boolean }

/** Reads duration and size from the file itself (never trust the browser's numbers). */
export async function probe(file: string): Promise<ProbeResult | null> {
  try {
    const { stdout } = await run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration:stream=codec_type,width,height', '-of', 'json', file]);
    const j = JSON.parse(stdout) as { format?: { duration?: string }; streams?: { codec_type: string; width?: number; height?: number }[] };
    const v = j.streams?.find((s) => s.codec_type === 'video');
    return {
      durationSec: Number(j.format?.duration ?? 0) || 0,
      width: v?.width ?? null, height: v?.height ?? null,
      hasAudio: !!j.streams?.some((s) => s.codec_type === 'audio'),
    };
  } catch {
    return null;
  }
}

export interface Rendition { label: string; height: number; key: string; sizeBytes: number }

// "1080p" means the short side is 1080 px, so portrait videos convert the same way as landscape.
const TARGETS = [
  { label: '1080p', short: 1080, maxrate: '5000k' },
  { label: '720p', short: 720, maxrate: '2800k' },
];

function ffmpeg(args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim().split('\n').pop() || `ffmpeg exited ${code}`))));
  });
}

/** Converts one video into the versions smaller than its source. */
async function convert(videoId: string) {
  const v = await prisma.video.findUnique({ where: { id: videoId } });
  if (!v) return;
  await prisma.video.update({ where: { id: v.id }, data: { processingStatus: 'processing', processingError: null } });
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ivp-conv-'));
  const made: Rendition[] = [];
  try {
    const src = path.join(dir, 'source');
    await storage.downloadTo(v.storageKey, src);
    const info = await probe(src);
    if (!info?.width || !info.height) throw new Error('No video stream found');
    const short = Math.min(info.width, info.height);
    const portrait = info.height > info.width;
    for (const t of TARGETS.filter((x) => short > x.short)) {
      const out = path.join(dir, `${t.label}.mp4`);
      await ffmpeg([
        '-hide_banner', '-y', '-i', src,
        '-vf', portrait ? `scale=${t.short}:-2` : `scale=-2:${t.short}`,
        '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-maxrate', t.maxrate, '-bufsize', `${parseInt(t.maxrate, 10) * 2}k`,
        '-pix_fmt', 'yuv420p', ...(info.hasAudio ? ['-c:a', 'aac', '-b:a', '128k'] : ['-an']),
        '-movflags', '+faststart', out,
      ]);
      const stored = await storage.putFile(out, `${v.organizationId}/videos/${v.id}-${t.label}.mp4`, 'video/mp4');
      made.push({ label: t.label, height: t.short, key: stored.key, sizeBytes: stored.size });
    }
    const current = await prisma.video.findUnique({ where: { id: v.id } });
    if (!current) { for (const r of made) await storage.delete(r.key); return; } // deleted meanwhile
    for (const old of (current.renditions as unknown as Rendition[]) ?? []) if (!made.some((m) => m.key === old.key)) await storage.delete(old.key);
    await prisma.video.update({
      where: { id: v.id },
      data: {
        processingStatus: 'ready', processingError: null,
        renditions: made as unknown as Prisma.InputJsonValue,
        renditionsBytes: BigInt(made.reduce((n, r) => n + r.sizeBytes, 0)),
        ...(info.durationSec ? { durationSec: info.durationSec } : {}),
        width: info.width, height: info.height,
      },
    });
    console.log(`converted video ${v.id}: ${made.map((m) => m.label).join(', ') || 'source already small'}`);
  } catch (e) {
    for (const r of made) await storage.delete(r.key);
    console.error(`conversion failed for video ${v.id}:`, (e as Error).message);
    await prisma.video.update({ where: { id: v.id }, data: { processingStatus: 'failed', processingError: (e as Error).message.slice(0, 500) } }).catch(() => undefined);
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

/**
 * One conversion at a time, in this process. Enough for one server; a busy platform would
 * move this to a separate worker (same code, a real job queue).
 */
let chain: Promise<void> = Promise.resolve();
export function enqueueConversion(videoId: string) {
  if (!config.transcode) return;
  chain = chain.then(() => convert(videoId)).catch(() => undefined);
}

/** On start-up, pick up videos that were waiting or interrupted by a restart. */
export async function resumeConversions() {
  if (!config.transcode) return;
  const pending = await prisma.video.findMany({ where: { processingStatus: { in: ['queued', 'processing'] } }, select: { id: true }, orderBy: { createdAt: 'asc' } });
  pending.forEach((p) => enqueueConversion(p.id));
  if (pending.length) console.log(`queued ${pending.length} video(s) for conversion`);
}

/** URL the players use: the 1080p version when it exists, else the original. */
export function playbackSources(v: { storageKey: string; renditions: unknown; height: number | null; width: number | null }) {
  const r = ((v.renditions as Rendition[]) ?? []).slice().sort((a, b) => b.height - a.height);
  const shortSide = v.width && v.height ? Math.min(v.width, v.height) : null;
  const original = { label: shortSide ? `${shortSide}p (original)` : 'Original', height: shortSide ?? 0, url: storage.publicUrl(v.storageKey) };
  const sources = r.map((x) => ({ label: x.label, height: x.height, url: storage.publicUrl(x.key) }));
  // Small originals (<= 1080p) are fine to play as they are, and are listed first.
  if (!sources.length || (shortSide ?? Infinity) <= 1080) sources.unshift(original);
  return { url: sources[0].url, sources, originalUrl: original.url };
}
