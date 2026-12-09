import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Box, Button, Card, CardActionArea, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Grid, IconButton, InputAdornment,
  LinearProgress, MenuItem, Stack, TextField, ToggleButton, ToggleButtonGroup, Typography,
} from '@mui/material';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import AddLinkIcon from '@mui/icons-material/AddLink';
import SearchIcon from '@mui/icons-material/Search';
import DeleteIcon from '@mui/icons-material/Delete';
import ImageIcon from '@mui/icons-material/Image';
import AudiotrackIcon from '@mui/icons-material/Audiotrack';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import MovieIcon from '@mui/icons-material/Movie';
import LinkIcon from '@mui/icons-material/Link';
import { api, errorMessage } from '../api/client';
import type { Resource } from '../api/types';
import PageHeader from '../components/PageHeader';
import { useNotify } from '../components/Notify';
import { useCan } from '../components/hooks';
import ConfirmDialog from '../components/ConfirmDialog';
import { formatBytes } from '../interactive/utils';

const ICON: Record<string, JSX.Element> = { image: <ImageIcon />, audio: <AudiotrackIcon />, pdf: <PictureAsPdfIcon />, video: <MovieIcon /> };
const URL_TYPES = ['webpage', 'youtube', 'vimeo', 'embed', 'image', 'audio', 'video', 'pdf', 'wikipedia', 'location'];

export function useResourceUpload() {
  const [progress, setProgress] = useState<number | null>(null);
  const upload = async (file: File): Promise<Resource> => {
    const fd = new FormData();
    fd.append('name', file.name);
    fd.append('file', file);
    setProgress(0);
    try {
      const { data } = await api.post('/resources/upload', fd, { onUploadProgress: (e) => setProgress(e.total ? (e.loaded / e.total) * 100 : 0) });
      return data;
    } finally { setProgress(null); }
  };
  return { upload, progress };
}

/** Pick (or upload) a resource of a type. Used by the editor's inspector. */
export function ResourcePickerDialog({ open, type, onClose, onPick }: { open: boolean; type?: string; onClose: () => void; onPick: (r: Resource) => void }) {
  const [items, setItems] = useState<Resource[]>([]);
  const [url, setUrl] = useState('');
  const { upload, progress } = useResourceUpload();
  const fileRef = useRef<HTMLInputElement>(null);
  const notify = useNotify();
  useEffect(() => { if (open) api.get('/resources', { params: { type } }).then((r) => setItems(r.data)); }, [open, type]);
  const accept = type === 'image' ? 'image/*' : type === 'audio' ? 'audio/*' : type === 'video' ? 'video/*' : type === 'pdf' ? 'application/pdf' : '*/*';
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>Choose {type ?? 'resource'}</DialogTitle>
      <DialogContent>
        <Stack direction="row" spacing={1} sx={{ mb: 2, mt: 1 }}>
          <Button variant="contained" startIcon={<CloudUploadIcon />} onClick={() => fileRef.current?.click()}>Upload</Button>
          <TextField size="small" fullWidth placeholder="…or paste a URL" value={url} onChange={(e) => setUrl(e.target.value)} />
          <Button disabled={!url} onClick={() => onPick({ id: '', type: type ?? 'webpage', name: url, url, thumbnailUrl: null, mimeType: null, sizeBytes: null, attributes: {}, tags: [], createdAt: '' })}>Use URL</Button>
          <input ref={fileRef} type="file" hidden accept={accept} onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            try { const r = await upload(f); onPick(r); } catch (err) { notify(errorMessage(err), 'error'); }
          }} />
        </Stack>
        {progress !== null && <LinearProgress variant="determinate" value={progress} sx={{ mb: 2 }} />}
        <Grid container spacing={1.5}>
          {items.map((r) => (
            <Grid item xs={6} sm={4} md={3} key={r.id}>
              <Card><CardActionArea onClick={() => onPick(r)}>
                <Box sx={{ aspectRatio: '4/3', bgcolor: 'action.hover', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundImage: r.type === 'image' && r.url ? `url("${r.url}")` : r.thumbnailUrl ? `url("${r.thumbnailUrl}")` : undefined, backgroundSize: 'cover', backgroundPosition: 'center' }}>
                  {r.type !== 'image' && !r.thumbnailUrl && (ICON[r.type] ?? <LinkIcon />)}
                </Box>
                <Typography variant="caption" noWrap sx={{ display: 'block', p: 0.5 }}>{r.name}</Typography>
              </CardActionArea></Card>
            </Grid>
          ))}
          {items.length === 0 && <Typography color="text.secondary" sx={{ p: 2 }}>No {type ?? ''} resources yet. Upload one.</Typography>}
        </Grid>
      </DialogContent>
      <DialogActions><Button onClick={onClose}>Cancel</Button></DialogActions>
    </Dialog>
  );
}

