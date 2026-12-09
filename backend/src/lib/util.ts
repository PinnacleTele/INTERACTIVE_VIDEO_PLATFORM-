import crypto from 'crypto';

export const randomSlug = (len = 10) =>
  crypto.randomBytes(len).toString('base64url').replace(/[^a-zA-Z0-9]/g, '').slice(0, len) ||
  crypto.randomUUID().slice(0, len);

export const slugify = (s: string) =>
  s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'org';

export const newId = () => crypto.randomUUID();
