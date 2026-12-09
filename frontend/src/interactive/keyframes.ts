import type { Keyframe, Overlay } from '../api/types';
import { ease } from './easing';

export interface Box { x: number; y: number; width: number; height: number; rotation: number }

/** Box motion: the overlay's box at a time, interpolated between keyframes. */
export function boxAt(o: Overlay, t: number): Box {
  const base: Box = { x: o.x, y: o.y, width: o.width, height: o.height, rotation: o.rotation ?? 0 };
  const kfs = o.keyframes;
  if (!kfs || !kfs.length) return base;
  const list = [...kfs].sort((a, b) => a.time - b.time);
  const val = (k: Keyframe): Box => ({ x: k.x, y: k.y, width: k.width, height: k.height, rotation: k.rotation ?? base.rotation });
  if (t <= list[0].time) return val(list[0]);
  const last = list[list.length - 1];
  if (t >= last.time) return val(last);
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i], b = list[i + 1];
    if (t >= a.time && t <= b.time) {
      const p = ease(a.ease ?? 'easeInOut', (t - a.time) / Math.max(0.0001, b.time - a.time));
      const A = val(a), B = val(b);
      return {
        x: A.x + (B.x - A.x) * p, y: A.y + (B.y - A.y) * p,
        width: A.width + (B.width - A.width) * p, height: A.height + (B.height - A.height) * p,
        rotation: A.rotation + (B.rotation - A.rotation) * p,
      };
    }
  }
  return base;
}

/** When an overlay has keyframes, editing the box at a time edits (or creates) the keyframe at that time. */
export function upsertKeyframe(o: Overlay, t: number, box: Partial<Box>): Keyframe[] {
  const cur = boxAt(o, t);
  const k: Keyframe = { time: Math.round(t * 100) / 100, x: cur.x, y: cur.y, width: cur.width, height: cur.height, rotation: cur.rotation, ...box };
  const rest = o.keyframes.filter((x) => Math.abs(x.time - k.time) > 0.05);
  const existing = o.keyframes.find((x) => Math.abs(x.time - k.time) <= 0.05);
  return [...rest, { ...k, ease: existing?.ease ?? 'easeInOut' }].sort((a, b) => a.time - b.time);
}
