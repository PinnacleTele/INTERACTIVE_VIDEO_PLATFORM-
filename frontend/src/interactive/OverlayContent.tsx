import { CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import DOMPurify from 'dompurify';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import LinkIcon from '@mui/icons-material/Link';
import DownloadIcon from '@mui/icons-material/Download';
import InfoIcon from '@mui/icons-material/Info';
import type { Action, Overlay } from '../api/types';
import { formatVar, Variables } from './conditions';
import { ease } from './easing';
import { safeEmbed } from './utils';
import { TYPE_MAP } from './overlayTypes';
import { AnimPhase, presetDef, strokeProgress, textUnitStyle } from './animations';
import { ARROW_DIRECTIONS, blockArrow, cloud, speechBubble } from './textShapes';
import { matchAnswer, matchRating, useSpeechAnswer } from './voice';
import { ENGAGE_RENDERERS } from './engage';

export interface QuizResult {
  answers: string[];
  correct: boolean | null;
  value?: string | number;
  action: Action;
}

export interface RenderCtx {
  time: number;
  playing: boolean;
  editing: boolean;
  vars: Variables;
  /** run a list of actions caused by an overlay */
  onActions: (actions: Action[], source: Overlay | null) => void;
  onQuiz: (o: Overlay, r: QuizResult) => void;
  onForm: (o: Overlay, values: Record<string, string>) => void;
  /** A quiz or form that was answered stays answered while the player lives. */
  answered: Record<string, unknown>;
  setAnswered: (id: string, v: unknown) => void;
  /** report an engagement interaction (wheel spin, poll vote, rating…) */
  onInteract?: (o: Overlay, data: Record<string, unknown>) => void;
  /** live poll totals for an overlay, by option (public player only) */
  pollResults?: (overlayId: string) => Promise<Record<string, number>>;
}

/* ---------------- helpers ---------------- */

export function useBoxSize<T extends HTMLElement>() {
  // A callback ref, so the size follows when a component swaps the element it renders.
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ w: 100, h: 100 });
  useLayoutEffect(() => {
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width || 1, h: e.contentRect.height || 1 }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size] as const;
}

const purify = (html: string) =>
  DOMPurify.sanitize(html ?? '', { ADD_ATTR: ['target', 'data-var', 'data-var-format'], FORBID_TAGS: ['style', 'script', 'iframe', 'form', 'input'] });

/** Sanitise and fill `data-var` elements with viewer variables (their content is the fallback). */
export function renderRichText(html: string, vars: Variables): string {
  const clean = purify(html);
  if (!clean.includes('data-var')) return clean;
  const doc = new DOMParser().parseFromString(`<body>${clean}</body>`, 'text/html');
  doc.querySelectorAll('[data-var]').forEach((el) => {
    const v = vars[el.getAttribute('data-var') ?? ''];
    if (v !== undefined && v !== null && v !== '') el.textContent = formatVar(v, el.getAttribute('data-var-format'));
  });
  doc.querySelectorAll('a').forEach((a) => { a.setAttribute('target', '_blank'); a.setAttribute('rel', 'noopener noreferrer'); });
  return doc.body.innerHTML;
}

export const quizAction = (a: { action?: string; actionTarget?: string | number; actionTargetTime?: number; set?: Record<string, unknown> } | undefined): Action => ({
  type: (a?.action || 'play') as Action['type'],
  target: a?.actionTarget,
  targetTime: Number(a?.actionTargetTime) || 0,
  set: a?.set,
});

export function embedUrl(rawUrl: string, provider = 'auto'): string {
  const url = (rawUrl ?? '').trim();
  if (!url) return 'about:blank';
  let u: URL;
  try { u = new URL(url); } catch { return 'about:blank'; }
  const host = u.hostname.replace(/^www\./, '');
  const p = provider === 'auto' ? host : provider;
  const seg = u.pathname.split('/').filter(Boolean);
  if (/youtube|youtu\.be/.test(p)) {
    const id = host === 'youtu.be' ? seg[0] : u.searchParams.get('v') ?? (['embed', 'shorts', 'live'].includes(seg[0]) ? seg[1] : null);
    return id ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}` : 'about:blank';
  }
  if (/vimeo/.test(p)) {
    const id = seg.find((s) => /^\d+$/.test(s));
    return id ? `https://player.vimeo.com/video/${id}` : 'about:blank';
  }
  if (/codepen/.test(p) && seg.length >= 3) return `https://codepen.io/${seg[0]}/embed/${seg[2]}?default-tab=result`;
  if (/figma/.test(p)) return `https://www.figma.com/embed?embed_host=share&url=${encodeURIComponent(url)}`;
  if (/spotify/.test(p) && seg[0] !== 'embed') return `https://open.spotify.com/embed/${seg.join('/')}`;
  if (/soundcloud/.test(p)) return `https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}`;
  if (/loom/.test(p)) return `https://www.loom.com/embed/${seg[seg.length - 1]}`;
  if (/wistia/.test(p)) return `https://fast.wistia.net/embed/iframe/${seg[seg.length - 1]}`;
  if (/twitch/.test(p)) return `https://player.twitch.tv/?channel=${encodeURIComponent(seg[0] ?? '')}&parent=${location.hostname}`;
  return safeEmbed(url);
}

function Frame({ src, editing, title }: { src: string; editing: boolean; title: string }) {
  return (
    <iframe
      title={title} src={src} allow="autoplay; fullscreen; encrypted-media; picture-in-picture; clipboard-write"
      sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-presentation allow-forms"
      referrerPolicy="strict-origin-when-cross-origin"
      style={{ width: '100%', height: '100%', border: 0, borderRadius: 6, background: '#000', pointerEvents: editing ? 'none' : 'auto' }}
    />
  );
}

/* ---------------- types ---------------- */

const CSS_SHAPES = ['none', 'rectangle', 'rounded', 'pill', 'circle'];

/** Split the text nodes of `root` into spans per word or letter; spaces stay plain text. */
function splitUnits(root: HTMLElement, mode: 'word' | 'letter', inline: boolean): HTMLElement[] {
  const units: HTMLElement[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  for (const node of nodes) {
    const parts = (node.nodeValue ?? '').split(/(\s+)/);
    const frag = document.createDocumentFragment();
    for (const part of parts) {
      if (!part) continue;
      if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); continue; }
      const pieces = mode === 'letter' ? Array.from(part) : [part];
      const word = document.createElement('span');
      word.style.whiteSpace = 'nowrap';
      for (const piece of pieces) {
        const el = document.createElement('span');
        el.className = 'ivp-u';
        el.textContent = piece;
        el.style.display = inline ? 'inline' : 'inline-block';
        units.push(el);
        (mode === 'letter' ? word : frag).appendChild(el);
      }
      if (mode === 'letter') frag.appendChild(word);
    }
    node.parentNode?.replaceChild(frag, node);
  }
  return units;
}

