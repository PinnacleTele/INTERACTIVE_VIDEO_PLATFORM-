import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Autocomplete, Box, Button, Chip, FormControlLabel, IconButton, List, ListItemButton, ListItemIcon, ListItemText,
  MenuItem, Paper, Stack, Switch, TextField, ToggleButton, ToggleButtonGroup, Tooltip, Typography,
  alpha,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import DeleteIcon from '@mui/icons-material/Delete';
import FileUploadIcon from '@mui/icons-material/FileUpload';
import FileDownloadIcon from '@mui/icons-material/FileDownload';
import SaveIcon from '@mui/icons-material/Save';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import type { Annotation, Chapter, Overlay, Resource, Subtitle, Tag, VariableDef } from '../api/types';
import { api, errorMessage } from '../api/client';
import { ANNOTATION_TYPES, TYPE_MAP } from '../interactive/overlayTypes';
import { ENGAGE_IDS, GALLERY, MORE, OverlayPreset, overlayFromPreset } from '../interactive/overlayPresets';
import { overlayFromResource, PRESET_MIME, RESOURCE_MIME, resourceOverlayType } from './addItems';
import SearchIcon from '@mui/icons-material/Search';
import { Cue, parseVTT, serializeVTT } from '../interactive/vtt';
import { downloadText, formatTime, uid } from '../interactive/utils';
import { useAppDispatch, useAppSelector } from '../store';
import { E, EditorMeta } from '../store/editorSlice';
import { useNotify } from '../components/Notify';
import { ColorInput, ConditionEditor, EditorRefs, FieldEditor, NumberInput, SectionTitle, TimeInput } from './controls';
import { VideoPicker } from '../pages/ProjectsPage';

/* ---------------- Overlays: palette + layers ---------------- */

/** Each gallery section has its own color: the tile's icon sits on a soft badge of it. */
const SECTIONS: { title: string; color: string; ids: string[] }[] = [
  { title: 'Interactive', color: '#6366f1', ids: ['hotspot', 'quiz', 'location', 'cursor', 'button', 'form'] },
  { title: 'Engage & shop', color: '#e11d48', ids: ENGAGE_IDS },
  { title: 'Text & shapes', color: '#0ea5e9', ids: ['text', 'rectangle', 'roundedRectangle', 'circle', 'speechBubble', 'cloud', 'blockArrow'] },
  { title: 'Annotate', color: '#f97316', ids: ['arrow', 'curvedArrow', 'underline', 'freeform'] },
  { title: 'Data', color: '#10b981', ids: ['counter', 'barChart', 'lineChart', 'donutChart', 'progressRing'] },
  { title: 'Content', color: '#ec4899', ids: ['quote', 'notification', 'html'] },
  { title: 'Media & embeds', color: '#8b5cf6', ids: ['image', 'video', 'audio', 'pdf', 'youtube', 'vimeo', 'embed', 'webpage', 'wikipedia'] },
];

function GalleryTile({ preset, color, onAdd }: { preset: OverlayPreset; color: string; onAdd: () => void }) {
  return (
    <Tooltip title={preset.description ?? 'Click to add at the playhead, or drag onto the video'} placement="top" enterDelay={600}>
      <Box role="button" tabIndex={0} draggable onClick={onAdd} onKeyDown={(e) => e.key === 'Enter' && onAdd()}
        onDragStart={(e) => { e.dataTransfer.setData(PRESET_MIME, preset.id); e.dataTransfer.effectAllowed = 'copy'; }}
        sx={(t) => ({
          height: 78, px: 0.5, pt: 1.1, borderRadius: 2, cursor: 'grab', userSelect: 'none', textAlign: 'center',
          display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 0.75,
          bgcolor: 'background.paper', border: `1px solid ${t.palette.divider}`,
          transition: 'border-color .15s, box-shadow .15s, transform .15s',
          '&:hover': { borderColor: alpha(color, 0.6), boxShadow: `0 6px 16px ${alpha(color, t.palette.mode === 'dark' ? 0.25 : 0.18)}`, transform: 'translateY(-1px)' },
          '&:hover .tile-badge': { bgcolor: color, color: '#fff' },
          '&:active': { transform: 'scale(.97)', cursor: 'grabbing' },
          '&:focus-visible': { outline: `2px solid ${color}`, outlineOffset: 1 },
        })}>
        <Box className="tile-badge" sx={(t) => ({
          width: 32, height: 32, borderRadius: 1.5, display: 'grid', placeItems: 'center', flexShrink: 0,
          bgcolor: alpha(color, t.palette.mode === 'dark' ? 0.2 : 0.12), color, transition: 'background-color .15s, color .15s',
          '& svg': { fontSize: 19 },
        })}>{preset.icon}</Box>
        <Typography sx={{ fontSize: 11.5, lineHeight: 1.15, fontWeight: 600, color: 'text.primary' }}>{preset.label}</Typography>
      </Box>
    </Tooltip>
  );
}

