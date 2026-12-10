import fs from 'fs';
import fsp from 'fs/promises';
import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import { DeleteObjectCommand, GetObjectCommand, HeadObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { ByteRange, mediaUrl, StorageProvider, StoredObject } from './StorageProvider';

export interface S3Options {
  bucket: string; region: string; endpoint?: string; accessKeyId: string; secretAccessKey: string; forcePathStyle: boolean;
}

/**
 * S3-compatible storage. Uploads stream in parts (large videos never sit in memory).
 * With CDN_BASE_URL set, browsers fetch objects straight from the CDN / bucket;
 * otherwise the API streams them (with range support) through /api/media.
 */
export class S3StorageProvider implements StorageProvider {
  private s3: S3Client;
  constructor(private o: S3Options, private baseUrl: string, private cdnBaseUrl = '') {
    if (!o.bucket) throw new Error('STORAGE_DRIVER=s3 needs S3_BUCKET');
    this.s3 = new S3Client({
      region: o.region, endpoint: o.endpoint, forcePathStyle: o.forcePathStyle,
      credentials: o.accessKeyId ? { accessKeyId: o.accessKeyId, secretAccessKey: o.secretAccessKey } : undefined,
    });
  }

  async putFile(tempPath: string, key: string, mimeType: string): Promise<StoredObject> {
    const size = (await fsp.stat(tempPath)).size;
    await new Upload({
      client: this.s3, queueSize: 4, partSize: 16 * 1024 * 1024,
      params: { Bucket: this.o.bucket, Key: key, Body: fs.createReadStream(tempPath), ContentType: mimeType, CacheControl: 'public, max-age=31536000, immutable' },
    }).done();
    await fsp.unlink(tempPath).catch(() => undefined);
    return { key, size };
  }

  async putBuffer(buf: Buffer, key: string, mimeType: string): Promise<StoredObject> {
    await this.s3.send(new PutObjectCommand({ Bucket: this.o.bucket, Key: key, Body: buf, ContentType: mimeType, CacheControl: 'public, max-age=31536000, immutable' }));
    return { key, size: buf.length };
  }

  async stat(key: string) {
    try {
      const h = await this.s3.send(new HeadObjectCommand({ Bucket: this.o.bucket, Key: key }));
      return { size: Number(h.ContentLength ?? 0) };
    } catch {
      return null;
    }
  }

  async openRead(key: string, range?: ByteRange): Promise<Readable> {
    const r = await this.s3.send(new GetObjectCommand({ Bucket: this.o.bucket, Key: key, Range: range ? `bytes=${range.start}-${range.end}` : undefined }));
    return r.Body as Readable;
  }

  async downloadTo(key: string, dest: string) {
    await pipeline(await this.openRead(key), fs.createWriteStream(dest));
  }

  async delete(key: string) {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.o.bucket, Key: key })).catch(() => undefined);
  }

  publicUrl(key: string) {
    return this.cdnBaseUrl ? `${this.cdnBaseUrl}/${key}` : mediaUrl(this.baseUrl, key);
  }
}
