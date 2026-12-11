import { PrismaClient } from '@prisma/client';

// Neon's pooled connection (PgBouncer) needs prepared statements off; serverless functions keep one connection each.
function datasourceUrl(): string | undefined {
  const url = process.env.DATABASE_URL;
  if (!url || !process.env.VERCEL || !url.includes('-pooler.') || url.includes('pgbouncer=')) return undefined;
  return `${url}${url.includes('?') ? '&' : '?'}pgbouncer=true&connection_limit=1`;
}

export const prisma = new PrismaClient({ datasourceUrl: datasourceUrl() });

// BigInt is not JSON serialisable by default (video sizes).
(BigInt.prototype as unknown as { toJSON: () => number }).toJSON = function (this: bigint) {
  return Number(this);
};
