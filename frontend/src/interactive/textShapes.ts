/** SVG outlines of the text shapes that CSS cannot draw: speech bubble, cloud and block arrow. */

export const BUBBLE_DIRECTIONS = ['downLeft', 'down', 'downRight', 'left', 'right', 'upLeft', 'up', 'upRight'];
export const CLOUD_DIRECTIONS = [...BUBBLE_DIRECTIONS, 'none'];
export const ARROW_DIRECTIONS = ['right', 'left', 'up', 'down'];

export interface ShapeGeom { path: string; extra?: string; content: { left: number; top: number; right: number; bottom: number } }

type Edge = 'top' | 'right' | 'bottom' | 'left';
const BUBBLE_TAIL: Record<string, [Edge, number, number]> = {
  // edge, position along the edge (0..1, clockwise order), lean of the tip (-1..1 along the edge)
  down: ['bottom', 0.5, 0], downLeft: ['bottom', 0.72, 0.6], downRight: ['bottom', 0.28, -0.6],
  up: ['top', 0.5, 0], upLeft: ['top', 0.28, -0.6], upRight: ['top', 0.72, 0.6],
  left: ['left', 0.5, 0], right: ['right', 0.5, 0],
};

/** Speech bubble: one closed path, a rounded body with the tail on one edge. */
export function speechBubble(w: number, h: number, dir: string, radius: number, sw: number): ShapeGeom {
  const tail = Math.min(w, h) * 0.22;
  const [edge, pos, lean] = BUBBLE_TAIL[dir] ?? BUBBLE_TAIL.downLeft;
  const i = sw / 2;
  const L = i + (edge === 'left' ? tail : 0), T = i + (edge === 'top' ? tail : 0);
  const R = w - i - (edge === 'right' ? tail : 0), B = h - i - (edge === 'bottom' ? tail : 0);
  const r = Math.max(0, Math.min(radius, (R - L) / 2, (B - T) / 2));
  const half = Math.min((edge === 'top' || edge === 'bottom' ? R - L : B - T) * 0.12, tail * 0.9);
  const seg = (a: number, b: number) => [a + (b - a) * pos - half, a + (b - a) * pos + half];
  let d = `M ${L + r} ${T}`;
  if (edge === 'top') { const [a, b] = seg(L + r, R - r); const tip = (a + b) / 2 + lean * tail * 1.2; d += ` L ${a} ${T} L ${tip} ${i} L ${b} ${T}`; }
  d += ` L ${R - r} ${T} Q ${R} ${T} ${R} ${T + r}`;
  if (edge === 'right') { const [a, b] = seg(T + r, B - r); const tip = (a + b) / 2 + lean * tail; d += ` L ${R} ${a} L ${w - i} ${tip} L ${R} ${b}`; }
  d += ` L ${R} ${B - r} Q ${R} ${B} ${R - r} ${B}`;
  if (edge === 'bottom') { const [a, b] = seg(R - r, L + r); const tip = (a + b) / 2 - lean * tail * 1.2; d += ` L ${a} ${B} L ${tip} ${h - i} L ${b} ${B}`; }
  d += ` L ${L + r} ${B} Q ${L} ${B} ${L} ${B - r}`;
  if (edge === 'left') { const [a, b] = seg(B - r, T + r); const tip = (a + b) / 2; d += ` L ${L} ${a} L ${i} ${tip} L ${L} ${b}`; }
  d += ` L ${L} ${T + r} Q ${L} ${T} ${L + r} ${T} Z`;
  return { path: d, content: { left: L, top: T, right: w - R, bottom: h - B } };
}

