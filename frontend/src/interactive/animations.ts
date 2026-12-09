import type { CSSProperties } from 'react';
import type { Overlay } from '../api/types';
import { ease } from './easing';

export interface AnimPhase { preset: string; duration?: number; ease?: string; params?: { distance?: number; color?: string }; iterations?: number; mode?: 'word' | 'letter'; stagger?: number }
export interface OverlayAnimation { in?: AnimPhase; emphasis?: AnimPhase; out?: AnimPhase; text?: AnimPhase }

/**
 * Preset registry. Each preset has a label, its own duration (ms) and ease, the optional
 * parameters it reads, and optionally the overlay types it applies to (Draw / Erase: hotspots).
 */
export interface PresetDef { id: string; label: string; duration: number; ease: string; uses?: ('distance' | 'color')[]; appliesTo?: string[]; stagger?: number; mode?: 'word' | 'letter' }

const def = (id: string, label: string, duration: number, ease: string, extra: Partial<PresetDef> = {}): PresetDef => ({ id, label, duration, ease, ...extra });
const D: ('distance')[] = ['distance'];

export const IN_DEFS: PresetDef[] = [
  def('fadeIn', 'Fade', 400, 'easeOut'),
  def('slideFromLeft', 'Slide from left', 450, 'power2Out', { uses: D }),
  def('slideFromRight', 'Slide from right', 450, 'power2Out', { uses: D }),
  def('slideFromTop', 'Slide down', 450, 'power2Out', { uses: D }),
  def('slideFromBottom', 'Slide up', 450, 'power2Out', { uses: D }),
  def('zoomIn', 'Zoom', 400, 'power2Out'),
  def('popIn', 'Pop', 550, 'springBouncy'),
  def('blurIn', 'Blur', 500, 'power2Out'),
  def('wipeFromLeft', 'Wipe from left', 600, 'power3InOut'),
  def('wipeFromRight', 'Wipe from right', 600, 'power3InOut'),
  def('wipeFromTop', 'Wipe from top', 600, 'power3InOut'),
  def('wipeFromBottom', 'Wipe from bottom', 600, 'power3InOut'),
  def('irisIn', 'Iris', 600, 'power2InOut'),
  def('dropIn', 'Drop', 650, 'backOut', { uses: D }),
  def('rotateIn', 'Rotate', 500, 'power2Out'),
  def('draw', 'Draw', 800, 'power2InOut', { appliesTo: ['hotspot'] }),
];
export const EMPHASIS_DEFS: PresetDef[] = [
  def('pulse', 'Pulse', 1200, 'easeInOut'),
  def('breathe', 'Breathe', 3000, 'easeInOut'),
  def('wobble', 'Wobble', 900, 'easeInOut'),
  def('shake', 'Shake', 600, 'linear', { uses: D }),
  def('bounce', 'Bounce', 1000, 'easeOut', { uses: D }),
  def('float', 'Float', 3000, 'easeInOut', { uses: D }),
  def('heartbeat', 'Heartbeat', 1300, 'easeInOut'),
  def('flash', 'Flash', 1000, 'easeInOut'),
  def('glow', 'Glow', 1600, 'easeInOut', { uses: ['distance', 'color'] }),
];
export const OUT_DEFS: PresetDef[] = [
  def('fadeOut', 'Fade', 300, 'easeIn'),
  def('slideToLeft', 'Slide to left', 350, 'power2In', { uses: D }),
  def('slideToRight', 'Slide to right', 350, 'power2In', { uses: D }),
  def('slideToTop', 'Slide up', 350, 'power2In', { uses: D }),
  def('slideToBottom', 'Slide down', 350, 'power2In', { uses: D }),
  def('zoomOut', 'Zoom', 300, 'power2In'),
  def('popOut', 'Pop', 350, 'backIn'),
  def('blurOut', 'Blur', 400, 'power2In'),
  def('wipeToLeft', 'Wipe to left', 500, 'power3InOut'),
  def('wipeToRight', 'Wipe to right', 500, 'power3InOut'),
  def('wipeToTop', 'Wipe to top', 500, 'power3InOut'),
  def('wipeToBottom', 'Wipe to bottom', 500, 'power3InOut'),
  def('irisOut', 'Iris', 500, 'power2InOut'),
  def('dropOut', 'Drop', 450, 'backIn', { uses: D }),
  def('rotateOut', 'Rotate', 400, 'power2In'),
  def('undraw', 'Erase', 500, 'power2InOut', { appliesTo: ['hotspot'] }),
];
export const TEXT_DEFS: PresetDef[] = [
  def('fadeUp', 'Rise', 450, 'gentleOut', { stagger: 80, mode: 'word' }),
  def('fade', 'Fade', 400, 'easeOut', { stagger: 60, mode: 'word' }),
  def('pop', 'Pop', 450, 'springQuick', { stagger: 60, mode: 'word' }),
  def('blurIn', 'Blur', 500, 'power2Out', { stagger: 70, mode: 'word' }),
  def('slideIn', 'Slide', 450, 'power2Out', { stagger: 70, mode: 'word' }),
  def('typewriter', 'Typewriter', 10, 'hold', { stagger: 40, mode: 'letter' }),
  def('marker', 'Marker', 380, 'power1Out', { stagger: 120, mode: 'word', uses: ['color'] }),
];

