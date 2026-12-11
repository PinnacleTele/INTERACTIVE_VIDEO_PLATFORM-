import { Router } from 'express';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { ah, HttpError } from '../lib/errors';
import { requireRole } from '../middleware/auth';
import { config } from '../lib/config';
import { orgLimits } from '../lib/limits';

/**
 * Direct-to-storage uploads (Vercel Blob). A serverless function cannot take a large request body,
 * so the browser asks here for a short-lived permit and uploads the file straight to Blob; it then
 * calls POST /videos/from-blob or /resources/from-blob to record it.
 * The permit is limited to the user's own organization folder, the allowed file types and the size limit.
 */
const r = Router();

const TYPES: Record<string, string[]> = {
  videos: ['video/mp4', 'video/webm', 'video/quicktime', 'video/ogg'],
  resources: ['image/*', 'audio/*', 'video/*', 'application/pdf'],
};

r.post('/token', requireRole('EDITOR'), ah(async (req, res) => {
  if (config.storageDriver !== 'blob') throw new HttpError(400, 'Direct uploads are only used with Blob storage');
  const orgId = req.user!.orgId;
  const result = await handleUpload({
    body: req.body as HandleUploadBody,
    request: req,
    token: config.blobToken,
    onBeforeGenerateToken: async (pathname) => {
      const m = /^([\w-]+)\/(videos|resources)\/[\w-]{8,64}\.[a-z0-9]{1,6}$/.exec(pathname);
      if (!m || m[1] !== orgId) throw new HttpError(403, 'Uploads must go into your own organization');
      const left = (await orgLimits(orgId)).remainingBytes ?? Infinity;
      if (left < 1024) throw new HttpError(413, 'Storage full. Delete some videos or ask your administrator for more space.');
      return {
        allowedContentTypes: TYPES[m[2]],
        maximumSizeInBytes: Math.min(config.maxUploadMb * 1024 * 1024, left),
        addRandomSuffix: false,
        allowOverwrite: false,
      };
    },
    onUploadCompleted: async () => undefined, // recorded by /from-blob instead
  });
  res.json(result);
}));

export default r;
