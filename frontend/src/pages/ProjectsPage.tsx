import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Autocomplete, Box, Button, Card, CardActionArea, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, IconButton,
  InputAdornment, ListItemIcon, ListItemText, Menu, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import SmartDisplayIcon from '@mui/icons-material/SmartDisplay';
import EditIcon from '@mui/icons-material/Edit';
import ShareIcon from '@mui/icons-material/Share';
import InsightsIcon from '@mui/icons-material/Insights';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import FileUploadIcon from '@mui/icons-material/FileUpload';
import PublicIcon from '@mui/icons-material/Public';
import PublicOffIcon from '@mui/icons-material/PublicOff';
import DeleteIcon from '@mui/icons-material/Delete';
import { api, errorMessage } from '../api/client';
import type { Project, Video } from '../api/types';
import PageHeader from '../components/PageHeader';
import ConfirmDialog from '../components/ConfirmDialog';
import { useNotify } from '../components/Notify';
import { useCan } from '../components/hooks';
import { downloadText, formatTime } from '../interactive/utils';
import ShareDialog from './ShareDialog';

const Thumb = ({ v, w = 64 }: { v: Video; w?: number }) => (
  <Box sx={{ width: w, aspectRatio: '16/9', flexShrink: 0, borderRadius: 1, overflow: 'hidden', bgcolor: 'grey.200', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
    {v.thumbnailUrl
      ? <img src={v.thumbnailUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      : <SmartDisplayIcon sx={{ fontSize: w / 3, color: 'text.disabled' }} />}
  </Box>
);

export function VideoPicker({ value, onChange, label = 'Video' }: { value: string | null; onChange: (id: string | null, v?: Video) => void; label?: string }) {
  const [videos, setVideos] = useState<Video[] | null>(null);
  useEffect(() => { api.get('/videos', { params: { pageSize: 200 } }).then((r) => setVideos(r.data.items)).catch(() => setVideos([])); }, []);
  const selected = videos?.find((v) => v.id === value) ?? null;
  return (
    <Autocomplete
      options={videos ?? []}
      loading={videos === null}
      value={selected}
      onChange={(_, v) => onChange(v?.id ?? null, v ?? undefined)}
      getOptionLabel={(v) => v.title}
      isOptionEqualToValue={(a, b) => a.id === b.id}
      noOptionsText={videos?.length === 0 ? 'No videos yet. Upload one in the Video Library first.' : 'No video matches your search'}
      fullWidth
      ListboxProps={{ style: { maxHeight: 320 } }}
      slotProps={{ paper: { elevation: 8, sx: { mt: 0.5, borderRadius: 2 } } }}
      renderOption={(props, v) => {
        const { key, ...rest } = props as typeof props & { key: string };
        return (
          <Box component="li" key={key} {...rest} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: '8px !important', px: '12px !important' }}>
            <Thumb v={v} />
            <Box sx={{ minWidth: 0, flex: 1 }}>
              <Typography variant="body2" title={v.title} sx={{ fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', lineHeight: 1.3 }}>{v.title}</Typography>
              <Typography variant="caption" color="text.secondary">{formatTime(v.durationSec)}{v.width && v.height ? ` · ${v.width}×${v.height}` : ''}</Typography>
            </Box>
          </Box>
        );
      }}
      renderInput={(params) => (
        <TextField {...params} label={label} placeholder={selected ? undefined : 'Search your videos…'}
          helperText={videos?.length === 0 ? 'Upload a video in the Video Library first' : 'Optional. You can also pick the video later in the editor.'}
          InputProps={{
            ...params.InputProps,
            startAdornment: selected ? <InputAdornment position="start" sx={{ ml: 0.5 }}><Thumb v={selected} w={44} /></InputAdornment> : <InputAdornment position="start" sx={{ ml: 0.5 }}><SearchIcon fontSize="small" color="action" /></InputAdornment>,
          }} />
      )}
    />
  );
}

export default function ProjectsPage() {
  const [params, setParams] = useSearchParams();
  const [items, setItems] = useState<Project[]>([]);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'DRAFT' | 'PUBLISHED'>('all');
  const [creating, setCreating] = useState(params.get('new') === '1');
  const [form, setForm] = useState({ title: '', description: '', videoId: null as string | null });
  const [menu, setMenu] = useState<{ el: HTMLElement; p: Project } | null>(null);
  const [share, setShare] = useState<Project | null>(null);
  const [deleting, setDeleting] = useState<Project | null>(null);
  const [importing, setImporting] = useState<{ bundle: any; videoId: string | null; title: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const canEdit = useCan('EDITOR');
  const notify = useNotify();
  const nav = useNavigate();

  const load = useCallback(async () => {
    const { data } = await api.get('/projects', { params: { search: search || undefined, status: status === 'all' ? undefined : status } });
    setItems(data);
  }, [search, status]);
  useEffect(() => { const id = setTimeout(load, 200); return () => clearTimeout(id); }, [load]);

  const create = async () => {
    try {
      const { data } = await api.post('/projects', form);
      nav(`/projects/${data.id}/edit`);
    } catch (e) { notify(errorMessage(e), 'error'); }
  };
  const act = async (fn: () => Promise<unknown>, msg: string) => { try { await fn(); notify(msg); load(); } catch (e) { notify(errorMessage(e), 'error'); } };
  const exportProject = async (p: Project) => {
    const { data } = await api.get(`/projects/${p.id}/export`);
    downloadText(`${p.title.replace(/[^a-z0-9-_]+/gi, '_')}.ivp.json`, JSON.stringify(data, null, 2));
  };
  const onImportFile = async (file: File) => {
    try {
      const bundle = JSON.parse(await file.text());
      if (bundle.format !== 'ivp-project') throw new Error('Not an export file of this platform');
      setImporting({ bundle, videoId: null, title: bundle.project?.title ?? 'Imported' });
    } catch (e) { notify((e as Error).message, 'error'); }
  };

  return (
    <>
      <PageHeader title="Interactive Videos" subtitle="Videos with overlays, hotspots, questions, chapters and branching"
        actions={canEdit && <>
          <Button variant="outlined" startIcon={<FileUploadIcon />} onClick={() => fileRef.current?.click()}>Import</Button>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)}>New interactive video</Button>
        </>} />
      <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImportFile(f); e.target.value = ''; }} />
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 3 }}>
        <TextField size="small" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ flex: 1 }} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }} />
        <ToggleButtonGroup size="small" exclusive value={status} onChange={(_, v) => v && setStatus(v)}>
          <ToggleButton value="all">All</ToggleButton><ToggleButton value="DRAFT">Drafts</ToggleButton><ToggleButton value="PUBLISHED">Published</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      {items.length === 0 && (
        <Card sx={{ p: 6, textAlign: 'center' }}>
          <SmartDisplayIcon sx={{ fontSize: 56, color: 'text.disabled' }} />
          <Typography variant="h6">No interactive videos yet</Typography>
          <Typography color="text.secondary" sx={{ mb: 2 }}>Pick a video and add buttons, hotspots, questions and chapters.</Typography>
          {canEdit && <Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)}>Create one</Button>}
        </Card>
      )}
      <Grid container spacing={2}>
        {items.map((p) => (
          <Grid item xs={12} sm={6} md={4} xl={3} key={p.id}>
            <Card>
              <CardActionArea onClick={() => nav(canEdit ? `/projects/${p.id}/edit` : `/projects/${p.id}/analytics`)}>
                <Box sx={{ position: 'relative', aspectRatio: '16/9', bgcolor: '#111' }}>
                  {p.video?.thumbnailUrl && <img src={p.video.thumbnailUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />}
                  <Chip size="small" label={p.status === 'PUBLISHED' ? 'Published' : 'Draft'} color={p.status === 'PUBLISHED' ? 'success' : 'default'} sx={{ position: 'absolute', left: 8, top: 8, bgcolor: p.status === 'PUBLISHED' ? undefined : 'rgba(255,255,255,.85)' }} />
                  {!p.video && <Typography sx={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#888' }}>No video selected</Typography>}
                </Box>
              </CardActionArea>
              <CardContent sx={{ display: 'flex', gap: 1, pb: '12px !important' }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="subtitle2" noWrap>{p.title}</Typography>
                  <Typography variant="caption" color="text.secondary">
                    {p._count?.overlays ?? 0} overlays · {p._count?.chapters ?? 0} chapters · {p.views ?? 0} views
                  </Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>Updated {new Date(p.updatedAt).toLocaleString()}</Typography>
                </Box>
                <IconButton size="small" onClick={(e) => setMenu({ el: e.currentTarget, p })}><MoreVertIcon /></IconButton>
              </CardContent>
            </Card>
          </Grid>
        ))}
      </Grid>

      <Menu anchorEl={menu?.el} open={!!menu} onClose={() => setMenu(null)}>
        {canEdit && <MenuItem onClick={() => nav(`/projects/${menu!.p.id}/edit`)}><ListItemIcon><EditIcon fontSize="small" /></ListItemIcon><ListItemText>Open editor</ListItemText></MenuItem>}
        <MenuItem onClick={() => { setShare(menu!.p); setMenu(null); }}><ListItemIcon><ShareIcon fontSize="small" /></ListItemIcon><ListItemText>Share / embed</ListItemText></MenuItem>
        <MenuItem onClick={() => nav(`/projects/${menu!.p.id}/analytics`)}><ListItemIcon><InsightsIcon fontSize="small" /></ListItemIcon><ListItemText>Analytics</ListItemText></MenuItem>
        {canEdit && (menu?.p.status === 'PUBLISHED'
          ? <MenuItem onClick={() => { const p = menu!.p; setMenu(null); act(() => api.post(`/projects/${p.id}/unpublish`), 'Unpublished'); }}><ListItemIcon><PublicOffIcon fontSize="small" /></ListItemIcon><ListItemText>Unpublish</ListItemText></MenuItem>
          : <MenuItem onClick={() => { const p = menu!.p; setMenu(null); act(() => api.post(`/projects/${p.id}/publish`), 'Published'); }}><ListItemIcon><PublicIcon fontSize="small" /></ListItemIcon><ListItemText>Publish</ListItemText></MenuItem>)}
        {canEdit && <MenuItem onClick={() => { const p = menu!.p; setMenu(null); act(() => api.post(`/projects/${p.id}/duplicate`), 'Duplicated'); }}><ListItemIcon><ContentCopyIcon fontSize="small" /></ListItemIcon><ListItemText>Duplicate</ListItemText></MenuItem>}
        <MenuItem onClick={() => { exportProject(menu!.p); setMenu(null); }}><ListItemIcon><FileDownloadIcon fontSize="small" /></ListItemIcon><ListItemText>Export (JSON)</ListItemText></MenuItem>
        {canEdit && <MenuItem sx={{ color: 'error.main' }} onClick={() => { setDeleting(menu!.p); setMenu(null); }}><ListItemIcon><DeleteIcon fontSize="small" color="error" /></ListItemIcon><ListItemText>Delete</ListItemText></MenuItem>}
      </Menu>

      <Dialog open={creating} onClose={() => { setCreating(false); if (params.get('new')) setParams({}); }} maxWidth="sm" fullWidth>
        <DialogTitle>New interactive video</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required autoFocus />
            <TextField label="Description" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} multiline minRows={2} />
            <VideoPicker value={form.videoId} onChange={(id, v) => setForm({ ...form, videoId: id, title: form.title || v?.title || '' })} />
          </Stack>
        </DialogContent>
        <DialogActions><Button onClick={() => setCreating(false)}>Cancel</Button><Button variant="contained" disabled={!form.title} onClick={create}>Create & open editor</Button></DialogActions>
      </Dialog>

      <Dialog open={!!importing} onClose={() => setImporting(null)} maxWidth="sm" fullWidth>
        <DialogTitle>Import interactive video</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <Typography variant="body2">{importing?.bundle.overlays?.length ?? 0} overlays, {importing?.bundle.chapters?.length ?? 0} chapters, {importing?.bundle.subtitles?.length ?? 0} subtitle tracks, {importing?.bundle.annotations?.length ?? 0} annotations.
              {importing?.bundle.video && ` Originally made for "${importing.bundle.video.title}".`}</Typography>
            <TextField label="Title" value={importing?.title ?? ''} onChange={(e) => setImporting(importing && { ...importing, title: e.target.value })} />
            <VideoPicker value={importing?.videoId ?? null} onChange={(id) => setImporting(importing && { ...importing, videoId: id })} label="Use video" />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setImporting(null)}>Cancel</Button>
          <Button variant="contained" onClick={async () => {
            try { const { data } = await api.post('/projects/import', importing); setImporting(null); notify('Imported'); nav(`/projects/${data.id}/edit`); } catch (e) { notify(errorMessage(e), 'error'); }
          }}>Import</Button>
        </DialogActions>
      </Dialog>

      <ShareDialog project={share} onClose={() => setShare(null)} onRegenerate={canEdit ? async () => { const { data } = await api.post(`/projects/${share!.id}/regenerate-link`); setShare(data); load(); } : undefined} />
      <ConfirmDialog open={!!deleting} title="Delete interactive video?" message={`"${deleting?.title}" with all overlays, chapters, annotations and analytics will be deleted. The source video stays in the library.`}
        onConfirm={() => deleting && act(() => api.delete(`/projects/${deleting.id}`), 'Deleted')} onClose={() => setDeleting(null)} />
    </>
  );
}
