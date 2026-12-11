import fs from 'fs';
import fsp from 'fs/promises';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { del, head, put } from '@vercel/blob';
import { ByteRange, StorageProvider, StoredObject } from './StorageProvider';

/**
 * Vercel Blob storage (used when the API runs on Vercel). Files are public blobs stored under
 * their key, so a key maps to a fixed URL: https://<store>.public.blob.vercel-storage.com/<key>.
 * Large videos never pass through the API: the browser uploads them straight to Blob
 * (see routes/uploads.ts) and the API only records them.
 */
export class BlobStorageProvider implements StorageProvider {
  private readonly base: string;

  constructor(private readonly token: string, baseUrl: string) {
    if (!token) throw new Error('STORAGE_DRIVER=blob needs BLOB_READ_WRITE_TOKEN');
    // Token format: vercel_blob_rw_<storeId>_<secret>; the store's public host is derived from the id.
    const storeId = /^vercel_blob_rw_([a-z0-9]+)_/i.exec(token)?.[1];
    this.base = (baseUrl || (storeId ? `https://${storeId.toLowerCase()}.public.blob.vercel-storage.com` : '')).replace(/\/$/, '');
    if (!this.base) throw new Error('Could not work out the Blob store URL; set CDN_BASE_URL to it');
  }

  private opts(mimeType: string) {
    return { access: 'public' as const, token: this.token, contentType: mimeType, addRandomSuffix: false, allowOverwrite: true, cacheControlMaxAge: 60 * 60 * 24 * 30 };
  }

  async putFile(tempPath: string, key: string, mimeType: string): Promise<StoredObject> {
    const size = (await fsp.stat(tempPath)).size;
    await put(key, fs.createReadStream(tempPath), { ...this.opts(mimeType), multipart: size > 50 * 1024 * 1024 });
    await fsp.unlink(tempPath).catch(() => undefined);
    return { key, size };
  }

  async putBuffer(buf: Buffer, key: string, mimeType: string): Promise<StoredObject> {
    await put(key, buf, this.opts(mimeType));
    return { key, size: buf.length };
  }

  async stat(key: string): Promise<{ size: number; contentType?: string } | null> {
    try {
      const h = await head(this.publicUrl(key), { token: this.token });
      return { size: h.size, contentType: h.contentType };
    } catch {
      return null;
    }
  }

  async openRead(key: string, range?: ByteRange): Promise<Readable> {
    const res = await fetch(this.publicUrl(key), { headers: range ? { Range: `bytes=${range.start}-${range.end}` } : {} });
    if (!res.ok || !res.body) throw new Error(`Blob read failed (${res.status})`);
    return Readable.fromWeb(res.body as import('stream/web').ReadableStream);
  }

  async downloadTo(key: string, path: string): Promise<void> {
    await pipeline(await this.openRead(key), fs.createWriteStream(path));
  }

  async delete(key: string): Promise<void> {
    await del(this.publicUrl(key), { token: this.token }).catch(() => undefined);
  }

  publicUrl(key: string): string {
    return `${this.base}/${key.split('/').map(encodeURIComponent).join('/')}`;
  }
}