function applyStyle(el: HTMLElement, st: CSSProperties) {
  const display = el.style.display;
  el.style.cssText = '';
  el.style.display = display;
  for (const [k, v] of Object.entries(st)) (el.style as unknown as Record<string, string>)[k] = typeof v === 'number' && k !== 'opacity' ? `${v}px` : String(v);
}

function RevealText({ html, reveal, localMs }: { html: string; reveal?: AnimPhase; localMs: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const units = useRef<HTMLElement[]>([]);
  const mode = reveal ? (reveal.mode ?? presetDef(reveal.preset, 'text')?.mode ?? 'word') : null;
  useLayoutEffect(() => {
    if (!ref.current) return;
    ref.current.innerHTML = html;
    units.current = mode ? splitUnits(ref.current, mode, reveal?.preset === 'marker') : [];
  }, [html, mode, reveal?.preset]);
  useLayoutEffect(() => {
    if (!reveal) return;
    units.current.forEach((el, i) => applyStyle(el, textUnitStyle(reveal, i, localMs)));
  });
  return <div ref={ref} className="ivp-rich" />;
}

function TextOverlay({ o, a, ctx }: { o: Overlay; a: Record<string, any>; ctx: RenderCtx }) {
  const html = useMemo(() => renderRichText(a.text ?? '', ctx.vars), [a.text, ctx.vars]);
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const reveal = (a.animation?.text as AnimPhase | undefined) ?? undefined;
  const shape = a.shape === 'bubble' ? 'speechBubble' : (a.shape ?? 'none');
  const sw = Number(a.borderWidth ?? 0);
  const svgShape = !CSS_SHAPES.includes(shape);
  const geom = !svgShape ? null
    : shape === 'speechBubble' ? speechBubble(w, h, a.direction ?? 'downLeft', Number(a.radius ?? 16), sw)
    : shape === 'cloud' ? cloud(w, h, a.direction ?? 'downLeft', sw)
    : blockArrow(w, h, ARROW_DIRECTIONS.includes(a.direction) ? a.direction : 'right', sw);
  const fill = a.backgroundColor || 'transparent';
  const pad = `${a.padding ?? 2}cqmin`;
  const centred = svgShape || shape === 'circle';
  const body = (
    <>
      {a.title && <div style={{ fontWeight: 700, fontSize: '1.1em', marginBottom: '0.25em', color: a.titleColor || undefined }}>{a.title}</div>}
      <RevealText html={html} reveal={reveal} localMs={(ctx.time - o.start) * 1000} />
    </>
  );
  const textStyle: CSSProperties = {
    color: a.textColor, fontSize: `${a.fontSize ?? 5}cqh`, lineHeight: 1.25, textAlign: centred && !a.align ? 'center' : a.align ?? 'left',
    fontFamily: a.fontFamily && a.fontFamily !== 'inherit' ? a.fontFamily : undefined,
  };
  if (geom) {
    return (
      <div ref={ref} style={{ width: '100%', height: '100%', position: 'relative' }}>
        <svg width={w} height={h} style={{ position: 'absolute', inset: 0, overflow: 'visible', filter: a.shadow ? 'drop-shadow(0 0.6cqmin 1.4cqmin rgba(0,0,0,.45))' : undefined }}>
          <path d={geom.path} fill={fill} stroke={sw ? a.borderColor || '#000' : 'none'} strokeWidth={sw} strokeLinejoin="round" />
          {geom.extra && <path d={geom.extra} fill={fill} stroke={sw ? a.borderColor || '#000' : 'none'} strokeWidth={sw} />}
        </svg>
        <div style={{ position: 'absolute', left: geom.content.left, top: geom.content.top, right: geom.content.right, bottom: geom.content.bottom, padding: pad, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'center', overflow: 'hidden', ...textStyle }}>
          {body}
        </div>
      </div>
    );
  }
  const radius = shape === 'rounded' ? `${a.radius ?? 12}px` : shape === 'pill' ? '999px' : shape === 'circle' ? '50%' : 0;
  return (
    <div ref={ref} style={{
      width: '100%', height: '100%', boxSizing: 'border-box', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'center',
      background: shape === 'none' ? 'transparent' : fill, padding: shape === 'none' ? 0 : pad, borderRadius: radius,
      border: sw && shape !== 'none' ? `${sw}px solid ${a.borderColor || '#000'}` : undefined,
      boxShadow: a.shadow && shape !== 'none' ? '0 0.6cqmin 2cqmin rgba(0,0,0,.45)' : undefined,
      textShadow: a.shadow && shape === 'none' ? '0 0.2cqmin 0.8cqmin rgba(0,0,0,.6)' : undefined,
      ...textStyle,
    }}>
      {body}
    </div>
  );
}

const BUTTON_ICONS: Record<string, JSX.Element> = {
  arrow: <ArrowForwardIcon fontSize="inherit" />, play: <PlayArrowIcon fontSize="inherit" />, cart: <ShoppingCartIcon fontSize="inherit" />,
  link: <LinkIcon fontSize="inherit" />, download: <DownloadIcon fontSize="inherit" />, info: <InfoIcon fontSize="inherit" />,
};

function ButtonOverlay({ a }: { a: Record<string, any> }) {
  const v = a.variant ?? 'contained';
  const filled = v === 'contained' || v === 'pill';
  return (
    <div className="ivp-btn" style={{
      width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6em', boxSizing: 'border-box',
      background: filled ? a.color : 'transparent', color: filled ? a.textColor : a.color, border: v === 'outlined' ? `2px solid ${a.color}` : 'none',
      borderRadius: v === 'pill' ? 999 : a.radius ?? 8, fontSize: `${a.fontSize ?? 4}cqh`, fontWeight: 600, cursor: 'pointer',
      boxShadow: filled ? '0 0.4cqmin 1.4cqmin rgba(0,0,0,.35)' : 'none', userSelect: 'none', letterSpacing: '0.02em', textAlign: 'center', padding: '0 0.6em',
    }}>
      <span>{a.label}</span>
      {a.icon && a.icon !== 'none' && BUTTON_ICONS[a.icon]}
    </div>
  );
}

/** Catmull-Rom through points → cubic bezier path; non-smooth points are corners. */
function freeformPath(pts: { x: number; y: number; smooth?: boolean }[], w: number, h: number) {
  if (pts.length < 2) return '';
  const P = pts.map((p) => ({ x: (p.x / 100) * w, y: (p.y / 100) * h, s: !!p.smooth }));
  const n = P.length;
  let d = `M ${P[0].x} ${P[0].y}`;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    const c1 = p1.s ? { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 } : p1;
    const c2 = p2.s ? { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 } : p2;
    d += ` C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${p2.x} ${p2.y}`;
  }
  return d + ' Z';
}

