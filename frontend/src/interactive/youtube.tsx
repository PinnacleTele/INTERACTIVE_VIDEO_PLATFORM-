import { CSSProperties, forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import type { Video } from '../api/types';

/* YouTube videos play in YouTube's own embedded player (IFrame Player API). Nothing may be drawn on
   top of that player, so interactive elements for these videos are shown beside it (see InteractionRail). */

type YTPlayer = {
  playVideo(): void; pauseVideo(): void; seekTo(s: number, allowSeekAhead: boolean): void;
  getCurrentTime(): number; getDuration(): number; getPlayerState(): number;
  mute(): void; unMute(): void; isMuted(): boolean; setVolume(v: number): void; setPlaybackRate(r: number): void; destroy(): void;
};
type YTNamespace = { Player: new (el: HTMLElement, opts: Record<string, unknown>) => YTPlayer };
declare global { interface Window { YT?: YTNamespace; onYouTubeIframeAPIReady?: () => void } }

let api: Promise<YTNamespace> | null = null;
function loadApi(): Promise<YTNamespace> {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  api ??= new Promise((resolve) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT!); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    document.head.appendChild(s);
  });
  return api;
}

export const isYouTube = (v: Pick<Video, 'sourceType' | 'externalId'> | null | undefined): v is Video & { externalId: string } =>
  !!v && v.sourceType === 'youtube' && !!v.externalId;

export interface YouTubeMediaProps {
  videoId: string;
  style?: CSSProperties;
  onLoadedMetadata?: () => void; onPlay?: () => void; onPause?: () => void; onSeeked?: () => void; onTimeUpdate?: () => void; onEnded?: () => void;
}

/**
 * YouTube's player behind the small part of the HTMLVideoElement interface the players use
 * (currentTime, paused, duration, play, pause, muted, volume, playbackRate), so the same
 * timing, pause-at-overlay and jump logic drives both kinds of video.
 */
const YouTubeMedia = forwardRef<HTMLVideoElement, YouTubeMediaProps>(function YouTubeMedia({ videoId, style, ...cb }, ref) {
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<YTPlayer | null>(null);
  const ready = useRef(false);
  const handlers = useRef(cb);
  handlers.current = cb;
  const pending = useRef<{ time?: number; muted?: boolean; volume?: number; rate?: number }>({});

  useImperativeHandle(ref, () => {
    const p = () => (ready.current ? player.current : null);
    const handle = {
      get currentTime() { return p()?.getCurrentTime() ?? pending.current.time ?? 0; },
      set currentTime(t: number) {
        const pl = p();
        if (!pl) { pending.current.time = t; return; }
        pl.seekTo(t, true);
        setTimeout(() => handlers.current.onSeeked?.(), 60);
      },
      get duration() { return p()?.getDuration() ?? 0; },
      get paused() { const st = p()?.getPlayerState(); return !(st === 1 || st === 3); },
      get ended() { return p()?.getPlayerState() === 0; },
      play() { p()?.playVideo(); return Promise.resolve(); },
      pause() { p()?.pauseVideo(); },
      get muted() { return p()?.isMuted() ?? !!pending.current.muted; },
      set muted(m: boolean) { const pl = p(); if (!pl) { pending.current.muted = m; return; } if (m) pl.mute(); else pl.unMute(); },
      get volume() { return pending.current.volume ?? 1; },
      set volume(v: number) { pending.current.volume = v; p()?.setVolume(Math.round(v * 100)); },
      get playbackRate() { return pending.current.rate ?? 1; },
      set playbackRate(r: number) { pending.current.rate = r; p()?.setPlaybackRate(r); },
    };
    return handle as unknown as HTMLVideoElement;
  }, []);

  useEffect(() => {
    let cancelled = false;
    let poll = 0;
    ready.current = false;
    loadApi().then((YT) => {
      if (cancelled || !host.current) return;
      const el = document.createElement('div');
      host.current.replaceChildren(el);
      player.current = new YT.Player(el, {
        videoId, host: 'https://www.youtube-nocookie.com', width: '100%', height: '100%',
        playerVars: { playsinline: 1, rel: 0, controls: 1, fs: 1, origin: window.location.origin },
        events: {
          onReady: () => {
            ready.current = true;
            const pl = player.current!; const pd = pending.current;
            if (pd.muted) pl.mute();
            if (pd.volume !== undefined) pl.setVolume(Math.round(pd.volume * 100));
            if (pd.rate) pl.setPlaybackRate(pd.rate);
            if (pd.time) pl.seekTo(pd.time, true);
            handlers.current.onLoadedMetadata?.();
          },
          onStateChange: (e: { data: number }) => {
            if (e.data === 1) handlers.current.onPlay?.();
            else if (e.data === 2) handlers.current.onPause?.();
            else if (e.data === 0) { handlers.current.onPause?.(); handlers.current.onEnded?.(); }
          },
        },
      });
      // While paused the viewer can still scrub in YouTube's own bar: keep the time in step.
      poll = window.setInterval(() => { if (ready.current) handlers.current.onTimeUpdate?.(); }, 300);
    });
    return () => { cancelled = true; clearInterval(poll); ready.current = false; try { player.current?.destroy(); } catch { /* gone */ } player.current = null; };
  }, [videoId]);

  return <div ref={host} style={{ position: 'absolute', inset: 0, ...style }} />;
});

export default YouTubeMedia;