const ALL: Record<string, PresetDef> = {};
for (const d of [...IN_DEFS, ...EMPHASIS_DEFS, ...OUT_DEFS]) ALL[d.id] = d;
const TEXT_MAP: Record<string, PresetDef> = Object.fromEntries(TEXT_DEFS.map((d) => [d.id, d]));

export const presetsFor = (defs: PresetDef[], type: string) => defs.filter((d) => !d.appliesTo || d.appliesTo.includes(type));
export const presetDef = (id: string, phase?: 'text') => (phase === 'text' ? TEXT_MAP[id] : ALL[id]);

// Kept for older imports.
export const IN_PRESETS = IN_DEFS.map((d) => d.id);
export const OUT_PRESETS = OUT_DEFS.map((d) => d.id);
export const EMPHASIS_PRESETS = EMPHASIS_DEFS.map((d) => d.id);
export const TEXT_PRESETS = TEXT_DEFS.map((d) => d.id);

export const animOf = (o: Overlay): OverlayAnimation => (o.attributes?.animation ?? {}) as OverlayAnimation;
export const phaseSec = (p?: AnimPhase) => (p ? (p.duration ?? ALL[p.preset]?.duration ?? 400) / 1000 : 0);
const phaseEase = (p: AnimPhase) => p.ease ?? ALL[p.preset]?.ease ?? 'power2Out';

/** Time window in which the overlay is on screen, including lead-in and trail-out. */
/**
 * When the entrance plays: normally it ends at `start` (lead-in before it); when there is no room
 * before the video's beginning, it plays from `start` instead, so overlays at 0:00 still animate in.
 */
export function entranceWindow(o: Overlay): [number, number] | null {
  const a = animOf(o);
  if (!a.in) return null;
  const d = phaseSec(a.in);
  return o.start - d < 0 ? [o.start, o.start + d] : [o.start - d, o.start];
}

const entranceProgress = (o: Overlay, t: number): number | null => {
  const w = entranceWindow(o);
  if (!w || t >= w[1]) return null;
  return Math.max(0, (t - w[0]) / (w[1] - w[0]));
};

export function visibleWindow(o: Overlay): [number, number] {
  const a = animOf(o);
  return [Math.max(0, o.start - phaseSec(a.in)), o.end + phaseSec(a.out)];
}

/**
 * `v` goes from 0 (hidden) to 1 (fully present). Entrances map 0→1, exits use the same table with 1→0,
 * so one function draws both directions.
 */
