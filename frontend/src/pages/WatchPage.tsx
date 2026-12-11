import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Box, CircularProgress, Typography } from '@mui/material';
import axios from 'axios';
import type { PlayerData } from '../api/types';
import InteractivePlayer, { TrackFn } from '../interactive/InteractivePlayer';

const API = import.meta.env.VITE_API_URL ?? '/api';

/** Public player (/watch/:slug) and embed (/embed/:slug). Sends analytics in small batches. */
export default function WatchPage({ mode }: { mode: 'public' | 'embed' }) {
  const { slug } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [data, setData] = useState<PlayerData | null>(null);
  const [error, setError] = useState('');
  const queue = useRef<{ type: string; overlayId?: string | null; videoTime?: number; data?: Record<string, unknown> }[]>([]);
  const sessionId = useMemo(() => {
    let s = sessionStorage.getItem('ivp_session');
    if (!s) { s = crypto.randomUUID?.() ?? String(Math.random()).slice(2); sessionStorage.setItem('ivp_session', s); }
    return s;
  }, []);

  useEffect(() => {
    setData(null); setError('');
    axios.get(`${API}/public/p/${slug}`).then((r) => { setData(r.data); document.title = r.data.title; }).catch(() => setError('This interactive video is not available.'));
  }, [slug]);

  const flush = useCallback(() => {
    if (!queue.current.length || !slug) return;
    const events = queue.current.splice(0, 100);
    const body = JSON.stringify({ sessionId, events });
    if (navigator.sendBeacon && document.visibilityState === 'hidden') navigator.sendBeacon(`${API}/public/p/${slug}/events`, new Blob([body], { type: 'application/json' }));
    else axios.post(`${API}/public/p/${slug}/events`, body, { headers: { 'Content-Type': 'application/json' } }).catch(() => undefined);
  }, [slug, sessionId]);

  useEffect(() => {
    const id = setInterval(flush, 4000);
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    document.addEventListener('visibilitychange', onHide);
    return () => { clearInterval(id); document.removeEventListener('visibilitychange', onHide); flush(); };
  }, [flush]);

  const track: TrackFn = useCallback((type, d) => {
    queue.current.push({ type, overlayId: d?.overlayId ?? null, videoTime: d?.videoTime, data: d?.data });
    if (['CLICK', 'QUIZ_ANSWER', 'BRANCH', 'INTERACTION', 'COMPLETE'].includes(type)) flush();
  }, [flush]);

  const pollResults = useCallback((overlayId: string) => axios.get(`${API}/public/p/${slug}/poll/${encodeURIComponent(overlayId)}`).then((r) => r.data.counts as Record<string, number>), [slug]);

  const initialVars = useMemo(() => {
    const v: Record<string, string> = {};
    params.forEach((val, key) => { if (key.startsWith('var.')) v[key.slice(4)] = val; });
    return v;
  }, [params]);

  if (error) return <Box sx={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#000', color: '#fff' }}><Typography>{error}</Typography></Box>;
  if (!data) return <Box sx={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#000' }}><CircularProgress /></Box>;
  if (mode === 'embed' && data.settings.allowEmbed === false) return <Box sx={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', bgcolor: '#000', color: '#fff' }}><Typography>Embedding is disabled for this video.</Typography></Box>;

  return (
    <Box sx={{ height: '100vh', width: '100vw', bgcolor: '#000' }}>
      <InteractivePlayer key={data.id} data={data} mode={mode} track={track} initialVars={initialVars} pollResults={pollResults}
        initialTime={params.get('t') ? Number(params.get('t')) : undefined}
        onBranch={(projectId, time) => {
          const link = data.links[projectId];
          if (link) { flush(); nav(`/${mode === 'embed' ? 'embed' : 'watch'}/${link.slug}${time ? `?t=${time}` : ''}`); }
        }} />
    </Box>
  );
}
