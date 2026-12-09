import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Box, Chip, IconButton, MenuItem, Slider, TextField, Tooltip, Typography } from '@mui/material';
import LockIcon from '@mui/icons-material/Lock';
import LockOpenIcon from '@mui/icons-material/LockOpen';
import VisibilityIcon from '@mui/icons-material/Visibility';
import VisibilityOffIcon from '@mui/icons-material/VisibilityOff';
import ZoomInIcon from '@mui/icons-material/ZoomIn';
import FilterListIcon from '@mui/icons-material/FilterList';
import type { Annotation, Chapter, Overlay, Tag } from '../api/types';
import { TYPE_MAP } from '../interactive/overlayTypes';
import { formatTime } from '../interactive/utils';
import { useAppDispatch } from '../store';
import { E } from '../store/editorSlice';

const LABEL_W = 190;
const ROW_H = 26;

interface Props {
  duration: number;
  time: number;
  playing: boolean;
  videoRef: RefObject<HTMLVideoElement>;
  overlays: Overlay[];
  chapters: Chapter[];
  annotations: Annotation[];
  selected: string[];
  selectedChapter: string | null;
  tags: Tag[];
  onSeek: (t: number) => void;
  onSelectAnnotation: (id: string) => void;
}

type DragKind = 'move' | 'start' | 'end';