function HotspotOverlay({ a, draw = 1 }: { a: Record<string, any>; draw?: number }) {
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const shape = a.shape ?? 'circle';
  const color = a.color || '#0096ff';
  const bw = Number(a.borderWidth ?? 4);
  if (shape === 'arrow' || shape === 'underline' || shape === 'freeform') {
    const m = bw * 2 + 2;
    let path = '';
    let head = '';
    if (shape === 'underline') {
      path = `M ${m} ${h * 0.6} Q ${w * 0.3} ${h * 0.35}, ${w * 0.55} ${h * 0.55} T ${w - m} ${h * 0.45}`;
    } else if (shape === 'freeform') {
      path = freeformPath(a.points ?? [], w, h);
    } else {
      const dirs: Record<string, [number, number, number, number]> = {
        right: [m, h / 2, w - m, h / 2], left: [w - m, h / 2, m, h / 2], up: [w / 2, h - m, w / 2, m], down: [w / 2, m, w / 2, h - m],
        upRight: [m, h - m, w - m, m], upLeft: [w - m, h - m, m, m], downRight: [m, m, w - m, h - m], downLeft: [w - m, m, m, h - m],
      };
      const [x1, y1, x2, y2] = dirs[a.direction ?? 'right'];
      const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const bend = len * 0.25;
      let endAngle = Math.atan2(dy, dx);
      if (a.curve === 'curved') {
        const cx = (x1 + x2) / 2 + nx * bend, cy = (y1 + y2) / 2 + ny * bend;
        path = `M ${x1} ${y1} Q ${cx} ${cy} ${x2} ${y2}`;
        endAngle = Math.atan2(y2 - cy, x2 - cx);
      } else if (a.curve === 'swoop') {
        const c1x = x1 + dx / 3 + nx * bend, c1y = y1 + dy / 3 + ny * bend, c2x = x1 + (2 * dx) / 3 - nx * bend, c2y = y1 + (2 * dy) / 3 - ny * bend;
        path = `M ${x1} ${y1} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${x2} ${y2}`;
        endAngle = Math.atan2(y2 - c2y, x2 - c2x);
      } else path = `M ${x1} ${y1} L ${x2} ${y2}`;
      const hl = Math.max(10, bw * 3.2);
      const a1 = endAngle + Math.PI * 0.82, a2 = endAngle - Math.PI * 0.82;
      head = `M ${x2 + Math.cos(a1) * hl} ${y2 + Math.sin(a1) * hl} L ${x2} ${y2} L ${x2 + Math.cos(a2) * hl} ${y2 + Math.sin(a2) * hl}`;
    }
    return (
      <div ref={ref} style={{ width: '100%', height: '100%' }}>
        <svg width={w} height={h} style={{ overflow: 'visible', display: 'block' }}>
          <path d={path} pathLength={1} strokeDasharray={draw < 1 ? '1 1' : undefined} strokeDashoffset={draw < 1 ? 1 - draw : undefined} fill={shape === 'freeform' && a.backgroundColor ? a.backgroundColor : 'none'} fillOpacity={draw} stroke={color} strokeWidth={bw} strokeLinecap="round" strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 3px ${color}66)` }} />
          {head && <path d={head} fill="none" stroke={color} strokeWidth={bw} strokeLinecap="round" strokeLinejoin="round" opacity={draw >= 0.97 ? 1 : 0} />}
        </svg>
      </div>
    );
  }
  const radius = shape === 'circle' ? '50%' : shape === 'rounded' ? Number(a.borderRadius ?? 10) : 0;
  const pulse = a.pulse ?? !a.backgroundColor;
  if (draw < 1) {
    const i = bw / 2, rr = shape === 'rounded' ? Math.min(Number(a.borderRadius ?? 10), w / 2, h / 2) : 0;
    return (
      <div ref={ref} style={{ width: '100%', height: '100%' }}>
        <svg width={w} height={h} style={{ display: 'block', overflow: 'visible' }}>
          {shape === 'circle'
            ? <ellipse cx={w / 2} cy={h / 2} rx={Math.max(0, w / 2 - i)} ry={Math.max(0, h / 2 - i)} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} fill="none" stroke={color} strokeWidth={bw} transform={`rotate(-90 ${w / 2} ${h / 2})`} />
            : <rect x={i} y={i} width={Math.max(0, w - bw)} height={Math.max(0, h - bw)} rx={rr} pathLength={1} strokeDasharray="1 1" strokeDashoffset={1 - draw} fill="none" stroke={color} strokeWidth={bw} />}
        </svg>
      </div>
    );
  }
  return (
    <div ref={ref} className="ivp-hotspot" style={{
      width: '100%', height: '100%', boxSizing: 'border-box', borderRadius: radius, border: `${bw}px solid ${color}`, background: a.backgroundColor || 'transparent',
      boxShadow: `0 0 8px ${color}88, inset 0 0 6px ${color}55`, position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
      animation: a.blink ? 'ivp-hotspot-blink 1.6s ease-in-out infinite' : undefined, ['--ivp-blink' as string]: `${color}4d`,
    }}>
      {pulse && <span style={{ position: 'absolute', inset: -bw, borderRadius: radius, border: `2px solid ${color}`, animation: 'ivp-hotspot-pulse 1.8s ease-out infinite', pointerEvents: 'none' }} />}
      {a.text && <span style={{ color: a.textColor, fontWeight: 700, fontSize: '3cqh', textShadow: '0 1px 3px rgba(0,0,0,.8)', textAlign: 'center', padding: 4 }}>{a.text}</span>}
    </div>
  );
}

function QuizOverlay({ o, a, ctx }: { o: Overlay; a: Record<string, any>; ctx: RenderCtx }) {
  const answers: { id?: string; text: string; keywords?: string; correct?: boolean; action?: string; actionTarget?: string; actionTargetTime?: number; feedback?: string; set?: Record<string, unknown> }[] = a.answers ?? [];
  const qt = a.questionType ?? 'multipleChoice';
  const [sel, setSel] = useState<number[]>([]);
  const [text, setText] = useState('');
  const [rating, setRating] = useState(0);
  const result = ctx.answered[o.id] as { picked: number[]; correct: boolean | null; feedback: string; action: Action; continued?: boolean } | undefined;
  const accent = a.accentColor ?? '#2196f3';
  const disabled = ctx.editing || !!result;

  const submit = (pick: number[] = sel, rate: number = rating) => {
    if (ctx.editing) return;
    const sel = pick, rating = rate;
    let correct: boolean | null = null;
    let action: Action;
    let feedback = '';
    let answerTexts: string[] = [];
    if (qt === 'multipleChoice') {
      const ans = answers[sel[0]];
      if (!ans) return;
      correct = answers.some((x) => x.correct) ? !!ans.correct : null;
      action = quizAction(ans); feedback = ans.feedback ?? ''; answerTexts = [ans.text];
    } else if (qt === 'multiSelect') {
      if (!sel.length) return;
      const correctSet = answers.map((x, i) => (x.correct ? i : -1)).filter((i) => i >= 0);
      correct = correctSet.length ? correctSet.length === sel.length && correctSet.every((i) => sel.includes(i)) : null;
      action = quizAction(a.onAnswered); feedback = a.onAnswered?.feedback ?? ''; answerTexts = sel.map((i) => answers[i].text);
    } else if (qt === 'freeText') {
      if (!text.trim()) return;
      action = quizAction(a.onAnswered); feedback = a.onAnswered?.feedback ?? ''; answerTexts = [text.trim()];
    } else {
      if (!rating) return;
      action = quizAction(a.onAnswered); feedback = a.onAnswered?.feedback ?? ''; answerTexts = [String(rating)];
    }
    const r = { picked: sel, correct, feedback, action, continued: false };
    ctx.setAnswered(o.id, r);
    ctx.onQuiz(o, { answers: answerTexts, correct, value: qt === 'rating' ? rating : undefined, action });
    if (!a.showResult || (!feedback && correct === null)) { ctx.setAnswered(o.id, { ...r, continued: true }); ctx.onActions([action], o); }
  };
  // Spoken answers: pick the matching option (or rating) and submit it.
  const voiceOn = !!a.voiceInput && !ctx.editing && !result && ['multipleChoice', 'multiSelect', 'rating'].includes(qt);
  const voice = useSpeechAnswer(a.voiceLang || 'en-IN', (alts) => {
    if (qt === 'rating') {
      const n = matchRating(alts, a.ratingScale ?? 5);
      if (!n) return false;
      setRating(n); submit([], n); return true;
    }
    const i = matchAnswer(alts, answers);
    if (i < 0) return false;
    setSel([i]); submit([i]); return true;
  });
  const { listen, stop } = voice;
  useEffect(() => {
    if (voiceOn && a.voiceAutoStart !== false) { const t = setTimeout(listen, 400); return () => clearTimeout(t); }
    return undefined;
  }, [voiceOn]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (result) stop(); }, [result, stop]);

  const cont = () => { if (!result) return; ctx.setAnswered(o.id, { ...result, continued: true }); ctx.onActions([result.action], o); };
  const skip = () => { ctx.setAnswered(o.id, { picked: [], correct: null, feedback: '', action: { type: 'play' }, continued: true }); ctx.onActions([{ type: 'play' }], o); };

  const btn = (active: boolean, extra?: CSSProperties): CSSProperties => ({
    display: 'block', width: '100%', textAlign: 'left', margin: '0.5em 0', padding: '0.6em 0.9em', borderRadius: 8, fontSize: '1em', fontFamily: 'inherit',
    border: `2px solid ${active ? accent : 'rgba(127,127,127,.45)'}`, background: active ? `${accent}33` : 'transparent', color: 'inherit', cursor: disabled ? 'default' : 'pointer', ...extra,
  });
  return (
    <div style={{ width: '100%', height: '100%', boxSizing: 'border-box', background: a.backgroundColor, color: a.textColor, borderRadius: 12, padding: '1em 1.2em', overflow: 'auto', fontSize: `${a.fontSize ?? 3.2}cqh`, boxShadow: '0 1cqmin 4cqmin rgba(0,0,0,.5)' }}>
      <div style={{ fontWeight: 700, fontSize: '1.2em', marginBottom: '0.5em' }}>{a.question}</div>
      {(qt === 'multipleChoice' || qt === 'multiSelect') && answers.map((ans, i) => {
        const picked = (result?.picked ?? sel).includes(i);
        const show = result && a.showResult && answers.some((x) => x.correct);
        const extra: CSSProperties = show ? (ans.correct ? { borderColor: '#4caf50', background: '#4caf5033' } : picked ? { borderColor: '#f44336', background: '#f4433633' } : {}) : {};
        return (
          <button key={ans.id ?? i} disabled={disabled} style={btn(picked, extra)}
            onClick={() => setSel(qt === 'multiSelect' ? (sel.includes(i) ? sel.filter((x) => x !== i) : [...sel, i]) : [i])}>
            {qt === 'multiSelect' ? (picked ? '☑ ' : '☐ ') : ''}{ans.text}{show && ans.correct ? ' ✓' : ''}
          </button>
        );
      })}
      {qt === 'freeText' && (
        <textarea disabled={disabled} value={text} onChange={(e) => setText(e.target.value)} rows={3} placeholder="Your answer…"
          style={{ width: '100%', boxSizing: 'border-box', fontSize: '1em', fontFamily: 'inherit', padding: '0.5em', borderRadius: 8, border: '1px solid rgba(127,127,127,.5)', background: 'rgba(255,255,255,.08)', color: 'inherit' }} />
      )}
      {qt === 'rating' && (
        <div style={{ display: 'flex', gap: '0.4em', flexWrap: 'wrap', margin: '0.5em 0' }}>
          {Array.from({ length: a.ratingScale ?? 5 }, (_, i) => i + 1).map((n) => (
            <button key={n} disabled={disabled} onClick={() => setRating(n)} style={{ ...btn(n <= rating), width: '2.4em', textAlign: 'center', margin: 0, padding: '0.4em 0' }}>{n}</button>
          ))}
        </div>
      )}
      {result && !result.continued && (
        <div style={{ marginTop: '0.6em' }}>
          {result.correct !== null && <div style={{ fontWeight: 700, color: result.correct ? '#66bb6a' : '#ef5350' }}>{result.correct ? 'Correct!' : 'Not quite.'}</div>}
          {result.feedback && <div style={{ margin: '0.3em 0' }}>{result.feedback}</div>}
          <button onClick={cont} style={{ ...btn(true), textAlign: 'center', background: accent, color: '#fff', border: 'none' }}>Continue</button>
        </div>
      )}
      {!result && (
        <div style={{ display: 'flex', gap: '0.5em', marginTop: '0.4em' }}>
          <button onClick={() => submit()} disabled={ctx.editing} style={{ ...btn(true), textAlign: 'center', background: accent, color: '#fff', border: 'none', flex: 1 }}>{a.submitLabel || 'Submit'}</button>
          {a.allowSkip && <button onClick={skip} disabled={ctx.editing} style={{ ...btn(false), textAlign: 'center', width: 'auto' }}>Skip</button>}
        </div>
      )}
      {a.voiceInput && !result && voice.state !== 'unsupported' && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6em', marginTop: '0.6em', fontSize: '0.85em' }}>
          <button onClick={listen} disabled={ctx.editing || voice.state === 'listening'} aria-label="Answer by voice"
            style={{ ...btn(voice.state === 'listening'), width: 'auto', margin: 0, padding: '0.35em 0.8em', textAlign: 'center', whiteSpace: 'nowrap' }}>
            {voice.state === 'listening' ? '● Listening…' : '🎤 Speak'}
          </button>
          <span style={{ opacity: 0.8 }}>
            {voice.state === 'listening' ? 'Say your answer now'
              : voice.state === 'nomatch' ? (voice.heard ? `Heard "${voice.heard}". Please try again or tap an answer.` : 'Didn\'t catch that. Try again or tap an answer.')
              : voice.state === 'error' ? 'Microphone unavailable. Please tap an answer.'
              : 'Answer by voice or tap'}
          </span>
        </div>
      )}
      {result?.continued && <div style={{ opacity: 0.7, marginTop: '0.5em' }}>Answered ✓</div>}
    </div>
  );
}

function FormOverlay({ o, a, ctx }: { o: Overlay; a: Record<string, any>; ctx: RenderCtx }) {
  const fields: { id: string; label: string; type: string; required?: boolean }[] = a.fields ?? [];
  const [vals, setVals] = useState<Record<string, string>>({});
  const [err, setErr] = useState('');
  const done = ctx.answered[o.id] as { continued?: boolean } | undefined;
  const accent = a.accentColor ?? '#2196f3';
  const submit = () => {
    if (ctx.editing) return;
    for (const f of fields) {
      const v = (vals[f.id] ?? '').trim();
      if (f.required && !v) return setErr(`${f.label} is required`);
      if (f.type === 'email' && v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return setErr('Enter a valid email');
    }
    setErr('');
    ctx.setAnswered(o.id, { continued: false });
    ctx.onForm(o, Object.fromEntries(fields.map((f) => [f.label, (vals[f.id] ?? '').trim()])));
  };
  const input: CSSProperties = { width: '100%', boxSizing: 'border-box', fontSize: '1em', fontFamily: 'inherit', padding: '0.5em', borderRadius: 6, border: '1px solid rgba(127,127,127,.5)', background: 'rgba(127,127,127,.08)', color: 'inherit', marginTop: '0.2em' };
  const b: CSSProperties = { flex: 1, padding: '0.6em', borderRadius: 8, border: 'none', background: accent, color: '#fff', fontSize: '1em', cursor: 'pointer', fontFamily: 'inherit' };
  return (
    <div style={{ width: '100%', height: '100%', boxSizing: 'border-box', background: a.backgroundColor, color: a.textColor, borderRadius: 12, padding: '1em 1.2em', overflow: 'auto', fontSize: `${a.fontSize ?? 3}cqh`, boxShadow: '0 1cqmin 4cqmin rgba(0,0,0,.5)' }}>
      <div style={{ fontWeight: 700, fontSize: '1.25em', marginBottom: '0.5em' }}>{a.title}</div>
      {done ? (
        <>
          <div style={{ margin: '0.5em 0' }}>{a.thankYou}</div>
          {!done.continued && <button style={{ ...b, width: '100%' }} onClick={() => { ctx.setAnswered(o.id, { continued: true }); ctx.onActions([{ type: 'play' }], o); }}>Continue</button>}
        </>
      ) : (
        <>
          {fields.map((f) => (
            <label key={f.id} style={{ display: 'block', margin: '0.45em 0' }}>
              {f.label}{f.required ? ' *' : ''}
              {f.type === 'textarea'
                ? <textarea rows={2} style={input} disabled={ctx.editing} value={vals[f.id] ?? ''} onChange={(e) => setVals({ ...vals, [f.id]: e.target.value })} />
                : <input type={f.type} style={input} disabled={ctx.editing} value={vals[f.id] ?? ''} onChange={(e) => setVals({ ...vals, [f.id]: e.target.value })} />}
            </label>
          ))}
          {err && <div style={{ color: '#e53935', fontSize: '0.9em' }}>{err}</div>}
          <div style={{ display: 'flex', gap: '0.5em', marginTop: '0.6em' }}>
            <button style={b} onClick={submit} disabled={ctx.editing}>{a.submitLabel || 'Send'}</button>
            {a.allowSkip && <button style={{ ...b, background: 'transparent', color: 'inherit', border: '1px solid rgba(127,127,127,.5)' }} disabled={ctx.editing}
              onClick={() => { ctx.setAnswered(o.id, { continued: true }); ctx.onActions([{ type: 'play' }], o); }}>Skip</button>}
          </div>
        </>
      )}
    </div>
  );
}

function SyncedMedia({ o, a, ctx, kind }: { o: Overlay; a: Record<string, any>; ctx: RenderCtx; kind: 'video' | 'audio' }) {
  const ref = useRef<HTMLVideoElement & HTMLAudioElement>(null);
  const sync = a.syncWithVideo !== false;
  useEffect(() => {
    const el = ref.current;
    if (!el || !sync) return;
    const want = Math.max(0, ctx.time - o.start);
    if (Math.abs(el.currentTime - want) > 0.35) el.currentTime = want;
    if (ctx.playing && !ctx.editing && ctx.time >= o.start && ctx.time <= o.end) { if (el.paused) el.play().catch(() => undefined); }
    else if (!el.paused) el.pause();
  }, [ctx.time, ctx.playing, ctx.editing, o.start, o.end, sync]);
  useEffect(() => () => ref.current?.pause(), []);
  if (!a.src) return <Placeholder text={`Choose a ${kind} file`} />;
  if (kind === 'audio') {
    return <audio ref={ref} src={a.src} controls={a.controls && !a.hiddenPlayer} loop={a.loop} style={{ width: '100%', height: '100%', display: a.hiddenPlayer ? 'none' : 'block', pointerEvents: ctx.editing ? 'none' : 'auto' }} />;
  }
  return <video ref={ref} src={a.src} controls={a.controls} muted={a.muted} loop={a.loop} playsInline style={{ width: '100%', height: '100%', objectFit: 'contain', background: '#000', borderRadius: 6, pointerEvents: ctx.editing ? 'none' : 'auto' }} />;
}

const wikiCache = new Map<string, Promise<{ title: string; extract: string; thumbnail?: { source: string }; content_urls?: { desktop: { page: string } } } | null>>();

function WikipediaOverlay({ a, editing }: { a: Record<string, any>; editing: boolean }) {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchWiki>>>(null);
  function fetchWiki(lang: string, title: string) {
    const key = `${lang}:${title}`;
    if (!wikiCache.has(key)) {
      wikiCache.set(key, fetch(`https://${encodeURIComponent(lang)}.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
    }
    return wikiCache.get(key)!;
  }
  useEffect(() => {
    let live = true;
    if (a.title) fetchWiki(/^[a-z-]{2,12}$/.test(a.lang) ? a.lang : 'en', a.title).then((d) => live && setData(d));
    return () => { live = false; };
  }, [a.title, a.lang]);
  return (
    <div style={{ width: '100%', height: '100%', boxSizing: 'border-box', background: '#fff', color: '#202122', borderRadius: 8, padding: '0.8em', overflow: 'auto', fontSize: '2.4cqh', fontFamily: 'Georgia, serif' }}>
      {!data ? <div>Loading Wikipedia…</div> : (
        <>
          {a.showImage && data.thumbnail && <img src={data.thumbnail.source} alt="" style={{ float: 'right', maxWidth: '40%', maxHeight: '12cqh', marginLeft: 8, borderRadius: 4 }} />}
          <div style={{ fontWeight: 700, fontSize: '1.3em', marginBottom: 4 }}>{data.title}</div>
          <div style={{ lineHeight: 1.4 }}>{data.extract}</div>
          {data.content_urls && <a href={data.content_urls.desktop.page} target="_blank" rel="noopener noreferrer" style={{ pointerEvents: editing ? 'none' : 'auto', fontFamily: 'sans-serif', fontSize: '0.85em' }}>Read on Wikipedia →</a>}
        </>
      )}
    </div>
  );
}

