import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  AppBar, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControlLabel,
  IconButton, Slider, Switch, Tab, Tabs, Toolbar, Tooltip, Typography,
  Theme,
} from '@mui/material';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import UndoIcon from '@mui/icons-material/Undo';
import RedoIcon from '@mui/icons-material/Redo';
import SaveIcon from '@mui/icons-material/Save';
import PlayArrowIcon from '@mui/icons-material/PlayArrow';
import PauseIcon from '@mui/icons-material/Pause';
import VisibilityIcon from '@mui/icons-material/Visibility';
import EditIcon from '@mui/icons-material/Edit';
import PublicIcon from '@mui/icons-material/Public';
import ShareIcon from '@mui/icons-material/Share';
import InsightsIcon from '@mui/icons-material/Insights';
import LayersIcon from '@mui/icons-material/Layers';
import BookmarksIcon from '@mui/icons-material/Bookmarks';
import CommentIcon from '@mui/icons-material/Comment';
import SubtitlesIcon from '@mui/icons-material/Subtitles';
import DataObjectIcon from '@mui/icons-material/DataObject';
import TuneIcon from '@mui/icons-material/Tune';
import SkipPreviousIcon from '@mui/icons-material/SkipPrevious';
import SkipNextIcon from '@mui/icons-material/SkipNext';
import VolumeUpIcon from '@mui/icons-material/VolumeUp';
import VolumeOffIcon from '@mui/icons-material/VolumeOff';
import { AxiosError } from 'axios';
import { api, errorMessage, TOKEN_KEY } from '../api/client';
import type { Annotation, Overlay, PlayerData, Project, Subtitle, Tag } from '../api/types';
import { useAppDispatch, useAppSelector } from '../store';
import { E } from '../store/editorSlice';
import { useNotify } from '../components/Notify';
import { useCan } from '../components/hooks';
import InteractivePlayer from '../interactive/InteractivePlayer';
import { formatTime, uid } from '../interactive/utils';
import ShareDialog from '../pages/ShareDialog';
import EditorStage from './EditorStage';
import { overlayFromDrop } from './addItems';
import Timeline from './Timeline';
import Inspector from './Inspector';
import { AddPanel, AnnotationsPanel, ChaptersPanel, OverlaysPanel, SettingsPanel, TranscriptsPanel, VariablesPanel } from './panels';
import type { EditorRefs } from './controls';

type PanelKey = 'overlays' | 'chapters' | 'annotations' | 'transcripts' | 'variables' | 'settings';

/** Side panels are a soft tint in light mode, so white tiles and cards stand out on them. */
const panelBg = (t: Theme) => (t.palette.mode === 'dark' ? t.palette.background.paper : '#f5f6fb');

const PANELS: { key: PanelKey; label: string; icon: JSX.Element }[] = [
  { key: 'overlays', label: 'Layers', icon: <LayersIcon /> },
  { key: 'chapters', label: 'Chapters', icon: <BookmarksIcon /> },
  { key: 'annotations', label: 'Annotations', icon: <CommentIcon /> },
  { key: 'transcripts', label: 'Transcripts', icon: <SubtitlesIcon /> },
  { key: 'variables', label: 'Variables', icon: <DataObjectIcon /> },
  { key: 'settings', label: 'Settings', icon: <TuneIcon /> },
];