function ResourceChooser({ onAdd }: { onAdd: (r: Resource) => void }) {
  const [items, setItems] = useState<Resource[]>([]);
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const notify = useNotify();
  const load = () => api.get('/resources').then((r) => setItems(r.data)).catch(() => undefined);
  useEffect(() => { load(); }, []);
  const shown = items.filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()) || r.type.includes(q.toLowerCase()));
  return (
    <Box>
      <Stack direction="row" spacing={1} sx={{ mb: 1 }}>
        <TextField size="small" fullWidth placeholder="Search resources" value={q} onChange={(e) => setQ(e.target.value)} />
        <Tooltip title="Upload files to the library"><span><IconButton size="small" disabled={busy} onClick={() => fileRef.current?.click()}><FileUploadIcon fontSize="small" /></IconButton></span></Tooltip>
        <input ref={fileRef} type="file" multiple hidden accept="image/*,audio/*,video/*,application/pdf" onChange={async (e) => {
          const files = Array.from(e.target.files ?? []); e.target.value = '';
          setBusy(true);
          for (const f of files) {
            const fd = new FormData(); fd.append('name', f.name); fd.append('file', f);
            try { await api.post('/resources/upload', fd); } catch (err) { notify(`${f.name}: ${errorMessage(err)}`, 'error'); }
          }
          setBusy(false); load();
        }} />
      </Stack>
      {shown.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>{items.length ? 'No resources match.' : 'No resources yet. Upload images, audio, PDFs or clips, or add links on the Resources page.'}</Typography>}
      <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 0.75 }}>
        {shown.map((r) => (
          <Tooltip key={r.id} title={`${r.name} · click to add, or drag onto the video`} enterDelay={500}>
            <Box role="button" draggable onClick={() => onAdd(r)}
              onDragStart={(e) => { e.dataTransfer.setData(RESOURCE_MIME, JSON.stringify(r)); e.dataTransfer.effectAllowed = 'copy'; }}
              sx={{ borderRadius: 1, overflow: 'hidden', border: '1px solid', borderColor: 'divider', cursor: 'grab', '&:hover': { borderColor: 'primary.main' } }}>
              <Box sx={{ aspectRatio: '16/10', bgcolor: (t) => (t.palette.mode === 'dark' ? '#1b1d22' : t.palette.action.hover), display: 'grid', placeItems: 'center', color: 'text.secondary', backgroundImage: r.type === 'image' && r.url ? `url("${r.url}")` : r.thumbnailUrl ? `url("${r.thumbnailUrl}")` : undefined, backgroundSize: 'cover', backgroundPosition: 'center' }}>
                {r.type !== 'image' && !r.thumbnailUrl && (TYPE_MAP[resourceOverlayType(r)]?.icon)}
              </Box>
              <Box sx={{ px: 0.75, py: 0.5 }}>
                <Typography noWrap sx={{ fontSize: 11.5, fontWeight: 600 }}>{r.name}</Typography>
                <Typography sx={{ fontSize: 10.5, color: 'text.secondary', textTransform: 'capitalize' }}>{r.type}</Typography>
              </Box>
            </Box>
          </Tooltip>
        ))}
      </Box>
    </Box>
  );
}

/** Right column when nothing is selected: the overlay gallery and the resource library. */
export function AddPanel({ refs, overlays }: { refs: EditorRefs; overlays: Overlay[] }) {
  const dispatch = useAppDispatch();
  const [tab, setTab] = useState<'custom' | 'resource'>('custom');
  const [q, setQ] = useState('');
  const z = () => overlays.reduce((m, o) => Math.max(m, o.zIndex), -1) + 1;
  const addPreset = (p: OverlayPreset) => dispatch(E.addOverlay(overlayFromPreset(p, refs.currentTime, refs.duration, z())));
  const addResource = (r: Resource) => dispatch(E.addOverlay(overlayFromResource(r, refs.currentTime, refs.duration, z())));
  const all = [...GALLERY, ...MORE];
  const match = (p: OverlayPreset) => !q || p.label.toLowerCase().includes(q.toLowerCase());
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Box sx={{ px: 2, pt: 1.75, pb: 1 }}>
        <Typography variant="subtitle1" sx={{ fontWeight: 700, lineHeight: 1.3 }}>Add to video</Typography>
        <Typography variant="caption" color="text.secondary">Click to add at {formatTime(refs.currentTime)}, or drag onto the video.</Typography>
        <ToggleButtonGroup exclusive fullWidth size="small" value={tab} onChange={(_, v) => v && setTab(v)} sx={{ mt: 1.25 }}>
          <ToggleButton value="custom">Overlays</ToggleButton>
          <ToggleButton value="resource">Resources</ToggleButton>
        </ToggleButtonGroup>
      </Box>
      <Box sx={{ flex: 1, overflow: 'auto', px: 2, pb: 2 }}>
        {tab === 'custom' && (
          <>
            <TextField size="small" fullWidth placeholder="Search overlays" value={q} onChange={(e) => setQ(e.target.value)} sx={{ mb: 0.5 }}
              InputProps={{ startAdornment: <SearchIcon fontSize="small" sx={{ mr: 0.75, color: 'text.disabled' }} /> }} />
            {SECTIONS.map((sec) => {
              const items = sec.ids.map((id) => all.find((p) => p.id === id)!).filter((p) => p && match(p));
              if (!items.length) return null;
              return (
                <Box key={sec.title} sx={{ mt: 1.5 }}>
                  <Stack direction="row" alignItems="center" spacing={0.75} sx={{ mb: 0.75 }}>
                    <Box sx={{ width: 6, height: 6, borderRadius: '50%', bgcolor: sec.color }} />
                    <Typography sx={{ fontSize: 11, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'text.secondary' }}>{sec.title}</Typography>
                  </Stack>
                  <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 0.75 }}>
                    {items.map((p) => <GalleryTile key={p.id} preset={p} color={sec.color} onAdd={() => addPreset(p)} />)}
                  </Box>
                </Box>
              );
            })}
            {!all.some(match) && <Typography variant="body2" color="text.secondary" sx={{ py: 3, textAlign: 'center' }}>No overlay called “{q}”.</Typography>}
          </>
        )}
        {tab === 'resource' && <ResourceChooser onAdd={addResource} />}
      </Box>
    </Box>
  );
}