function CounterOverlay({ o, a, ctx }: { o: Overlay; a: Record<string, any>; ctx: RenderCtx }) {
  const from = Number(a.from ?? 0), to = Number(a.to ?? 100), dec = Number(a.decimals ?? 0);
  const p = ease(a.ease ?? 'power2Out', ((ctx.time - o.start) * 1000) / Math.max(1, Number(a.duration ?? 1500)));
  const value = from + (to - from) * p;
  const style: CSSProperties = { width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: a.align === 'left' ? 'flex-start' : a.align === 'right' ? 'flex-end' : 'center', color: a.color, fontSize: `${a.fontSize ?? 9}cqh`, fontWeight: a.weight ?? 700, fontVariantNumeric: 'tabular-nums', textShadow: '0 0.3cqmin 1cqmin rgba(0,0,0,.5)', whiteSpace: 'nowrap' };
  if (a.style === 'roll') {
    const final = Math.abs(to).toFixed(dec);
    const intLen = final.split('.')[0].length;
    const chars = Math.abs(value).toFixed(dec).padStart(final.length, '0').split('');
    return (
      <div style={style}>
        {a.prefix}{value < 0 ? '-' : ''}
        {chars.map((c, i) => {
          if (c === '.') return <span key={i}>.</span>;
          const place = intLen - 1 - i + (i > intLen ? 1 : 0);
          const digit = (Math.abs(value) / 10 ** place) % 10;
          return (
            <span key={i} style={{ display: 'inline-block', height: '1.15em', overflow: 'hidden', verticalAlign: 'bottom' }}>
              <span style={{ display: 'flex', flexDirection: 'column', transform: `translateY(${-digit * 1.15}em)`, lineHeight: '1.15em' }}>
                {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0].map((d, k) => <span key={k}>{d}</span>)}
              </span>
            </span>
          );
        })}
        {a.suffix}
      </div>
    );
  }
  return <div style={style}>{a.prefix}{value.toLocaleString(undefined, { minimumFractionDigits: dec, maximumFractionDigits: dec })}{a.suffix}</div>;
}

