import { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { config } from './config';

export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: unknown) {
    super(message);
  }
}

export const notFound = (what = 'Resource') => new HttpError(404, `${what} not found`);

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<unknown> | unknown;
export const ah = (fn: Handler) => (req: Request, res: Response, next: NextFunction) =>
  Promise.resolve(fn(req, res, next)).catch(next);

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Validation failed', details: err.flatten() });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  const e = err as { code?: string; message?: string };
  if (e?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: `File too large: the limit is ${config.maxUploadMb >= 1024 ? `${+(config.maxUploadMb / 1024).toFixed(1)} GB` : `${config.maxUploadMb} MB`} per file.` });
  if (e?.code === 'P2002') return res.status(409).json({ error: 'Already exists' });
  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
}