function presetStyle(preset: string, v: number, dist: number): CSSProperties {
  if (preset === 'draw' || preset === 'undraw') return {}; // drawn by the hotspot's stroke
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
    case 'pop': return { opacity: Math.min(1, v * 2), transform: `scale(${Math.max(0, v)})` };
    case 'blur': return { opacity: v, filter: `blur(${Math.max(0, 1 - v) * 12}px)` };
    case 'wipe': {
      const r = Math.max(0, (1 - v) * 100);
      // An entrance reveals from its side; an exit hides towards its side.
      const inset = isOut
        ? { L: `0 0 0 ${r}%`, R: `0 ${r}% 0 0`, T: `${r}% 0 0 0`, B: `0 0 ${r}% 0` }
        : { L: `0 ${r}% 0 0`, R: `0 0 0 ${r}%`, T: `0 0 ${r}% 0`, B: `${r}% 0 0 0` };
      return { clipPath: `inset(${inset[(dir || 'L') as 'L']})` };
    }
    case 'iris': return { clipPath: `circle(${Math.max(0, v) * 75}% at 50% 50%)` };
    case 'drop': return { opacity: Math.min(1, v * 3), transform: `translateY(${(isOut ? 1 : -1) * (1 - v) * dist * 4}cqmin)` };
    case 'rotate': return { opacity: v, transform: `rotate(${(1 - v) * (isOut ? 90 : -90)}deg) scale(${0.6 + 0.4 * v})` };
    default: return { opacity: v };
  }
}

/** Style of an overlay at time t (seconds), driven by the video's time, so scrubbing shows it exactly. */
export function animationStyle(o: Overlay, t: number): CSSProperties {
  const a = animOf(o);
  const ip = entranceProgress(o, t);
  if (a.in && ip !== null) {
    const v = ease(phaseEase(a.in), ip);
    return presetStyle(a.in.preset, v, a.in.params?.distance ?? 5);
  }
  if (a.out && t > o.end) {
    const v = 1 - ease(phaseEase(a.out), (t - o.end) / phaseSec(a.out));
    return presetStyle(a.out.preset, v, a.out.params?.distance ?? 5);
  }
  return {};
}

/** How much of a hotspot's outline is drawn (0..1) for the Draw / Erase presets. */
export function strokeProgress(o: Overlay, t: number): number {
  const a = animOf(o);
  const ip = entranceProgress(o, t);
  if (a.in?.preset === 'draw' && ip !== null) return ease(phaseEase(a.in), ip);
  if (a.out?.preset === 'undraw' && t > o.end) return 1 - ease(phaseEase(a.out), (t - o.end) / phaseSec(a.out));
  return 1;
}

export function emphasisClass(o: Overlay, t: number, _playing?: boolean): { className?: string; style?: CSSProperties } {
  const e = animOf(o).emphasis;
  if (!e || t < o.start || t > o.end) return {};
  const d = ALL[e.preset];
  const dur = (e.duration ?? d?.duration ?? 1200) / 1000;
  // Seekable: the loop's phase follows the video time instead of wall-clock time.
  const elapsed = Math.max(0, t - o.start);
  const iterations = e.iterations ? e.iterations : 'infinite';
  if (e.iterations && elapsed >= dur * e.iterations) return {};
  return {
    className: `ivp-emph-${e.preset}`,
    style: {
      animationDuration: `${dur}s`,
      animationDelay: `${-elapsed}s`,
      animationIterationCount: iterations,
      // Always paused and seeked by the delay: the video's time drives the loop frame by frame.
      animationPlayState: 'paused',
      ['--ivp-glow' as string]: e.params?.color ?? '#ffd54f',
      ['--ivp-dist' as string]: `${e.params?.distance ?? 3}cqmin`,
    },
  };
}

/**
 * Style of one word/letter of a text reveal. `i` is its index, `localMs` the time since the overlay's start.
 * Returns the style of the unit and, for the marker, the highlight's progress.
 */
