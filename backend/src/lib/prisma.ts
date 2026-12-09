import { PrismaClient } from '@prisma/client';

export const prisma = new PrismaClient();

// BigInt is not JSON serialisable by default (video sizes).
(BigInt.prototype as unknown as { toJSON: () => number }).toJSON = function (this: bigint) {
  return Number(this);
};