/** Left panel: the overlays of this video, those at the playhead first. */
export function OverlaysPanel({ refs, overlays, selected, onSeek }: { refs: EditorRefs; overlays: Overlay[]; selected: string[]; onSeek: (t: number) => void }) {
  const dispatch = useAppDispatch();
  const visibleNow = overlays.filter((o) => refs.currentTime >= o.start && refs.currentTime <= o.end);
  const row = (o: Overlay, secondary: string, onClick: (e: React.MouseEvent) => void) => (
    <ListItemButton key={o.id} selected={selected.includes(o.id)} onClick={onClick} sx={{ borderRadius: 1.5, mb: 0.25 }}>
      <ListItemIcon sx={{ minWidth: 30, '& svg': { fontSize: 18 } }}>{TYPE_MAP[o.type]?.icon}</ListItemIcon>
      <ListItemText primary={o.name || o.type} secondary={secondary} primaryTypographyProps={{ noWrap: true, fontSize: 13, fontWeight: 500 }} secondaryTypographyProps={{ fontSize: 11.5 }} />
    </ListItemButton>
  );
  return (
    <Box sx={{ p: 1.5 }}>
      <Typography variant="subtitle1" sx={{ fontWeight: 700, px: 0.5 }}>Layers</Typography>
      <Typography variant="caption" color="text.secondary" sx={{ px: 0.5, display: 'block', mb: 1.5 }}>
        {overlays.length ? 'Click to select. Add new ones from the panel on the right.' : 'No overlays yet. Add one from the panel on the right.'}
      </Typography>
      {visibleNow.length > 0 && (
        <>
          <Typography variant="overline" color="text.secondary" sx={{ px: 0.5 }}>At {formatTime(refs.currentTime)} ({visibleNow.length})</Typography>
          <List dense disablePadding sx={{ mb: 1 }}>
            {[...visibleNow].sort((a, b) => b.zIndex - a.zIndex).map((o) => row(o, `${formatTime(o.start)}–${formatTime(o.end)}`, (e) => dispatch(E.select({ id: o.id, additive: e.shiftKey }))))}
          </List>
        </>
      )}
      {overlays.length > 0 && <Typography variant="overline" color="text.secondary" sx={{ px: 0.5 }}>All overlays ({overlays.length})</Typography>}
      <List dense disablePadding>
        {[...overlays].sort((a, b) => a.start - b.start).map((o) => row(o, formatTime(o.start), () => { dispatch(E.select({ id: o.id })); onSeek(o.start); }))}
      </List>
    </Box>
  );
}

/* ---------------- Chapters ---------------- */

const CHAPTER_COLORS = ['#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#e53935', '#00acc1', '#fdd835', '#6d4c41'];

