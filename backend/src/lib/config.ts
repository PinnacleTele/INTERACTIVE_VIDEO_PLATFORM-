import 'dotenv/config';

function req(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing env var ${name}`);
  return v;
}

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: req('JWT_SECRET', 'dev-secret-change-me'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? '7d',
  corsOrigin: process.env.CORS_ORIGIN ?? '*',
  storageDriver: (process.env.STORAGE_DRIVER ?? 'local') as 'local' | 's3',
  storageDir: process.env.STORAGE_DIR ?? '/data/uploads',
  publicBaseUrl: process.env.PUBLIC_BASE_URL ?? '',
  maxUploadMb: Number(process.env.MAX_UPLOAD_MB ?? 2048),
  seedAdminEmail: process.env.SEED_ADMIN_EMAIL ?? 'admin@demo.com',
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD ?? 'admin123',
  seedOrgName: process.env.SEED_ORG_NAME ?? 'Demo Organization',
};
