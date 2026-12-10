import { CSSProperties } from 'react';
import { Box, Button, Typography } from '@mui/material';
import ReplayIcon from '@mui/icons-material/Replay';
import TouchAppIcon from '@mui/icons-material/TouchApp';
import type { Overlay } from '../api/types';
import OverlayContent, { RenderCtx } from './OverlayContent';
import { animationStyle } from './animations';
import { formatTime } from './utils';

/**
 * Interactive elements shown BESIDE a video instead of on top of it (YouTube videos: YouTube does
 * not allow anything over its player). Each element is drawn at full panel width; its height and
 * text size follow its size on the video, measured against a fixed reference stage height.
 */
const STAGE = 520; // px: reference height of the video stage that overlay sizes (% / cqh) are measured against
const MIN_H: Record<string, number> = { quiz: 240, form: 260, button: 44, text: 44, image: 120 };

/** Elements that make sense away from the picture (drawn marks and cursors do not). */
export function railShows(o: Overlay) {
  const a = o.attributes ?? {};
  if (o.type === 'cursor') return false;
  if (o.type === 'hotspot') return !!a.text || (o.events?.onClick?.length ?? 0) > 0;
  if (o.type === 'text') return String(a.text ?? '').replace(/<[^>]*>/g, '').trim().length > 0 || !!a.title;
  return true;
}

export function railLabel(o: Overlay) {
  const a = o.attributes ?? {};
  const raw = a.question || a.label || a.title || (typeof a.text === 'string' ? a.text.replace(/<[^>]*>/g, ' ') : '') || o.name || o.type;
  return String(raw).replace(/\s+/g, ' ').trim();
}

export function RailCard({ o, ctx, time, onClick, selected, style }: {
  o: Overlay; ctx: RenderCtx; time: number; onClick?: () => void; selected?: boolean; style?: CSSProperties;
}) {
  // Questions and forms need room for every answer / field plus their buttons, whatever their size on the video.
  const rows = o.type === 'quiz' ? (o.attributes.questionType === 'rating' ? 2 : (o.attributes.answers?.length ?? 2))
    : o.type === 'form' ? (o.attributes.fields?.length ?? 2) * 1.6 : 0;
  const need = o.type === 'quiz' ? 150 + rows * 46 + (o.attributes.voiceInput ? 72 : 0) : o.type === 'form' ? 130 + rows * 44 : 0;
  const h = Math.max(MIN_H[o.type] ?? 60, need, (o.height / 100) * STAGE);
  // A hotspot without a picture to point at becomes a labelled button.
  const shown: Overlay = o.type === 'hotspot'
    ? { ...o, type: 'button', attributes: { label: o.attributes.text || o.name || 'Open', variant: 'contained', color: o.attributes.color || '#0096ff', textColor: '#fff', fontSize: 2.6, radius: 40 } }
    : o;
  const anim = ctx.editing ? {} : animationStyle(o, time);
  return (
    <Box data-overlay-id={o.id} onClick={onClick}
      sx={{ position: 'relative', height: h, flexShrink: 0, borderRadius: 2, overflow: 'hidden', cursor: onClick ? 'pointer' : undefined,
        outline: selected ? '2px solid #4f8cff' : 'none', outlineOffset: 2, ...style }}>
      {/* container whose height is the reference stage, so cqh-based sizes come out the same as on the video */}
      <Box className="ivp-stage" sx={{ position: 'absolute', left: 0, top: 0, width: '100%', height: STAGE, pointerEvents: 'none' }}>
        <Box sx={{ width: '100%', height: h, pointerEvents: ctx.editing ? 'none' : 'auto', ...anim }}>
          <OverlayContent o={shown} ctx={ctx} />
        </Box>
      </Box>
    </Box>
  );
}

export default function InteractionRail({ overlays, active, ctx, time, fg, accent, ended, endMessage, onClick, onSeek, onReplay }: {
  overlays: Overlay[]; active: Overlay[]; ctx: RenderCtx; time: number; fg: string; accent: string;
  ended?: boolean; endMessage?: string; onClick: (o: Overlay) => void; onSeek: (t: number) => void; onReplay?: () => void;
}) {
  const now = active.filter(railShows).sort((a, b) => a.start - b.start || a.zIndex - b.zIndex);
  const upcoming = overlays
    .filter((o) => railShows(o) && !o.hidden && o.start > time + 0.2 && ['quiz', 'form', 'button', 'hotspot', 'link', 'youtube'].includes(o.type))
    .sort((a, b) => a.start - b.start).slice(0, 6);
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.5 }}>
      {ended && (
        <Box sx={{ p: 2, borderRadius: 2, bgcolor: `${accent}22`, textAlign: 'center' }}>
          {endMessage && <Typography variant="subtitle1" sx={{ fontWeight: 700, mb: 1 }}>{endMessage}</Typography>}
          {onReplay && <Button variant="contained" startIcon={<ReplayIcon />} onClick={onReplay} sx={{ bgcolor: accent }}>Watch again</Button>}
        </Box>
      )}
      {now.map((o) => (
        <RailCard key={o.id} o={o} ctx={ctx} time={time}
          onClick={(o.events?.onClick?.length ?? 0) > 0 || o.type === 'hotspot' ? () => onClick(o) : undefined} />
      ))}
      {!now.length && !ended && (
        <Box sx={{ py: 2, textAlign: 'center', opacity: 0.75 }}>
          <TouchAppIcon sx={{ fontSize: 32, color: accent }} />
          <Typography variant="body2" sx={{ color: fg }}>Offers, questions and links show up here as the video plays.</Typography>
        </Box>
      )}
      {upcoming.length > 0 && (
        <Box>
          <Typography variant="overline" sx={{ opacity: 0.6, color: fg }}>Coming up</Typography>
          {upcoming.map((o) => (
            <Box key={o.id} onClick={() => onSeek(o.start)}
              sx={{ display: 'flex', gap: 1, alignItems: 'center', py: 0.6, px: 1, borderRadius: 1, cursor: 'pointer', '&:hover': { bgcolor: `${accent}18` } }}>
              <Typography variant="caption" sx={{ color: accent, fontWeight: 700, minWidth: 36 }}>{formatTime(o.start)}</Typography>
              <Typography variant="body2" noWrap sx={{ color: fg }}>{railLabel(o)}</Typography>
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}
