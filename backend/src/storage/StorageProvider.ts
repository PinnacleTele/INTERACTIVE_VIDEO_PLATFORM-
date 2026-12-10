import { Readable } from 'stream';

export interface StoredObject {
  key: string;
  size: number;
}

export interface ByteRange {
  start: number;
  end: number;
}

/**
 * Storage abstraction: the local driver writes to a Docker-mounted volume, the S3
 * driver to any S3-compatible bucket (AWS S3, MinIO, Cloudflare R2, Wasabi ...).
 */
export interface StorageProvider {
  /** Move a temp file (from multer or the converter) into storage under `key`. */
  putFile(tempPath: string, key: string, mimeType: string): Promise<StoredObject>;
  putBuffer(buf: Buffer, key: string, mimeType: string): Promise<StoredObject>;
  stat(key: string): Promise<{ size: number } | null>;
  /** Stream an object, optionally a byte range of it (for video seeking). */
  openRead(key: string, range?: ByteRange): Promise<Readable>;
  /** Copy an object to a local file (the converter needs a real file to read). */
  downloadTo(key: string, path: string): Promise<void>;
  delete(key: string): Promise<void>;
  /** Public URL a browser can use: the CDN when configured, otherwise the API's /api/media route. */
  publicUrl(key: string): string;
}

export const mediaUrl = (baseUrl: string, key: string) => `${baseUrl}/api/media/${key.split('/').map(encodeURIComponent).join('/')}`;
