import { upload as blobUpload } from '@vercel/blob/client';
import { api, TOKEN_KEY } from './client';

/**
 * Uploads a file for the library. On a normal server the file goes to the API in one request;
 * when the API runs on Vercel (Blob storage) the file goes straight from the browser to Blob,
 * then the API records it. Either way the caller gets the created video / resource back.
 */
let direct: Promise<boolean> | null = null;
const directUpload = () => (direct ??= api.get<{ directUpload: boolean }>('/config').then((r) => !!r.data.directUpload).catch(() => false));

// Asked each time: a different user may have signed in since the last upload.
const myOrg = () => api.get('/auth/me').then((r) => (r.data.user ?? r.data).organizationId as string);

const ext = (name: string) => (/\.([a-z0-9]{1,6})$/i.exec(name)?.[1] ?? 'bin').toLowerCase();

export async function uploadToLibrary<T>(
  kind: 'videos' | 'resources',
  file: File,
  fields: Record<string, string | undefined>,
  onProgress: (pct: number) => void,
): Promise<T> {
  if (!(await directUpload())) {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) if (v != null) fd.append(k, v);
    fd.append('file', file);
    const { data } = await api.post(kind === 'videos' ? '/videos' : '/resources/upload', fd, {
      onUploadProgress: (e) => onProgress(e.total ? (e.loaded / e.total) * 100 : 0),
    });
    return data;
  }
  const key = `${await myOrg()}/${kind}/${crypto.randomUUID()}.${ext(file.name)}`;
  const base = (import.meta.env.VITE_API_URL ?? '/api') as string;
  await blobUpload(key, file, {
    access: 'public',
    contentType: file.type || undefined,
    handleUploadUrl: `${base}/uploads/token`,
    headers: { Authorization: `Bearer ${localStorage.getItem(TOKEN_KEY) ?? ''}` },
    multipart: file.size > 50 * 1024 * 1024,
    onUploadProgress: (p) => onProgress(Math.min(99, p.percentage)),
  });
  const { data } = await api.post(`/${kind}/from-blob`, { ...fields, key, name: fields.name ?? file.name });
  onProgress(100);
  return data;
}
