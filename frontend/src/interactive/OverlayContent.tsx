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
import { clamp, safeEmbed } from './utils';
import { TYPE_MAP } from './overlayTypes';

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
}

/* ---------------- helpers ---------------- */

export function useBoxSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 100, h: 100 });
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setSize({ w: e.contentRect.width || 1, h: e.contentRect.height || 1 }));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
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

const shapeStyle = (shape: string): CSSProperties => {
  switch (shape) {
    case 'rectangle': return { borderRadius: 0 };
    case 'rounded': return { borderRadius: '1.5cqmin' };
    case 'pill': return { borderRadius: '999px' };
    case 'circle': return { borderRadius: '50%' };
    case 'bubble': return { borderRadius: '2cqmin', position: 'relative' };
    default: return {};
  }
};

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

function TextOverlay({ o, a, ctx }: { o: Overlay; a: Record<string, any>; ctx: RenderCtx }) {
  const html = useMemo(() => renderRichText(a.text ?? '', ctx.vars), [a.text, ctx.vars]);
  const reveal = a.animation?.text as { preset: string; duration?: number } | undefined;
  let rs: CSSProperties = {};
  if (reveal) {
    const p = clamp(((ctx.time - o.start) * 1000) / (reveal.duration ?? 1200), 0, 1);
    const e = ease('power2Out', p);
    rs = reveal.preset === 'typewriter' ? { clipPath: `inset(0 ${100 - p * 100}% 0 0)` }
      : reveal.preset === 'fadeUp' ? { opacity: e, transform: `translateY(${(1 - e) * 3}cqmin)` }
      : reveal.preset === 'pop' ? { opacity: e, transform: `scale(${0.6 + 0.4 * ease('backOut', p)})` }
      : reveal.preset === 'blurIn' ? { opacity: e, filter: `blur(${(1 - e) * 8}px)` }
      : reveal.preset === 'slideIn' ? { opacity: e, transform: `translateX(${(e - 1) * 5}cqmin)` }
      : { opacity: e };
  }
  const shape = a.shape ?? 'none';
  return (
    <div style={{
      width: '100%', height: '100%', boxSizing: 'border-box', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'center',
      background: shape === 'none' ? 'transparent' : a.backgroundColor, color: a.textColor, fontSize: `${a.fontSize ?? 5}cqh`,
      fontFamily: a.fontFamily && a.fontFamily !== 'inherit' ? a.fontFamily : undefined, textAlign: a.align ?? 'left', padding: `${a.padding ?? 2}cqmin`,
      border: a.borderWidth ? `${a.borderWidth}px solid ${a.borderColor || '#fff'}` : undefined,
      boxShadow: a.shadow ? '0 0.6cqmin 2cqmin rgba(0,0,0,.45)' : undefined, lineHeight: 1.25,
      ...shapeStyle(shape),
    }}>
      <div className="ivp-rich" style={rs} dangerouslySetInnerHTML={{ __html: html }} />
      {shape === 'bubble' && <span style={{ position: 'absolute', left: '15%', bottom: '-1.6cqmin', width: 0, height: 0, borderLeft: '1.6cqmin solid transparent', borderRight: '1.6cqmin solid transparent', borderTop: `1.8cqmin solid ${a.backgroundColor}` }} />}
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

function HotspotOverlay({ a }: { a: Record<string, any> }) {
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
          <path d={path} fill={shape === 'freeform' && a.backgroundColor ? a.backgroundColor : 'none'} stroke={color} strokeWidth={bw} strokeLinecap="round" strokeLinejoin="round" style={{ filter: `drop-shadow(0 0 3px ${color}66)` }} />
          {head && <path d={head} fill="none" stroke={color} strokeWidth={bw} strokeLinecap="round" strokeLinejoin="round" />}
        </svg>
      </div>
    );
  }
  const radius = shape === 'circle' ? '50%' : shape === 'rounded' ? Number(a.borderRadius ?? 10) : 0;
  const pulse = a.pulse ?? !a.backgroundColor;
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
  const answers: { id?: string; text: string; correct?: boolean; action?: string; actionTarget?: string; actionTargetTime?: number; feedback?: string; set?: Record<string, unknown> }[] = a.answers ?? [];
  const qt = a.questionType ?? 'multipleChoice';
  const [sel, setSel] = useState<number[]>([]);
  const [text, setText] = useState('');
  const [rating, setRating] = useState(0);
  const result = ctx.answered[o.id] as { picked: number[]; correct: boolean | null; feedback: string; action: Action; continued?: boolean } | undefined;
  const accent = a.accentColor ?? '#2196f3';
  const disabled = ctx.editing || !!result;

  const submit = () => {
    if (ctx.editing) return;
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
          <button onClick={submit} disabled={ctx.editing} style={{ ...btn(true), textAlign: 'center', background: accent, color: '#fff', border: 'none', flex: 1 }}>{a.submitLabel || 'Submit'}</button>
          {a.allowSkip && <button onClick={skip} disabled={ctx.editing} style={{ ...btn(false), textAlign: 'center', width: 'auto' }}>Skip</button>}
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
  const i = l.lastIndexOf(':');
  return i < 0 ? null : { label: l.slice(0, i).trim(), value: Number(l.slice(i + 1).trim()) };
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
  if (a.chartType === 'line') {
    const pts = data.map((d, i) => [fs + (i / Math.max(1, data.length - 1)) * (w - fs * 2), titleH + ph - (d.value / max) * ph * 0.9 + fs * 0.5]);
    const len = pts.reduce((acc, pt, i) => (i ? acc + Math.hypot(pt[0] - pts[i - 1][0], pt[1] - pts[i - 1][1]) : 0), 0);
    body = (
      <>
        <polyline points={pts.map((pt) => pt.join(',')).join(' ')} fill="none" stroke={color} strokeWidth={Math.max(2, h * 0.012)} strokeDasharray={len} strokeDashoffset={len * (1 - p)} strokeLinejoin="round" />
        {pts.map((pt, i) => <g key={i} opacity={p >= i / Math.max(1, data.length - 1) ? 1 : 0}><circle cx={pt[0]} cy={pt[1]} r={h * 0.015} fill={color} /><text x={pt[0]} y={h - fs * 0.6} fontSize={fs} textAnchor="middle" fill={a.textColor}>{data[i].label}</text></g>)}
      </>
    );
  } else if (a.chartType === 'donut' || a.chartType === 'progress') {
    const r = Math.min(w, ph + fs) * 0.38, cx = w / 2, cy = titleH + (h - titleH) / 2, sw = r * 0.35, C = 2 * Math.PI * r;
    if (a.chartType === 'progress') {
      const v = data[0]?.value ?? 0, frac = Math.min(1, v / Math.max(1, Number(a.max ?? 100)));
      body = (
        <>
          <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(127,127,127,.3)" strokeWidth={sw} />
          <circle cx={cx} cy={cy} r={r} fill="none" stroke={color} strokeWidth={sw} strokeDasharray={C} strokeDashoffset={C * (1 - frac * p)} transform={`rotate(-90 ${cx} ${cy})`} strokeLinecap="round" />
          <text x={cx} y={cy} fontSize={r * 0.5} fill={a.textColor} textAnchor="middle" dominantBaseline="central" fontWeight={700}>{Math.round(v * p)}{data[0]?.label ? '' : ''}</text>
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
            const el = <circle key={i} cx={cx - r * 0.5} cy={cy} r={r} fill="none" stroke={palette[i % palette.length]} strokeWidth={sw} strokeDasharray={`${frac * C} ${C}`} strokeDashoffset={-acc * C} transform={`rotate(-90 ${cx - r * 0.5} ${cy})`} />;
            acc += frac;
            return el;
          })}
          {data.map((d, i) => <text key={`l${i}`} x={cx + r * 0.75} y={cy - r + i * fs * 1.4 + fs} fontSize={fs} fill={a.textColor}><tspan fill={palette[i % palette.length]}>■ </tspan>{d.label}: {d.value}</text>)}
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
              <rect x={x} y={titleH + ph - bh + fs * 0.8} width={bw * 0.7} height={bh} fill={color} rx={3} />
              <text x={x + bw * 0.35} y={titleH + ph - bh + fs * 0.5} fontSize={fs} fill={a.textColor} textAnchor="middle" opacity={p}>{Math.round(d.value * p)}</text>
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

export default function OverlayContent({ o, ctx }: { o: Overlay; ctx: RenderCtx }) {
  const a = boundAttributes(o, ctx.vars, ctx.editing);
  switch (o.type) {
    case 'text': return <TextOverlay o={o} a={a} ctx={ctx} />;
    case 'button': return <ButtonOverlay a={a} />;
    case 'hotspot': return <HotspotOverlay a={a} />;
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
    default: return <Placeholder text={`Unknown type: ${o.type}`} />;
  }
}
