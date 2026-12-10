import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Autocomplete, Box, Button, Card, CardActionArea, CardContent, CardMedia, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  Grid, IconButton, InputAdornment, LinearProgress, Menu, MenuItem, Pagination, Stack, TextField, Tooltip, Typography,
} from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import SearchIcon from '@mui/icons-material/Search';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import MovieIcon from '@mui/icons-material/Movie';
import PlayCircleIcon from '@mui/icons-material/PlayCircle';
import { api, errorMessage } from '../api/client';
import type { Video } from '../api/types';
import PageHeader from '../components/PageHeader';
import ConfirmDialog from '../components/ConfirmDialog';
import { useNotify } from '../components/Notify';
import { useCan } from '../components/hooks';
import { formatBytes, formatTime, probeVideo, videoFrameAt } from '../interactive/utils';

interface UploadItem { file: File; progress: number; status: 'waiting' | 'uploading' | 'done' | 'error'; error?: string; title: string }

export function UploadDialog({ open, onClose, onUploaded }: { open: boolean; onClose: () => void; onUploaded: (v: Video) => void }) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const add = (files: FileList | null) => {
    if (!files) return;
    const list = Array.from(files).filter((f) => f.type.startsWith('video/'));
    setItems((cur) => [...cur, ...list.map((file) => ({ file, progress: 0, status: 'waiting' as const, title: file.name.replace(/\.[^.]+$/, '') }))]);
  };
  const start = async () => {
    setBusy(true);
    for (let i = 0; i < items.length; i++) {
      if (items[i].status === 'done') continue;
      const it = items[i];
      setItems((cur) => cur.map((x, k) => (k === i ? { ...x, status: 'uploading' } : x)));
      try {
        const meta = await probeVideo(it.file);
        const fd = new FormData();
        fd.append('title', it.title);
        fd.append('durationSec', String(meta.duration || 0));
        if (meta.width) fd.append('width', String(meta.width));
        if (meta.height) fd.append('height', String(meta.height));
        if (meta.thumbnail) fd.append('thumbnail', meta.thumbnail);
        fd.append('file', it.file);
        const { data } = await api.post('/videos', fd, {
          onUploadProgress: (e) => setItems((cur) => cur.map((x, k) => (k === i ? { ...x, progress: e.total ? (e.loaded / e.total) * 100 : 0 } : x))),
        });
        setItems((cur) => cur.map((x, k) => (k === i ? { ...x, status: 'done', progress: 100 } : x)));
        onUploaded(data);
      } catch (e) {
        setItems((cur) => cur.map((x, k) => (k === i ? { ...x, status: 'error', error: errorMessage(e) } : x)));
      }
    }
    setBusy(false);
  };
  // Closing or reloading the tab cancels an upload that is still running; warn first.
  useEffect(() => {
    if (!busy) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [busy]);
  const close = () => { if (busy) return; setItems([]); onClose(); };
  return (
    <Dialog open={open} onClose={close} maxWidth="sm" fullWidth>
      <DialogTitle>Upload videos</DialogTitle>
      <DialogContent>
        <Box onClick={() => input.current?.click()} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); add(e.dataTransfer.files); }}
          sx={{ border: '2px dashed', borderColor: drag ? 'primary.main' : 'divider', borderRadius: 2, p: 4, textAlign: 'center', cursor: 'pointer', bgcolor: drag ? 'action.hover' : 'transparent', mb: 2 }}>
          <CloudUploadIcon sx={{ fontSize: 48, color: 'primary.main' }} />
          <Typography>Drop MP4 / WebM files here or click to choose</Typography>
          <Typography variant="caption" color="text.secondary">Duration and a thumbnail are read in your browser.</Typography>
          <input ref={input} type="file" accept="video/mp4,video/webm,video/quicktime" multiple hidden onChange={(e) => { add(e.target.files); e.target.value = ''; }} />
        </Box>
        <Stack spacing={1.5}>
          {items.map((it, i) => (
            <Box key={i}>
              <Stack direction="row" spacing={1} alignItems="center">
                <TextField size="small" fullWidth value={it.title} disabled={it.status !== 'waiting'} onChange={(e) => setItems((cur) => cur.map((x, k) => (k === i ? { ...x, title: e.target.value } : x)))} />
                <Typography variant="caption" sx={{ whiteSpace: 'nowrap' }}>{formatBytes(it.file.size)}</Typography>
              </Stack>
              <LinearProgress variant="determinate" value={it.progress} color={it.status === 'error' ? 'error' : it.status === 'done' ? 'success' : 'primary'} sx={{ mt: 0.5 }} />
              {it.error && <Typography variant="caption" color="error">{it.error}</Typography>}
            </Box>
          ))}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={close} disabled={busy}>Close</Button>
        <Button variant="contained" onClick={start} disabled={busy || !items.some((x) => x.status === 'waiting' || x.status === 'error')}>Upload</Button>
      </DialogActions>
    </Dialog>
  );
}

