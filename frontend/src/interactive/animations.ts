import type { CSSProperties } from 'react';
import type { Overlay } from '../api/types';
import { ease } from './easing';

export interface AnimPhase { preset: string; duration?: number; ease?: string; params?: { distance?: number; color?: string }; iterations?: number; mode?: 'word' | 'letter'; stagger?: number }
export interface OverlayAnimation { in?: AnimPhase; emphasis?: AnimPhase; out?: AnimPhase; text?: AnimPhase }

export const IN_PRESETS = ['fadeIn', 'slideFromLeft', 'slideFromRight', 'slideFromTop', 'slideFromBottom', 'zoomIn', 'popIn', 'blurIn', 'wipeFromLeft', 'wipeFromRight', 'wipeFromTop', 'wipeFromBottom', 'irisIn', 'dropIn', 'rotateIn'];
export const OUT_PRESETS = ['fadeOut', 'slideToLeft', 'slideToRight', 'slideToTop', 'slideToBottom', 'zoomOut', 'popOut', 'blurOut', 'wipeToLeft', 'wipeToRight', 'wipeToTop', 'wipeToBottom', 'irisOut', 'dropOut', 'rotateOut'];
export const EMPHASIS_PRESETS = ['pulse', 'breathe', 'wobble', 'shake', 'bounce', 'float', 'heartbeat', 'flash', 'glow'];
export const TEXT_PRESETS = ['typewriter', 'fadeUp', 'fade', 'pop', 'blurIn', 'slideIn'];

const DEFAULT_MS: Record<string, number> = { popIn: 450, popOut: 350, dropIn: 600, dropOut: 500, irisIn: 600, irisOut: 600 };
const DEFAULT_EASE: Record<string, string> = { popIn: 'backOut', dropIn: 'bounceOut' };

export const animOf = (o: Overlay): OverlayAnimation => (o.attributes?.animation ?? {}) as OverlayAnimation;
export const phaseSec = (p?: AnimPhase) => (p ? (p.duration ?? DEFAULT_MS[p.preset] ?? 400) / 1000 : 0);

/** Time window in which the overlay is on screen, including lead-in and trail-out. */
export function visibleWindow(o: Overlay): [number, number] {
  const a = animOf(o);
  return [Math.max(0, o.start - phaseSec(a.in)), o.end + phaseSec(a.out)];
}

/**
 * `v` goes from 0 (hidden) to 1 (fully present). Entrances map 0→1, exits use the same table with 1→0,
 * so one function draws both directions.
 */
function presetStyle(preset: string, v: number, dist: number): CSSProperties {
  const d = (1 - v) * dist;
  const name = preset.replace(/^(fade|slide|zoom|pop|blur|wipe|iris|drop|rotate)(In|Out|From|To)/, '$1');
  const dir = /Left/.test(preset) ? 'L' : /Right/.test(preset) ? 'R' : /Top/.test(preset) ? 'T' : /Bottom/.test(preset) ? 'B' : '';
  const isOut = /Out|To/.test(preset);
  switch (name) {
    case 'fade': return { opacity: v };
    case 'slide': {
      const sign = isOut ? 1 : -1;
      const tx = dir === 'L' ? sign * d : dir === 'R' ? -sign * d : 0;
      const ty = dir === 'T' ? sign * d : dir === 'B' ? -sign * d : 0;
      return { opacity: v, transform: `translate(${tx}cqmin, ${ty}cqmin)` };
    }
    case 'zoom': return { opacity: v, transform: `scale(${0.5 + 0.5 * v})` };
    case 'pop': return { opacity: Math.min(1, v * 2), transform: `scale(${v})` };
    case 'blur': return { opacity: v, filter: `blur(${(1 - v) * 12}px)` };
    case 'wipe': {
      const r = (1 - v) * 100;
      const fromSide = isOut ? { L: `0 ${r}% 0 0`, R: `0 0 0 ${r}%`, T: `0 0 ${r}% 0`, B: `${r}% 0 0 0` } : { L: `0 ${r}% 0 0`, R: `0 0 0 ${r}%`, T: `0 0 ${r}% 0`, B: `${r}% 0 0 0` };
      return { clipPath: `inset(${fromSide[dir as 'L'] ?? `0 ${r}% 0 0`})` };
    }
    case 'iris': return { clipPath: `circle(${v * 75}% at 50% 50%)` };
    case 'drop': return { opacity: Math.min(1, v * 3), transform: `translateY(${-(1 - v) * dist * 4}cqmin)` };
    case 'rotate': return { opacity: v, transform: `rotate(${(1 - v) * (isOut ? 90 : -90)}deg) scale(${0.6 + 0.4 * v})` };
    default: return { opacity: v };
  }
}

