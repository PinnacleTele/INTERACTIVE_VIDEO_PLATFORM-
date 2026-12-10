import { NextFunction, Request, Response } from 'express';
import { prisma } from './prisma';
import { config } from './config';
import { HttpError } from './errors';

const MB = 1024 * 1024;
export const fmtMb = (bytes: number) => (bytes >= 1024 * MB ? `${(bytes / 1024 / MB).toFixed(1)} GB` : `${Math.round(bytes / MB)} MB`);

/** Bytes an organization stores: source videos, their converted versions and uploaded resources. */
export async function storageUsage(orgId: string) {
  const [v, r] = await Promise.all([
    prisma.video.aggregate({ where: { organizationId: orgId }, _sum: { sizeBytes: true, renditionsBytes: true } }),
    prisma.resource.aggregate({ where: { organizationId: orgId }, _sum: { sizeBytes: true } }),
  ]);
  const videos = Number(v._sum.sizeBytes ?? 0);
  const renditions = Number(v._sum.renditionsBytes ?? 0);
  const resources = Number(r._sum.sizeBytes ?? 0);
  return { videos, renditions, resources, used: videos + renditions + resources };
}

/** Usage for every organization at once (super-admin console). */
export async function storageUsageByOrg() {
  const [v, r] = await Promise.all([
    prisma.video.groupBy({ by: ['organizationId'], _sum: { sizeBytes: true, renditionsBytes: true } }),
    prisma.resource.groupBy({ by: ['organizationId'], _sum: { sizeBytes: true } }),
  ]);
  const m = new Map<string, number>();
  for (const x of v) m.set(x.organizationId, (m.get(x.organizationId) ?? 0) + Number(x._sum.sizeBytes ?? 0) + Number(x._sum.renditionsBytes ?? 0));
  for (const x of r) m.set(x.organizationId, (m.get(x.organizationId) ?? 0) + Number(x._sum.sizeBytes ?? 0));
  return m;
}

export async function orgLimits(orgId: string) {
  const org = await prisma.organization.findUniqueOrThrow({ where: { id: orgId }, select: { storageQuotaMb: true } });
  const usage = await storageUsage(orgId);
  const quotaBytes = org.storageQuotaMb == null ? null : org.storageQuotaMb * MB;
  return {
    usage,
    quotaBytes,
    remainingBytes: quotaBytes == null ? null : Math.max(0, quotaBytes - usage.used),
    maxUploadBytes: config.maxUploadMb * MB,
    maxVideoSec: config.maxVideoMinutes > 0 ? config.maxVideoMinutes * 60 : null,
  };
}

/** Refuses a new file of `bytes` when it would take the organization over its storage limit. */
export async function assertCanStore(orgId: string, bytes: number) {
  const l = await orgLimits(orgId);
  if (l.remainingBytes != null && bytes > l.remainingBytes) {
    const what = l.remainingBytes < MB
      ? `Storage full: ${fmtMb(l.usage.used)} of your ${fmtMb(l.quotaBytes!)} is used.`
      : `Not enough storage: this file needs ${fmtMb(bytes)} but only ${fmtMb(l.remainingBytes)} of your ${fmtMb(l.quotaBytes!)} is left.`;
    throw new HttpError(413, `${what} Delete unused videos or ask the platform admin for more space.`);
  }
}

/**
 * Rejects an upload from its Content-Length before the body is received, so nobody waits
 * through a long upload only to be refused. The real size is checked again afterwards.
 */
export function checkUploadSize(req: Request, _res: Response, next: NextFunction) {
  const len = Number(req.headers['content-length'] ?? 0);
  // (the multipart body carries a few KB of form fields besides the file)
  if (len > config.maxUploadMb * MB + 256 * 1024) {
    return next(new HttpError(413, `File too large: the limit is ${fmtMb(config.maxUploadMb * MB)} per file.`));
  }
  if (!len || !req.user) return next();
  assertCanStore(req.user.orgId, len).then(() => next(), next);
}