export function ChaptersPanel({ chapters, refs, onSeek, selectedChapter }: { chapters: Chapter[]; refs: EditorRefs; onSeek: (t: number) => void; selectedChapter: string | null }) {
  const dispatch = useAppDispatch();
  const set = (list: Chapter[]) => dispatch(E.setChapters({ chapters: list }));
  const addAt = () => {
    const t = Math.round(refs.currentTime * 10) / 10;
    const containing = chapters.find((c) => t > c.start && t < c.end);
    if (containing) {
      // split the chapter at the playhead
      set([...chapters.map((c) => (c.id === containing.id ? { ...c, end: t } : c)), { id: uid(), title: `Chapter ${chapters.length + 1}`, start: t, end: containing.end, color: CHAPTER_COLORS[chapters.length % CHAPTER_COLORS.length], description: '' }]);
    } else {
      const next = chapters.find((c) => c.start > t);
      set([...chapters, { id: uid(), title: `Chapter ${chapters.length + 1}`, start: t, end: next ? next.start : refs.duration, color: CHAPTER_COLORS[chapters.length % CHAPTER_COLORS.length], description: '' }]);
    }
  };
  const upd = (id: string, patch: Partial<Chapter>) => set(chapters.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  return (
    <Box sx={{ p: 1.5 }}>
      <Stack direction="row" spacing={1} sx={{ mb: 1.5 }}>
        <Button variant="contained" size="small" startIcon={<AddIcon />} onClick={addAt}>Chapter at playhead</Button>
        {chapters.length > 1 && <Button size="small" onClick={() => set(chapters.map((c, i) => ({ ...c, end: chapters[i + 1]?.start ?? refs.duration })))}>Close gaps</Button>}
      </Stack>
      <Typography variant="caption" color="text.secondary">Chapters show as a list in the player, as colored segments on the progress bar, and can be targets of "Next chapter" actions. Drag them in the timeline.</Typography>
      <Stack spacing={1.5} sx={{ mt: 1.5 }}>
        {chapters.map((c, i) => (
          <Paper key={c.id} variant="outlined" sx={{ p: 1.2, borderLeft: `4px solid ${c.color}`, outline: selectedChapter === c.id ? '2px solid' : 'none', outlineColor: 'primary.main' }} onClick={() => dispatch(E.selectChapter(c.id))}>
            <Stack spacing={1}>
              <Stack direction="row" spacing={0.5} alignItems="center">
                <Typography variant="caption" sx={{ fontWeight: 700 }}>{i + 1}.</Typography>
                <TextField size="small" variant="standard" value={c.title} onChange={(e) => upd(c.id, { title: e.target.value })} fullWidth />
                <IconButton size="small" onClick={() => onSeek(c.start)}><MyLocationIcon fontSize="small" /></IconButton>
                <IconButton size="small" onClick={() => set(chapters.filter((x) => x.id !== c.id))}><DeleteIcon fontSize="small" /></IconButton>
              </Stack>
              <Stack direction="row" spacing={1}>
                <TimeInput label="Start" value={c.start} onChange={(v) => upd(c.id, { start: v })} refs={refs} max={c.end} />
                <TimeInput label="End" value={c.end} onChange={(v) => upd(c.id, { end: v })} refs={refs} min={c.start} max={refs.duration} />
              </Stack>
              <ColorInput label="Color" value={c.color} onChange={(v) => upd(c.id, { color: v })} />
              <TextField size="small" label="Description" value={c.description} onChange={(e) => upd(c.id, { description: e.target.value })} multiline />
            </Stack>
          </Paper>
        ))}
      </Stack>
    </Box>
  );
}

/* ---------------- Annotations (owned by authors, saved immediately) ---------------- */

export function AnnotationsPanel({ projectId, annotations, setAnnotations, refs, tags, focusId, onSeek }: {
  projectId: string; annotations: Annotation[]; setAnnotations: (a: Annotation[]) => void; refs: EditorRefs; tags: Tag[]; focusId: string | null; onSeek: (t: number) => void;
}) {
  const me = useAppSelector((s) => s.auth.user);
  const notify = useNotify();
  const [filter, setFilter] = useState<'all' | 'mine'>('all');
  const [editing, setEditing] = useState<Annotation | null>(null);
  const [newType, setNewType] = useState('text');
  useEffect(() => { if (focusId) { const a = annotations.find((x) => x.id === focusId); if (a) setEditing(a); } }, [focusId, annotations]);
  const canEdit = (a: Annotation) => a.userId === me?.id || me?.role === 'ADMIN' || me?.role === 'OWNER';

  const create = async () => {
    const def = TYPE_MAP[newType];
    const t = refs.currentTime;
    try {
      const { data } = await api.post(`/projects/${projectId}/annotations`, {
        type: newType, name: def.label, start: t, end: Math.min(refs.duration || t + 5, t + 5),
        attributes: newType === 'text' ? { text: '<p>Note</p>' } : JSON.parse(JSON.stringify(def.defaults)), tags: [], pause: false,
      });
      setAnnotations([...annotations, data].sort((a, b) => a.start - b.start));
      setEditing(data);
    } catch (e) { notify(errorMessage(e), 'error'); }
  };
  const save = async () => {
    if (!editing) return;
    try {
      const { data } = await api.put(`/projects/${projectId}/annotations/${editing.id}`, {
        name: editing.name, type: editing.type, start: editing.start, end: Math.max(editing.start, editing.end), attributes: editing.attributes, tags: editing.tags, pause: editing.pause, condition: editing.condition ?? null,
      });
      setAnnotations(annotations.map((a) => (a.id === data.id ? data : a)).sort((a, b) => a.start - b.start));
      setEditing(data); notify('Annotation saved');
    } catch (e) { notify(errorMessage(e), 'error'); }
  };
  const remove = async (a: Annotation) => {
    try { await api.delete(`/projects/${projectId}/annotations/${a.id}`); setAnnotations(annotations.filter((x) => x.id !== a.id)); setEditing(null); } catch (e) { notify(errorMessage(e), 'error'); }
  };

  if (editing) {
    const def = TYPE_MAP[editing.type];
    const ro = !canEdit(editing);
    const fields = (def?.fields ?? []).filter((f) => !['fontSize', 'textColor', 'backgroundColor', 'shape', 'padding', 'borderColor', 'borderWidth', 'shadow', 'align', 'fontFamily', 'accentColor'].includes(f.key));
    return (
      <Box sx={{ p: 1.5 }}>
        <Button size="small" onClick={() => setEditing(null)}>← All annotations</Button>
        <Stack spacing={1.5} sx={{ mt: 1 }}>
          {ro && <Typography variant="caption" color="warning.main">By {editing.user?.name}: only the author or an admin can change it.</Typography>}
          <TextField size="small" label="Title" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} disabled={ro} />
          <Stack direction="row" spacing={1}>
            <TimeInput label="Start" value={editing.start} onChange={(v) => setEditing({ ...editing, start: v })} refs={refs} />
            <TimeInput label="End" value={editing.end} onChange={(v) => setEditing({ ...editing, end: v })} refs={refs} />
          </Stack>
          {fields.map((f, i) => <FieldEditor key={`${f.key}-${i}`} field={f} attrs={editing.attributes} onChange={(p) => setEditing({ ...editing, attributes: { ...editing.attributes, ...p } })} refs={refs} />)}
          <Autocomplete multiple size="small" options={tags.map((t) => t.key)} value={editing.tags} freeSolo disabled={ro} getOptionLabel={(k) => tags.find((t) => t.key === k)?.label ?? k}
            onChange={(_, v) => setEditing({ ...editing, tags: v as string[] })} renderInput={(p) => <TextField {...p} label="Tags" />} />
          <FormControlLabel control={<Switch size="small" checked={editing.pause} onChange={(e) => setEditing({ ...editing, pause: e.target.checked })} disabled={ro} />} label="Pause video when it starts (while the Notes tab is open)" />
          <SectionTitle>Who sees it</SectionTitle>
          <ConditionEditor value={editing.condition} onChange={(c) => setEditing({ ...editing, condition: c })} variables={refs.variables} />
          {!ro && (
            <Stack direction="row" spacing={1}>
              <Button variant="contained" startIcon={<SaveIcon />} onClick={save}>Save</Button>
              <Button color="error" onClick={() => remove(editing)}>Delete</Button>
            </Stack>
          )}
        </Stack>
      </Box>
    );
  }
  const list = annotations.filter((a) => filter === 'all' || a.userId === me?.id);
  return (
    <Box sx={{ p: 1.5 }}>
      <Typography variant="caption" color="text.secondary">Annotations are time-based notes shown in the player's Notes panel and on its progress bar. Each belongs to its author.</Typography>
      <Stack direction="row" spacing={1} sx={{ my: 1.5 }}>
        <TextField select size="small" value={newType} onChange={(e) => setNewType(e.target.value)} sx={{ flex: 1 }}>
          {ANNOTATION_TYPES.map((t) => <MenuItem key={t} value={t}>{TYPE_MAP[t]?.label ?? t}</MenuItem>)}
        </TextField>
        <Button variant="contained" size="small" startIcon={<AddIcon />} onClick={create}>Add at playhead</Button>
      </Stack>
      <ToggleButtonGroup size="small" exclusive value={filter} onChange={(_, v) => v && setFilter(v)} sx={{ mb: 1 }}>
        <ToggleButton value="all">Everyone</ToggleButton><ToggleButton value="mine">Mine</ToggleButton>
      </ToggleButtonGroup>
      <List dense disablePadding>
        {list.map((a) => (
          <ListItemButton key={a.id} onClick={() => { setEditing(a); onSeek(a.start); }} sx={{ borderRadius: 1, borderLeft: `3px solid ${a.user?.color ?? '#999'}`, mb: 0.5 }}>
            <ListItemText primary={a.name || a.type} secondary={`${formatTime(a.start)} · ${a.user?.name ?? 'unknown'}`} primaryTypographyProps={{ noWrap: true, fontSize: 13 }} />
            {a.tags.map((t) => <Chip key={t} size="small" label={tags.find((x) => x.key === t)?.label ?? t} sx={{ height: 18, fontSize: 10, ml: 0.3, bgcolor: tags.find((x) => x.key === t)?.color, color: '#fff' }} />)}
          </ListItemButton>
        ))}
      </List>
    </Box>
  );
}