export const parseChartData = (s: string) => String(s ?? '').split('\n').map((l) => {
  if (!l.trim()) return null;
  const i = Math.max(l.lastIndexOf(':'), l.lastIndexOf('='));
  return i < 0 ? { label: '', value: Number(l.trim()) } : { label: l.slice(0, i).trim(), value: Number(l.slice(i + 1).trim().replace(/[ ,](?=\d{3}\b)/g, '')) };
}).filter((x): x is { label: string; value: number } => !!x && !isNaN(x.value));

function ChartOverlay({ o, a, ctx }: { o: Overlay; a: Record<string, any>; ctx: RenderCtx }) {
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const data = parseChartData(a.data);
  const p = ease('power2Out', ((ctx.time - o.start) * 1000) / Math.max(1, Number(a.duration ?? 1200)));
  const max = Math.max(1, ...data.map((d) => d.value));
  const color = a.color ?? '#2196f3';
  const titleH = a.title ? h * 0.14 : 0;
  const fs = Math.max(9, h * 0.06);
  const ph = h - titleH - fs * 2.2;
  let body: JSX.Element | null = null;
  const palette = [color, '#ff9800', '#4caf50', '#e91e63', '#9c27b0', '#00bcd4', '#ffc107', '#795548'];
  const kind = a.chartType === 'bars' ? 'bar' : a.chartType === 'ring' ? 'progress' : a.chartType ?? 'bar';
  const unit = a.unit ?? '';
  const showValues = a.showValues !== false;
  const hl = Number(a.highlight ?? -1);
  const hlColor = a.highlightColor || '#ffca28';
  if (kind === 'line') {
    const pts = data.map((d, i) => [fs + (i / Math.max(1, data.length - 1)) * (w - fs * 2), titleH + ph - (d.value / max) * ph * 0.9 + fs * 0.5]);
    const len = pts.reduce((acc, pt, i) => (i ? acc + Math.hypot(pt[0] - pts[i - 1][0], pt[1] - pts[i - 1][1]) : 0), 0);
    body = (
      <>
        <polyline points={pts.map((pt) => pt.join(',')).join(' ')} fill="none" stroke={color} strokeWidth={Math.max(2, h * 0.012)} strokeDasharray={len} strokeDashoffset={len * (1 - p)} strokeLinejoin="round" />
        {pts.map((pt, i) => <g key={i} opacity={p >= i / Math.max(1, data.length - 1) ? 1 : 0}><circle cx={pt[0]} cy={pt[1]} r={h * (i === hl ? 0.028 : 0.015)} fill={i === hl ? hlColor : color} />{showValues && <text x={pt[0]} y={pt[1] - fs * 0.7} fontSize={fs} textAnchor="middle" fill={a.textColor} fontWeight={i === hl ? 700 : 400}>{data[i].value}{unit}</text>}<text x={pt[0]} y={h - fs * 0.6} fontSize={fs} textAnchor="middle" fill={a.textColor}>{data[i].label}</text></g>)}
      </>
    );
  } else if (kind === 'donut' || kind === 'progress') {
    const r = Math.min(w, ph + fs) * 0.38, cx = w / 2, cy = titleH + (h - titleH) / 2, sw = r * 0.35, C = 2 * Math.PI * r;
    if (kind === 'progress') {
      const v = data[0]?.value ?? 0, frac = Math.min(1, v / Math.max(1, Number(a.max ?? 100)));
      body = (
        <>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(127,127,127,.3)" strokeWidth={sw} />
          <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={C} strokeDashoffset={C * (1 - frac * p)} transform={`rotate(-90 ${cx} ${cy})`} strokeLinecap="round" />
          <text x={cx} y={cy} fontSize={r * 0.5} fill={a.textColor} textAnchor="middle" dominantBaseline="central" fontWeight={700}>{Math.round(v * p)}{unit}</text>
          {data[0]?.label && <text x={cx} y={cy + r * 0.45} fontSize={r * 0.2} fill={a.textColor} textAnchor="middle">{data[0].label}</text>}
        </>
      );
    } else {
      const total = data.reduce((s, d) => s + d.value, 0) || 1;
      let acc = 0;
      body = (
        <>
          {data.map((d, i) => {
            const frac = (d.value / total) * p;
            const el = <circle key={i} cx={cx - r * 0.5} cy={cy} r={r} fill="none" stroke={i === hl ? hlColor : palette[i % palette.length]} strokeWidth={i === hl ? sw * 1.25 : sw} strokeDasharray={`${frac * C} ${C}`} strokeDashoffset={-acc * C} transform={`rotate(-90 ${cx - r * 0.5} ${cy})`} />;
            acc += frac;
            return el;
          })}
          {data.map((d, i) => <text key={`l${i}`} x={cx + r * 0.75} y={cy - r + i * fs * 1.4 + fs} fontSize={fs} fill={a.textColor}><tspan fill={i === hl ? hlColor : palette[i % palette.length]}>■ </tspan>{d.label}{showValues ? `: ${d.value}${unit}` : ''}</text>)}
        </>
      );
    }
  } else {
    const bw = (w - fs) / Math.max(1, data.length);
    body = (
      <>
        {data.map((d, i) => {
          const bh = (d.value / max) * ph * 0.85 * p;
          const x = fs / 2 + i * bw + bw * 0.15;
          return (
            <g key={i}>
              <rect x={x} y={titleH + ph - bh + fs * 0.8} width={bw * 0.7} height={bh} fill={i === hl ? hlColor : color} rx={3} />
              {showValues && <text x={x + bw * 0.35} y={titleH + ph - bh + fs * 0.5} fontSize={fs} fill={a.textColor} textAnchor="middle" opacity={p} fontWeight={i === hl ? 700 : 400}>{Math.round(d.value * p)}{unit}</text>}
              <text x={x + bw * 0.35} y={h - fs * 0.5} fontSize={fs} fill={a.textColor} textAnchor="middle">{d.label}</text>
            </g>
          );
        })}
      </>
    );
  }
  return (
    <div ref={ref} style={{ width: '100%', height: '100%', background: a.backgroundColor, borderRadius: 8 }}>
      <svg width={w} height={h} style={{ display: 'block' }}>
        {a.title && <text x={w / 2} y={titleH * 0.7} fontSize={titleH * 0.6} fill={a.textColor} textAnchor="middle" fontWeight={700}>{a.title}</text>}
        {body}
      </svg>
    </div>
  );
}