export default function Timeline({ duration, time, playing, videoRef, overlays, chapters, annotations, selected, selectedChapter, tags, onSeek, onSelectAnnotation }: Props) {
  const dispatch = useAppDispatch();
  const scrollRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [zoom, setZoom] = useState(1);
  const [typeFilter, setTypeFilter] = useState('');
  const [tagFilter, setTagFilter] = useState('');
  const drag = useRef<{ id: string; kind: DragKind; startX: number; s0: number; e0: number; started: boolean; chapter?: boolean } | null>(null);
  const scrub = useRef(false);

  useEffect(() => {
    if (!scrollRef.current) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width - LABEL_W - 16));
    ro.observe(scrollRef.current);
    return () => ro.disconnect();
  }, []);

  const dur = Math.max(1, duration);
  const pps = (Math.max(200, width) / dur) * zoom;
  const total = dur * pps;
  const x = (t: number) => t * pps;

  // Playhead smoothness: position it by writing to the DOM directly, not through
  // React state. While playing we read the real <video>.currentTime every animation
  // frame (~60fps) so the bar glides, even though the React `time` state (which drives
  // the heavy overlay/timeline re-render) is intentionally throttled to ~20fps.
  const place = useCallback((t: number) => {
    if (playheadRef.current) playheadRef.current.style.left = `${LABEL_W + t * pps}px`;
  }, [pps]);
  // Paused / seeking / zoom change: snap to the exact state time.
  useEffect(() => { if (!playing) place(time); }, [time, playing, place]);
  // Playing: 60fps rAF straight from the video element, bypassing React entirely.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const loop = () => { const v = videoRef.current; if (v) place(v.currentTime); raf = requestAnimationFrame(loop); };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing, place, videoRef]);

  const rows = useMemo(() => overlays
    .filter((o) => (!typeFilter || o.type === typeFilter) && (!tagFilter || o.tags.includes(tagFilter)))
    .sort((a, b) => a.start - b.start || a.zIndex - b.zIndex), [overlays, typeFilter, tagFilter]);

  const step = (() => { const target = 80 / pps; return [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600].find((s) => s >= target) ?? 600; })();
  const ticks: number[] = [];
  for (let t = 0; t <= dur; t += step) ticks.push(t);

  const timeFromEvent = (e: React.PointerEvent | PointerEvent) => {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    return Math.max(0, Math.min(dur, (e.clientX - r.left - LABEL_W + el.scrollLeft) / pps));
  };

  // Snap points: playhead, every overlay edge, chapter edges.
  const snapTargets = useMemo(() => [time, 0, dur, ...overlays.flatMap((o) => [o.start, o.end]), ...chapters.flatMap((c) => [c.start, c.end])], [time, dur, overlays, chapters]);
  const snapT = (t: number, ignore?: string) => {
    const th = 6 / pps;
    let best = t;
    let bd = th;
    const ownEdges = ignore ? overlays.filter((o) => o.id === ignore).flatMap((o) => [o.start, o.end]) : [];
    for (const s of snapTargets) {
      if (ownEdges.includes(s)) continue;
      if (Math.abs(s - t) < bd) { bd = Math.abs(s - t); best = s; }
    }
    return Math.round(best * 100) / 100;
  };

  const beginBar = (e: React.PointerEvent, o: { id: string; start: number; end: number }, kind: DragKind, chapter = false) => {
    e.stopPropagation();
    if (chapter) dispatch(E.selectChapter(o.id));
    else if (!selected.includes(o.id) || !e.shiftKey) dispatch(E.select({ id: o.id, additive: e.shiftKey }));
    drag.current = { id: o.id, kind, startX: e.clientX, s0: o.start, e0: o.end, started: false, chapter };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onMove = (e: React.PointerEvent) => {
    if (scrub.current) { onSeek(timeFromEvent(e)); return; }
    const d = drag.current;
    if (!d) return;
    if (!d.started) { if (Math.abs(e.clientX - d.startX) < 3) return; d.started = true; dispatch(E.checkpoint()); }
    const dt = (e.clientX - d.startX) / pps;
    if (d.chapter) {
      const list = chapters.map((c) => {
        if (c.id !== d.id) return c;
        if (d.kind === 'start') return { ...c, start: Math.max(0, Math.min(c.end - 0.2, snapT(d.s0 + dt))) };
        if (d.kind === 'end') return { ...c, end: Math.min(dur, Math.max(c.start + 0.2, snapT(d.e0 + dt))) };
        const len = d.e0 - d.s0; const s = Math.max(0, Math.min(dur - len, snapT(d.s0 + dt)));
        return { ...c, start: s, end: s + len };
      });
      dispatch(E.setChapters({ chapters: list, silent: true }));
      return;
    }
    const o = overlays.find((v) => v.id === d.id);
    if (!o || o.locked) return;
    if (d.kind === 'start') {
      const s = Math.max(0, Math.min(o.end - 0.1, snapT(d.s0 + dt, o.id)));
      dispatch(E.updateOverlay({ id: o.id, patch: { start: s }, silent: true }));
    } else if (d.kind === 'end') {
      const en = Math.min(dur, Math.max(o.start + 0.1, snapT(d.e0 + dt, o.id)));
      dispatch(E.updateOverlay({ id: o.id, patch: { end: en }, silent: true }));
    } else {
      const len = d.e0 - d.s0;
      let s = d.s0 + dt;
      const snappedStart = snapT(s, o.id), snappedEnd = snapT(s + len, o.id);
      if (snappedStart !== Math.round(s * 100) / 100) s = snappedStart; else if (snappedEnd !== Math.round((s + len) * 100) / 100) s = snappedEnd - len;
      s = Math.max(0, Math.min(dur - len, s));
      const shift = s - o.start;
      const ids = selected.includes(o.id) ? selected : [o.id];
      dispatch(E.moveOverlays({ ids, dt: shift, silent: true }));
    }
  };
  const onUp = () => { drag.current = null; scrub.current = false; };

  const bar = (o: Overlay) => {
    const sel = selected.includes(o.id);
    const color = o.type === 'quiz' || o.type === 'form' ? '#ab47bc' : o.type === 'hotspot' || o.type === 'button' ? '#ff9800' : ['text', 'html'].includes(o.type) ? '#42a5f5' : '#26a69a';
    return (
      <Box onPointerDown={(e) => beginBar(e, o, 'move')}
        sx={{ position: 'absolute', left: x(o.start), width: Math.max(4, x(o.end) - x(o.start)), top: 3, height: ROW_H - 6, bgcolor: color, opacity: o.hidden ? 0.4 : 1, borderRadius: 1, cursor: o.locked ? 'not-allowed' : 'grab',
          boxShadow: sel ? '0 0 0 2px #fff, 0 0 0 4px #4f8cff' : 'none', display: 'flex', alignItems: 'center', overflow: 'hidden', color: '#fff', fontSize: 11, px: 0.8, whiteSpace: 'nowrap' }}>
        <Box onPointerDown={(e) => beginBar(e, o, 'start')} sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 6, cursor: 'ew-resize', '&:hover': { bgcolor: 'rgba(255,255,255,.4)' } }} />
        {o.pause && <span title="Pauses video">⏸&nbsp;</span>}{o.condition ? <span title="Has a condition">◇&nbsp;</span> : null}{o.name || o.type}
        {o.keyframes.map((k, i) => (
          <Box key={i} title={`Keyframe ${formatTime(k.time, true)}`} sx={{ position: 'absolute', left: x(k.time) - x(o.start) - 4, top: '50%', width: 8, height: 8, mt: '-4px', bgcolor: '#fff', transform: 'rotate(45deg)', border: '1px solid #333' }} />
        ))}
        <Box onPointerDown={(e) => beginBar(e, o, 'end')} sx={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 6, cursor: 'ew-resize', '&:hover': { bgcolor: 'rgba(255,255,255,.4)' } }} />
      </Box>
    );
  };

  const label = (text: React.ReactNode, extra?: React.ReactNode, onClick?: () => void, active?: boolean) => (
    <Box onClick={onClick} sx={{ position: 'sticky', left: 0, zIndex: 3, width: LABEL_W, minWidth: LABEL_W, height: '100%', display: 'flex', alignItems: 'center', gap: 0.5, px: 1, bgcolor: active ? 'action.selected' : 'background.paper', borderRight: '1px solid', borderColor: 'divider', fontSize: 12, cursor: onClick ? 'pointer' : 'default', overflow: 'hidden' }}>
      {text}<Box sx={{ flex: 1 }} />{extra}
    </Box>
  );

  return (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', bgcolor: 'background.paper' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1, py: 0.3, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Typography variant="caption" sx={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', minWidth: 90 }}>{formatTime(time, true)} / {formatTime(dur)}</Typography>
        <FilterListIcon fontSize="small" color="action" />
        <TextField select size="small" variant="standard" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} sx={{ minWidth: 110 }} SelectProps={{ displayEmpty: true }}>
          <MenuItem value="">All types</MenuItem>
          {Array.from(new Set(overlays.map((o) => o.type))).map((t) => <MenuItem key={t} value={t}>{TYPE_MAP[t]?.label ?? t}</MenuItem>)}
        </TextField>
        <TextField select size="small" variant="standard" value={tagFilter} onChange={(e) => setTagFilter(e.target.value)} sx={{ minWidth: 100 }} SelectProps={{ displayEmpty: true }}>
          <MenuItem value="">All tags</MenuItem>
          {tags.map((t) => <MenuItem key={t.key} value={t.key}>{t.label}</MenuItem>)}
        </TextField>
        <Box sx={{ flex: 1 }} />
        <ZoomInIcon fontSize="small" color="action" />
        <Slider size="small" min={1} max={20} step={0.5} value={zoom} onChange={(_, v) => setZoom(v as number)} sx={{ width: 120 }} aria-label="Zoom" />
      </Box>
      <Box ref={scrollRef} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} sx={{ flex: 1, overflow: 'auto', position: 'relative', userSelect: 'none' }}>
        <Box sx={{ width: LABEL_W + total + 16, position: 'relative', minHeight: '100%' }}>
          {/* ruler */}
          <Box sx={{ display: 'flex', height: 24, position: 'sticky', top: 0, zIndex: 4, bgcolor: 'background.paper', borderBottom: '1px solid', borderColor: 'divider' }}>
            {label(<Typography variant="caption" color="text.secondary">{rows.length} overlays</Typography>)}
            <Box sx={{ position: 'relative', flex: 1, cursor: 'pointer' }} onPointerDown={(e) => { scrub.current = true; (e.target as HTMLElement).setPointerCapture(e.pointerId); onSeek(timeFromEvent(e)); }}>
              {ticks.map((t) => (
                <Box key={t} sx={{ position: 'absolute', left: x(t), top: 0, height: '100%', borderLeft: '1px solid', borderColor: 'divider', pl: 0.4, fontSize: 10, color: 'text.secondary', pointerEvents: 'none' }}>{formatTime(t)}</Box>
              ))}
            </Box>
          </Box>
          {/* chapters */}
          <Box sx={{ display: 'flex', height: ROW_H, borderBottom: '1px solid', borderColor: 'divider' }}>
            {label(<Typography variant="caption" sx={{ fontWeight: 700 }}>Chapters</Typography>)}
            <Box sx={{ position: 'relative', flex: 1 }}>
              {chapters.map((c) => (
                <Box key={c.id} onPointerDown={(e) => beginBar(e, c, 'move', true)} title={c.title}
                  sx={{ position: 'absolute', left: x(c.start), width: Math.max(4, x(c.end) - x(c.start)), top: 3, height: ROW_H - 6, bgcolor: c.color, borderRadius: 1, color: '#fff', fontSize: 11, px: 0.8, overflow: 'hidden', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', cursor: 'grab', boxShadow: selectedChapter === c.id ? '0 0 0 2px #fff, 0 0 0 4px #4f8cff' : 'none' }}>
                  <Box onPointerDown={(e) => beginBar(e, c, 'start', true)} sx={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: 6, cursor: 'ew-resize' }} />
                  {c.title}
                  <Box onPointerDown={(e) => beginBar(e, c, 'end', true)} sx={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 6, cursor: 'ew-resize' }} />
                </Box>
              ))}
            </Box>
          </Box>
          {/* annotations */}
          <Box sx={{ display: 'flex', height: ROW_H, borderBottom: '1px solid', borderColor: 'divider' }}>
            {label(<Typography variant="caption" sx={{ fontWeight: 700 }}>Annotations</Typography>, <Chip size="small" label={annotations.length} sx={{ height: 16, fontSize: 10 }} />)}
            <Box sx={{ position: 'relative', flex: 1 }}>
              {annotations.map((a) => (
                <Tooltip key={a.id} title={`${a.name || a.type} · ${a.user?.name ?? ''}`}>
                  <Box onClick={() => onSelectAnnotation(a.id)} sx={{ position: 'absolute', left: x(a.start), width: Math.max(4, x(a.end) - x(a.start)), top: 8, height: 10, bgcolor: a.user?.color ?? '#78909c', opacity: 0.8, borderRadius: 5, cursor: 'pointer' }} />
                </Tooltip>
              ))}
            </Box>
          </Box>
          {/* overlays */}
          {rows.map((o) => (
            <Box key={o.id} sx={{ display: 'flex', height: ROW_H, borderBottom: '1px solid', borderColor: 'divider', bgcolor: selected.includes(o.id) ? 'action.hover' : 'transparent' }}>
              {label(
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, minWidth: 0, '& svg': { fontSize: 15 } }}>
                  {TYPE_MAP[o.type]?.icon}<Typography variant="caption" noWrap>{o.name || o.type}</Typography>
                </Box>,
                <>
                  <IconButton size="small" sx={{ p: 0.2 }} onClick={(e) => { e.stopPropagation(); dispatch(E.updateOverlay({ id: o.id, patch: { hidden: !o.hidden } })); }}>{o.hidden ? <VisibilityOffIcon sx={{ fontSize: 14 }} /> : <VisibilityIcon sx={{ fontSize: 14 }} />}</IconButton>
                  <IconButton size="small" sx={{ p: 0.2 }} onClick={(e) => { e.stopPropagation(); dispatch(E.updateOverlay({ id: o.id, patch: { locked: !o.locked } })); }}>{o.locked ? <LockIcon sx={{ fontSize: 14 }} /> : <LockOpenIcon sx={{ fontSize: 14, opacity: 0.4 }} />}</IconButton>
                </>,
                () => { dispatch(E.select({ id: o.id })); onSeek(o.start); },
                selected.includes(o.id),
              )}
              <Box sx={{ position: 'relative', flex: 1 }}>{bar(o)}</Box>
            </Box>
          ))}
          {rows.length === 0 && <Box sx={{ pl: `${LABEL_W + 12}px`, py: 2 }}><Typography variant="body2" color="text.secondary">No overlays yet. Add one from the left panel — it starts at the playhead.</Typography></Box>}
          {/* playhead — positioned via playheadRef (rAF while playing, exact when paused); sx left is only the first-paint fallback */}
          <Box ref={playheadRef} sx={{ position: 'absolute', top: 0, bottom: 0, left: LABEL_W + x(time), width: 2, bgcolor: '#ff4081', zIndex: 5, pointerEvents: 'none' }}>
            <Box sx={{ position: 'absolute', top: 0, left: -5, width: 12, height: 12, bgcolor: '#ff4081', clipPath: 'polygon(0 0, 100% 0, 50% 100%)' }} />
          </Box>
        </Box>
      </Box>
    </Box>
  );
}