export default function ResourcesPage() {
  const [items, setItems] = useState<Resource[]>([]);
  const [type, setType] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [linkDlg, setLinkDlg] = useState<{ type: string; name: string; url: string } | null>(null);
  const [del, setDel] = useState<Resource | null>(null);
  const [preview, setPreview] = useState<Resource | null>(null);
  const { upload, progress } = useResourceUpload();
  const fileRef = useRef<HTMLInputElement>(null);
  const notify = useNotify();
  const canEdit = useCan('EDITOR');
  const load = useCallback(() => api.get('/resources', { params: { type: type === 'all' ? undefined : type, search: search || undefined } }).then((r) => setItems(r.data)), [type, search]);
  useEffect(() => { const id = setTimeout(load, 200); return () => clearTimeout(id); }, [load]);

  return (
    <>
      <PageHeader title="Resources" subtitle="Images, audio, PDFs, clips and links to reuse in overlays and annotations"
        actions={canEdit && <>
          <Button variant="outlined" startIcon={<AddLinkIcon />} onClick={() => setLinkDlg({ type: 'webpage', name: '', url: '' })}>Add link</Button>
          <Button variant="contained" startIcon={<CloudUploadIcon />} onClick={() => fileRef.current?.click()}>Upload files</Button>
        </>} />
      <input ref={fileRef} type="file" multiple hidden accept="image/*,audio/*,video/*,application/pdf" onChange={async (e) => {
        const files = Array.from(e.target.files ?? []); e.target.value = '';
        for (const f of files) { try { await upload(f); } catch (err) { notify(`${f.name}: ${errorMessage(err)}`, 'error'); } }
        if (files.length) { notify('Upload complete'); load(); }
      }} />
      {progress !== null && <LinearProgress variant="determinate" value={progress} sx={{ mb: 2 }} />}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mb: 3 }}>
        <TextField size="small" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ flex: 1 }} InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon /></InputAdornment> }} />
        <ToggleButtonGroup size="small" exclusive value={type} onChange={(_, v) => v && setType(v)}>
          {['all', 'image', 'audio', 'video', 'pdf', 'webpage', 'youtube', 'embed'].map((t) => <ToggleButton key={t} value={t}>{t}</ToggleButton>)}
        </ToggleButtonGroup>
      </Stack>
      <Grid container spacing={2}>
        {items.map((r) => (
          <Grid item xs={6} sm={4} md={3} lg={2} key={r.id}>
            <Card>
              <CardActionArea onClick={() => setPreview(r)}>
                <Box sx={{ aspectRatio: '4/3', bgcolor: 'action.hover', display: 'flex', alignItems: 'center', justifyContent: 'center', backgroundImage: r.type === 'image' && r.url ? `url("${r.url}")` : undefined, backgroundSize: 'cover', backgroundPosition: 'center', '& svg': { fontSize: 40, color: 'text.secondary' } }}>
                  {r.type !== 'image' && (ICON[r.type] ?? <LinkIcon />)}
                </Box>
              </CardActionArea>
              <CardContent sx={{ display: 'flex', alignItems: 'center', p: '8px !important' }}>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography variant="body2" noWrap title={r.name}>{r.name}</Typography>
                  <Chip size="small" label={r.type} sx={{ height: 18, fontSize: 10, mr: 0.5 }} />
                  {r.sizeBytes ? <Typography variant="caption" color="text.secondary">{formatBytes(r.sizeBytes)}</Typography> : null}
                </Box>
                {canEdit && <IconButton size="small" onClick={() => setDel(r)}><DeleteIcon fontSize="small" /></IconButton>}
              </CardContent>
            </Card>
          </Grid>
        ))}
        {items.length === 0 && <Grid item xs={12}><Typography color="text.secondary">No resources yet.</Typography></Grid>}
      </Grid>

      <Dialog open={!!linkDlg} onClose={() => setLinkDlg(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Add link resource</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField select label="Type" value={linkDlg?.type ?? 'webpage'} onChange={(e) => setLinkDlg(linkDlg && { ...linkDlg, type: e.target.value })}>
              {URL_TYPES.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
            </TextField>
            <TextField label="Name" value={linkDlg?.name ?? ''} onChange={(e) => setLinkDlg(linkDlg && { ...linkDlg, name: e.target.value })} />
            <TextField label="URL" value={linkDlg?.url ?? ''} onChange={(e) => setLinkDlg(linkDlg && { ...linkDlg, url: e.target.value })} />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setLinkDlg(null)}>Cancel</Button>
          <Button variant="contained" disabled={!linkDlg?.url} onClick={async () => {
            try { await api.post('/resources', { ...linkDlg, name: linkDlg!.name || linkDlg!.url }); setLinkDlg(null); load(); notify('Added'); } catch (e) { notify(errorMessage(e), 'error'); }
          }}>Add</Button>
        </DialogActions>
      </Dialog>
      <Dialog open={!!preview} onClose={() => setPreview(null)} maxWidth="md" fullWidth>
        <DialogTitle>{preview?.name}</DialogTitle>
        <DialogContent>
          {preview?.type === 'image' && <img src={preview.url ?? ''} alt="" style={{ maxWidth: '100%' }} />}
          {preview?.type === 'audio' && <audio src={preview.url ?? ''} controls style={{ width: '100%' }} />}
          {preview?.type === 'video' && <video src={preview.url ?? ''} controls style={{ width: '100%' }} />}
          {preview?.type === 'pdf' && <iframe title="pdf" src={preview.url ?? ''} style={{ width: '100%', height: 500, border: 0 }} />}
          {preview && !['image', 'audio', 'video', 'pdf'].includes(preview.type) && <a href={preview.url ?? ''} target="_blank" rel="noopener noreferrer">{preview.url}</a>}
        </DialogContent>
      </Dialog>
      <ConfirmDialog open={!!del} title="Delete resource?" message={`"${del?.name}" will be deleted. Overlays that use it will show nothing.`} onConfirm={async () => { await api.delete(`/resources/${del!.id}`); load(); }} onClose={() => setDel(null)} />
    </>
  );
}