export const parseClicks = (c: unknown): number[] =>
  Array.isArray(c) ? c.map(Number).filter((n) => !isNaN(n)) : String(c ?? '').split(/[,;\s]+/).map(Number).filter((n) => !isNaN(n) && String(n) !== '');

function CursorOverlay({ o, a, ctx }: { o: Overlay; a: Record<string, any>; ctx: RenderCtx }) {
  const local = ctx.time - o.start;
  const ripple = parseClicks(a.clicks).map((c) => local - c).find((d) => d >= 0 && d < 0.6);
  return (
    <div style={{ width: '100%', height: '100%', position: 'relative' }}>
      {ripple !== undefined && (
        <span style={{ position: 'absolute', left: '15%', top: '10%', width: '300%', aspectRatio: '1', borderRadius: '50%', border: `3px solid ${a.color}`, transform: `translate(-50%,-50%) scale(${0.2 + ripple * 2.4})`, opacity: 1 - ripple / 0.6, pointerEvents: 'none' }} />
      )}
      <svg viewBox="0 0 24 36" width="100%" height="100%" preserveAspectRatio="xMinYMin meet" style={{ filter: 'drop-shadow(0 2px 2px rgba(0,0,0,.5))', transform: ripple !== undefined && ripple < 0.15 ? 'scale(.88)' : undefined, transformOrigin: '10% 10%' }}>
        {a.style === 'hand'
          ? <path d="M9 2c1.1 0 2 .9 2 2v9l1-.2V9c0-1.1.9-2 2-2s2 .9 2 2v4l1 .1V11c0-1.1.9-2 2-2s2 .9 2 2v10c0 6-4 11-9 11s-8-3-10-7l-3-7c-.5-1.2 0-2.5 1.2-3s2.3 0 2.9 1L7 21V4c0-1.1.9-2 2-2z" fill={a.color} stroke={a.outlineColor} strokeWidth="1.3" />
          : <path d="M2 2 L2 28 L9 21 L14 33 L18 31 L13 20 L22 20 Z" fill={a.color} stroke={a.outlineColor} strokeWidth="1.6" strokeLinejoin="round" />}
      </svg>
    </div>
  );
}

