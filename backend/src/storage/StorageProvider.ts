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
 * Storage abstraction. The local driver writes to a Docker-mounted volume;
 * an S3-compatible driver can implement the same interface later.
 */
export interface StorageProvider {
  /** Move a temp file (from multer) into storage under `key`. */
  putFile(tempPath: string, key: string, mimeType: string): Promise<StoredObject>;
  putBuffer(buf: Buffer, key: string, mimeType: string): Promise<StoredObject>;
  stat(key: string): Promise<{ size: number } | null>;
  createReadStream(key: string, range?: ByteRange): Readable;
  delete(key: string): Promise<void>;
  /** Public URL a browser can use, served by the API (local) or the bucket (S3). */
  publicUrl(key: string): string;
}
