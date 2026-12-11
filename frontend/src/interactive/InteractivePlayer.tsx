import { CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Box, IconButton, Menu, MenuItem, Slider, Tab, Tabs, TextField, Tooltip, Typography, Button, ListItemText, Chip } from '@mui/material';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PauseIcon from '@mui/icons-material/Pause';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import FullscreenIcon from '@mui/icons-material/Fullscreen';
import FullscreenExitIcon from '@mui/icons-material/FullscreenExit';
import ClosedCaptionIcon from '@mui/icons-material/ClosedCaption';
import SpeedIcon from '@mui/icons-material/Speed';
import HdIcon from '@mui/icons-material/Hd';
import ViewSidebarIcon from '@mui/icons-material/ViewSidebar';
import ReplayIcon from '@mui/icons-material/Replay';
import Replay10Icon from '@mui/icons-material/Replay10';
import Forward10Icon from '@mui/icons-material/Forward10';
import type { Action, Annotation, Overlay, PlayerData } from '../api/types';
import { builtinVariables, conditionHolds, Variables } from './conditions';
import { boxAt } from './keyframes';
import { animationStyle, emphasisClass, EMPHASIS_CSS, visibleWindow } from './animations';
import OverlayContent, { QuizResult, RenderCtx } from './OverlayContent';
import { parseVTT, cueText, Cue } from './vtt';
import { formatTime, safeLink } from './utils';
import YouTubeMedia, { isYouTube } from './youtube';
import InteractionRail from './InteractionRail';
import TouchAppIcon from '@mui/icons-material/TouchApp';
import { useMediaQuery } from '@mui/material';
import { ENGAGE_CSS } from './engage';

export type TrackFn = (type: string, data?: { overlayId?: string | null; videoTime?: number; data?: Record<string, unknown> }) => void;

export interface InteractivePlayerProps {
  data: PlayerData;
  mode: 'public' | 'preview' | 'embed';
  initialTime?: number;
  initialVars?: Variables;
  onBranch?: (projectId: string, time: number) => void;
  track?: TrackFn;
  /** live poll totals (public player) */
  pollResults?: (overlayId: string) => Promise<Record<string, number>>;
  height?: number | string;
}

const ACTIVE_CLICK = ['button', 'hotspot', 'image', 'text', 'counter', 'chart', 'cursor', 'html'];

export function OverlayBox({ o, time, playing, ctx, onClick, extraStyle, children }: {
  o: Overlay; time: number; playing: boolean; ctx?: RenderCtx; onClick?: (e: React.MouseEvent) => void;
  extraStyle?: CSSProperties; children?: React.ReactNode;
}) {
  const box = boxAt(o, time);
  const anim = animationStyle(o, time);
  const emph = emphasisClass(o, time, playing);
  const hover = o.attributes.hoverStyle as { opacity?: number; scale?: number; borderColor?: string; backgroundColor?: string } | undefined;
  return (
    <div
      className="ivp-overlay"
      data-overlay-id={o.id}
      onClick={onClick}
      style={{
        position: 'absolute', left: `${box.x}%`, top: `${box.y}%`, width: `${box.width}%`, height: `${box.height}%`,
        transform: box.rotation ? `rotate(${box.rotation}deg)` : undefined, zIndex: 10 + (o.zIndex ?? 0),
        opacity: o.attributes.opacity ?? 1, ['--ivp-hover-opacity' as string]: hover?.opacity ?? 1, ['--ivp-hover-scale' as string]: hover?.scale ?? 1,
        ['--ivp-hover-border' as string]: hover?.borderColor || 'transparent', ['--ivp-hover-bg' as string]: hover?.backgroundColor || 'transparent',
        ...extraStyle,
      }}
    >
      <div className={emph.className} style={{ width: '100%', height: '100%', ...emph.style }}>
        <div className={hover ? 'ivp-hoverable' : undefined} style={{ width: '100%', height: '100%', ...anim }}>
          {children ?? (ctx && <OverlayContent o={o} ctx={ctx} />)}
        </div>
      </div>
    </div>
  );
}

export const PLAYER_CSS = `
${EMPHASIS_CSS}
${ENGAGE_CSS}
.ivp-stage { container-type: size; }
.ivp-rich p { margin: 0 0 .3em } .ivp-rich p:last-child { margin: 0 } .ivp-rich a { color: inherit }
.ivp-overlay:hover .ivp-hoverable { transform: scale(var(--ivp-hover-scale)); opacity: var(--ivp-hover-opacity); box-shadow: 0 0 0 2px var(--ivp-hover-border); background-color: var(--ivp-hover-bg) }
.ivp-hoverable { transition: transform .15s, opacity .15s, box-shadow .15s, background-color .15s }
.ivp-btn { transition: filter .15s, transform .1s } .ivp-btn:hover { filter: brightness(1.1) } .ivp-btn:active { transform: scale(.97) }
`;

