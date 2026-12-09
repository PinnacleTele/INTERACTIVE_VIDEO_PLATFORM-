import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { config } from '../lib/config';
import { HttpError } from '../lib/errors';
import { prisma } from '../lib/prisma';

export interface AuthUser {
  id: string;
  orgId: string;
  role: Role;
  email: string;
  name: string;
  isSuperAdmin: boolean;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const signToken = (u: { id: string; organizationId: string; role: Role }) =>
  jwt.sign({ sub: u.id, org: u.organizationId, role: u.role }, config.jwtSecret, {
    expiresIn: config.jwtExpiresIn,
  } as jwt.SignOptions);

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const header = req.headers.authorization ?? '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : (req.query.token as string | undefined);
    if (!token) throw new HttpError(401, 'Authentication required');
    const payload = jwt.verify(token, config.jwtSecret) as { sub: string };
    const user = await prisma.user.findUnique({ where: { id: payload.sub }, include: { organization: { select: { suspended: true } } } });
    if (!user || !user.active) throw new HttpError(401, 'Invalid session');
    if (user.organization.suspended && !user.isSuperAdmin) throw new HttpError(403, 'This organization has been suspended');
    req.user = { id: user.id, orgId: user.organizationId, role: user.role, email: user.email, name: user.name, isSuperAdmin: user.isSuperAdmin };
    next();
  } catch (e) {
    next(e instanceof HttpError ? e : new HttpError(401, 'Invalid or expired token'));
  }
}

const rank: Record<Role, number> = { VIEWER: 0, EDITOR: 1, ADMIN: 2, OWNER: 3 };

/** Allow the request when the user's role is at least `min`. */
export const requireRole = (min: Role) => (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user || rank[req.user.role] < rank[min]) return next(new HttpError(403, 'Insufficient permissions'));
  next();
};

/** Allow the request only for platform super-admins (operators above all tenants). */
export const requireSuperAdmin = (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user?.isSuperAdmin) return next(new HttpError(403, 'Platform administrator access required'));
  next();
};

/**
 * Block platform super-admins from mutating content. Super-admins are operators,
 * not content editors: they manage orgs and users but cannot create or edit
 * videos/projects. Read (GET/HEAD) stays allowed so they can still inspect.
 */
export const denySuperAdminWrite = (req: Request, _res: Response, next: NextFunction) => {
  if (req.user?.isSuperAdmin && req.method !== 'GET' && req.method !== 'HEAD') {
    return next(new HttpError(403, 'Platform super-admins cannot create or edit content. Use a tenant account.'));
  }
  next();
};

export const hasRole = (u: AuthUser, min: Role) => rank[u.role] >= rank[min];