/* ---------------- Transcripts / subtitles ---------------- */

export function TranscriptsPanel({ projectId, subtitles, setSubtitles, refs, onSeek }: {
  projectId: string; subtitles: Subtitle[]; setSubtitles: (s: Subtitle[]) => void; refs: EditorRefs; onSeek: (t: number) => void;
}) {
  const notify = useNotify();
  const [lang, setLang] = useState<string | null>(subtitles[0]?.language ?? null);
  const track = subtitles.find((s) => s.language === lang) ?? null;
  const [cues, setCues] = useState<Cue[]>([]);
  const [label, setLabel] = useState('');
  const [dirty, setDirty] = useState(false);
  const [newLang, setNewLang] = useState({ language: '', label: '' });
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { setCues(track ? parseVTT(track.vtt) : []); setLabel(track?.label ?? ''); setDirty(false); }, [track?.language, track?.vtt]); // eslint-disable-line

  const save = async (opts?: { isDefault?: boolean }) => {
    if (!track) return;
    try {
      const { data } = await api.put(`/projects/${projectId}/subtitles/${encodeURIComponent(track.language)}`, { label, vtt: serializeVTT(cues), isDefault: opts?.isDefault ?? track.isDefault });
      setSubtitles(subtitles.map((s) => (s.language === data.language ? data : opts?.isDefault ? { ...s, isDefault: false } : s)));
      setDirty(false); notify('Transcript saved');
    } catch (e) { notify(errorMessage(e), 'error'); }
  };
  const createTrack = async (language: string, lbl: string, vtt = 'WEBVTT\n') => {
    try {
      const { data } = await api.put(`/projects/${projectId}/subtitles/${encodeURIComponent(language)}`, { label: lbl, vtt, isDefault: subtitles.length === 0 });
      setSubtitles([...subtitles.filter((s) => s.language !== language), data]); setLang(language); setNewLang({ language: '', label: '' });
    } catch (e) { notify(errorMessage(e), 'error'); }
  };
  const removeTrack = async () => {
    if (!track) return;
    await api.delete(`/projects/${projectId}/subtitles/${encodeURIComponent(track.language)}`);
    const rest = subtitles.filter((s) => s.language !== track.language);
    setSubtitles(rest); setLang(rest[0]?.language ?? null);
  };
  const upd = (id: string, patch: Partial<Cue>) => { setCues(cues.map((c) => (c.id === id ? { ...c, ...patch } : c))); setDirty(true); };
  const active = cues.find((c) => refs.currentTime >= c.start && refs.currentTime <= c.end);

  return (
    <Box sx={{ p: 1.5 }}>
      <Typography variant="caption" color="text.secondary">Subtitle tracks are shown as captions and as a clickable, searchable transcript in the player.</Typography>
      <Stack direction="row" spacing={1} sx={{ my: 1.5 }} flexWrap="wrap" useFlexGap>
        {subtitles.map((s) => <Chip key={s.language} label={`${s.label}${s.isDefault ? ' ★' : ''}`} color={s.language === lang ? 'primary' : 'default'} onClick={() => setLang(s.language)} />)}
      </Stack>
      <Paper variant="outlined" sx={{ p: 1.2, mb: 1.5 }}>
        <Typography variant="subtitle2" gutterBottom>New track</Typography>
        <Stack direction="row" spacing={1}>
          <TextField size="small" label="Code" placeholder="en" value={newLang.language} onChange={(e) => setNewLang({ ...newLang, language: e.target.value.trim() })} sx={{ width: 80 }} />
          <TextField size="small" label="Label" placeholder="English" value={newLang.label} onChange={(e) => setNewLang({ ...newLang, label: e.target.value })} sx={{ flex: 1 }} />
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 1 }}>
          <Button size="small" variant="outlined" disabled={!newLang.language || !newLang.label} onClick={() => createTrack(newLang.language, newLang.label)}>Empty</Button>
          <Button size="small" variant="outlined" startIcon={<FileUploadIcon />} disabled={!newLang.language || !newLang.label} onClick={() => fileRef.current?.click()}>From .vtt / .srt</Button>
          <input ref={fileRef} type="file" accept=".vtt,.srt,text/vtt" hidden onChange={async (e) => {
            const f = e.target.files?.[0]; e.target.value = '';
            if (!f) return;
            const parsed = parseVTT(await f.text());
            if (!parsed.length) return notify('No cues found in that file', 'error');
            createTrack(newLang.language, newLang.label, serializeVTT(parsed));
          }} />
        </Stack>
      </Paper>
      {track && (
        <Stack spacing={1}>
          <TextField size="small" label="Label" value={label} onChange={(e) => { setLabel(e.target.value); setDirty(true); }} />
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
            <Button size="small" variant="contained" startIcon={<SaveIcon />} disabled={!dirty} onClick={() => save()}>Save track</Button>
            <Button size="small" startIcon={<AddIcon />} onClick={() => { const t = refs.currentTime; setCues([...cues, { id: uid(), start: t, end: t + 3, text: '', condition: null }].sort((a, b) => a.start - b.start)); setDirty(true); }}>Cue at playhead</Button>
            {!track.isDefault && <Button size="small" onClick={() => save({ isDefault: true })}>Make default</Button>}
            <Button size="small" startIcon={<FileDownloadIcon />} onClick={() => downloadText(`${track.language}.vtt`, serializeVTT(cues), 'text/vtt')}>.vtt</Button>
            <Button size="small" color="error" onClick={removeTrack}>Delete track</Button>
          </Stack>
          {cues.map((c) => (
            <Paper key={c.id} variant="outlined" sx={{ p: 1, borderColor: active?.id === c.id ? 'primary.main' : undefined }}>
              <Stack direction="row" spacing={0.5} alignItems="center">
                <Button size="small" sx={{ minWidth: 0, fontSize: 11 }} onClick={() => onSeek(c.start)}>{formatTime(c.start, true)}</Button>
                <Tooltip title="Start at playhead"><Button size="small" sx={{ minWidth: 0, fontSize: 10 }} onClick={() => upd(c.id, { start: refs.currentTime })}>[▼</Button></Tooltip>
                <Tooltip title="End at playhead"><Button size="small" sx={{ minWidth: 0, fontSize: 10 }} onClick={() => upd(c.id, { end: refs.currentTime })}>▼]</Button></Tooltip>
                <Typography variant="caption" sx={{ flex: 1 }}>→ {formatTime(c.end, true)}</Typography>
                <IconButton size="small" onClick={() => { setCues(cues.filter((x) => x.id !== c.id)); setDirty(true); }}><DeleteIcon fontSize="small" /></IconButton>
              </Stack>
              <TextField size="small" fullWidth multiline value={c.text} onChange={(e) => upd(c.id, { text: e.target.value })} placeholder="Caption text" />
              {refs.variables.length > 0 && (
                <TextField size="small" fullWidth sx={{ mt: 0.5 }} label="Condition (JSON, optional)" value={c.condition ? JSON.stringify(c.condition) : ''}
                  onChange={(e) => { try { upd(c.id, { condition: e.target.value ? JSON.parse(e.target.value) : null }); } catch { /* keep typing */ } }} />
              )}
            </Paper>
          ))}
        </Stack>
      )}
    </Box>
  );
}