const Placeholder = ({ text }: { text: string }) => (
  <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,.45)', color: '#fff', border: '2px dashed rgba(255,255,255,.5)', borderRadius: 6, fontSize: '2.2cqh', textAlign: 'center', padding: 6, boxSizing: 'border-box' }}>{text}</div>
);

/** Attribute values with viewer-variable bindings applied (stored values are the fallback). */
export function boundAttributes(o: Overlay, vars: Variables, editing: boolean) {
  // Type defaults fill attributes that imported or older data does not have.
  const base = { ...(TYPE_MAP[o.type]?.defaults ?? {}), ...o.attributes };
  if (editing || !o.bindings) return base;
  const out = { ...base };
  for (const [attr, name] of Object.entries(o.bindings)) {
    const v = vars[name];
    if (v !== undefined && v !== null && v !== '') out[attr] = v;
  }
  return out;
}

/** "example.com/x" → "https://example.com/x"; anything that is not http(s) is refused. */
export function normalizeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  let u = raw.trim();
  if (!/^[a-z][a-z0-9+.-]*:/i.test(u)) u = `https://${u.replace(/^\/+/, '')}`;
  try {
    const p = new URL(u);
    return p.protocol === 'https:' || p.protocol === 'http:' ? p.href : null;
  } catch { return null; }
}

