import type { Condition } from '../api/types';
import { formatTime } from './utils';

export interface Cue { id: string; start: number; end: number; text: string; condition: Condition | null }

const ts = (s: string) => {
  const m = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/.exec(s.trim());
  if (!m) return NaN;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, '0')) / 1000;
};

/** Parse WebVTT (and SRT). A cue identifier that is a JSON object is a viewer condition (FrameTrail convention). */
export function parseVTT(text: string): Cue[] {
  const blocks = text.replace(/\r/g, '').split(/\n{2,}/);
  const cues: Cue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter((l) => l.length);
    const ti = lines.findIndex((l) => l.includes('-->'));
    if (ti < 0) continue;
    const [a, b] = lines[ti].split('-->');
    const start = ts(a), end = ts(b.split(' ').filter(Boolean)[0] ?? '');
    if (isNaN(start) || isNaN(end)) continue;
    let condition: Condition | null = null;
    const ident = ti > 0 ? lines[ti - 1].trim() : '';
    if (ident.startsWith('{')) { try { condition = JSON.parse(ident); } catch { condition = null; } }
    cues.push({ id: `c${cues.length}`, start, end, text: lines.slice(ti + 1).join('\n'), condition });
  }
  return cues;
}

const vttTs = (s: number) => {
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = Math.floor(s % 60), ms = Math.round((s % 1) * 1000);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
};

export function serializeVTT(cues: Cue[]): string {
  return 'WEBVTT\n\n' + [...cues].sort((a, b) => a.start - b.start).map((c) =>
    `${c.condition ? JSON.stringify(c.condition) + '\n' : ''}${vttTs(c.start)} --> ${vttTs(c.end)}\n${c.text}`).join('\n\n') + '\n';
}

export const cueLabel = (c: Cue) => `${formatTime(c.start)} – ${formatTime(c.end)}`;

/** Strip VTT voice/class tags for display. */
export const cueText = (t: string) => t.replace(/<[^>]+>/g, '');
