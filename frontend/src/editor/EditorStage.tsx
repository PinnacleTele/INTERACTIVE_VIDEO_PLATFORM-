import { forwardRef, useMemo, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import YouTubeMedia, { isYouTube } from '../interactive/youtube';
import { RailCard, railShows } from '../interactive/InteractionRail';
import type { Overlay, Video } from '../api/types';
import { OverlayBox, PLAYER_CSS } from '../interactive/InteractivePlayer';
import type { RenderCtx } from '../interactive/OverlayContent';
import { visibleWindow } from '../interactive/animations';
import { boxAt, Box as OBox, upsertKeyframe } from '../interactive/keyframes';
import { conditionHolds, Variables } from '../interactive/conditions';
import { useAppDispatch } from '../store';
import { E } from '../store/editorSlice';
import { PRESET_MIME, RESOURCE_MIME } from './addItems';

type DragMode = 'move' | 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw' | 'rotate';

interface DragState {
  mode: DragMode;
  startX: number; startY: number;
  boxes: Record<string, OBox>;
  primary: string;
  rect: DOMRect;
  started: boolean;
}

const HANDLES: DragMode[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const handlePos: Record<string, { left: string; top: string; cursor: string }> = {
  nw: { left: '0%', top: '0%', cursor: 'nwse-resize' }, n: { left: '50%', top: '0%', cursor: 'ns-resize' }, ne: { left: '100%', top: '0%', cursor: 'nesw-resize' },
  e: { left: '100%', top: '50%', cursor: 'ew-resize' }, se: { left: '100%', top: '100%', cursor: 'nwse-resize' }, s: { left: '50%', top: '100%', cursor: 'ns-resize' },
  sw: { left: '0%', top: '100%', cursor: 'nesw-resize' }, w: { left: '0%', top: '50%', cursor: 'ew-resize' },
};

interface Props {
  video: Video | null;
  overlays: Overlay[];
  selected: string[];
  time: number;
  playing: boolean;
  viewAs: Variables | null;
  drawingFor: string | null;
  onTogglePlay: () => void;
  /** A gallery tile or library resource dropped onto the video, at a point in % of the video. */
  onDropItem?: (dt: DataTransfer, at: { x: number; y: number }) => void;
  onVideoEvents: {
    onLoadedMetadata: () => void; onPlay: () => void; onPause: () => void; onTimeUpdate: () => void; onSeeked: () => void;
  };
}

const EditorStage = forwardRef<HTMLVideoElement, Props>(function EditorStage({ video, overlays, selected, time, playing, viewAs, drawingFor, onTogglePlay, onDropItem, onVideoEvents }, videoRef) {
  const [dropHover, setDropHover] = useState(false);
  const dispatch = useAppDispatch();
  const stageRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const [guides, setGuides] = useState<{ v: number[]; h: number[] }>({ v: [], h: [] });

  const ctx: RenderCtx = useMemo(() => ({
    time, playing, editing: true, vars: viewAs ?? {}, answered: {}, setAnswered: () => undefined,
    onActions: () => undefined, onQuiz: () => undefined, onForm: () => undefined,
  }), [time, playing, viewAs]);

  const visible = overlays.filter((o) => {
    if (viewAs && !conditionHolds(o.condition, viewAs)) return false;
    const [a, b] = visibleWindow(o);
    return (time >= a && time <= b && !o.hidden) || selected.includes(o.id);
  });

  const writeBox = (o: Overlay, b: Partial<OBox>) => {
    if (o.keyframes.length) dispatch(E.updateOverlay({ id: o.id, patch: { keyframes: upsertKeyframe(o, time, b) }, silent: true }));
    else dispatch(E.updateOverlay({ id: o.id, patch: b, silent: true }));
  };

  const begin = (e: React.PointerEvent, o: Overlay, mode: DragMode) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    if (drawingFor === o.id) {
      const r = (e.currentTarget as HTMLElement).closest('.ivp-overlay')!.getBoundingClientRect();
      const pts = [...(o.attributes.points ?? []), { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100, smooth: true }];
      dispatch(E.updateOverlayAttributes({ id: o.id, attributes: { points: pts } }));
      return;
    }
    if (mode === 'move' && !selected.includes(o.id)) dispatch(E.select({ id: o.id, additive: e.shiftKey }));
    else if (mode === 'move' && e.shiftKey) { dispatch(E.select({ id: o.id, additive: true })); return; }
    if (o.locked) return;
    const ids = mode === 'move' ? (selected.includes(o.id) ? selected : [o.id]) : [o.id];
    const boxes: Record<string, OBox> = {};
    for (const id of ids) { const ov = overlays.find((x) => x.id === id); if (ov && !ov.locked) boxes[id] = boxAt(ov, time); }
    drag.current = { mode, startX: e.clientX, startY: e.clientY, boxes, primary: o.id, rect: stageRef.current!.getBoundingClientRect(), started: false };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const snap = (val: number, targets: number[], th = 1) => {
    let best: number | null = null;
    for (const t of targets) if (Math.abs(val - t) < th && (best === null || Math.abs(val - t) < Math.abs(val - best))) best = t;
    return best;
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = ((e.clientX - d.startX) / d.rect.width) * 100;
    const dy = ((e.clientY - d.startY) / d.rect.height) * 100;
    if (!d.started) {
      if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 3) return;
      d.started = true;
      dispatch(E.checkpoint());
    }
    const b0 = d.boxes[d.primary];
    if (!b0) return;
    if (d.mode === 'move') {
      let ddx = dx, ddy = dy;
      const gv: number[] = [], gh: number[] = [];
      if (!e.altKey && Object.keys(d.boxes).length === 1) {
        const others = visible.filter((x) => x.id !== d.primary).map((x) => boxAt(x, time));
        const vt = [0, 50, 100, ...others.flatMap((b) => [b.x, b.x + b.width, b.x + b.width / 2])];
        const ht = [0, 50, 100, ...others.flatMap((b) => [b.y, b.y + b.height, b.y + b.height / 2])];
        const nx = b0.x + dx, ny = b0.y + dy;
        for (const [edge, off] of [[nx, 0], [nx + b0.width / 2, b0.width / 2], [nx + b0.width, b0.width]] as const) {
          const s = snap(edge, vt); if (s !== null) { ddx = s - off - b0.x; gv.push(s); break; }
        }
        for (const [edge, off] of [[ny, 0], [ny + b0.height / 2, b0.height / 2], [ny + b0.height, b0.height]] as const) {
          const s = snap(edge, ht); if (s !== null) { ddy = s - off - b0.y; gh.push(s); break; }
        }
      }
      setGuides({ v: gv, h: gh });
      for (const [id, b] of Object.entries(d.boxes)) {
        const ov = overlays.find((x) => x.id === id);
        if (ov) writeBox(ov, { x: b.x + ddx, y: b.y + ddy });
      }
      return;
    }
    const ov = overlays.find((x) => x.id === d.primary)!;
    if (d.mode === 'rotate') {
      const cx = d.rect.left + ((b0.x + b0.width / 2) / 100) * d.rect.width;
      const cy = d.rect.top + ((b0.y + b0.height / 2) / 100) * d.rect.height;
      let ang = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90;
      if (e.shiftKey) ang = Math.round(ang / 15) * 15;
      writeBox(ov, { rotation: Math.round(ang) });
      return;
    }
    let { x, y, width, height } = b0;
    const m = d.mode;
    if (m.includes('e')) width = Math.max(1, b0.width + dx);
    if (m.includes('s')) height = Math.max(1, b0.height + dy);
    if (m.includes('w')) { width = Math.max(1, b0.width - dx); x = b0.x + b0.width - width; }
    if (m.includes('n')) { height = Math.max(1, b0.height - dy); y = b0.y + b0.height - height; }
    if (e.shiftKey && m.length === 2) {
      const ratio = b0.width / b0.height;
      if (width / height > ratio) height = width / ratio; else width = height * ratio;
      if (m.includes('w')) x = b0.x + b0.width - width;
      if (m.includes('n')) y = b0.y + b0.height - height;
    }
    writeBox(ov, { x, y, width, height });
  };

  const end = () => { drag.current = null; setGuides({ v: [], h: [] }); };

  // YouTube: nothing may cover YouTube's player, so elements are previewed in the side panel viewers will see.
  if (isYouTube(video)) {
    const cards = visible.filter(railShows).sort((a, b) => a.start - b.start || a.zIndex - b.zIndex);
    return (
      <Box sx={(t) => ({ width: '100%', height: '100%', display: 'flex', gap: 2, p: 2.5, boxSizing: 'border-box', bgcolor: t.palette.mode === 'dark' ? '#12141b' : '#e8ebf2' })}>
        <style>{PLAYER_CSS}</style>
        <Box sx={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <Box sx={{ position: 'relative', aspectRatio: `${video.width || 16} / ${video.height || 9}`, maxWidth: '100%', maxHeight: '100%', width: '100%', bgcolor: '#000', borderRadius: '4px', overflow: 'hidden', boxShadow: '0 10px 30px rgba(15,23,42,.25)' }}>
            <YouTubeMedia ref={videoRef} videoId={video.externalId} {...onVideoEvents} />
          </Box>
        </Box>
        <Box sx={(t) => ({ width: 340, flexShrink: 0, display: 'flex', flexDirection: 'column', bgcolor: '#161a1f', color: '#fff', borderRadius: 1, overflow: 'hidden', border: `1px solid ${t.palette.divider}` })}
          onPointerDown={(e) => { if (e.target === e.currentTarget) dispatch(E.select({ id: null })); }}>
          <Box sx={{ px: 1.5, py: 1, borderBottom: '1px solid #262b33' }}>
            <Typography variant="subtitle2" fontWeight={700}>Side panel preview</Typography>
            <Typography variant="caption" sx={{ opacity: 0.7, display: 'block', lineHeight: 1.3 }}>
              YouTube does not allow anything on top of its player, so viewers see these beside the video. Position does not apply; Height sets each card's height.
            </Typography>
          </Box>
          <Box sx={{ flex: 1, overflow: 'auto', p: 1.5, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
            {cards.map((o) => (
              <RailCard key={o.id} o={o} ctx={ctx} time={time} selected={selected.includes(o.id)}
                style={{ opacity: time < visibleWindow(o)[0] || time > visibleWindow(o)[1] || o.hidden ? 0.4 : 1 }}
                onClick={() => dispatch(E.select({ id: o.id }))} />
            ))}
            {!cards.length && <Typography variant="body2" sx={{ opacity: 0.6, textAlign: 'center', mt: 3 }}>Nothing at this moment. Add a button, question or form at the playhead.</Typography>}
          </Box>
        </Box>
      </Box>
    );
  }

  return (
    <Box sx={(t) => ({
      width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 2.5, boxSizing: 'border-box',
      // A canvas with a faint dot grid around the video, light or dark with the theme.
      bgcolor: t.palette.mode === 'dark' ? '#12141b' : '#e8ebf2',
      backgroundImage: `radial-gradient(${t.palette.mode === 'dark' ? 'rgba(255,255,255,.06)' : 'rgba(30,41,59,.12)'} 1px, transparent 1px)`,
      backgroundSize: '18px 18px',
    })}>
      <style>{PLAYER_CSS}</style>
      <Box ref={stageRef} className="ivp-stage" onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        onDragOver={(e) => { if (onDropItem && (e.dataTransfer.types.includes(PRESET_MIME) || e.dataTransfer.types.includes(RESOURCE_MIME))) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDropHover(true); } }}
        onDragLeave={(e) => { if (e.currentTarget === e.target) setDropHover(false); }}
        onDrop={(e) => {
          setDropHover(false);
          if (!onDropItem) return;
          e.preventDefault();
          const r = stageRef.current!.getBoundingClientRect();
          onDropItem(e.dataTransfer, { x: ((e.clientX - r.left) / r.width) * 100, y: ((e.clientY - r.top) / r.height) * 100 });
        }}
        onPointerDown={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).tagName === 'VIDEO') dispatch(E.select({ id: null })); }}
        onDoubleClick={(e) => { if ((e.target as HTMLElement).tagName === 'VIDEO') onTogglePlay(); }}
        sx={{ position: 'relative', aspectRatio: `${video?.width || 16} / ${video?.height || 9}`, maxWidth: '100%', maxHeight: '100%', width: '100%', overflow: 'visible', bgcolor: '#000', boxShadow: dropHover ? '0 0 0 3px #4f8cff' : '0 10px 30px rgba(15,23,42,.25)', borderRadius: '4px', userSelect: 'none', transition: 'box-shadow .15s' }}>
        {video ? (
          <video ref={videoRef} src={video.url} crossOrigin="anonymous" playsInline preload="auto" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain' }} {...onVideoEvents} />
        ) : (
          <Box sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#888' }}>Choose a video in Settings</Box>
        )}
        <Box sx={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
          {visible.map((o) => {
            const out = time < visibleWindow(o)[0] || time > visibleWindow(o)[1] || o.hidden;
            return (
              <OverlayBox key={o.id} o={o} time={time} playing={playing} ctx={ctx}
                extraStyle={{ pointerEvents: 'none', opacity: out ? 0.35 : undefined, outline: out ? '1px dashed #fff' : undefined }} />
            );
          })}
        </Box>
        {/* Interaction layer: transparent boxes on top that receive the pointer, plus handles of the selection. */}
        <Box sx={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          {visible.map((o) => {
            const b = boxAt(o, time);
            const sel = selected.includes(o.id);
            return (
              <Box key={o.id} className="ivp-overlay" onPointerDown={(e) => begin(e, o, 'move')}
                sx={{
                  position: 'absolute', left: `${b.x}%`, top: `${b.y}%`, width: `${b.width}%`, height: `${b.height}%`, transform: b.rotation ? `rotate(${b.rotation}deg)` : undefined,
                  pointerEvents: 'auto', cursor: o.locked ? 'not-allowed' : drawingFor === o.id ? 'crosshair' : 'move', zIndex: sel ? 500 : 100 + o.zIndex,
                  outline: sel ? '2px solid #4f8cff' : '1px dashed transparent', '&:hover': { outlineColor: sel ? '#4f8cff' : 'rgba(255,255,255,.6)' },
                }}>
                {sel && selected.length === 1 && !o.locked && drawingFor !== o.id && (
                  <>
                    {HANDLES.map((h) => (
                      <Box key={h} onPointerDown={(e) => begin(e, o, h)} sx={{ position: 'absolute', ...handlePos[h], width: 10, height: 10, ml: '-5px', mt: '-5px', bgcolor: '#fff', border: '2px solid #4f8cff', borderRadius: '2px' }} />
                    ))}
                    <Box onPointerDown={(e) => begin(e, o, 'rotate')} title="Rotate (Shift: 15° steps)" sx={{ position: 'absolute', left: '50%', top: -26, width: 12, height: 12, ml: '-6px', bgcolor: '#4f8cff', borderRadius: '50%', cursor: 'grab', '&::after': { content: '""', position: 'absolute', left: 5, top: 12, width: 2, height: 14, bgcolor: '#4f8cff' } }} />
                  </>
                )}
                {drawingFor === o.id && (o.attributes.points ?? []).map((p: { x: number; y: number }, i: number) => (
                  <Box key={i} sx={{ position: 'absolute', left: `${p.x}%`, top: `${p.y}%`, width: 8, height: 8, ml: '-4px', mt: '-4px', bgcolor: i === 0 ? '#ff7043' : '#fff', borderRadius: '50%', border: '1px solid #000', pointerEvents: 'none' }} />
                ))}
              </Box>
            );
          })}
          {guides.v.map((g, i) => <Box key={`v${i}`} sx={{ position: 'absolute', left: `${g}%`, top: 0, bottom: 0, width: '1px', bgcolor: '#ff4081' }} />)}
          {guides.h.map((g, i) => <Box key={`h${i}`} sx={{ position: 'absolute', top: `${g}%`, left: 0, right: 0, height: '1px', bgcolor: '#ff4081' }} />)}
        </Box>
      </Box>
    </Box>
  );
});

export default EditorStage;