/** Style of an overlay at time t (seconds), driven by the video's time, so scrubbing shows it exactly. */
export function animationStyle(o: Overlay, t: number): CSSProperties {
  const a = animOf(o);
  if (a.in && t < o.start) {
    const dur = phaseSec(a.in);
    const v = ease(a.in.ease ?? DEFAULT_EASE[a.in.preset] ?? 'power2Out', 1 - (o.start - t) / dur);
    return presetStyle(a.in.preset, v, a.in.params?.distance ?? 5);
  }
  if (a.out && t > o.end) {
    const dur = phaseSec(a.out);
    const v = 1 - ease(a.out.ease ?? 'power2In', (t - o.end) / dur);
    return presetStyle(a.out.preset, v, a.out.params?.distance ?? 5);
  }
  return {};
}

export function emphasisClass(o: Overlay, t: number, playing: boolean): { className?: string; style?: CSSProperties } {
  const e = animOf(o).emphasis;
  if (!e || t < o.start || t > o.end) return {};
  return {
    className: `ivp-emph-${e.preset}`,
    style: {
      animationDuration: `${(e.duration ?? 1200) / 1000}s`,
      animationIterationCount: e.iterations ? e.iterations : 'infinite',
      animationPlayState: playing ? 'running' : 'paused',
      ['--ivp-glow' as string]: e.params?.color ?? '#ffd54f',
      ['--ivp-dist' as string]: `${e.params?.distance ?? 3}cqmin`,
    },
  };
}

export const EMPHASIS_CSS = `
@keyframes ivp-pulse { 0%,100% { transform: scale(1) } 50% { transform: scale(1.08) } }
@keyframes ivp-breathe { 0%,100% { opacity: 1 } 50% { opacity: .6 } }
@keyframes ivp-wobble { 0%,100% { transform: rotate(0) } 25% { transform: rotate(-5deg) } 75% { transform: rotate(5deg) } }
@keyframes ivp-shake { 0%,100% { transform: translateX(0) } 20%,60% { transform: translateX(calc(-1 * var(--ivp-dist))) } 40%,80% { transform: translateX(var(--ivp-dist)) } }
@keyframes ivp-bounce { 0%,100% { transform: translateY(0) } 50% { transform: translateY(calc(-1 * var(--ivp-dist))) } }
@keyframes ivp-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(calc(-.6 * var(--ivp-dist))) } }
@keyframes ivp-heartbeat { 0%,40%,100% { transform: scale(1) } 10%,30% { transform: scale(1.12) } 20% { transform: scale(1.02) } }
@keyframes ivp-flash { 0%,50%,100% { opacity: 1 } 25%,75% { opacity: .2 } }
@keyframes ivp-glow { 0%,100% { filter: drop-shadow(0 0 0 var(--ivp-glow)) } 50% { filter: drop-shadow(0 0 1.5cqmin var(--ivp-glow)) } }
${EMPHASIS_PRESETS.map((p) => `.ivp-emph-${p} { animation-name: ivp-${p}; animation-timing-function: ease-in-out; }`).join('\n')}
@keyframes ivp-hotspot-pulse { 0% { transform: scale(1); opacity: .8 } 100% { transform: scale(1.35); opacity: 0 } }
@keyframes ivp-hotspot-blink { 0%,100% { background-color: transparent } 50% { background-color: var(--ivp-blink) } }
@keyframes ivp-ripple { 0% { transform: translate(-50%,-50%) scale(.2); opacity: .9 } 100% { transform: translate(-50%,-50%) scale(1.6); opacity: 0 } }
`;