function EditVideoDialog({ video, onClose, onSaved }: { video: Video | null; onClose: () => void; onSaved: (v: Video) => void }) {
  const [f, setF] = useState({ title: '', description: '', tags: [] as string[] });
  const [thumb, setThumb] = useState<string | null>(null);
  const vref = useRef<HTMLVideoElement>(null);
  const notify = useNotify();
  useEffect(() => { if (video) { setF({ title: video.title, description: video.description, tags: video.tags }); setThumb(null); } }, [video]);
  if (!video) return null;
  const save = async () => {
    try {
      const { data } = await api.put(`/videos/${video.id}`, { ...f, ...(thumb ? { thumbnail: thumb } : {}) });
      onSaved(data); onClose(); notify('Video updated');
    } catch (e) { notify(errorMessage(e), 'error'); }
  };
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Edit video details</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <video ref={vref} src={video.url} controls crossOrigin="anonymous" style={{ width: '100%', borderRadius: 8, background: '#000', maxHeight: 260 }} />
          <Stack direction="row" spacing={2} alignItems="center">
            <Button size="small" variant="outlined" onClick={() => vref.current && setThumb(videoFrameAt(vref.current))}>Use current frame as thumbnail</Button>
            {(thumb || video.thumbnailUrl) && <img src={thumb ?? video.thumbnailUrl ?? ''} alt="" style={{ height: 48, borderRadius: 4 }} />}
          </Stack>
          <TextField label="Title" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} required />
          <TextField label="Description" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} multiline minRows={2} />
          <Autocomplete multiple freeSolo options={[]} value={f.tags} onChange={(_, v) => setF({ ...f, tags: v as string[] })}
            renderInput={(p) => <TextField {...p} label="Tags" placeholder="Type and press enter" />} />
        </Stack>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Cancel</Button><Button variant="contained" onClick={save}>Save</Button></DialogActions>
    </Dialog>
  );
}