/* ---------------- Variables ---------------- */

export function VariablesPanel({ variables, viewAs, setViewAs }: { variables: VariableDef[]; viewAs: Record<string, string> | null; setViewAs: (v: Record<string, string> | null) => void }) {
  const dispatch = useAppDispatch();
  const set = (v: VariableDef[]) => dispatch(E.setMeta({ patch: { variables: v } }));
  return (
    <Box sx={{ p: 1.5 }}>
      <Typography variant="caption" color="text.secondary">
        Viewer variables personalise the video: answers, hotspots and buttons can set them, and overlays, annotations and captions can be shown only for some values. They can also come from the link: <code>?var.region=north</code>.
      </Typography>
      <Stack spacing={1.5} sx={{ mt: 1.5 }}>
        {variables.map((v, i) => (
          <Paper key={i} variant="outlined" sx={{ p: 1.2 }}>
            <Stack spacing={1}>
              <Stack direction="row" spacing={1}>
                <TextField size="small" label="Name" value={v.name} onChange={(e) => set(variables.map((x, j) => (j === i ? { ...x, name: e.target.value.replace(/[^a-zA-Z0-9_.-]/g, '') } : x)))} sx={{ flex: 1 }} />
                <IconButton size="small" onClick={() => set(variables.filter((_, j) => j !== i))}><DeleteIcon fontSize="small" /></IconButton>
              </Stack>
              <TextField size="small" label="Possible values (comma separated)" value={(v.values ?? []).join(', ')} onChange={(e) => set(variables.map((x, j) => (j === i ? { ...x, values: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) } : x)))} />
              <TextField size="small" label="Default value" value={v.defaultValue ?? ''} onChange={(e) => set(variables.map((x, j) => (j === i ? { ...x, defaultValue: e.target.value } : x)))} />
              <TextField size="small" label="Description" value={v.description ?? ''} onChange={(e) => set(variables.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />
            </Stack>
          </Paper>
        ))}
        <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => set([...variables, { name: `var${variables.length + 1}`, values: [], defaultValue: '' }])}>Add variable</Button>
      </Stack>
      <SectionTitle>Viewing as</SectionTitle>
      <FormControlLabel control={<Switch size="small" checked={!!viewAs} onChange={(e) => setViewAs(e.target.checked ? Object.fromEntries(variables.map((v) => [v.name, String(v.defaultValue ?? '')])) : null)} />} label="Show only what this viewer sees" />
      {viewAs && variables.map((v) => (
        <TextField key={v.name} size="small" fullWidth sx={{ mt: 1 }} label={v.name} select={!!v.values?.length} value={viewAs[v.name] ?? ''} onChange={(e) => setViewAs({ ...viewAs, [v.name]: e.target.value })}>
          <MenuItem value="">(no value)</MenuItem>
          {(v.values ?? []).map((x) => <MenuItem key={x} value={x}>{x}</MenuItem>)}
        </TextField>
      ))}
    </Box>
  );
}