const isYouTube = (u: string) => /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com)$/i.test(new URL(u).hostname);

/** A clickable link: no preview, only the name; a click opens the URL in a new tab (and pauses the video). */
function LinkCard({ o, a, ctx }: { o: Overlay; a: Record<string, any>; ctx: RenderCtx }) {
  const url = normalizeUrl(a.url);
  const host = url ? new URL(url).hostname.replace(/^www\./, '') : '';
  const yt = url ? isYouTube(url) : false;
  const label = (a.name && String(a.name).trim()) || (yt ? 'Watch on YouTube' : host) || 'Add a URL';
  const open = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (ctx.editing || !url) return;
    ctx.onActions([{ type: 'openUrl', target: url }], o);
  };
  return (
    <a href={url ?? undefined} target="_blank" rel="noopener noreferrer" onClick={(e) => { e.preventDefault(); open(e); }} className="ivp-btn"
      title={url ?? 'Add a URL in the settings'}
      style={{
        width: '100%', height: '100%', boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: '0.6em', padding: '0 0.9em',
        borderRadius: '0.6em', background: a.color || '#fff', color: a.textColor || '#111827', textDecoration: 'none',
        fontSize: '3.4cqh', fontWeight: 600, boxShadow: '0 0.4cqmin 1.6cqmin rgba(0,0,0,.35)', cursor: ctx.editing ? 'inherit' : 'pointer', overflow: 'hidden',
        opacity: url ? 1 : 0.75,
      }}>
      <span style={{ flexShrink: 0, width: '1.6em', height: '1.6em', borderRadius: '0.35em', display: 'grid', placeItems: 'center', background: yt ? '#ff0000' : 'rgba(99,102,241,.15)', color: yt ? '#fff' : '#6366f1' }}>
        {yt
          ? <svg viewBox="0 0 24 24" width="62%" height="62%" fill="currentColor"><path d="M8 5v14l11-7z" /></svg>
          : <svg viewBox="0 0 24 24" width="62%" height="62%" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M10 14a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1" /><path d="M14 10a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1" /></svg>}
      </span>
      <span style={{ minWidth: 0, display: 'flex', flexDirection: 'column', lineHeight: 1.15 }}>
        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>
        {host && label !== host && <span style={{ fontSize: '0.7em', fontWeight: 400, opacity: 0.65, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{host}</span>}
      </span>
      <svg viewBox="0 0 24 24" style={{ marginLeft: 'auto', flexShrink: 0, width: '1em', height: '1em', opacity: 0.6 }} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" /></svg>
    </a>
  );
}

export default function OverlayContent({ o, ctx }: { o: Overlay; ctx: RenderCtx }) {
  const a = boundAttributes(o, ctx.vars, ctx.editing);
  switch (o.type) {
    case 'text': return <TextOverlay o={o} a={a} ctx={ctx} />;
    case 'button': return <ButtonOverlay a={a} />;
    case 'hotspot': return <HotspotOverlay a={a} draw={strokeProgress(o, ctx.time)} />;
    case 'quiz': return <QuizOverlay o={o} a={a} ctx={ctx} />;
    case 'form': return <FormOverlay o={o} a={a} ctx={ctx} />;
    case 'image':
      return a.src
        ? <img src={a.src} alt={a.alt ?? ''} draggable={false} style={{ width: '100%', height: '100%', objectFit: a.fit ?? 'contain', borderRadius: a.radius ?? 0, boxShadow: a.shadow ? '0 1cqmin 3cqmin rgba(0,0,0,.5)' : undefined, display: 'block' }} />
        : <Placeholder text="Choose an image" />;
    case 'video': return <SyncedMedia o={o} a={a} ctx={ctx} kind="video" />;
    case 'audio': return <SyncedMedia o={o} a={a} ctx={ctx} kind="audio" />;
    case 'pdf': return a.src && /\.pdf($|\?)/i.test(a.src) ? <Frame src={a.src} editing={ctx.editing} title="PDF" /> : <Placeholder text="Choose a PDF" />;
    case 'youtube': {
      if (a.display !== 'embed') return <LinkCard o={o} a={a} ctx={ctx} />;
      const base = embedUrl(a.url, 'youtube');
      if (base === 'about:blank') return <Placeholder text="Paste a YouTube URL" />;
      return <Frame src={`${base}?start=${Number(a.start) || 0}${a.autoplay ? '&autoplay=1&mute=1' : ''}`} editing={ctx.editing} title="YouTube" />;
    }
    case 'vimeo': { const s = embedUrl(a.url, 'vimeo'); return s === 'about:blank' ? <Placeholder text="Paste a Vimeo URL" /> : <Frame src={s} editing={ctx.editing} title="Vimeo" />; }
    case 'embed': { const s = embedUrl(a.url, a.provider); return s === 'about:blank' ? <Placeholder text="Paste an embed URL" /> : <Frame src={s} editing={ctx.editing} title="Embed" />; }
    case 'webpage': return <Frame src={safeEmbed(a.url)} editing={ctx.editing} title="Web page" />;
    case 'wikipedia': return <WikipediaOverlay a={a} editing={ctx.editing} />;
    case 'location': {
      const lat = Number(a.lat), lon = Number(a.lon), z = Number(a.zoom ?? 13);
      const d = 180 / 2 ** z;
      const src = `https://www.openstreetmap.org/export/embed.html?bbox=${lon - d},${lat - d / 2},${lon + d},${lat + d / 2}&layer=mapnik&marker=${lat},${lon}`;
      return (
        <div style={{ width: '100%', height: '100%', position: 'relative' }}>
          <Frame src={src} editing={ctx.editing} title="Map" />
          {a.label && <div style={{ position: 'absolute', left: 6, top: 6, background: 'rgba(255,255,255,.9)', color: '#222', padding: '2px 8px', borderRadius: 4, fontSize: '2.2cqh', pointerEvents: 'none' }}>{a.label}</div>}
        </div>
      );
    }
    case 'html': return <div style={{ width: '100%', height: '100%', overflow: 'auto' }} dangerouslySetInnerHTML={{ __html: renderRichText(a.html ?? '', ctx.vars) }} />;
    case 'counter': return <CounterOverlay o={o} a={a} ctx={ctx} />;
    case 'chart': return <ChartOverlay o={o} a={a} ctx={ctx} />;
    case 'cursor': return <CursorOverlay o={o} a={a} ctx={ctx} />;
    default: {
      const R = ENGAGE_RENDERERS[o.type];
      return R ? <R o={o} a={a} ctx={ctx} /> : <Placeholder text={`Unknown type: ${o.type}`} />;
    }
  }
}
