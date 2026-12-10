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
  /** longest video accepted, in minutes (0 = no limit) */
  maxVideoMinutes: Number(process.env.MAX_VIDEO_MINUTES ?? 30),
  /** convert uploads into 1080p / 720p versions for smooth playback */
  transcode: (process.env.TRANSCODE ?? 'true') !== 'false',
  s3: {
    bucket: process.env.S3_BUCKET ?? '',
    region: process.env.S3_REGION ?? 'us-east-1',
    endpoint: process.env.S3_ENDPOINT || undefined,
    accessKeyId: process.env.S3_ACCESS_KEY_ID ?? '',
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY ?? '',
    forcePathStyle: (process.env.S3_FORCE_PATH_STYLE ?? 'false') === 'true',
  },
  /** public URL prefix that serves stored objects directly (CDN or bucket); empty = stream through /api/media */
  cdnBaseUrl: (process.env.CDN_BASE_URL ?? '').replace(/\/$/, ''),
  seedAdminEmail: process.env.SEED_ADMIN_EMAIL ?? 'admin@demo.com',
  seedAdminPassword: process.env.SEED_ADMIN_PASSWORD ?? 'admin123',
  seedOrgName: process.env.SEED_ORG_NAME ?? 'Demo Organization',
};
