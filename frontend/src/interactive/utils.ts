export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

export const uid = () =>
  (crypto as Crypto & { randomUUID?: () => string }).randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function formatTime(sec: number, withMs = false): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  const ms = Math.round((sec % 1) * 10);
  const base = `${h ? `${h}:` : ''}${h ? String(m).padStart(2, '0') : m}:${String(s).padStart(2, '0')}`;
  return withMs ? `${base}.${ms}` : base;
}

/** Parses "1:02:03.5", "2:03", "93.2". */
export function parseTime(str: string): number | null {
  const t = str.trim();
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return parseFloat(t);
  const parts = t.split(':').map(Number);
  if (parts.some((p) => isNaN(p))) return null;
  return parts.reduce((acc, p) => acc * 60 + p, 0);
}

/** "1 minute" / "30 minutes" from seconds. */
export const formatMinutes = (sec: number) => { const m = Math.round(sec / 60); return `${m} minute${m === 1 ? '' : 's'}`; };

export const formatBytes = (n: number) => {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
};

/** Extract duration, size and a JPEG thumbnail from a local video file in the browser. */
export function probeVideo(file: File): Promise<{ duration: number; width: number; height: number; thumbnail: string | null }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true; v.playsInline = true; v.src = url;
    let done = false;
    const finish = (thumb: string | null) => {
      if (done) return; done = true;
      resolve({ duration: isFinite(v.duration) ? v.duration : 0, width: v.videoWidth, height: v.videoHeight, thumbnail: thumb });
      URL.revokeObjectURL(url);
    };
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 4); };
    v.onseeked = () => {
      try {
        const c = document.createElement('canvas');
        const scale = Math.min(1, 480 / (v.videoWidth || 480));
        c.width = Math.round((v.videoWidth || 480) * scale); c.height = Math.round((v.videoHeight || 270) * scale);
        c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height);
        finish(c.toDataURL('image/jpeg', 0.8));
      } catch { finish(null); }
    };
    v.onerror = () => finish(null);
    setTimeout(() => finish(null), 15000);
  });
}

export function videoFrameAt(video: HTMLVideoElement): string | null {
  try {
    const c = document.createElement('canvas');
    const scale = Math.min(1, 480 / (video.videoWidth || 480));
    c.width = Math.round(video.videoWidth * scale); c.height = Math.round(video.videoHeight * scale);
    c.getContext('2d')!.drawImage(video, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.8);
  } catch { return null; }
}

export function downloadText(filename: string, text: string, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Only http(s), mailto, tel and relative/hash links. Blocks javascript: and data: URLs. */
export function safeLink(url: unknown): string | null {
  if (typeof url !== 'string' || !url.trim()) return null;
  const u = url.trim();
  if (u.startsWith('#') || u.startsWith('/')) return u;
  try {
    const p = new URL(u, location.href);
    return ['http:', 'https:', 'mailto:', 'tel:'].includes(p.protocol) ? p.href : null;
  } catch { return null; }
}

export const safeEmbed = (url: unknown): string => {
  if (typeof url !== 'string') return 'about:blank';
  try {
    const p = new URL(url.trim(), location.href);
    return p.protocol === 'https:' || p.protocol === 'http:' ? p.href : 'about:blank';
  } catch { return 'about:blank'; }
};
