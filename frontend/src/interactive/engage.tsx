/**
 * "Engage & shop" overlays: spin the wheel, scratch card, copy coupon, countdown, product carousel,
 * variant picker, live poll, rating, before/after slider, contact buttons, add to calendar, tap to zoom.
 * Each one reports what the viewer did as an INTERACTION event and can store the result in a variable.
 */
import { CSSProperties, PointerEvent as RPointerEvent, ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Overlay } from '../api/types';
import type { Variables } from './conditions';
import type { RenderCtx } from './OverlayContent';
import { renderRichText, useBoxSize } from './OverlayContent';

type A = Record<string, any>;
interface P { o: Overlay; a: A; ctx: RenderCtx }

/* ---------------- shared helpers ---------------- */

/** "{name}" in a template is replaced by the viewer variable of that name. */
export const fillVars = (tpl: string, vars: Variables) =>
  String(tpl ?? '').replace(/\{(\w+)\}/g, (_, k) => { const v = vars[k]; return v === undefined || v === null ? '' : String(v); });

const lines = (s: unknown) => String(s ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
const cells = (l: string) => l.split('|').map((c) => c.trim());
const report = (ctx: RenderCtx, o: Overlay, data: Record<string, unknown>) => { if (!ctx.editing) ctx.onInteract?.(o, { kind: o.type, ...data }); };
const setVars = (ctx: RenderCtx, o: Overlay, kv: Record<string, unknown>) => {
  const set = Object.fromEntries(Object.entries(kv).filter(([k]) => !!k));
  if (!ctx.editing && Object.keys(set).length) ctx.onActions([{ type: '', set }], o);
};
const resume = (ctx: RenderCtx, o: Overlay) => ctx.onActions([{ type: 'play' }], o);
const pause = (ctx: RenderCtx, o: Overlay) => ctx.onActions([{ type: 'pause' }], o);
/** Per-overlay state that survives re-renders and is cleared when the viewer replays from before it. */
function useDone<T>(o: Overlay, ctx: RenderCtx): [T | undefined, (v: T) => void] {
  return [ctx.answered[o.id] as T | undefined, (v: T) => ctx.setAnswered(o.id, v)];
}

function Card({ a, ctx, children, style, pad = true }: { a: A; ctx: RenderCtx; children: ReactNode; style?: CSSProperties; pad?: boolean }) {
  return (
    <div style={{
      width: '100%', height: '100%', boxSizing: 'border-box', background: a.backgroundColor, color: a.textColor, borderRadius: a.radius ?? 14,
      padding: pad ? '0.8em 1em' : 0, fontSize: `${a.fontSize ?? 3}cqh`, boxShadow: a.backgroundColor && a.backgroundColor !== 'transparent' ? '0 1cqmin 4cqmin rgba(0,0,0,.35)' : undefined,
      display: 'flex', flexDirection: 'column', overflow: 'hidden', fontFamily: 'inherit', pointerEvents: ctx.editing ? 'none' : 'auto', ...style,
    }}>{children}</div>
  );
}
const Title = ({ children, a }: { children: ReactNode; a: A }) => children ? <div style={{ fontWeight: 700, fontSize: '1.15em', marginBottom: '0.45em', lineHeight: 1.2, color: a.titleColor || 'inherit' }}>{children}</div> : null;
const btn = (bg: string, fg = '#fff', extra: CSSProperties = {}): CSSProperties => ({
  border: 'none', background: bg, color: fg, borderRadius: 999, padding: '0.55em 1.1em', fontSize: '1em', fontWeight: 700, fontFamily: 'inherit',
  cursor: 'pointer', boxShadow: '0 0.3cqmin 1cqmin rgba(0,0,0,.25)', whiteSpace: 'nowrap', ...extra,
});
function Continue({ o, ctx, a }: { o: Overlay; ctx: RenderCtx; a: A }) {
  if (ctx.editing || ctx.playing) return null;
  return <button style={btn('transparent', a.textColor ?? 'inherit', { boxShadow: 'none', border: '1px solid currentColor', marginTop: '0.5em', alignSelf: 'center', fontSize: '0.85em', opacity: 0.85 })} onClick={() => resume(ctx, o)}>Continue ▶</button>;
}
const openLink = (url: string) => {
  if (!url) return;
  if (/^(tel|mailto|sms):/i.test(url)) { window.location.href = url; return; }
  if (/^https?:\/\//i.test(url)) window.open(url, '_blank', 'noopener,noreferrer');
};
const money = (s: string) => Number(String(s).replace(/[^0-9.]/g, '')) || 0;

/* ---------------- 1. Spin the wheel ---------------- */

export function WheelOverlay({ o, a, ctx }: P) {
  const segs = useMemo(() => lines(a.segments).map((l) => {
    const i = l.lastIndexOf(':'); const w = i > 0 ? Number(l.slice(i + 1)) : NaN;
    return isNaN(w) ? { label: l, weight: 1 } : { label: l.slice(0, i).trim(), weight: Math.max(0, w) };
  }), [a.segments]);
  const colors = String(a.colors || '#f97316,#facc15,#22c55e,#06b6d4,#6366f1,#ec4899').split(',').map((c) => c.trim());
  const [done, setDone] = useDone<{ prize: string; rot: number }>(o, ctx);
  const [rot, setRot] = useState(done?.rot ?? 0);
  const [spinning, setSpinning] = useState(false);
  const n = Math.max(1, segs.length), step = 360 / n;
  const spin = () => {
    if (ctx.editing || spinning || done || !segs.length) return;
    const total = segs.reduce((s, x) => s + x.weight, 0) || segs.length;
    let r = Math.random() * total, idx = 0;
    for (; idx < segs.length - 1; idx++) { r -= segs[idx].weight || (total ? 0 : 1); if (r <= 0) break; }
    const jitter = (Math.random() - 0.5) * step * 0.6;
    const target = 360 * 6 + (360 - (idx * step + step / 2)) + jitter;
    setSpinning(true); setRot(target);
    window.setTimeout(() => {
      const prize = segs[idx].label;
      setSpinning(false); setDone({ prize, rot: target });
      setVars(ctx, o, { [a.variable]: prize });
      report(ctx, o, { prize });
    }, 4300);
  };
  const arc = (i: number) => {
    const a0 = ((i * step - 90) * Math.PI) / 180, a1 = (((i + 1) * step - 90) * Math.PI) / 180;
    return `M0 0 L${48 * Math.cos(a0)} ${48 * Math.sin(a0)} A48 48 0 ${step > 180 ? 1 : 0} 1 ${48 * Math.cos(a1)} ${48 * Math.sin(a1)} Z`;
  };
  return (
    <Card a={a} ctx={ctx} style={{ alignItems: 'center', textAlign: 'center' }}>
      <Title a={a}>{a.title}</Title>
      <div style={{ flex: 1, minHeight: 0, width: '100%', position: 'relative' }}>
        <svg viewBox="-52 -56 104 108" width="100%" height="100%" style={{ display: 'block', overflow: 'visible' }}>
          <g style={{ transform: `rotate(${rot}deg)`, transition: spinning ? 'transform 4.2s cubic-bezier(.12,.67,.1,1)' : 'none', transformOrigin: '0 0' }}>
            <circle r="50" fill={a.rimColor || '#1f2937'} />
            {segs.map((s, i) => (
              <g key={i}>
                <path d={arc(i)} fill={colors[i % colors.length]} stroke="#fff" strokeWidth="0.6" />
                <text transform={`rotate(${i * step + step / 2 - 90}) translate(30 0)`} textAnchor="middle" dominantBaseline="middle"
                  fill="#fff" fontSize={Math.min(6, 34 / (0.62 * Math.max(1, s.label.length)), step * 0.09 + 2)} fontWeight="700" style={{ paintOrder: 'stroke', stroke: 'rgba(0,0,0,.35)', strokeWidth: 0.6 }}>{s.label}</text>
              </g>
            ))}
            {Array.from({ length: n }, (_, i) => { const t = ((i * step - 90) * Math.PI) / 180; return <circle key={i} cx={49 * Math.cos(t)} cy={49 * Math.sin(t)} r="1.1" fill="#fde68a" />; })}
          </g>
          <path d="M-5 -55 L5 -55 L0 -44 Z" fill={a.accentColor || '#ef4444'} stroke="#fff" strokeWidth="1" />
          <g onClick={spin} style={{ cursor: done ? 'default' : 'pointer' }}>
            <circle r="11" fill="#fff" stroke={a.accentColor || '#ef4444'} strokeWidth="2" />
            <text textAnchor="middle" dominantBaseline="middle" fontSize="5" fontWeight="800" fill={a.accentColor || '#ef4444'}>{done ? '★' : spinning ? '…' : (a.spinLabel || 'SPIN')}</text>
          </g>
        </svg>
      </div>
      <div style={{ minHeight: '1.4em', marginTop: '0.3em', fontWeight: 700 }} aria-live="polite">
        {done ? fillVars(a.resultText || 'You won {prize}!', { ...ctx.vars, prize: done.prize }) : spinning ? 'Spinning…' : (a.hint || 'Tap SPIN to try your luck')}
      </div>
      {done && <Continue o={o} a={a} ctx={ctx} />}
    </Card>
  );
}

/* ---------------- 2. Scratch card ---------------- */

export function ScratchOverlay({ o, a, ctx }: P) {
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [done, setDone] = useDone<{ revealed: true }>(o, ctx);
  const [fading, setFading] = useState(false);
  const moves = useRef(0);
  const down = useRef(false);
  useLayoutEffect(() => {
    const c = canvas.current; if (!c || done) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const g = c.getContext('2d'); if (!g) return;
    g.scale(dpr, dpr);
    const grad = g.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, a.coverColor || '#9ca3af'); grad.addColorStop(0.5, a.coverColor2 || '#e5e7eb'); grad.addColorStop(1, a.coverColor || '#9ca3af');
    g.fillStyle = grad; g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.25)';
    for (let x = -h; x < w; x += 14) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + h + 5, 0); g.lineTo(x + 5, h); g.fill(); }
    g.fillStyle = a.coverTextColor || '#374151'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${Math.max(11, h * 0.13)}px system-ui, sans-serif`;
    g.fillText(a.coverText || '✨ Scratch here ✨', w / 2, h / 2);
  }, [w, h, done, a.coverColor, a.coverColor2, a.coverText, a.coverTextColor]);
  const finish = () => {
    if (done) return;
    setFading(true);
    window.setTimeout(() => { setDone({ revealed: true }); setFading(false); }, 450);
    setVars(ctx, o, { [a.variable]: a.variableValue || 'yes' });
    report(ctx, o, { revealed: true });
  };
  const scratch = (e: RPointerEvent<HTMLCanvasElement>) => {
    const c = canvas.current; if (!c || !down.current || done) return;
    const r = c.getBoundingClientRect(), g = c.getContext('2d'); if (!g) return;
    const x = ((e.clientX - r.left) / r.width) * w, y = ((e.clientY - r.top) / r.height) * h;
    g.globalCompositeOperation = 'destination-out';
    g.beginPath(); g.arc(x, y, Math.max(12, Math.min(w, h) * 0.11), 0, Math.PI * 2); g.fill();
    if (++moves.current % 8 === 0) {
      const d = g.getImageData(0, 0, c.width, c.height).data;
      let clear = 0, all = 0;
      for (let i = 3; i < d.length; i += 4 * 40) { all++; if (d[i] < 40) clear++; }
      if (clear / all >= (Number(a.revealAt) || 50) / 100) finish();
    }
  };
  return (
    <Card a={a} ctx={ctx} pad={false}>
      <div ref={ref} style={{ position: 'relative', width: '100%', height: '100%' }}>
        <div className="ivp-rich" style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '0.6em' }}>
          <div dangerouslySetInnerHTML={{ __html: renderRichText(a.prize ?? '', ctx.vars) }} />
          {done && <Continue o={o} a={a} ctx={ctx} />}
        </div>
        {!done && (
          <canvas ref={canvas} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', cursor: 'grab', transition: 'opacity .45s', opacity: fading ? 0 : 1, borderRadius: a.radius ?? 14 }}
            onPointerDown={(e) => { down.current = true; e.currentTarget.setPointerCapture(e.pointerId); scratch(e); }}
            onPointerMove={scratch} onPointerUp={() => { down.current = false; }} onPointerCancel={() => { down.current = false; }}
            onClick={(e) => e.stopPropagation()} />
        )}
      </div>
    </Card>
  );
}

/* ---------------- 3. Copy coupon ---------------- */

async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const t = document.createElement('textarea'); t.value = text; t.style.position = 'fixed'; t.style.opacity = '0';
    document.body.appendChild(t); t.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch { ok = false; }
    t.remove(); return ok;
  }
}

export function CouponOverlay({ o, a, ctx }: P) {
  const [copied, setCopied] = useState(false);
  const code = fillVars(a.code, ctx.vars);
  const copy = async () => {
    if (ctx.editing) return;
    await copyText(code);
    setCopied(true); window.setTimeout(() => setCopied(false), 2500);
    setVars(ctx, o, { [a.variable]: code });
    report(ctx, o, { code });
  };
  const accent = a.accentColor || '#ea580c';
  return (
    <Card a={a} ctx={ctx} style={{ flexDirection: 'row', alignItems: 'center', gap: '0.8em', border: `0.35cqmin dashed ${accent}` }}>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: '0.85em', opacity: 0.8 }}>{fillVars(a.label, ctx.vars)}</div>
        <div style={{ fontSize: '1.5em', fontWeight: 800, letterSpacing: '0.08em', color: accent, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{code}</div>
        {a.note && <div style={{ fontSize: '0.75em', opacity: 0.7 }}>{fillVars(a.note, ctx.vars)}</div>}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35em' }}>
        <button onClick={copy} style={btn(copied ? '#16a34a' : accent)} aria-live="polite">{copied ? (a.copiedLabel || 'Copied ✓') : (a.copyLabel || 'Copy code')}</button>
        {a.url && <button onClick={() => { if (!ctx.editing) { pause(ctx, o); openLink(a.url); report(ctx, o, { code, opened: a.url }); } }} style={btn('transparent', accent, { boxShadow: 'none', border: `1px solid ${accent}`, fontSize: '0.85em' })}>{a.linkLabel || 'Shop now'}</button>}
      </div>
    </Card>
  );
}

/* ---------------- 4. Countdown ---------------- */

export function CountdownOverlay({ o, a, ctx }: P) {
  const [now, setNow] = useState(Date.now());
  const mode = a.mode ?? 'timer';
  useEffect(() => {
    if (mode === 'video') return;
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, [mode]);
  const startedAt = useMemo(() => {
    if (mode !== 'timer' || ctx.editing) return Date.now();
    const k = `ivp-countdown-${o.id}`;
    try { const s = Number(sessionStorage.getItem(k)); if (s) return s; sessionStorage.setItem(k, String(Date.now())); } catch { /* private mode */ }
    return Date.now();
  }, [mode, o.id, ctx.editing]);
  let left: number;
  if (mode === 'video') left = Math.max(0, Number(a.seconds ?? 10) - (ctx.time - o.start));
  else if (mode === 'date') { const d = new Date(String(a.deadline ?? '').replace(' ', 'T')).getTime(); left = isNaN(d) ? 0 : Math.max(0, (d - now) / 1000); }
  else left = Math.max(0, Number(a.minutes ?? 10) * 60 - (now - startedAt) / 1000);
  const s = Math.ceil(left);
  const parts = [['days', Math.floor(s / 86400)], ['hrs', Math.floor((s % 86400) / 3600)], ['min', Math.floor((s % 3600) / 60)], ['sec', s % 60]] as [string, number][];
  const shown = parts[0][1] > 0 ? parts : parts[1][1] > 0 ? parts.slice(1) : parts.slice(2);
  const accent = a.accentColor || '#dc2626';
  return (
    <Card a={a} ctx={ctx} style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <Title a={a}>{fillVars(a.title, ctx.vars)}</Title>
      {s <= 0 ? <div style={{ fontWeight: 800, fontSize: '1.3em', color: accent }}>{a.expiredText || 'Offer ended'}</div> : (
        <div style={{ display: 'flex', gap: '0.4em', alignItems: 'flex-start' }} role="timer" aria-label={`${s} seconds left`}>
          {shown.map(([label, v], i) => (
            <div key={label} style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4em' }}>
              {i > 0 && <span style={{ fontWeight: 800, fontSize: '1.8em', lineHeight: 1.25 }}>:</span>}
              <div>
                <div style={{ background: accent, color: '#fff', borderRadius: '0.3em', padding: '0.15em 0.35em', fontWeight: 800, fontSize: '1.8em', fontVariantNumeric: 'tabular-nums', minWidth: '1.6em' }}>{String(v).padStart(2, '0')}</div>
                <div style={{ fontSize: '0.7em', opacity: 0.75, marginTop: '0.2em', textTransform: 'uppercase', letterSpacing: '0.06em' }}>{label}</div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

/* ---------------- 5. Product carousel ---------------- */

export function CarouselOverlay({ o, a, ctx }: P) {
  const items = useMemo(() => lines(a.items).map((l) => { const [name, price, image, link] = cells(l); return { name: name ?? '', price: price ?? '', image: image ?? '', link: link ?? '' }; }), [a.items]);
  const track = useRef<HTMLDivElement>(null);
  const [done, setDone] = useDone<{ added: string[] }>(o, ctx);
  const added = done?.added ?? [];
  const perView = Math.max(1, Math.min(5, Number(a.perView) || 3));
  const accent = a.accentColor || '#4f46e5';
  const cartVar = a.cartVariable || 'cart';
  const add = (it: { name: string; price: string; link: string }) => {
    if (ctx.editing) return;
    if (a.buttonMode === 'link') { if (it.link) { pause(ctx, o); openLink(it.link); } report(ctx, o, { item: it.name, opened: it.link }); return; }
    if (added.includes(it.name)) return;
    const cur = ctx.vars[cartVar] ? String(ctx.vars[cartVar]) : '';
    setDone({ added: [...added, it.name] });
    setVars(ctx, o, {
      [cartVar]: cur ? `${cur}, ${it.name}` : it.name,
      [`${cartVar}Count`]: (Number(ctx.vars[`${cartVar}Count`]) || 0) + 1,
      [`${cartVar}Total`]: (Number(ctx.vars[`${cartVar}Total`]) || 0) + money(it.price),
    });
    report(ctx, o, { item: it.name, price: it.price });
  };
  const scroll = (dir: number) => track.current?.scrollBy({ left: dir * track.current.clientWidth / perView, behavior: 'smooth' });
  const arrow = (dir: number): CSSProperties => ({ position: 'absolute', top: '45%', [dir < 0 ? 'left' : 'right']: '-0.3em', transform: 'translateY(-50%)', width: '1.8em', height: '1.8em', borderRadius: '50%', border: 'none', background: '#fff', color: '#111', boxShadow: '0 0.3cqmin 1.2cqmin rgba(0,0,0,.35)', cursor: 'pointer', fontSize: '1em', zIndex: 2, fontWeight: 800 });
  return (
    <Card a={a} ctx={ctx}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5em' }}>
        <Title a={a}>{a.title}</Title>
        {a.buttonMode !== 'link' && added.length > 0 && <span style={{ marginLeft: 'auto', fontSize: '0.8em', fontWeight: 700, color: accent, whiteSpace: 'nowrap' }}>🛒 {added.length} added</span>}
      </div>
      <div style={{ position: 'relative', flex: 1, minHeight: 0 }}>
        {items.length > perView && <button aria-label="Previous" style={arrow(-1)} onClick={() => scroll(-1)}>‹</button>}
        <div ref={track} className="ivp-noscrollbar" style={{ display: 'flex', gap: '0.6em', overflowX: 'auto', scrollSnapType: 'x mandatory', height: '100%', scrollbarWidth: 'none' }}>
          {items.map((it, i) => {
            const isAdded = added.includes(it.name);
            return (
              <div key={i} style={{ flex: `0 0 calc((100% - ${(perView - 1) * 0.6}em) / ${perView})`, scrollSnapAlign: 'start', background: a.cardColor || 'rgba(127,127,127,.1)', borderRadius: '0.6em', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                <div style={{ flex: 1, minHeight: 0, background: '#0001', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '2em' }}>
                  {it.image && /^(https?:|data:|\/)/.test(it.image) ? <img src={it.image} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : (it.image || '🛍️')}
                </div>
                <div style={{ padding: '0.4em 0.5em' }}>
                  <div style={{ fontWeight: 700, fontSize: '0.85em', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={it.name}>{it.name}</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.3em', marginTop: '0.2em' }}>
                    <span style={{ fontWeight: 800, fontSize: '0.85em' }}>{it.price}</span>
                    <button onClick={() => add(it)} style={btn(isAdded ? '#16a34a' : accent, '#fff', { marginLeft: 'auto', padding: '0.3em 0.7em', fontSize: '0.75em' })}>
                      {a.buttonMode === 'link' ? (a.buttonLabel || 'Buy') : isAdded ? '✓' : (a.buttonLabel || '+ Add')}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
        {items.length > perView && <button aria-label="Next" style={arrow(1)} onClick={() => scroll(1)}>›</button>}
      </div>
    </Card>
  );
}

/* ---------------- 6. Colour / variant picker ---------------- */

export function VariantsOverlay({ o, a, ctx }: P) {
  const opts = useMemo(() => lines(a.options).map((l) => { const [name, color, image] = cells(l); return { name: name ?? '', color: color || '#999', image: image ?? '' }; }), [a.options]);
  const [done, setDone] = useDone<{ name: string }>(o, ctx);
  const sel = opts.find((x) => x.name === done?.name) ?? opts[0];
  const hasImages = opts.some((x) => x.image);
  const pick = (x: typeof opts[number]) => {
    if (ctx.editing) return;
    setDone({ name: x.name });
    setVars(ctx, o, { [a.variable]: x.name });
    report(ctx, o, { variant: x.name });
  };
  return (
    <Card a={a} ctx={ctx} style={{ alignItems: 'center', textAlign: 'center' }}>
      <Title a={a}>{a.title}</Title>
      {hasImages && (
        <div style={{ flex: 1, minHeight: 0, width: '100%', marginBottom: '0.5em', position: 'relative' }}>
          {opts.map((x) => x.image && <img key={x.name} src={x.image} alt={x.name} draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', opacity: x === sel ? 1 : 0, transition: 'opacity .35s' }} />)}
        </div>
      )}
      <div style={{ display: 'flex', gap: '0.55em', flexWrap: 'wrap', justifyContent: 'center' }} role="radiogroup">
        {opts.map((x) => {
          const on = done?.name === x.name;
          return (
            <button key={x.name} role="radio" aria-checked={on} aria-label={x.name} title={x.name} onClick={() => pick(x)}
              style={{ width: '2.1em', height: '2.1em', borderRadius: '50%', background: x.color, cursor: 'pointer', padding: 0,
                border: '0.22em solid #fff', boxShadow: on ? `0 0 0 0.18em ${a.accentColor || '#111'}` : '0 0.2cqmin 0.8cqmin rgba(0,0,0,.35)', transform: on ? 'scale(1.12)' : 'none', transition: 'transform .15s, box-shadow .15s' }} />
          );
        })}
      </div>
      <div style={{ marginTop: '0.45em', fontWeight: 700, minHeight: '1.3em' }}>{done ? fillVars(a.selectedText || 'Selected: {variant}', { ...ctx.vars, variant: done.name }) : (a.hint || 'Tap a colour')}</div>
    </Card>
  );
}

/* ---------------- 7. Live poll ---------------- */

export function PollOverlay({ o, a, ctx }: P) {
  const opts = useMemo(() => lines(a.options), [a.options]);
  const [done, setDone] = useDone<{ choice: string }>(o, ctx);
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const accent = a.accentColor || '#7c3aed';
  useEffect(() => {
    if (!done || a.showResults === false) return;
    let alive = true;
    const mine = (c: Record<string, number>) => ({ ...c, [done.choice]: Math.max(1, c[done.choice] ?? 0) });
    if (!ctx.pollResults) { setCounts(mine({})); return; }
    const load = () => ctx.pollResults!(o.id).then((c) => { if (alive) setCounts(mine(c ?? {})); }).catch(() => alive && setCounts(mine({})));
    const t = window.setTimeout(load, 700);
    return () => { alive = false; window.clearTimeout(t); };
  }, [done, o.id, ctx.pollResults, a.showResults]);
  const vote = (c: string) => {
    if (ctx.editing || done) return;
    setDone({ choice: c });
    setVars(ctx, o, { [a.variable]: c });
    report(ctx, o, { option: c, question: a.question });
  };
  const total = counts ? Object.entries(counts).filter(([k]) => opts.includes(k)).reduce((s, [, v]) => s + v, 0) : 0;
  return (
    <Card a={a} ctx={ctx}>
      <Title a={a}>{fillVars(a.question, ctx.vars)}</Title>
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4em', overflow: 'auto' }}>
        {opts.map((c) => {
          const pct = counts && total ? Math.round(((counts[c] ?? 0) / total) * 100) : 0;
          const mineSel = done?.choice === c;
          return (
            <button key={c} onClick={() => vote(c)} disabled={!!done && !ctx.editing}
              style={{ position: 'relative', overflow: 'hidden', textAlign: 'left', padding: '0.5em 0.8em', borderRadius: '0.5em', fontSize: '1em', fontFamily: 'inherit',
                border: `1px solid ${mineSel ? accent : 'rgba(127,127,127,.45)'}`, background: 'rgba(127,127,127,.08)', color: 'inherit', cursor: done ? 'default' : 'pointer' }}>
              {done && counts && <span style={{ position: 'absolute', inset: 0, width: `${pct}%`, background: accent, opacity: mineSel ? 0.35 : 0.18, transition: 'width .8s cubic-bezier(.2,.8,.2,1)' }} />}
              <span style={{ position: 'relative', display: 'flex', gap: '0.5em' }}>
                <span style={{ flex: 1, fontWeight: mineSel ? 700 : 500 }}>{c}{mineSel ? ' ✓' : ''}</span>
                {done && counts && <b>{pct}%</b>}
              </span>
            </button>
          );
        })}
      </div>
      {done && <div style={{ fontSize: '0.8em', opacity: 0.75, marginTop: '0.4em' }}>{a.showResults === false ? (a.thankYou || 'Thanks for voting!') : counts ? `${total} vote${total === 1 ? '' : 's'} · ${a.thankYou || 'Thanks for voting!'}` : 'Loading results…'}</div>}
      {done && <Continue o={o} a={a} ctx={ctx} />}
    </Card>
  );
}

/* ---------------- 8. Rating / emoji reaction ---------------- */

export function RatingOverlay({ o, a, ctx }: P) {
  const emoji = a.style === 'emoji';
  const symbols = emoji ? String(a.emojis || '😡 😕 😐 🙂 😍').split(/\s+/).filter(Boolean) : Array.from({ length: Math.max(3, Math.min(10, Number(a.max) || 5)) }, () => '★');
  const [done, setDone] = useDone<{ value: number }>(o, ctx);
  const [hover, setHover] = useState(0);
  const rate = (v: number) => {
    if (ctx.editing || done) return;
    setDone({ value: v });
    const label = emoji ? symbols[v - 1] : String(v);
    setVars(ctx, o, { [a.variable]: label });
    report(ctx, o, { rating: v, label, of: symbols.length });
  };
  const lit = hover || done?.value || 0;
  return (
    <Card a={a} ctx={ctx} style={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center' }}>
      <Title a={a}>{fillVars(a.question, ctx.vars)}</Title>
      <div style={{ display: 'flex', gap: emoji ? '0.4em' : '0.15em' }} onMouseLeave={() => setHover(0)} role="radiogroup">
        {symbols.map((s, i) => {
          const v = i + 1, on = emoji ? done?.value === v || hover === v : v <= lit;
          return (
            <button key={i} role="radio" aria-checked={done?.value === v} aria-label={emoji ? s : `${v} of ${symbols.length}`} onClick={() => rate(v)} onMouseEnter={() => !done && setHover(v)}
              style={{ background: 'none', border: 'none', padding: 0, cursor: done ? 'default' : 'pointer', fontSize: '2em', lineHeight: 1, fontFamily: 'inherit',
                color: emoji ? undefined : on ? (a.accentColor || '#f59e0b') : 'rgba(127,127,127,.45)',
                filter: emoji && done && !on ? 'grayscale(1)' : undefined, opacity: emoji && (done || hover) && !on ? 0.45 : 1,
                transform: on ? 'scale(1.18)' : 'none', transition: 'transform .15s, opacity .15s' }}>{s}</button>
          );
        })}
      </div>
      <div style={{ minHeight: '1.3em', marginTop: '0.4em', fontWeight: 600 }} aria-live="polite">
        {done ? fillVars(a.thankYou || 'Thanks for your feedback!', { ...ctx.vars, rating: emoji ? symbols[done.value - 1] : done.value }) : ''}
      </div>
    </Card>
  );
}

/* ---------------- 9. Before / after slider ---------------- */

export function BeforeAfterOverlay({ o, a, ctx }: P) {
  const [pos, setPos] = useState(Number(a.start ?? 50));
  const box = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  const drag = useRef(false);
  const move = (e: RPointerEvent) => {
    if (!drag.current || !box.current) return;
    const r = box.current.getBoundingClientRect();
    setPos(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
    if (!moved.current) { moved.current = true; report(ctx, o, { compared: true }); }
  };
  const img = (src: string, demo: string): CSSProperties => (src
    ? { backgroundImage: `url("${src.replace(/"/g, '%22')}")`, backgroundSize: a.fit === 'contain' ? 'contain' : 'cover', backgroundPosition: 'center', backgroundRepeat: 'no-repeat' }
    : { background: demo });
  const tag = (side: 'left' | 'right'): CSSProperties => ({ position: 'absolute', top: '0.6em', [side]: '0.6em', background: 'rgba(0,0,0,.6)', color: '#fff', padding: '0.2em 0.6em', borderRadius: 999, fontSize: '0.8em', fontWeight: 700, pointerEvents: 'none' });
  return (
    <Card a={a} ctx={ctx} pad={false}>
      <div ref={box} style={{ position: 'relative', width: '100%', height: '100%', touchAction: 'none', cursor: 'ew-resize', userSelect: 'none' }}
        onPointerDown={(e) => { drag.current = true; e.currentTarget.setPointerCapture(e.pointerId); move(e); }} onPointerMove={move}
        onPointerUp={() => { drag.current = false; }} onPointerCancel={() => { drag.current = false; }} onClick={(e) => e.stopPropagation()}>
        <div style={{ position: 'absolute', inset: 0, ...img(a.after, 'linear-gradient(135deg,#fde68a,#f472b6)') }} />
        <div style={{ position: 'absolute', inset: 0, clipPath: `inset(0 ${100 - pos}% 0 0)`, ...img(a.before, 'linear-gradient(135deg,#9ca3af,#4b5563)') }} />
        {a.beforeLabel && <span style={tag('left')}>{a.beforeLabel}</span>}
        {a.afterLabel && <span style={tag('right')}>{a.afterLabel}</span>}
        <div style={{ position: 'absolute', top: 0, bottom: 0, left: `${pos}%`, width: '0.5cqmin', minWidth: 2, background: '#fff', transform: 'translateX(-50%)', boxShadow: '0 0 1cqmin rgba(0,0,0,.5)', pointerEvents: 'none' }}>
          <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)', width: '2.2em', height: '2.2em', borderRadius: '50%', background: '#fff', color: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, boxShadow: '0 0.3cqmin 1.2cqmin rgba(0,0,0,.4)' }}>‹ ›</div>
        </div>
        {!a.before && !a.after && <div style={{ position: 'absolute', bottom: '0.6em', left: 0, right: 0, textAlign: 'center', color: '#fff', fontSize: '0.8em', textShadow: '0 1px 2px #000', pointerEvents: 'none' }}>Choose a before and an after image</div>}
      </div>
    </Card>
  );
}