export default function EditorPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const dispatch = useAppDispatch();
  const notify = useNotify();
  const canEdit = useCan('EDITOR');
  const { doc, dirty, selected, selectedChapter, past, future, baseVersion, clipboard } = useAppSelector((s) => s.editor);
  const [project, setProject] = useState<Project | null>(null);
  const [annotations, setAnnotations] = useState<Annotation[]>([]);
  const [subtitles, setSubtitles] = useState<Subtitle[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);
  const [projects, setProjects] = useState<{ id: string; title: string; publicSlug?: string }[]>([]);
  const [panel, setPanel] = useState<PanelKey>('overlays');
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [share, setShare] = useState(false);
  const [autosave, setAutosave] = useState(() => localStorage.getItem('ivp_autosave') !== '0');
  const [viewAs, setViewAs] = useState<Record<string, string> | null>(null);
  const [drawingFor, setDrawingFor] = useState<string | null>(null);
  const [focusAnnotation, setFocusAnnotation] = useState<string | null>(null);
  const [timelineH, setTimelineH] = useState(240);

  const videoRef = useRef<HTMLVideoElement>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(false);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);

  /* ---------- load ---------- */
  useEffect(() => {
    let live = true;
    (async () => {
      try {
        const [p, t, list] = await Promise.all([api.get(`/projects/${id}`), api.get('/tags'), api.get('/projects')]);
        if (!live) return;
        setProject(p.data); setAnnotations(p.data.annotations); setSubtitles(p.data.subtitles); setTags(t.data);
        setProjects(list.data.filter((x: Project) => x.id !== id).map((x: Project) => ({ id: x.id, title: x.title, publicSlug: x.publicSlug })));
        setDuration(p.data.video?.durationSec ?? 0);
        dispatch(E.loadProject(p.data));
      } catch (e) { notify(errorMessage(e), 'error'); nav('/projects'); }
    })();
    return () => { live = false; dispatch(E.resetEditor()); };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  /* ---------- clock ---------- */
  // Drive the playhead from rAF, but throttle the React state update to ~20fps.
  // Updating `time` every frame (~60fps) reconciles the whole editor (stage,
  // timeline, inspector, panels) 60×/second and makes playback stutter.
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

  const seek = useCallback((t: number) => {
    const v = videoRef.current;
    const tt = Math.max(0, Math.min(t, duration || t));
    if (v) v.currentTime = tt;
    setTime(tt);
  }, [duration]);
  const togglePlay = useCallback(() => { const v = videoRef.current; if (!v) return; if (v.paused) v.play().catch(() => undefined); else v.pause(); }, []);
  useEffect(() => { if (videoRef.current) { videoRef.current.muted = muted; videoRef.current.playbackRate = rate; } }, [muted, rate]);

  /* ---------- save ---------- */
  const buildPayload = (d: NonNullable<typeof doc>, version: number, force = false) => ({
    baseVersion: version, force, overlays: d.overlays, chapters: d.chapters,
    meta: { title: d.meta.title, description: d.meta.description, videoId: d.meta.videoId, settings: d.meta.settings, variables: d.meta.variables, customCss: d.meta.customCss, tags: d.meta.tags },
  });

  // Latest unsaved state, for the unload/unmount flush below (handlers must not capture stale values).
  const pending = useRef<{ doc: typeof doc; dirty: boolean; version: number }>({ doc: null, dirty: false, version: 0 });
  pending.current = { doc, dirty: dirty && canEdit && !conflict, version: baseVersion };

  // The in-flight save, so leaving the editor can wait for it instead of racing it.
  const inflight = useRef<Promise<boolean> | null>(null);

  /**
   * Saves the document; resolves true when the server has it. Reads the latest
   * document and version from `pending`, so a stale callback never sends old data.
   */
  const save = useCallback(async (force = false): Promise<boolean> => {
    if (!id || !canEdit) return false;
    if (inflight.current) return inflight.current;
    const sent = pending.current.doc;
    if (!sent) return false;
    setSaving(true);
    const run = (async () => {
      try {
        const { data } = await api.put(`/projects/${id}/content`, buildPayload(sent, pending.current.version, force));
        // Edits made while the request was out are not in `data`: keep them marked unsaved.
        const stillDirty = pending.current.doc !== sent;
        dispatch(E.markSaved({ ...data, stillDirty }));
        pending.current = { ...pending.current, dirty: stillDirty && pending.current.dirty, version: data.version };
        setProject(data);
        if (data.video?.durationSec && data.videoId !== project?.videoId) setDuration(data.video.durationSec);
        setConflict(false);
        return true;
      } catch (e) {
        if ((e as AxiosError).response?.status === 409) setConflict(true);
        else notify(errorMessage(e, 'Save failed'), 'error');
        return false;
      } finally { setSaving(false); inflight.current = null; }
    })();
    inflight.current = run;
    return run;
  }, [id, dispatch, notify, project?.videoId, canEdit]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!autosave || !dirty || conflict) return;
    const t = setTimeout(() => save(), 4000);
    return () => clearTimeout(t);
  }, [autosave, dirty, doc, save, conflict]);

  /**
   * Leave the editor without losing work: wait for any running save, then save what is
   * still unsaved, and only navigate once the server has it.
   */
  const leave = useCallback(async (path: string) => {
    if (inflight.current) await inflight.current;
    if (pending.current.dirty && !(await save())) {
      notify('Your latest changes could not be saved. Fix the problem or save again before leaving.', 'error');
      return;
    }
    nav(path);
  }, [save, nav, notify]);

  /**
   * Last-chance save when the editor goes away without going through `leave`
   * (tab closed, page reloaded, browser back button, router navigation). A
   * `keepalive` request is allowed to finish after the page is gone. Browsers cap a
   * keepalive body at 64 KB; bigger documents rely on the unsaved-changes prompt.
   */
  const flush = useCallback((unloading: boolean) => {
    const p = pending.current;
    if (!p.dirty || !p.doc || !id) return false;
    const body = JSON.stringify(buildPayload(p.doc, p.version));
    const keepalive = body.length < 60_000;
    if (unloading && !keepalive) return false;
    const token = localStorage.getItem(TOKEN_KEY);
    fetch(`${api.defaults.baseURL ?? '/api'}/projects/${id}/content`, {
      method: 'PUT', keepalive, body,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    }).catch(() => undefined);
    pending.current = { ...p, dirty: false };
    return true;
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Ask before closing if there is unsaved work, and start saving it right away.
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!pending.current.dirty) return;
      save();
      e.preventDefault(); e.returnValue = '';
    };
    // An autosave still running may be cancelled by the browser, so flush regardless;
    // if both arrive, the server keeps the first and rejects the duplicate (409).
    const onPageHide = () => { flush(true); };
    // A page restored from the back/forward cache holds a stale version: reload it.
    const onPageShow = (e: PageTransitionEvent) => { if (e.persisted) window.location.reload(); };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [save, flush]);

  // Unmounting with unsaved work (e.g. browser back button) saves it on the way out.
  useEffect(() => () => { flush(false); }, [flush]);

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      const typing = ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) || el.isContentEditable;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); save(); return; }
      if (typing || preview) return;
      if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); dispatch(e.shiftKey ? E.redo() : E.undo()); }
      else if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); dispatch(E.redo()); }
      else if (mod && e.key.toLowerCase() === 'a') { e.preventDefault(); dispatch(E.selectAll()); }
      else if (mod && e.key.toLowerCase() === 'c') { dispatch(E.copySelection()); }
      else if (mod && e.key.toLowerCase() === 'v') {
        if (!clipboard.length) return;
        const minStart = Math.min(...clipboard.map((o) => o.start));
        dispatch(E.pasteOverlays(clipboard.map((o) => ({ ...JSON.parse(JSON.stringify(o)), id: uid(), start: o.start - minStart + time, end: o.end - minStart + time, keyframes: o.keyframes.map((k) => ({ ...k, time: k.time - minStart + time })) }))));
      } else if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        const sel = doc?.overlays.filter((o) => selected.includes(o.id)) ?? [];
        dispatch(E.pasteOverlays(sel.map((o) => ({ ...JSON.parse(JSON.stringify(o)), id: uid(), x: o.x + 2, y: o.y + 2, name: `${o.name} copy` }))));
      } else if (e.key === 'Delete' || e.key === 'Backspace') { if (selected.length) { e.preventDefault(); dispatch(E.deleteOverlays(selected)); } }
      else if (e.key === 'Escape') { dispatch(E.select({ id: null })); setDrawingFor(null); }
      else if (e.code === 'Space') { e.preventDefault(); togglePlay(); }
      else if (e.key.startsWith('Arrow') && selected.length) {
        e.preventDefault();
        const st = e.shiftKey ? 5 : 0.5;
        dispatch(E.moveOverlays({ ids: selected, dx: e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, dy: e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0 }));
      } else if (e.key === 'ArrowLeft') seek(time - (e.shiftKey ? 5 : 1 / 25));
      else if (e.key === 'ArrowRight') seek(time + (e.shiftKey ? 5 : 1 / 25));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [save, preview, dispatch, clipboard, time, doc, selected, togglePlay, seek]);

  const refs: EditorRefs = useMemo(() => ({
    projects: projects.map((p) => ({ id: p.id, title: p.title })), overlays: doc?.overlays ?? [], variables: doc?.meta.variables ?? [], currentTime: time, duration,
  }), [projects, doc?.overlays, doc?.meta.variables, time, duration]);

  const selectedOverlay: Overlay | undefined = selected.length === 1 ? doc?.overlays.find((o) => o.id === selected[0]) : undefined;
  useEffect(() => { if (drawingFor && selectedOverlay?.id !== drawingFor) setDrawingFor(null); }, [selectedOverlay?.id, drawingFor]);

  const video = useMemo(() => {
    if (!project || !doc) return null;
    if (doc.meta.videoId === project.videoId) return project.video;
    return null;
  }, [project, doc]);

  const playerData: PlayerData | null = useMemo(() => (doc && video ? {
    id: project!.id, title: doc.meta.title, description: doc.meta.description, settings: doc.meta.settings, variables: doc.meta.variables, customCss: doc.meta.customCss,
    video, overlays: doc.overlays, chapters: doc.chapters, subtitles, annotations, tags,
    links: Object.fromEntries(projects.map((p) => [p.id, { slug: p.publicSlug ?? p.id, title: p.title }])),
  } : null), [doc, video, project, subtitles, annotations, projects, tags]);

  const publish = async () => {
    if (inflight.current) await inflight.current;
    if (pending.current.dirty && !(await save())) return;
    try {
      const { data } = await api.post(`/projects/${id}/${project?.status === 'PUBLISHED' ? 'unpublish' : 'publish'}`);
      setProject(data); dispatch(E.markSaved({ ...data, stillDirty: pending.current.dirty }));
      notify(data.status === 'PUBLISHED' ? 'Published — share the link!' : 'Unpublished');
      if (data.status === 'PUBLISHED') setShare(true);
    } catch (e) { notify(errorMessage(e), 'error'); }
  };

  if (!doc || !project) return <Box sx={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><CircularProgress /></Box>;

  const videoMissing = doc.meta.videoId && doc.meta.videoId !== project.videoId;

  return (
    <Box sx={{ height: '100vh', display: 'flex', flexDirection: 'column', bgcolor: 'background.default', overflow: 'hidden' }}>
      <AppBar position="static" color="inherit" elevation={0} sx={{ borderBottom: '1px solid', borderColor: 'divider' }}>
        <Toolbar variant="dense" sx={{ gap: 1 }}>
          <Tooltip title="Back to interactive videos"><IconButton edge="start" onClick={() => leave('/projects')}><ArrowBackIcon /></IconButton></Tooltip>
          <Typography variant="subtitle1" noWrap sx={{ fontWeight: 700, maxWidth: 320 }}>{doc.meta.title}</Typography>
          <Chip size="small" label={project.status === 'PUBLISHED' ? 'Published' : 'Draft'} color={project.status === 'PUBLISHED' ? 'success' : 'default'} />
          <Typography variant="caption" color={dirty ? 'warning.main' : 'text.secondary'}>{saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'All changes saved'}</Typography>
          <Box sx={{ flex: 1 }} />
          {!preview && canEdit && (
            <>
              <Tooltip title="Undo (Ctrl+Z)"><span><IconButton size="small" disabled={!past.length} onClick={() => dispatch(E.undo())}><UndoIcon /></IconButton></span></Tooltip>
              <Tooltip title="Redo (Ctrl+Y)"><span><IconButton size="small" disabled={!future.length} onClick={() => dispatch(E.redo())}><RedoIcon /></IconButton></span></Tooltip>
              <FormControlLabel sx={{ mx: 1 }} control={<Switch size="small" checked={autosave} onChange={(e) => { setAutosave(e.target.checked); localStorage.setItem('ivp_autosave', e.target.checked ? '1' : '0'); }} />} label={<Typography variant="caption">Autosave</Typography>} />
            </>
          )}
          <Button size="small" variant={preview ? 'contained' : 'outlined'} color={preview ? 'secondary' : 'primary'} startIcon={preview ? <EditIcon /> : <VisibilityIcon />} onClick={() => { videoRef.current?.pause(); setPreview(!preview); }} disabled={!playerData}>
            {preview ? 'Back to editing' : 'Preview'}
          </Button>
          {canEdit && <Button size="small" variant="outlined" startIcon={<SaveIcon />} onClick={() => save()} disabled={!dirty || saving}>Save</Button>}
          {canEdit && <Button size="small" variant="contained" startIcon={<PublicIcon />} onClick={publish}>{project.status === 'PUBLISHED' ? 'Unpublish' : 'Publish'}</Button>}
          <Tooltip title="Share / embed"><IconButton size="small" onClick={() => setShare(true)}><ShareIcon /></IconButton></Tooltip>
          <Tooltip title="Analytics"><IconButton size="small" onClick={() => leave(`/projects/${id}/analytics`)}><InsightsIcon /></IconButton></Tooltip>
        </Toolbar>
      </AppBar>

      {preview && playerData ? (
        <Box sx={{ flex: 1, minHeight: 0 }}>
          <InteractivePlayer key={`preview-${baseVersion}`} data={playerData} mode="preview" initialTime={time} initialVars={viewAs ?? undefined}
            onBranch={(pid) => notify(`Viewers would continue with "${projects.find((p) => p.id === pid)?.title ?? pid}"`, 'info')} />
        </Box>
      ) : (
        <Box sx={{ flex: 1, minHeight: 0, display: 'flex' }}>
          {/* left rail */}
          <Tabs orientation="vertical" value={panel} onChange={(_, v) => setPanel(v)} sx={{ borderRight: '1px solid', borderColor: 'divider', bgcolor: panelBg, width: 76, '& .MuiTab-root': { minWidth: 0, minHeight: 64, fontSize: 10, px: 0.5 } }}>
            {PANELS.map((p) => <Tab key={p.key} value={p.key} icon={p.icon} label={p.label} />)}
          </Tabs>
          <Box sx={{ width: 280, borderRight: '1px solid', borderColor: 'divider', bgcolor: panelBg, overflow: 'auto' }}>
            {panel === 'overlays' && <OverlaysPanel refs={refs} overlays={doc.overlays} selected={selected} onSeek={seek} />}
            {panel === 'chapters' && <ChaptersPanel chapters={doc.chapters} refs={refs} onSeek={seek} selectedChapter={selectedChapter} />}
            {panel === 'annotations' && <AnnotationsPanel projectId={project.id} annotations={annotations} setAnnotations={setAnnotations} refs={refs} tags={tags} focusId={focusAnnotation} onSeek={seek} />}
            {panel === 'transcripts' && <TranscriptsPanel projectId={project.id} subtitles={subtitles} setSubtitles={setSubtitles} refs={refs} onSeek={seek} />}
            {panel === 'variables' && <VariablesPanel variables={doc.meta.variables} viewAs={viewAs} setViewAs={setViewAs} />}
            {panel === 'settings' && <SettingsPanel meta={doc.meta} refs={refs} subtitles={subtitles} />}
          </Box>

          {/* center */}
          <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
            <Box sx={{ flex: 1, minHeight: 0, position: 'relative' }}>
              {videoMissing && <Box sx={{ position: 'absolute', top: 8, left: '50%', transform: 'translateX(-50%)', zIndex: 10, bgcolor: 'warning.main', color: '#000', px: 2, py: 0.5, borderRadius: 1 }}>Save to load the newly chosen video</Box>}
              <EditorStage ref={videoRef} video={video} overlays={doc.overlays} selected={selected} time={time} playing={playing} viewAs={viewAs} drawingFor={drawingFor} onTogglePlay={togglePlay}
                onDropItem={(dt, at) => { const o = overlayFromDrop(dt, time, duration, doc.overlays.reduce((m, x) => Math.max(m, x.zIndex), -1) + 1, at); if (o) { dispatch(E.addOverlay(o)); setPanel('overlays'); } }}
                onVideoEvents={{
                  onLoadedMetadata: () => { const v = videoRef.current!; setDuration(v.duration); },
                  onPlay: () => setPlaying(true),
                  onPause: () => { setPlaying(false); setTime(videoRef.current?.currentTime ?? 0); },
                  onTimeUpdate: () => { if (!playing) setTime(videoRef.current?.currentTime ?? 0); },
                  onSeeked: () => setTime(videoRef.current?.currentTime ?? 0),
                }} />
            </Box>
            {/* transport */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, px: 1, borderTop: '1px solid', borderColor: 'divider', bgcolor: 'background.paper' }}>
              <Tooltip title="Previous overlay / chapter edge"><IconButton size="small" onClick={() => { const edges = [0, ...doc.overlays.flatMap((o) => [o.start, o.end]), ...doc.chapters.map((c) => c.start)].filter((x) => x < time - 0.05); seek(Math.max(...edges, 0)); }}><SkipPreviousIcon /></IconButton></Tooltip>
              <IconButton onClick={togglePlay}>{playing ? <PauseIcon /> : <PlayArrowIcon />}</IconButton>
              <Tooltip title="Next overlay / chapter edge"><IconButton size="small" onClick={() => { const edges = [...doc.overlays.flatMap((o) => [o.start, o.end]), ...doc.chapters.map((c) => c.start)].filter((x) => x > time + 0.05); if (edges.length) seek(Math.min(...edges)); }}><SkipNextIcon /></IconButton></Tooltip>
              <IconButton size="small" onClick={() => setMuted(!muted)}>{muted ? <VolumeOffIcon /> : <VolumeUpIcon />}</IconButton>
              <Typography variant="caption" sx={{ fontVariantNumeric: 'tabular-nums', mx: 1 }}>{formatTime(time, true)} / {formatTime(duration)}</Typography>
              <Slider size="small" min={0} max={duration || 1} step={0.01} value={time} onChange={(_, v) => seek(v as number)} sx={{ flex: 1, mx: 1 }} />
              {[0.5, 1, 2].map((r) => <Button key={r} size="small" variant={rate === r ? 'contained' : 'text'} sx={{ minWidth: 0, px: 0.8 }} onClick={() => setRate(r)}>{r}×</Button>)}
            </Box>
            {/* timeline */}
            <Box onPointerDown={(e) => {
              const y0 = e.clientY, h0 = timelineH;
              const mv = (ev: PointerEvent) => setTimelineH(Math.max(120, Math.min(window.innerHeight * 0.6, h0 - (ev.clientY - y0))));
              const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
              window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
            }} sx={{ height: 5, cursor: 'row-resize', bgcolor: 'divider', '&:hover': { bgcolor: 'primary.main' } }} />
            <Box sx={{ height: timelineH }}>
              <Timeline duration={duration} time={time} playing={playing} videoRef={videoRef} overlays={doc.overlays} chapters={doc.chapters} annotations={annotations} selected={selected} selectedChapter={selectedChapter} tags={tags}
                onSeek={seek} onSelectAnnotation={(aid) => { setPanel('annotations'); setFocusAnnotation(aid); }} />
            </Box>
          </Box>

          {/* inspector */}
          <Box sx={{ width: 344, borderLeft: '1px solid', borderColor: 'divider', bgcolor: panelBg, overflow: 'hidden' }}>
            {selectedOverlay ? (
              <Inspector key={selectedOverlay.id} overlay={selectedOverlay} refs={refs} tags={tags} onSeek={seek} drawing={drawingFor === selectedOverlay.id}
                onToggleDraw={() => setDrawingFor(drawingFor ? null : selectedOverlay.id)} />
            ) : (
              <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                {selected.length > 1 && (
                  <Box sx={{ m: 2, mb: 0, p: 1.5, borderRadius: 2, border: '1px solid', borderColor: 'divider', display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 600, flex: 1 }}>{selected.length} overlays selected</Typography>
                    <Button size="small" color="error" variant="outlined" onClick={() => dispatch(E.deleteOverlays(selected))}>Delete</Button>
                  </Box>
                )}
                <Box sx={{ flex: 1, minHeight: 0 }}><AddPanel refs={refs} overlays={doc.overlays} /></Box>
              </Box>
            )}
          </Box>
        </Box>
      )}

      <Dialog open={conflict} onClose={() => setConflict(false)}>
        <DialogTitle>Changed elsewhere</DialogTitle>
        <DialogContent><DialogContentText>Someone else saved this interactive video after you opened it. Reload to see their version (your unsaved changes are lost), or overwrite it with yours.</DialogContentText></DialogContent>
        <DialogActions>
          <Button onClick={() => setConflict(false)}>Cancel</Button>
          <Button onClick={async () => { const { data } = await api.get(`/projects/${id}`); dispatch(E.loadProject(data)); setProject(data); setConflict(false); }}>Reload theirs</Button>
          <Button color="error" variant="contained" onClick={() => save(true)}>Overwrite</Button>
        </DialogActions>
      </Dialog>
      {share && <ShareDialog project={project} onClose={() => setShare(false)} />}
    </Box>
  );
}
