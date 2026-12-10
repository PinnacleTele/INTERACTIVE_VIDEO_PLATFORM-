import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import { ByteRange, mediaUrl, StorageProvider, StoredObject } from './StorageProvider';

export class LocalStorageProvider implements StorageProvider {
  constructor(private root: string, private baseUrl: string, private cdnBaseUrl = '') {
    fs.mkdirSync(root, { recursive: true });
  }

  private resolve(key: string) {
    const p = path.resolve(this.root, key);
    if (!p.startsWith(path.resolve(this.root) + path.sep)) throw new Error('Invalid storage key');
    return p;
  }

  async putFile(tempPath: string, key: string): Promise<StoredObject> {
    const dest = this.resolve(key);
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    try {
      await fsp.rename(tempPath, dest);
    } catch {
      await fsp.copyFile(tempPath, dest);
      await fsp.unlink(tempPath).catch(() => undefined);
    }
    const st = await fsp.stat(dest);
    return { key, size: st.size };
  }

  async putBuffer(buf: Buffer, key: string): Promise<StoredObject> {
    const dest = this.resolve(key);
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.writeFile(dest, buf);
    return { key, size: buf.length };
  }

  async stat(key: string) {
    try {
      const st = await fsp.stat(this.resolve(key));
      return { size: st.size };
    } catch {
      return null;
    }
  }

  async openRead(key: string, range?: ByteRange) {
    return fs.createReadStream(this.resolve(key), range ? { start: range.start, end: range.end } : undefined);
  }

  async downloadTo(key: string, dest: string) {
    await fsp.copyFile(this.resolve(key), dest);
  }

  async delete(key: string) {
    await fsp.unlink(this.resolve(key)).catch(() => undefined);
  }

  publicUrl(key: string) {
    return this.cdnBaseUrl ? `${this.cdnBaseUrl}/${key}` : mediaUrl(this.baseUrl, key);
  }
}