/* ---------------- 10. WhatsApp / Call / Directions ---------------- */

const WA_ICON = <svg viewBox="0 0 24 24" width="1.1em" height="1.1em" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3z" /></svg>;
const PHONE_ICON = <svg viewBox="0 0 24 24" width="1.05em" height="1.05em" fill="currentColor"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1A17 17 0 0 1 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1l-2.3 2.2z" /></svg>;
const PIN_ICON = <svg viewBox="0 0 24 24" width="1.05em" height="1.05em" fill="currentColor"><path d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z" /></svg>;

export function ContactOverlay({ o, a, ctx }: P) {
  const digits = (s: string) => String(s ?? '').replace(/[^\d]/g, '');
  const list = [
    a.whatsapp && { id: 'whatsapp', label: a.whatsappLabel || 'WhatsApp', icon: WA_ICON, color: '#25D366', url: () => `https://wa.me/${digits(a.whatsapp)}${a.whatsappText ? `?text=${encodeURIComponent(fillVars(a.whatsappText, ctx.vars))}` : ''}` },
    a.phone && { id: 'call', label: a.phoneLabel || 'Call', icon: PHONE_ICON, color: '#2563eb', url: () => `tel:${String(a.phone).replace(/[^\d+]/g, '')}` },
    a.address && { id: 'directions', label: a.addressLabel || 'Directions', icon: PIN_ICON, color: '#ea580c', url: () => /^https?:\/\//.test(a.address) ? a.address : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(a.address)}` },
  ].filter(Boolean) as { id: string; label: string; icon: ReactNode; color: string; url: () => string }[];
  const go = (b: typeof list[number]) => {
    if (ctx.editing) return;
    pause(ctx, o); report(ctx, o, { channel: b.id });
    setVars(ctx, o, { [a.variable]: b.id });
    openLink(b.url());
  };
  const col = a.layout === 'column';
  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: col ? 'column' : 'row', gap: '2%', fontSize: `${a.fontSize ?? 3}cqh`, pointerEvents: ctx.editing ? 'none' : 'auto' }}>
      {list.length === 0 && <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,.45)', color: '#fff', borderRadius: 8, border: '2px dashed rgba(255,255,255,.5)' }}>Add a WhatsApp number, phone or address</div>}
      {list.map((b) => {
        const bg = a.brandColors === false ? (a.accentColor || '#111827') : b.color;
        return (
          <button key={b.id} onClick={() => go(b)} style={btn(bg, '#fff', { flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.45em', padding: '0 0.6em', minWidth: 0 })}>
            {b.icon}<span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{b.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/* ---------------- 11. Add to calendar ---------------- */

const pad2 = (n: number) => String(n).padStart(2, '0');
const stamp = (d: Date) => `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}T${pad2(d.getHours())}${pad2(d.getMinutes())}00`;

export function CalendarOverlay({ o, a, ctx }: P) {
  const start = new Date(String(a.start ?? '').replace(' ', 'T'));
  const valid = !isNaN(start.getTime());
  const end = new Date(start.getTime() + (Number(a.durationMin) || 60) * 60000);
  const title = fillVars(a.eventTitle, ctx.vars), details = fillVars(a.details, ctx.vars), loc = fillVars(a.location, ctx.vars);
  const [added, setAdded] = useState('');
  const accent = a.accentColor || '#2563eb';
  const google = () => {
    if (ctx.editing || !valid) return;
    pause(ctx, o);
    openLink(`https://calendar.google.com/calendar/render?action=TEMPLATE&text=${encodeURIComponent(title)}&dates=${stamp(start)}/${stamp(end)}&details=${encodeURIComponent(details)}&location=${encodeURIComponent(loc)}`);
    setAdded('google'); report(ctx, o, { calendar: 'google', event: title });
  };
  const ics = () => {
    if (ctx.editing || !valid) return;
    const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, (m) => `\\${m}`).replace(/\n/g, '\\n');
    const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//InteractiV//EN', 'BEGIN:VEVENT', `UID:${o.id}@interactiv`, `DTSTAMP:${stamp(new Date())}`,
      `DTSTART:${stamp(start)}`, `DTEND:${stamp(end)}`, `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(details)}`, `LOCATION:${esc(loc)}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
    const url = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
    const link = document.createElement('a'); link.href = url; link.download = `${title.replace(/[^\w-]+/g, '_') || 'event'}.ics`;
    document.body.appendChild(link); link.click(); link.remove(); window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setAdded('ics'); report(ctx, o, { calendar: 'ics', event: title });
  };
  return (
    <Card a={a} ctx={ctx} style={{ flexDirection: 'row', alignItems: 'center', gap: '0.9em' }}>
      <div style={{ flexShrink: 0, width: '3.4em', borderRadius: '0.5em', overflow: 'hidden', textAlign: 'center', boxShadow: '0 0.2cqmin 1cqmin rgba(0,0,0,.25)', background: '#fff', color: '#111' }}>
        <div style={{ background: accent, color: '#fff', fontSize: '0.7em', fontWeight: 800, padding: '0.15em 0', textTransform: 'uppercase' }}>{valid ? start.toLocaleString(undefined, { month: 'short' }) : '—'}</div>
        <div style={{ fontSize: '1.6em', fontWeight: 800, lineHeight: 1.3 }}>{valid ? start.getDate() : '?'}</div>
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title || 'Event'}</div>
        <div style={{ fontSize: '0.8em', opacity: 0.8 }}>{valid ? `${start.toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}${loc ? ` · ${loc}` : ''}` : 'Set the date and time (YYYY-MM-DD HH:MM)'}</div>
        <div style={{ display: 'flex', gap: '0.4em', marginTop: '0.45em', flexWrap: 'wrap' }}>
          <button onClick={google} style={btn(added === 'google' ? '#16a34a' : accent, '#fff', { fontSize: '0.8em', padding: '0.4em 0.9em' })}>{added === 'google' ? 'Added ✓' : (a.googleLabel || 'Google Calendar')}</button>
          <button onClick={ics} style={btn('transparent', a.textColor || 'inherit', { fontSize: '0.8em', padding: '0.4em 0.9em', boxShadow: 'none', border: '1px solid currentColor' })}>{added === 'ics' ? 'Downloaded ✓' : (a.icsLabel || 'Apple / Outlook')}</button>
        </div>
      </div>
    </Card>
  );
}

/* ---------------- 12. Tap to zoom ---------------- */

export function ZoomOverlay({ o, a, ctx }: P) {
  const self = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [mag, setMag] = useState<{ x: number; y: number } | null>(null);
  const wasPlaying = useRef(false);
  const stage = open ? self.current?.closest('.ivp-stage') as HTMLElement | null : null;
  const show = () => {
    if (ctx.editing || !a.src) return;
    wasPlaying.current = ctx.playing; pause(ctx, o); setOpen(true); report(ctx, o, { zoomed: true });
  };
  const close = () => { setOpen(false); setMag(null); if (wasPlaying.current) resume(ctx, o); };
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const zoomLevel = Math.max(1.5, Number(a.zoom) || 2.5);
  return (
    <div ref={self} style={{ width: '100%', height: '100%', pointerEvents: ctx.editing ? 'none' : 'auto', fontSize: `${a.fontSize ?? 2.6}cqh` }}>
      <button onClick={show} aria-label={a.caption ? `Zoom: ${a.caption}` : 'Zoom in'} style={{ width: '100%', height: '100%', padding: 0, border: a.style === 'badge' ? 'none' : '0.4cqmin solid #fff', borderRadius: a.style === 'badge' ? '50%' : '0.6em', overflow: 'hidden', cursor: 'zoom-in', position: 'relative', background: a.style === 'badge' ? (a.accentColor || '#111827') : '#000', boxShadow: '0 0.4cqmin 1.6cqmin rgba(0,0,0,.4)' }}>
        {a.style !== 'badge' && (a.src ? <img src={a.src} alt="" draggable={false} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : <span style={{ color: '#fff' }}>Choose an image</span>)}
        <span className={a.style === 'badge' ? 'ivp-pulse' : undefined} style={{ position: 'absolute', ...(a.style === 'badge' ? { inset: 0 } : { right: '0.35em', bottom: '0.35em', width: '1.9em', height: '1.9em' }), borderRadius: '50%', background: a.style === 'badge' ? 'transparent' : 'rgba(0,0,0,.65)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg viewBox="0 0 24 24" width={a.style === 'badge' ? '55%' : '1.1em'} height={a.style === 'badge' ? '55%' : '1.1em'} fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="M15.5 15.5 21 21M10.5 7.5v6M7.5 10.5h6" /></svg>
        </span>
      </button>
      {open && stage && createPortal(
        <div onClick={(e) => { e.stopPropagation(); close(); }} style={{ position: 'absolute', inset: 0, zIndex: 900, background: 'rgba(0,0,0,.86)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '1.5cqh', animation: 'ivpZoomIn .25s ease-out' }}>
          <div onClick={(e) => { e.stopPropagation(); setMag(mag ? null : { x: 50, y: 50 }); }}
            onMouseMove={(e) => { if (!mag) return; const r = e.currentTarget.getBoundingClientRect(); setMag({ x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 }); }}
            style={{ width: '86%', height: a.caption ? '76%' : '86%', overflow: 'hidden', borderRadius: 12, cursor: mag ? 'zoom-out' : 'zoom-in', position: 'relative' }}>
            <img src={a.src} alt={a.caption ?? ''} draggable={false} style={{ width: '100%', height: '100%', objectFit: 'contain', transform: mag ? `scale(${zoomLevel})` : 'none', transformOrigin: mag ? `${mag.x}% ${mag.y}%` : 'center', transition: 'transform .25s' }} />
          </div>
          {a.caption && <div style={{ color: '#fff', fontSize: '3cqh', fontWeight: 600, textAlign: 'center', padding: '0 5%' }}>{fillVars(a.caption, ctx.vars)}</div>}
          <div style={{ color: 'rgba(255,255,255,.65)', fontSize: '2cqh' }}>{mag ? 'Move to look around · tap to zoom out' : 'Tap the picture to zoom in · tap outside to close'}</div>
          <button aria-label="Close" onClick={(e) => { e.stopPropagation(); close(); }} style={{ position: 'absolute', top: '2.5cqh', right: '2.5cqh', width: '6cqh', height: '6cqh', borderRadius: '50%', border: 'none', background: '#fff', color: '#111', fontSize: '3cqh', fontWeight: 800, cursor: 'pointer' }}>✕</button>
        </div>, stage)}
    </div>
  );
}

export const ENGAGE_CSS = `
.ivp-noscrollbar::-webkit-scrollbar { display: none }
@keyframes ivpZoomIn { from { opacity: 0; transform: scale(.96) } to { opacity: 1; transform: none } }
@keyframes ivpPulseRing { 0% { box-shadow: 0 0 0 0 rgba(255,255,255,.7) } 100% { box-shadow: 0 0 0 1.2em rgba(255,255,255,0) } }
.ivp-pulse { animation: ivpPulseRing 1.6s infinite }
`;

export const ENGAGE_RENDERERS: Record<string, (p: P) => JSX.Element> = {
  wheel: WheelOverlay, scratch: ScratchOverlay, coupon: CouponOverlay, countdown: CountdownOverlay, carousel: CarouselOverlay,
  variants: VariantsOverlay, poll: PollOverlay, rating: RatingOverlay, beforeAfter: BeforeAfterOverlay, contact: ContactOverlay,
  calendar: CalendarOverlay, zoom: ZoomOverlay,
};