export default function VideoLibraryPage() {
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<Video[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('createdAt:desc');
  const [tag, setTag] = useState<string | null>(null);
  const [uploadOpen, setUploadOpen] = useState(params.get('upload') === '1');
  const [preview, setPreview] = useState<Video | null>(null);
  const [editing, setEditing] = useState<Video | null>(null);
  const [deleting, setDeleting] = useState<Video | null>(null);
  const [menu, setMenu] = useState<{ el: HTMLElement; v: Video } | null>(null);
  const canEdit = useCan('EDITOR');
  const notify = useNotify();
  const nav = useNavigate();
  const pageSize = 24;

  const load = useCallback(async () => {
    const [s, o] = sort.split(':');
    const { data } = await api.get('/videos', { params: { search: search || undefined, sort: s, order: o, page, pageSize, tag: tag || undefined } });
    setItems(data.items); setTotal(data.total);
  }, [search, sort, page, tag]);
  useEffect(() => { const id = setTimeout(load, 250); return () => clearTimeout(id); }, [load]);

  const allTags = Array.from(new Set(items.flatMap((v) => v.tags)));
  const remove = async (v: Video) => {
    try { await api.delete(`/videos/${v.id}`); notify('Video deleted'); load(); } catch (e) { notify(errorMessage(e), 'error'); }
  };
  const makeInteractive = async (v: Video) => {
    try { const { data } = await api.post('/projects', { title: v.title, videoId: v.id }); nav(`/projects/${data.id}/edit`); } catch (e) { notify(errorMessage(e), 'error'); }
  };

  return (
    <>
      <PageHeader title="Video Library" subtitle={`${total} video${total === 1 ? '' : 's'}`}
        actions={canEdit && <Button variant="contained" startIcon={<CloudUploadIcon />} onClick={() => setUploadOpen(true)}>Upload</Button>} />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 3 }}>
        <TextField size="small" placeholder="Search videos" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} sx={{ flex: 1 }}
          InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }} />
        <Autocomplete size="small" options={allTags} value={tag} onChange={(_, v) => { setTag(v); setPage(1); }} sx={{ minWidth: 180 }} renderInput={(p) => <TextField {...p} label="Tag" />} />
        <TextField select size="small" label="Sort" value={sort} onChange={(e) => setSort(e.target.value)} sx={{ minWidth: 180 }}>
          <MenuItem value="createdAt:desc">Newest first</MenuItem>
          <MenuItem value="createdAt:asc">Oldest first</MenuItem>
          <MenuItem value="title:asc">Title A–Z</MenuItem>
          <MenuItem value="sizeBytes:desc">Largest</MenuItem>
          <MenuItem value="durationSec:desc">Longest</MenuItem>
        </TextField>
      </Stack>
      {items.length === 0 && (
        <Card sx={{ p: 6, textAlign: 'center' }}>
          <MovieIcon sx={{ fontSize: 56, color: 'text.disabled' }} />
          <Typography variant="h6">No videos yet</Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>Upload an MP4 to start making it interactive.</Typography>
          {canEdit && <Button variant="contained" startIcon={<CloudUploadIcon />} onClick={() => setUploadOpen(true)}>Upload video</Button>}
        </Card>
      )}
      <Grid container spacing={2}>
        {items.map((v) => (
          <Grid item xs={12} sm={6} md={4} xl={3} key={v.id}>
            <Card>
              <CardActionArea onClick={() => setPreview(v)}>
                <Box sx={{ position: 'relative' }}>
                  {v.thumbnailUrl ? <CardMedia component="img" image={v.thumbnailUrl} sx={{ aspectRatio: '16/9', objectFit: 'cover', bgcolor: '#000' }} />
                    : <Box sx={{ aspectRatio: '16/9', bgcolor: '#111', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><MovieIcon sx={{ color: '#555', fontSize: 48 }} /></Box>}
                  <Chip size="small" label={formatTime(v.durationSec)} sx={{ position: 'absolute', right: 8, bottom: 8, bgcolor: 'rgba(0,0,0,.75)', color: '#fff' }} />
                  <PlayCircleIcon sx={{ position: 'absolute', left: '50%', top: '50%', transform: 'translate(-50%,-50%)', fontSize: 48, color: 'rgba(255,255,255,.85)' }} />
                </Box>
              </CardActionArea>
              <CardContent sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', pb: '12px !important' }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" noWrap title={v.title}>{v.title}</Typography>
                  <Typography variant="caption" color="text.secondary">{formatBytes(v.sizeBytes)} · {new Date(v.createdAt).toLocaleDateString()}{v._count?.projects ? ` · used in ${v._count.projects}` : ''}</Typography>
                  <Box sx={{ mt: 0.5 }}>{v.tags.map((t) => <Chip key={t} label={t} size="small" sx={{ mr: 0.5, height: 20 }} />)}</Box>
                </Box>
                <IconButton size="small" onClick={(e) => setMenu({ el: e.currentTarget, v })}><MoreVertIcon /></IconButton>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>
      {total > pageSize && <Box sx={{ display: 'flex', justifyContent: 'center', mt: 3 }}><Pagination count={Math.ceil(total / pageSize)} page={page} onChange={(_, p) => setPage(p)} /></Box>}

      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        <MenuItem onClick={() => { setPreview(menu!.v); setMenu(null); }}>Preview</MenuItem>
        {canEdit && <MenuItem onClick={() => { makeInteractive(menu!.v); setMenu(null); }}>Make interactive</MenuItem>}
        {canEdit && <MenuItem onClick={() => { setEditing(menu!.v); setMenu(null); }}>Edit details</MenuItem>}
        <MenuItem component="a" href={menu?.v.url} download onClick={() => setMenu(null)}>Download</MenuItem>
        {canEdit && <MenuItem sx={{ color: 'error.main' }} onClick={() => { setDeleting(menu!.v); setMenu(null); }}>Delete</MenuItem>}
      </Menu>

      <Dialog open={!!preview} onClose={() => setPreview(null)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center' }}>
          <Box sx={{ flex: 1 }}>{preview?.title}</Box>
          {canEdit && preview && <Tooltip title="Create an interactive video from this video"><Button variant="contained" size="small" onClick={() => makeInteractive(preview)}>Make interactive</Button></Tooltip>}
        </DialogTitle>
        <DialogContent>
          {preview && <video src={preview.url} controls autoPlay style={{ width: '100%', borderRadius: 8, background: '#000' }} />}
          {preview && (
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              {formatTime(preview.durationSec)} · {formatBytes(preview.sizeBytes)} · {preview.width}×{preview.height} · {preview.originalName} · uploaded {new Date(preview.createdAt).toLocaleString()}{preview.uploadedBy ? ` by ${preview.uploadedBy.name}` : ''}
            </Typography>
          )}
          {preview?.description && <Typography sx={{ mt: 1 }}>{preview.description}</Typography>}
        </DialogContent>
      </Dialog>

      <UploadDialog open={uploadOpen} onClose={() => { setUploadOpen(false); if (params.get('upload')) setParams({}); }} onUploaded={() => { notify('Upload complete'); load(); }} />
      <EditVideoDialog video={editing} onClose={() => setEditing(null)} onSaved={() => load()} />
      <ConfirmDialog open={!!deleting} title="Delete video?" message={`"${deleting?.title}" will be deleted. Interactive videos using it will lose their video.`} onConfirm={() => deleting && remove(deleting)} onClose={() => setDeleting(null)} />
    </>
  );
}