export function textUnitStyle(p: AnimPhase, i: number, localMs: number): CSSProperties {
  const d = TEXT_MAP[p.preset] ?? TEXT_DEFS[0];
  const stagger = p.stagger ?? d.stagger ?? 60;
  const dur = Math.max(1, p.duration ?? d.duration);
  const raw = Math.min(1, Math.max(0, (localMs - i * stagger) / dur));
  const v = ease(p.ease ?? d.ease, raw);
  switch (d.id) {
    case 'typewriter': return { opacity: raw > 0 ? 1 : 0 };
    case 'fadeUp': return { opacity: v, transform: `translateY(${(1 - v) * 0.6}em)` };
    case 'pop': return { opacity: Math.min(1, raw * 2), transform: `scale(${0.4 + 0.6 * v})` };
    case 'blurIn': return { opacity: v, filter: `blur(${(1 - v) * 0.3}em)` };
    case 'slideIn': return { opacity: v, transform: `translateX(${(v - 1) * 0.8}em)` };
    case 'marker': {
      const c = p.params?.color ?? 'rgba(255, 213, 79, 0.85)';
      return { backgroundImage: `linear-gradient(${c}, ${c})`, backgroundRepeat: 'no-repeat', backgroundSize: `${v * 100}% 100%`, backgroundPosition: '0 0', borderRadius: '0.15em', boxDecorationBreak: 'clone', WebkitBoxDecorationBreak: 'clone' };
    }
    default: return { opacity: v };
  }
}

/** Total length of a text reveal, so the editor can show when it ends. */
export const textRevealMs = (p: AnimPhase, units: number) => {
  const d = TEXT_MAP[p.preset] ?? TEXT_DEFS[0];
  return (p.stagger ?? d.stagger ?? 60) * Math.max(0, units - 1) + (p.duration ?? d.duration);
};

export const EMPHASIS_CSS = `
@keyframes ivp-pulse { 0%,100% { transform: scale(1) } 50% { transform: scale(1.08) } }
@keyframes ivp-breathe { 0%,100% { opacity: 1; transform: scale(1) } 50% { opacity: .75; transform: scale(.97) } }
@keyframes ivp-wobble { 0%,100% { transform: rotate(0) } 25% { transform: rotate(-5deg) } 75% { transform: rotate(5deg) } }
@keyframes ivp-shake { 0%,100% { transform: translateX(0) } 20%,60% { transform: translateX(calc(-1 * var(--ivp-dist))) } 40%,80% { transform: translateX(var(--ivp-dist)) } }
@keyframes ivp-bounce { 0%,100% { transform: translateY(0) } 50% { transform: translateY(calc(-1 * var(--ivp-dist))) } }
@keyframes ivp-float { 0%,100% { transform: translateY(0) } 50% { transform: translateY(calc(-.6 * var(--ivp-dist))) } }
@keyframes ivp-heartbeat { 0%,40%,100% { transform: scale(1) } 10%,30% { transform: scale(1.12) } 20% { transform: scale(1.02) } }
@keyframes ivp-flash { 0%,50%,100% { opacity: 1 } 25%,75% { opacity: .2 } }
@keyframes ivp-glow { 0%,100% { filter: drop-shadow(0 0 0 var(--ivp-glow)) } 50% { filter: drop-shadow(0 0 var(--ivp-dist) var(--ivp-glow)) } }
${EMPHASIS_DEFS.map((p) => `.ivp-emph-${p.id} { animation-name: ivp-${p.id}; animation-timing-function: ${p.ease === 'linear' ? 'linear' : 'ease-in-out'}; }`).join('\n')}
@keyframes ivp-hotspot-pulse { 0% { transform: scale(1); opacity: .8 } 100% { transform: scale(1.35); opacity: 0 } }
@keyframes ivp-hotspot-blink { 0%,100% { background-color: transparent } 50% { background-color: var(--ivp-blink) } }
@keyframes ivp-ripple { 0% { transform: translate(-50%,-50%) scale(.2); opacity: .9 } 100% { transform: translate(-50%,-50%) scale(1.6); opacity: 0 } }
`;