/* ---------------- Settings / layout ---------------- */

export function SettingsPanel({ meta, refs, subtitles }: { meta: EditorMeta; refs: EditorRefs; subtitles: Subtitle[] }) {
  const dispatch = useAppDispatch();
  const s = meta.settings;
  const setS = (patch: Partial<typeof s>) => dispatch(E.setSettings(patch));
  const setM = (patch: Partial<EditorMeta>) => dispatch(E.setMeta({ patch }));
  const sw = (label: string, key: keyof typeof s) => <FormControlLabel control={<Switch size="small" checked={!!s[key]} onChange={(e) => setS({ [key]: e.target.checked } as never)} />} label={label} />;
  const projects = useMemo(() => refs.projects, [refs.projects]);
  return (
    <Box sx={{ p: 1.5 }}>
      <Stack spacing={1.5}>
        <Typography variant="overline" color="text.secondary">Details</Typography>
        <TextField size="small" label="Title" value={meta.title} onChange={(e) => setM({ title: e.target.value })} />
        <TextField size="small" label="Description" value={meta.description} onChange={(e) => setM({ description: e.target.value })} multiline minRows={2} />
        <VideoPicker value={meta.videoId} onChange={(id) => setM({ videoId: id })} label="Source video" />
        <Autocomplete multiple freeSolo size="small" options={[]} value={meta.tags} onChange={(_, v) => setM({ tags: v as string[] })} renderInput={(p) => <TextField {...p} label="Tags" />} />

        <SectionTitle>Player look</SectionTitle>
        <TextField size="small" select label="Theme" value={s.theme} onChange={(e) => setS({ theme: e.target.value as 'dark' | 'light' })}>
          <MenuItem value="dark">Dark</MenuItem><MenuItem value="light">Light</MenuItem>
        </TextField>
        <ColorInput label="Accent color" value={s.accentColor} onChange={(v) => setS({ accentColor: v })} />
        {sw('Show title bar', 'showTitle')}
        {sw('Show controls', 'showControls')}
        {sw('Chapter markers on progress bar', 'showChapterMarkers')}
        {sw('Annotation markers on progress bar', 'showAnnotationMarkers')}

        <SectionTitle>Layout panels</SectionTitle>
        <TextField size="small" select label="Panel position" value={s.panelPosition} onChange={(e) => setS({ panelPosition: e.target.value as 'right' })}>
          <MenuItem value="right">Right of the video</MenuItem><MenuItem value="bottom">Below the video</MenuItem><MenuItem value="hidden">Hidden</MenuItem>
        </TextField>
        <FormControlLabel control={<Switch size="small" checked={s.panels.chapters} onChange={(e) => setS({ panels: { ...s.panels, chapters: e.target.checked } })} />} label="Chapters list" />
        <FormControlLabel control={<Switch size="small" checked={s.panels.transcript} onChange={(e) => setS({ panels: { ...s.panels, transcript: e.target.checked } })} />} label="Transcript" />
        <FormControlLabel control={<Switch size="small" checked={s.panels.annotations} onChange={(e) => setS({ panels: { ...s.panels, annotations: e.target.checked } })} />} label="Notes (annotations)" />
        <TextField size="small" select label="Captions on start" value={s.defaultSubtitle} onChange={(e) => setS({ defaultSubtitle: e.target.value })}>
          <MenuItem value="">Off (or track marked default)</MenuItem>
          {subtitles.map((x) => <MenuItem key={x.language} value={x.language}>{x.label}</MenuItem>)}
        </TextField>

        <SectionTitle>Playback</SectionTitle>
        {sw('Autoplay (muted if the browser requires)', 'autoplay')}
        {sw('Start muted', 'muted')}
        {sw('Loop', 'loop')}
        {sw('Allow embedding', 'allowEmbed')}
        <Typography variant="caption" color="text.secondary">Clip: play only a part of the source video.</Typography>
        <Stack direction="row" spacing={1}>
          <TimeInput label="Clip in" value={s.clip?.in ?? 0} onChange={(v) => setS({ clip: { ...s.clip, in: v } })} refs={refs} max={refs.duration} />
          <TimeInput label="Clip out" value={s.clip?.out ?? refs.duration} onChange={(v) => setS({ clip: { ...s.clip, out: v >= refs.duration - 0.05 ? null : v } })} refs={refs} max={refs.duration} />
        </Stack>
        <TimeInput label="Start at" value={s.startTime ?? 0} onChange={(v) => setS({ startTime: v })} refs={refs} max={refs.duration} />

        <SectionTitle>When it ends</SectionTitle>
        <TextField size="small" select label="End action" value={s.endAction?.type ?? 'none'} onChange={(e) => setS({ endAction: { ...s.endAction, type: e.target.value as 'none' } })}>
          <MenuItem value="none">Show replay button</MenuItem>
          <MenuItem value="showEndScreen">End screen with message</MenuItem>
          <MenuItem value="loop">Loop</MenuItem>
          <MenuItem value="jumpToHypervideo">Continue with another interactive video</MenuItem>
          <MenuItem value="openUrl">Open a link</MenuItem>
        </TextField>
        {s.endAction?.type === 'showEndScreen' && <TextField size="small" label="Message" value={s.endAction.message ?? ''} onChange={(e) => setS({ endAction: { ...s.endAction, message: e.target.value } })} />}
        {s.endAction?.type === 'openUrl' && <TextField size="small" label="URL" value={s.endAction.target} onChange={(e) => setS({ endAction: { ...s.endAction, target: e.target.value } })} />}
        {s.endAction?.type === 'jumpToHypervideo' && (
          <>
            <TextField size="small" select label="Interactive video" value={s.endAction.target} onChange={(e) => setS({ endAction: { ...s.endAction, target: e.target.value } })}>
              {projects.map((p) => <MenuItem key={p.id} value={p.id}>{p.title}</MenuItem>)}
            </TextField>
            <NumberInput label="Start at (s)" value={s.endAction.targetTime ?? 0} onChange={(v) => setS({ endAction: { ...s.endAction, targetTime: v } })} />
          </>
        )}

        <SectionTitle>Custom CSS</SectionTitle>
        <TextField size="small" multiline minRows={4} value={meta.customCss} onChange={(e) => setM({ customCss: e.target.value })} placeholder={'.ivp-btn { letter-spacing: .1em; }'} inputProps={{ style: { fontFamily: 'monospace', fontSize: 12 } }}
          helperText="Applies inside this player only." />
      </Stack>
    </Box>
  );
}