function useSessionId() {
  return useMemo(() => {
    const k = 'ivp_session';
    let s = sessionStorage.getItem(k);
    if (!s) { s = crypto.randomUUID?.() ?? String(Math.random()).slice(2); sessionStorage.setItem(k, s); }
    return s;
  }, []);
}

export default function InteractivePlayer({ data, mode, initialTime, initialVars, onBranch, track, pollResults, height }: InteractivePlayerProps) {
  const s = data.settings;
  // YouTube videos play in YouTube's own player; interactive elements go in a panel beside it.
  const yt = isYouTube(data.video) ? data.video.externalId! : null;
  const narrow = useMediaQuery('(max-width:760px)');
  const videoRef = useRef<HTMLVideoElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(data.video.durationSec || 0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(!!s.muted || (!!s.autoplay && mode !== 'preview'));
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [ended, setEnded] = useState(false);
  const [vars, setVars] = useState<Variables>(() => {
    const v: Variables = { ...builtinVariables() };
    for (const d of data.variables ?? []) if (d.defaultValue !== undefined && d.defaultValue !== null && d.defaultValue !== '') v[d.name] = d.defaultValue;
    return { ...v, ...(initialVars ?? {}) };
  });
  const [answered, setAnsweredState] = useState<Record<string, unknown>>({});
  const [forced, setForced] = useState<Record<string, boolean>>({});
  const [subLang, setSubLang] = useState<string>(s.defaultSubtitle || data.subtitles.find((x) => x.isDefault)?.language || '');
  const [panelOpen, setPanelOpen] = useState(!!yt || (s.panelPosition !== 'hidden' && (s.panels.chapters || s.panels.transcript || s.panels.annotations)));
  const availableTabs = [...(yt ? ['interact' as const] : []), ...(['chapters', 'transcript', 'annotations'] as const).filter((t) =>
    s.panels[t] && (t === 'chapters' ? data.chapters.length : t === 'transcript' ? data.subtitles.length : data.annotations.length))];
  const [tab, setTab] = useState<string>(availableTabs[0] ?? 'chapters');
  const [ccAnchor, setCcAnchor] = useState<HTMLElement | null>(null);
  const [speedAnchor, setSpeedAnchor] = useState<HTMLElement | null>(null);

  /* ---------- quality: converted 1080p / 720p versions (or the original) ---------- */
  const sources = useMemo(() => data.video.sources?.length ? data.video.sources : [{ label: 'Original', height: 0, url: data.video.url }], [data.video]);
  const [quality, setQuality] = useState<string>('auto'); // 'auto' or a source label
  const [qualityAnchor, setQualityAnchor] = useState<HTMLElement | null>(null);
  const autoSource = useMemo(() => {
    // Small player, data saver or a slow connection: prefer 720p.
    const conn = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    const small = (rootRef.current?.clientWidth ?? window.innerWidth) < 900;
    const slow = !!conn?.saveData || ['slow-2g', '2g', '3g'].includes(conn?.effectiveType ?? '');
    return (small || slow ? sources.find((x) => x.height && x.height <= 720) : undefined) ?? sources[0];
  }, [sources]);
  const source = quality === 'auto' ? autoSource : sources.find((x) => x.label === quality) ?? autoSource;
  // Switching versions reloads the video: carry over the position and play state.
  const resume = useRef<{ time: number; play: boolean } | null>(null);
  const pickQuality = (q: string) => {
    const v = videoRef.current;
    if (v) resume.current = { time: v.currentTime, play: !v.paused };
    setQuality(q); setQualityAnchor(null);
  };
  const [transcriptQuery, setTranscriptQuery] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const prevTime = useRef(0);
  const progressSent = useRef(new Set<number>());
  const firstPlay = useRef(true);
  const sessionId = useSessionId();
  void sessionId;

  const clipIn = s.clip?.in ?? 0;
  const clipOut = s.clip?.out && s.clip.out > clipIn ? s.clip.out : duration || Infinity;
  const span = Math.max(0.001, (isFinite(clipOut) ? clipOut : duration) - clipIn);

  const t = useCallback<TrackFn>((type, d) => track?.(type, { videoTime: videoRef.current?.currentTime ?? 0, ...d }), [track]);

  useEffect(() => { t('VIEW'); }, [t]);

  // rAF clock: drive overlay animation while playing, but throttle the React
  // state update to ~20fps. Calling setTime every frame (~60fps) reconciles the
  // whole player tree (every active overlay, cues, progress bar) 60×/second,
  // which blocks the main thread and makes video playback stutter.
  useEffect(() => {
    let raf = 0;
    let last = 0;
    const loop = (ts: number) => {
      const v = videoRef.current;
      if (v && ts - last >= 50) { last = ts; setTime(v.currentTime); }
      raf = requestAnimationFrame(loop);
    };
    if (playing) raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [playing]);

  const cues = useMemo<Cue[]>(() => {
    const sub = data.subtitles.find((x) => x.language === subLang) ?? data.subtitles[0];
    return sub ? parseVTT(sub.vtt) : [];
  }, [data.subtitles, subLang]);
  const visibleCues = useMemo(() => cues.filter((c) => conditionHolds(c.condition, vars)), [cues, vars]);

  const seek = useCallback((sec: number, play?: boolean) => {
    const v = videoRef.current;
    if (!v) return;
    const target = Math.max(clipIn, Math.min(sec, isFinite(clipOut) ? clipOut - 0.05 : sec));
    v.currentTime = target; prevTime.current = target; setTime(target); setEnded(false);
    if (play) v.play().catch(() => undefined);
  }, [clipIn, clipOut]);

  const runActions = useCallback((actions: Action[], source: Overlay | null) => {
    const v = videoRef.current;
    for (const a of actions ?? []) {
      if (a.set && Object.keys(a.set).length) {
        setVars((cur) => {
          const next = { ...cur };
          for (const [k, val] of Object.entries(a.set!)) { if (val === null) delete next[k]; else next[k] = val; }
          return next;
        });
      }
      switch (a.type) {
        case 'play': v?.play().catch(() => undefined); break;
        case 'pause': v?.pause(); break;
        case 'openUrl': {
          const url = safeLink(a.target);
          if (!url) break;
          if (url.startsWith('#')) location.hash = url;
          else { v?.pause(); window.open(url, a.newTab === false ? '_self' : '_blank', 'noopener,noreferrer'); }
          break;
        }
        case 'jumpToTime': {
          // Going back (replay, "start again", review) re-arms the questions ahead of the
          // target, so they pause and ask again instead of showing "Answered".
          const to = Number(a.target) || 0;
          const ahead = new Set(data.overlays.filter((o) => o.start >= to).map((o) => o.id));
          setAnsweredState((cur) => Object.fromEntries(Object.entries(cur).filter(([id]) => !ahead.has(id))));
          seek(to, true);
          break;
        }
        case 'nextChapter': {
          const now = v?.currentTime ?? 0;
          const next = data.chapters.find((c) => c.start > now + 0.2);
          if (next) seek(next.start, true);
          break;
        }
        case 'jumpToHypervideo': {
          const target = String(a.target ?? '');
          if (!target) break;
          t('BRANCH', { overlayId: source?.id ?? null, data: { target, targetTitle: data.links[target]?.title ?? target } });
          v?.pause();
          if (onBranch) onBranch(target, Number(a.targetTime) || 0);
          break;
        }
        case 'showOverlay': if (a.target) setForced((f) => ({ ...f, [String(a.target)]: true })); break;
        case 'hideOverlay': if (a.target) setForced((f) => ({ ...f, [String(a.target)]: false })); break;
        default: break;
      }
    }
  }, [seek, data.chapters, data.links, data.overlays, onBranch, t]);

  const activeOverlays = useMemo(() => data.overlays.filter((o) => {
    if (o.hidden) return false;
    if (forced[o.id] === false) return false;
    if (!conditionHolds(o.condition, vars)) return false;
    if (forced[o.id] === true) return true;
    const [a, b] = visibleWindow(o);
    return time >= a && time <= b;
  }), [data.overlays, time, vars, forced]);

  // Crossing detection: pause at start, onStart / onEnd actions, progress milestones, clip end.
  useEffect(() => {
    const prev = prevTime.current;
    const now = time;
    prevTime.current = now;
    if (!playing || now < prev || now - prev > 1.5) return;
    for (const o of data.overlays) {
      if (o.hidden || !conditionHolds(o.condition, vars)) continue;
      if (prev < o.start && now >= o.start) {
        if (o.events?.onStart?.length) runActions(o.events.onStart, o);
        if (o.pause && !answered[o.id]) {
          videoRef.current?.pause(); if (videoRef.current) videoRef.current.currentTime = o.start;
          if (yt) { setPanelOpen(true); setTab('interact'); }
        }
      }
      if (prev < o.end && now >= o.end && o.events?.onEnd?.length) runActions(o.events.onEnd, o);
    }
    if (panelOpen && tab === 'annotations') {
      for (const a of data.annotations) {
        if (a.pause && prev < a.start && now >= a.start && conditionHolds(a.condition, vars)) videoRef.current?.pause();
      }
    }
    const pct = ((now - clipIn) / span) * 100;
    for (const m of [25, 50, 75, 100]) {
      if (pct >= m - 0.5 && !progressSent.current.has(m)) { progressSent.current.add(m); t('PROGRESS', { data: { percent: m } }); }
    }
    if (isFinite(clipOut) && now >= clipOut - 0.03) handleEnd();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [time]);

  const handleEnd = () => {
    const v = videoRef.current;
    if (!v) return;
    if (!ended) t('COMPLETE');
    const ea = s.endAction ?? { type: 'none' };
    if (s.loop || ea.type === 'loop') { progressSent.current.clear(); seek(clipIn, true); return; }
    v.pause(); setEnded(true);
    if (ea.type === 'jumpToHypervideo' && ea.target) runActions([{ type: 'jumpToHypervideo', target: ea.target, targetTime: ea.targetTime }], null);
    if (ea.type === 'openUrl' && ea.target) runActions([{ type: 'openUrl', target: ea.target }], null);
  };

  const ctx: RenderCtx = useMemo(() => ({
    time, playing, editing: false, vars, answered,
    setAnswered: (id, v) => setAnsweredState((cur) => ({ ...cur, [id]: v })),
    onActions: runActions,
    onQuiz: (o: Overlay, r: QuizResult) => t('QUIZ_ANSWER', { overlayId: o.id, data: { question: o.attributes.question, answers: r.answers, correct: r.correct, value: r.value } }),
    onForm: (o: Overlay, values: Record<string, string>) => t('INTERACTION', { overlayId: o.id, data: { kind: 'form', values } }),
    onInteract: (o: Overlay, d: Record<string, unknown>) => t('INTERACTION', { overlayId: o.id, data: d }),
    pollResults,
  }), [time, playing, vars, answered, runActions, t, pollResults]);

  const onOverlayClick = (o: Overlay) => {
    if (!ACTIVE_CLICK.includes(o.type)) return;
    const acts = o.events?.onClick ?? [];
    t('CLICK', { overlayId: o.id, data: { name: o.name, type: o.type } });
    if (acts.length) runActions(acts, o);
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (ended) { progressSent.current.clear(); seek(clipIn, true); return; }
    if (v.paused) v.play().catch(() => undefined); else v.pause();
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) rootRef.current?.requestFullscreen?.(); else document.exitFullscreen?.();
  };
  useEffect(() => {
    const f = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag) || (e.target as HTMLElement)?.isContentEditable) return;
      if (!rootRef.current?.contains(document.activeElement) && document.activeElement !== document.body) return;
      const v = videoRef.current; if (!v) return;
      if (e.code === 'Space' || e.key === 'k') { e.preventDefault(); togglePlay(); }
      else if (e.key === 'ArrowRight') seek(v.currentTime + 5);
      else if (e.key === 'ArrowLeft') seek(v.currentTime - 5);
      else if (e.key === 'f') toggleFullscreen();
      else if (e.key === 'm') setMuted((m) => !m);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => { if (videoRef.current) { videoRef.current.muted = muted; videoRef.current.volume = volume; } }, [muted, volume]);
  useEffect(() => { if (videoRef.current) videoRef.current.playbackRate = rate; }, [rate]);
  useEffect(() => { if (!toast) return; const id = setTimeout(() => setToast(null), 2500); return () => clearTimeout(id); }, [toast]);

  const onLoaded = () => {
    const v = videoRef.current!;
    setDuration(v.duration);
    const start = initialTime ?? s.startTime ?? clipIn;
    v.currentTime = Math.max(clipIn, start || clipIn);
    setTime(v.currentTime); prevTime.current = v.currentTime;
    if (s.autoplay) v.play().catch(() => { setMuted(true); v.muted = true; v.play().catch(() => undefined); });
  };

  const dark = s.theme !== 'light';
  const accent = s.accentColor || '#2196f3';
  const fg = dark ? '#fff' : '#111';
  const panelBg = dark ? '#161a1f' : '#fafafa';
  const activeCue = visibleCues.find((c) => time >= c.start && time <= c.end);
  const activeChapter = [...data.chapters].reverse().find((c) => time >= c.start);
  const scopeClass = `ivp-p-${data.id.replace(/[^a-z0-9]/gi, '').slice(0, 12)}`;
  const pos = (sec: number) => `${Math.max(0, Math.min(100, ((sec - clipIn) / span) * 100))}%`;
  const showPanel = panelOpen && availableTabs.length > 0 && (!!yt || s.panelPosition !== 'hidden');
  const side = s.panelPosition === 'bottom' || (yt && narrow) ? 'column' : 'row';
  const replay = () => { progressSent.current.clear(); setAnsweredState({}); seek(clipIn, true); };

  const annotationRow = (a: Annotation) => {
    const active = time >= a.start && time <= a.end;
    const showBody = ['text', 'image', 'quiz'].includes(a.type) || active;
    return (
      <Box key={a.id} onClick={() => seek(a.start)} sx={{ p: 1.2, mb: 1, borderRadius: 1.5, cursor: 'pointer', border: '1px solid', borderColor: active ? accent : 'divider', bgcolor: active ? `${accent}22` : 'transparent' }}>
        <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', mb: 0.5 }}>
          <Typography variant="caption" sx={{ color: accent, fontWeight: 700 }}>{formatTime(a.start)}</Typography>
          <Typography variant="subtitle2" sx={{ flex: 1 }} noWrap>{a.name || a.type}</Typography>
          {a.user && <Chip size="small" label={a.user.name} sx={{ height: 18, fontSize: 10, bgcolor: a.user.color, color: '#fff' }} />}
        </Box>
        {a.tags.length > 0 && <Box sx={{ mb: 0.5 }}>{a.tags.map((tg) => <Chip key={tg} size="small" label={data.tags?.find((x) => x.key === tg)?.label ?? tg} sx={{ height: 18, fontSize: 10, mr: 0.5, bgcolor: data.tags?.find((x) => x.key === tg)?.color, color: '#fff' }} />)}</Box>}
        {showBody && (
          <Box className="ivp-stage" sx={{ position: 'relative', width: '100%', height: a.type === 'text' ? 120 : 180, borderRadius: 1, overflow: 'hidden' }} onClick={(e) => e.stopPropagation()}>
            <OverlayContent o={{ ...(a as unknown as Overlay), x: 0, y: 0, width: 100, height: 100, rotation: 0, zIndex: 0, keyframes: [], bindings: null, events: null, locked: false, hidden: false, attributes: a.type === 'text' ? { shape: 'none', textColor: fg, fontSize: 11, padding: 1, ...a.attributes, backgroundColor: 'transparent' } : a.attributes }} ctx={ctx} />
          </Box>
        )}
      </Box>
    );
  };

  return (
    <Box ref={rootRef} tabIndex={-1} className={scopeClass} sx={{ display: 'flex', flexDirection: side, width: '100%', height: height ?? '100%', bgcolor: dark ? '#000' : '#e9e9e9', color: fg, outline: 'none', overflow: 'hidden' }}>
      <style>{PLAYER_CSS}{data.customCss ? `.${scopeClass} { ${data.customCss} }` : ''}</style>
      <Box sx={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', position: 'relative' }}>
        {s.showTitle && mode !== 'embed' && (
          <Box sx={{ px: 2, py: 1, display: 'flex', alignItems: 'center', gap: 1, bgcolor: dark ? '#0d0f12' : '#fff' }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700, flex: 1 }} noWrap>{data.title}</Typography>
            {activeChapter && <Chip size="small" label={activeChapter.title} sx={{ bgcolor: activeChapter.color, color: '#fff' }} />}
          </Box>
        )}
        <Box sx={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#000', position: 'relative', containerType: 'size' }}>
          {/* Stage: exactly the size of the picture (largest box of the video's shape that fits), so overlays never sit on black bars. */}
          <Box className="ivp-stage" sx={{ position: 'relative', aspectRatio: `${data.video.width || 16} / ${data.video.height || 9}`,
            width: `min(100cqw, 100cqh * ${(data.video.width || 16) / (data.video.height || 9)})`, height: 'auto', overflow: 'hidden' }}
            onClick={(e) => { if ((e.target as HTMLElement).tagName === 'VIDEO') togglePlay(); }}>
            {yt ? (
              <YouTubeMedia ref={videoRef} videoId={yt}
                onLoadedMetadata={onLoaded}
                onPlay={() => { setPlaying(true); setEnded(false); if (firstPlay.current) { firstPlay.current = false; t('PLAY'); } }}
                onPause={() => { setPlaying(false); setTime(videoRef.current?.currentTime ?? 0); }}
                onSeeked={() => setTime(videoRef.current?.currentTime ?? 0)}
                onTimeUpdate={() => { if (!playing) setTime(videoRef.current?.currentTime ?? 0); }}
                onEnded={handleEnd} />
            ) : (<>
            <video
              ref={videoRef} src={source.url} poster={data.video.thumbnailUrl ?? undefined} playsInline preload="auto"
              style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'contain', background: '#000' }}
              onLoadedMetadata={(e) => {
                const r = resume.current;
                if (r) { resume.current = null; const v = e.currentTarget; v.currentTime = r.time; v.playbackRate = rate; if (r.play) v.play().catch(() => undefined); return; }
                onLoaded();
              }}
              onPlay={() => { setPlaying(true); setEnded(false); if (firstPlay.current) { firstPlay.current = false; t('PLAY'); } }}
              onPause={() => { setPlaying(false); setTime(videoRef.current?.currentTime ?? 0); }}
              onSeeked={() => setTime(videoRef.current?.currentTime ?? 0)}
              onTimeUpdate={() => { if (!playing) setTime(videoRef.current?.currentTime ?? 0); }}
              onEnded={handleEnd}
            />
            {activeOverlays.map((o) => (
              // Shown on demand (showOverlay) outside its own time span: draw it as it looks once its entrance has played.
              <OverlayBox key={o.id} o={o} playing={playing} ctx={ctx}
                time={forced[o.id] && (time < o.start || time > o.end) ? o.start + Math.min(1.5, (o.end - o.start) / 2) : time} onClick={(e) => { e.stopPropagation(); onOverlayClick(o); }}
                extraStyle={{ cursor: (o.events?.onClick?.length ?? 0) > 0 ? 'pointer' : undefined, pointerEvents: o.type === 'cursor' ? 'none' : undefined }} />
            ))}
            {activeCue && (
              <Box sx={{ position: 'absolute', left: '50%', bottom: '6%', transform: 'translateX(-50%)', maxWidth: '86%', zIndex: 900, bgcolor: 'rgba(0,0,0,.75)', color: '#fff', px: 1.5, py: 0.5, borderRadius: 1, fontSize: '3.6cqh', textAlign: 'center', whiteSpace: 'pre-line', pointerEvents: 'none' }}>
                {cueText(activeCue.text)}
              </Box>
            )}
            {ended && (s.endAction?.type === 'showEndScreen' || s.endAction?.type === 'none') && (
              <Box sx={{ position: 'absolute', inset: 0, zIndex: 950, bgcolor: 'rgba(0,0,0,.7)', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 2, color: '#fff' }}>
                {s.endAction?.message && <Typography variant="h5" sx={{ textAlign: 'center', px: 3 }}>{s.endAction.message}</Typography>}
                <Button variant="contained" startIcon={<ReplayIcon />} onClick={() => { progressSent.current.clear(); setAnsweredState({}); seek(clipIn, true); }} sx={{ bgcolor: accent }}>Watch again</Button>
              </Box>
            )}
            {!playing && !ended && time <= clipIn + 0.05 && (
              <Box onClick={togglePlay} sx={{ position: 'absolute', inset: 0, zIndex: 940, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                <Box sx={{ width: '14cqh', height: '14cqh', minWidth: 56, minHeight: 56, borderRadius: '50%', bgcolor: accent, display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: 6 }}>
                  <PlayArrowIcon sx={{ color: '#fff', fontSize: 40 }} />
                </Box>
              </Box>
            )}
            {toast && <Box sx={{ position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 960, bgcolor: 'rgba(0,0,0,.85)', color: '#fff', px: 2, py: 1, borderRadius: 1 }}>{toast}</Box>}
            </>)}
          </Box>
        </Box>
        {/* YouTube videos use YouTube's own controls; only the panel toggle is added below the player. */}
        {yt && !showPanel && (
          <Box sx={{ bgcolor: dark ? '#0d0f12' : '#fff', px: 1.5, py: 0.5, display: 'flex', justifyContent: 'flex-end' }}>
            <Button size="small" startIcon={<TouchAppIcon />} onClick={() => setPanelOpen(true)} sx={{ color: accent }}>Show offers & questions</Button>
          </Box>
        )}
        {s.showControls && !yt && (
          <Box sx={{ bgcolor: dark ? '#0d0f12' : '#fff', px: 1.5, pt: 0.5, pb: 0.5 }}>
            {/* Progress bar with chapter, overlay and annotation markers */}
            <Box sx={{ position: 'relative', height: 22 }}>
              {s.showChapterMarkers && data.chapters.map((c) => (
                <Tooltip key={c.id} title={c.title}>
                  <Box sx={{ position: 'absolute', top: 2, height: 4, left: pos(c.start), width: `calc(${pos(c.end)} - ${pos(c.start)})`, bgcolor: c.color, opacity: 0.85, borderRight: '2px solid', borderColor: dark ? '#0d0f12' : '#fff' }} />
                </Tooltip>
              ))}
              {s.showAnnotationMarkers && data.annotations.filter((a) => conditionHolds(a.condition, vars)).map((a) => (
                <Tooltip key={a.id} title={a.name}><Box onClick={() => seek(a.start)} sx={{ position: 'absolute', bottom: 0, left: pos(a.start), width: 6, height: 6, ml: '-3px', borderRadius: '50%', bgcolor: a.user?.color ?? accent, cursor: 'pointer', zIndex: 2 }} /></Tooltip>
              ))}
              {data.overlays.filter((o) => ['quiz', 'form', 'hotspot', 'button'].includes(o.type) && !o.hidden && conditionHolds(o.condition, vars)).map((o) => (
                <Box key={o.id} sx={{ position: 'absolute', top: 1, left: pos(o.start), width: 3, height: 6, bgcolor: '#ffca28', zIndex: 2, pointerEvents: 'none' }} />
              ))}
              <Slider size="small" min={clipIn} max={isFinite(clipOut) ? clipOut : duration || 1} step={0.01} value={Math.min(time, isFinite(clipOut) ? clipOut : time)}
                onChange={(_, v) => seek(v as number)} sx={{ position: 'absolute', left: 0, right: 0, top: 4, p: '6px 0 !important', color: accent }} aria-label="Seek" />
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <IconButton size="small" onClick={togglePlay} sx={{ color: fg }} aria-label={playing ? 'Pause' : 'Play'}>{ended ? <ReplayIcon /> : playing ? <PauseIcon /> : <PlayArrowIcon />}</IconButton>
              <IconButton size="small" onClick={() => seek(time - 10)} sx={{ color: fg }} aria-label="Back 10s"><Replay10Icon fontSize="small" /></IconButton>
              <IconButton size="small" onClick={() => seek(time + 10)} sx={{ color: fg }} aria-label="Forward 10s"><Forward10Icon fontSize="small" /></IconButton>
              <IconButton size="small" onClick={() => setMuted(!muted)} sx={{ color: fg }} aria-label="Mute">{muted ? <VolumeOffIcon /> : <VolumeUpIcon />}</IconButton>
              <Slider size="small" min={0} max={1} step={0.05} value={muted ? 0 : volume} onChange={(_, v) => { setVolume(v as number); setMuted(v === 0); }} sx={{ width: 70, color: fg, display: { xs: 'none', sm: 'block' } }} aria-label="Volume" />
              <Typography variant="caption" sx={{ ml: 1, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{formatTime(time - clipIn)} / {formatTime(span)}</Typography>
              <Box sx={{ flex: 1 }} />
              {sources.length > 1 && (
                <>
                  <Tooltip title={`Quality: ${quality === 'auto' ? `Auto (${source.label})` : source.label}`}>
                    <IconButton size="small" onClick={(e) => setQualityAnchor(e.currentTarget)} sx={{ color: fg }} aria-label="Quality"><HdIcon fontSize="small" /></IconButton>
                  </Tooltip>
                  <Menu anchorEl={qualityAnchor} open={!!qualityAnchor} onClose={() => setQualityAnchor(null)} container={rootRef.current}>
                    <MenuItem selected={quality === 'auto'} onClick={() => pickQuality('auto')}>Auto ({autoSource.label})</MenuItem>
                    {sources.map((x) => <MenuItem key={x.label} selected={quality === x.label} onClick={() => pickQuality(x.label)}>{x.label}</MenuItem>)}
                  </Menu>
                </>
              )}
              <IconButton size="small" onClick={(e) => setSpeedAnchor(e.currentTarget)} sx={{ color: fg }} aria-label="Speed"><SpeedIcon fontSize="small" /></IconButton>
              <Menu anchorEl={speedAnchor} open={!!speedAnchor} onClose={() => setSpeedAnchor(null)} container={rootRef.current}>
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map((r) => <MenuItem key={r} selected={r === rate} onClick={() => { setRate(r); setSpeedAnchor(null); }}>{r}×</MenuItem>)}
              </Menu>
              {data.subtitles.length > 0 && (
                <>
                  <IconButton size="small" onClick={(e) => setCcAnchor(e.currentTarget)} sx={{ color: subLang ? accent : fg }} aria-label="Subtitles"><ClosedCaptionIcon /></IconButton>
                  <Menu anchorEl={ccAnchor} open={!!ccAnchor} onClose={() => setCcAnchor(null)} container={rootRef.current}>
                    <MenuItem selected={!subLang} onClick={() => { setSubLang(''); setCcAnchor(null); }}>Off</MenuItem>
                    {data.subtitles.map((x) => <MenuItem key={x.language} selected={subLang === x.language} onClick={() => { setSubLang(x.language); setCcAnchor(null); }}><ListItemText>{x.label}</ListItemText></MenuItem>)}
                  </Menu>
                </>
              )}
              {availableTabs.length > 0 && s.panelPosition !== 'hidden' && <IconButton size="small" onClick={() => setPanelOpen(!panelOpen)} sx={{ color: panelOpen ? accent : fg }} aria-label="Toggle panel"><ViewSidebarIcon /></IconButton>}
              <IconButton size="small" onClick={toggleFullscreen} sx={{ color: fg }} aria-label="Fullscreen">{fullscreen ? <FullscreenExitIcon /> : <FullscreenIcon />}</IconButton>
            </Box>
          </Box>
        )}
      </Box>
      {showPanel && (
        <Box sx={{ width: side === 'row' ? (yt ? { xs: 300, md: 380 } : { xs: 260, md: 340 }) : '100%', height: side === 'column' ? (yt ? '52%' : 240) : 'auto', flexShrink: 0, bgcolor: panelBg, display: 'flex', flexDirection: 'column', borderLeft: side === 'row' ? '1px solid' : 'none', borderTop: side === 'column' ? '1px solid' : 'none', borderColor: dark ? '#262b33' : '#ddd' }}>
          <Tabs value={availableTabs.includes(tab as never) ? tab : availableTabs[0]} onChange={(_, v) => setTab(v)} variant="fullWidth" sx={{ minHeight: 40, '& .MuiTab-root': { minHeight: 40, color: fg, opacity: 0.7 }, '& .Mui-selected': { color: `${accent} !important`, opacity: 1 }, '& .MuiTabs-indicator': { bgcolor: accent } }}>
            {availableTabs.includes('interact') && <Tab value="interact" label="Shop & interact" />}
            {availableTabs.includes('chapters') && <Tab value="chapters" label="Chapters" />}
            {availableTabs.includes('transcript') && <Tab value="transcript" label="Transcript" />}
            {availableTabs.includes('annotations') && <Tab value="annotations" label="Notes" />}
          </Tabs>
          <Box sx={{ flex: 1, overflow: 'auto', p: 1.5 }}>
            {tab === 'interact' && (
              <InteractionRail overlays={data.overlays.filter((o) => conditionHolds(o.condition, vars))} active={activeOverlays} ctx={ctx} time={time} fg={fg} accent={accent}
                ended={ended} endMessage={s.endAction?.message} onReplay={replay} onClick={onOverlayClick} onSeek={(x) => seek(x, true)} />
            )}
            {tab === 'chapters' && data.chapters.map((c, i) => {
              const active = activeChapter?.id === c.id;
              return (
                <Box key={c.id} onClick={() => seek(c.start, true)} sx={{ display: 'flex', gap: 1.5, p: 1.2, mb: 0.5, borderRadius: 1.5, cursor: 'pointer', bgcolor: active ? `${accent}22` : 'transparent', '&:hover': { bgcolor: `${accent}15` } }}>
                  <Box sx={{ width: 4, borderRadius: 2, bgcolor: c.color }} />
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Typography variant="subtitle2" sx={{ fontWeight: active ? 700 : 500 }}>{i + 1}. {c.title}</Typography>
                    <Typography variant="caption" sx={{ opacity: 0.7 }}>{formatTime(c.start)} – {formatTime(c.end)}</Typography>
                    {c.description && <Typography variant="body2" sx={{ opacity: 0.8, mt: 0.3 }}>{c.description}</Typography>}
                  </Box>
                </Box>
              );
            })}
            {tab === 'transcript' && (
              <>
                <TextField size="small" fullWidth placeholder="Search transcript" value={transcriptQuery} onChange={(e) => setTranscriptQuery(e.target.value)} sx={{ mb: 1, '& input': { color: fg }, '& fieldset': { borderColor: dark ? '#333' : '#ccc' } }} />
                {data.subtitles.length > 1 && (
                  <Box sx={{ mb: 1, display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                    {data.subtitles.map((x) => <Chip key={x.language} size="small" label={x.label} onClick={() => setSubLang(x.language)} color={x.language === (subLang || data.subtitles[0].language) ? 'primary' : 'default'} />)}
                  </Box>
                )}
                {visibleCues.filter((c) => !transcriptQuery || cueText(c.text).toLowerCase().includes(transcriptQuery.toLowerCase())).map((c) => {
                  const active = time >= c.start && time <= c.end;
                  return (
                    <Box key={c.id} onClick={() => seek(c.start, true)} ref={(el: HTMLDivElement | null) => { if (active && el && playing) el.scrollIntoView({ block: 'nearest' }); }}
                      sx={{ display: 'flex', gap: 1, p: 0.8, borderRadius: 1, cursor: 'pointer', bgcolor: active ? `${accent}33` : 'transparent', '&:hover': { bgcolor: `${accent}15` } }}>
                      <Typography variant="caption" sx={{ color: accent, minWidth: 40, pt: '2px' }}>{formatTime(c.start)}</Typography>
                      <Typography variant="body2">{cueText(c.text)}</Typography>
                    </Box>
                  );
                })}
              </>
            )}
            {tab === 'annotations' && data.annotations.filter((a) => conditionHolds(a.condition, vars)).map(annotationRow)}
          </Box>
        </Box>
      )}
    </Box>
  );
}