/** Cloud: bumps around an ellipse, with two small trailing puffs towards `dir` (none: no puffs). */
export function cloud(w: number, h: number, dir: string, sw: number): ShapeGeom {
  const trail = dir === 'none' ? 0 : Math.min(w, h) * 0.24;
  const v = /up/i.test(dir) ? -1 : /down/i.test(dir) ? 1 : 0;
  const hz = /Left|^left/.test(dir) ? -1 : /Right|^right/.test(dir) ? 1 : 0;
  const L = sw + (hz < 0 ? trail : 0), R = w - sw - (hz > 0 ? trail : 0);
  const T = sw + (v < 0 ? trail : 0), B = h - sw - (v > 0 ? trail : 0);
  const cx = (L + R) / 2, cy = (T + B) / 2;
  const bump = Math.max(6, Math.min(R - L, B - T) * 0.16);
  const rx = (R - L) / 2 - bump * 0.55, ry = (B - T) / 2 - bump * 0.55;
  const per = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
  const n = Math.max(7, Math.round(per / (bump * 1.5)));
  const pts = Array.from({ length: n }, (_, k) => { const a = (k / n) * Math.PI * 2 - Math.PI / 2; return [cx + rx * Math.cos(a), cy + ry * Math.sin(a)]; });
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let k = 1; k <= n; k++) {
    const p = pts[k % n], q = pts[k - 1];
    const chord = Math.hypot(p[0] - q[0], p[1] - q[1]);
    d += ` A ${chord * 0.62} ${chord * 0.62} 0 0 1 ${p[0]} ${p[1]}`;
  }
  d += ' Z';
  let extra = '';
  if (trail) {
    // Edge point of the ellipse towards the direction, then two shrinking puffs beyond it.
    const ang = Math.atan2(v * ry, hz * rx || 0.0001);
    const ex = cx + (rx + bump * 0.5) * Math.cos(ang), ey = cy + (ry + bump * 0.5) * Math.sin(ang);
    const ux = hz || (v ? 0 : 1), uy = v;
    const nrm = Math.hypot(ux, uy) || 1;
    const r1 = trail * 0.28, r2 = trail * 0.17;
    const p1 = [ex + (ux / nrm) * trail * 0.38, ey + (uy / nrm) * trail * 0.38];
    const p2 = [ex + (ux / nrm) * trail * 0.82, ey + (uy / nrm) * trail * 0.82];
    const circ = (x: number, y: number, r: number) => `M ${x - r} ${y} a ${r} ${r} 0 1 0 ${r * 2} 0 a ${r} ${r} 0 1 0 ${-r * 2} 0 Z`;
    extra = circ(p1[0], p1[1], r1) + ' ' + circ(p2[0], p2[1], r2);
  }
  const insetX = rx * 0.3 + bump * 0.4, insetY = ry * 0.3 + bump * 0.4;
  return { path: d, extra, content: { left: L + insetX, top: T + insetY, right: w - R + insetX, bottom: h - B + insetY } };
}

/** Block arrow: shaft and head as one polygon, pointing right, left, up or down. */
export function blockArrow(w: number, h: number, dir: string, sw: number): ShapeGeom {
  const horiz = dir === 'right' || dir === 'left' || !ARROW_DIRECTIONS.includes(dir);
  const len = horiz ? w : h, thick = horiz ? h : w;
  const i = sw / 2;
  const head = Math.min(len * 0.4, thick * 0.65);
  const shaft = thick * 0.28;
  // Local frame: arrow pointing to +x, from 0..len, centred on thick/2.
  const local: [number, number][] = [
    [i, thick / 2 - shaft], [len - head, thick / 2 - shaft], [len - head, i], [len - i, thick / 2],
    [len - head, thick - i], [len - head, thick / 2 + shaft], [i, thick / 2 + shaft],
  ];
  const map = ([x, y]: [number, number]): [number, number] => {
    if (dir === 'left') return [w - x, y];
    if (dir === 'up') return [y, h - x];
    if (dir === 'down') return [y, x];
    return [x, y];
  };
  const pts = local.map(map);
  const path = `M ${pts.map((p) => p.join(' ')).join(' L ')} Z`;
  const pad = thick / 2 - shaft;
  const content = horiz
    ? { left: dir === 'left' ? head * 0.6 : i + 4, right: dir === 'left' ? i + 4 : head * 0.6, top: pad, bottom: pad }
    : { top: dir === 'up' ? head * 0.6 : i + 4, bottom: dir === 'up' ? i + 4 : head * 0.6, left: pad, right: pad };
  return { path, content };
}
