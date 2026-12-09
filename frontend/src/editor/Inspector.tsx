import { useState } from 'react';
import {
  Autocomplete, Box, Button, ButtonGroup, Chip, FormControlLabel, IconButton, ListSubheader, MenuItem, Slider, Stack, Switch, Tab, Tabs, TextField, Tooltip, Typography,
} from '@mui/material';
import DeleteIcon from '@mui/icons-material/Delete';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import CloseIcon from '@mui/icons-material/Close';
import FlipToFrontIcon from '@mui/icons-material/FlipToFront';
import FlipToBackIcon from '@mui/icons-material/FlipToBack';
import KeyIcon from '@mui/icons-material/Key';
import MyLocationIcon from '@mui/icons-material/MyLocation';
import AddIcon from '@mui/icons-material/Add';
import type { Overlay, Tag } from '../api/types';
import { TYPE_MAP } from '../interactive/overlayTypes';
import { EMPHASIS_DEFS, IN_DEFS, OUT_DEFS, TEXT_DEFS, AnimPhase, OverlayAnimation, PresetDef, presetsFor } from '../interactive/animations';
import { EASE_GROUPS, easeLabel } from '../interactive/easing';
import { boxAt, upsertKeyframe } from '../interactive/keyframes';
import { formatTime } from '../interactive/utils';
import { useAppDispatch } from '../store';
import { E } from '../store/editorSlice';
import { ActionEditor, ActionListEditor, ColorInput, ConditionEditor, EditorRefs, FieldEditor, NumberInput, SectionTitle, TimeInput } from './controls';

/** Ease picker grouped like FrameTrail's (Basic, Power 1–4, Sine, Expo, Circ, Back, Spring, Wiggle). */
export function EaseSelect({ value, onChange, label = 'Ease', allowDefault, defaultLabel }: { value?: string; onChange: (v?: string) => void; label?: string; allowDefault?: boolean; defaultLabel?: string }) {
  return (
    <TextField size="small" select label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value || undefined)} fullWidth
      SelectProps={{ MenuProps: { PaperProps: { sx: { maxHeight: 380 } } } }}>
      {allowDefault && <MenuItem value="">{defaultLabel ?? 'Preset default'}</MenuItem>}
      {EASE_GROUPS.flatMap((g) => [
        <ListSubheader key={`h-${g.group}`} sx={{ lineHeight: '30px', fontSize: 11, textTransform: 'uppercase', letterSpacing: '.06em' }}>{g.group}</ListSubheader>,
        ...g.items.map((i) => <MenuItem key={i.id} value={i.id} sx={{ pl: 3 }}>{i.label}</MenuItem>),
      ])}
    </TextField>
  );
}

function PhaseEditor({ label, defs, value, onChange, extra }: { label: string; defs: PresetDef[]; value?: AnimPhase; onChange: (p?: AnimPhase) => void; extra?: 'emphasis' | 'text' }) {
  const d = value ? defs.find((x) => x.id === value.preset) : undefined;
  const uses = d?.uses ?? [];
  return (
    <Box>
      <Typography variant="subtitle2">{label}</Typography>
      <Stack spacing={1} sx={{ mt: 1 }}>
        <TextField size="small" select label="Preset" value={value?.preset ?? ''} onChange={(e) => onChange(e.target.value ? { preset: e.target.value } : undefined)} fullWidth>
          <MenuItem value="">None</MenuItem>
          {defs.map((p) => <MenuItem key={p.id} value={p.id}>{p.label}</MenuItem>)}
        </TextField>
        {value && (
          <Stack direction="row" spacing={1}>
            <NumberInput label={extra === 'text' ? 'Per word/letter (ms)' : 'Duration (ms)'} value={value.duration ?? d?.duration ?? 400} onChange={(n) => onChange({ ...value, duration: n })} step={50} />
            <EaseSelect value={value.ease} onChange={(e) => onChange({ ...value, ease: e })} allowDefault defaultLabel={d ? `Default (${easeLabel(d.ease)})` : undefined} />
          </Stack>
        )}
        {value && extra === 'emphasis' && <NumberInput label="Repeats (0 = whole time span)" value={value.iterations ?? 0} onChange={(n) => onChange({ ...value, iterations: n })} />}
        {value && extra === 'text' && (
          <Stack direction="row" spacing={1}>
            <TextField size="small" select label="By" value={value.mode ?? d?.mode ?? 'word'} onChange={(e) => onChange({ ...value, mode: e.target.value as 'word' | 'letter' })} fullWidth>
              <MenuItem value="word">Word</MenuItem><MenuItem value="letter">Letter</MenuItem>
            </TextField>
            <NumberInput label="Stagger (ms)" value={value.stagger ?? d?.stagger ?? 60} onChange={(n) => onChange({ ...value, stagger: n })} step={10} />
          </Stack>
        )}
        {value && uses.length > 0 && (
          <Stack direction="row" spacing={1}>
            {uses.includes('distance') && <NumberInput label="Distance (% of video)" value={value.params?.distance ?? (extra === 'emphasis' ? 3 : 5)} onChange={(n) => onChange({ ...value, params: { ...value.params, distance: n } })} />}
            {uses.includes('color') && <ColorInput label={value.preset === 'marker' ? 'Marker color' : 'Glow color'} value={value.params?.color ?? (value.preset === 'marker' ? 'rgba(255,213,79,0.85)' : '#ffd54f')} onChange={(c) => onChange({ ...value, params: { ...value.params, color: c } })} />}
          </Stack>
        )}
      </Stack>
    </Box>
  );
}

function HoverEditor({ value, onChange }: { value?: { opacity?: number; scale?: number; borderColor?: string; backgroundColor?: string }; onChange: (v?: { opacity?: number; scale?: number; borderColor?: string; backgroundColor?: string }) => void }) {
  return (
    <Box>
      <FormControlLabel control={<Switch size="small" checked={!!value} onChange={(e) => onChange(e.target.checked ? { opacity: 0.85, scale: 1.05 } : undefined)} />} label="Change on hover" />
      {value && (
        <Stack spacing={1} sx={{ mt: 1, pl: 1 }}>
          <Stack direction="row" spacing={1}>
            <NumberInput label="Opacity (0–1)" value={value.opacity ?? 0.85} onChange={(n) => onChange({ ...value, opacity: Math.max(0, Math.min(1, n)) })} step={0.05} />
            <NumberInput label="Scale" value={value.scale ?? 1.05} onChange={(n) => onChange({ ...value, scale: n })} step={0.01} />
          </Stack>
          <ColorInput label="Border color (hover)" value={value.borderColor ?? ''} onChange={(c) => onChange({ ...value, borderColor: c || undefined })} />
          <ColorInput label="Background (hover)" value={value.backgroundColor ?? ''} onChange={(c) => onChange({ ...value, backgroundColor: c || undefined })} />
        </Stack>
      )}
    </Box>
  );
}

export default function Inspector({ overlay: o, refs, tags, onSeek, drawing, onToggleDraw }: {
  overlay: Overlay; refs: EditorRefs; tags: Tag[]; onSeek: (t: number) => void; drawing: boolean; onToggleDraw: () => void;
}) {
  const [tab, setTab] = useState(0);
  const dispatch = useAppDispatch();
  const def = TYPE_MAP[o.type];
  const upd = (patch: Partial<Overlay>, silent = false) => dispatch(E.updateOverlay({ id: o.id, patch, silent }));
  const attr = (patch: Record<string, unknown>) => dispatch(E.updateOverlayAttributes({ id: o.id, attributes: patch }));
  const anim = (o.attributes.animation ?? {}) as OverlayAnimation;
  const setAnim = (k: keyof OverlayAnimation, p?: AnimPhase) => {
    const next = { ...anim };
    if (p) next[k] = p; else delete next[k];
    attr({ animation: Object.keys(next).length ? next : undefined });
  };
  const box = boxAt(o, refs.currentTime);
  const setBox = (b: Partial<typeof box>) => {
    if (o.keyframes.length) upd({ keyframes: upsertKeyframe(o, refs.currentTime, b) });
    else upd(b);
  };
  const clickable = ['button', 'hotspot', 'image', 'text', 'counter', 'chart', 'html'].includes(o.type);
  const bindable = Object.keys(def?.defaults ?? {}).filter((k) => !['animation', 'answers', 'fields', 'points'].includes(k));

  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      <Box sx={{ px: 2, pt: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
        <Box sx={{ color: 'primary.main', display: 'flex' }}>{def?.icon}</Box>
        <TextField variant="standard" value={o.name} onChange={(e) => upd({ name: e.target.value })} placeholder={def?.label} fullWidth InputProps={{ sx: { fontWeight: 600 } }} />
        <Tooltip title="Duplicate (Ctrl+D)"><IconButton size="small" onClick={() => { dispatch(E.select({ id: o.id })); dispatch(E.copySelection()); dispatch(E.pasteOverlays([{ ...JSON.parse(JSON.stringify(o)), id: crypto.randomUUID?.() ?? String(Date.now()), name: `${o.name} copy`, x: o.x + 2, y: o.y + 2 }])); }}><ContentCopyIcon fontSize="small" /></IconButton></Tooltip>
        <Tooltip title="Delete (Del)"><IconButton size="small" onClick={() => dispatch(E.deleteOverlays([o.id]))}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
        <Tooltip title="Done: back to Add (Esc)"><IconButton size="small" onClick={() => dispatch(E.select({ id: null }))}><CloseIcon fontSize="small" /></IconButton></Tooltip>
      </Box>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} variant="scrollable" sx={{ minHeight: 40, borderBottom: '1px solid', borderColor: 'divider', '& .MuiTab-root': { minHeight: 40, minWidth: 0, px: 1.5, fontSize: 13 } }}>
        <Tab label="Content" /><Tab label="Layout" /><Tab label="Animation" /><Tab label="Actions" /><Tab label="Visibility" />
      </Tabs>
      <Box sx={{ flex: 1, overflow: 'auto', p: 2 }}>
        {tab === 0 && (
          <Stack spacing={2}>
            {def?.fields.map((f, i) => <FieldEditor key={`${f.key}-${i}`} field={f} attrs={{ ...(def?.defaults ?? {}), ...o.attributes }} onChange={attr} refs={refs} drawing={drawing} onToggleDraw={onToggleDraw} />)}
            {!def && <Typography color="error">Unknown overlay type {o.type}</Typography>}
          </Stack>
        )}
        {tab === 1 && (
          <Stack spacing={1.5}>
            <Typography variant="overline" color="text.secondary">Time</Typography>
            <Stack direction="row" spacing={1}>
              <TimeInput label="Start" value={o.start} onChange={(v) => upd({ start: v, end: Math.max(v + 0.1, o.end) })} refs={refs} max={refs.duration} />
              <TimeInput label="End" value={o.end} onChange={(v) => upd({ end: Math.max(o.start + 0.1, v) })} refs={refs} max={refs.duration} />
            </Stack>
            <Typography variant="caption" color="text.secondary">Shown for {(o.end - o.start).toFixed(1)} s. <Button size="small" onClick={() => onSeek(o.start)}>Go to start</Button></Typography>
            <FormControlLabel control={<Switch size="small" checked={o.pause} onChange={(e) => upd({ pause: e.target.checked })} />} label="Pause the video when it appears" />
            <SectionTitle>Position & size (% of video){o.keyframes.length ? ' at playhead' : ''}</SectionTitle>
            <Stack direction="row" spacing={1}>
              <NumberInput label="X" value={Math.round(box.x * 10) / 10} onChange={(v) => setBox({ x: v })} step={0.5} />
              <NumberInput label="Y" value={Math.round(box.y * 10) / 10} onChange={(v) => setBox({ y: v })} step={0.5} />
            </Stack>
            <Stack direction="row" spacing={1}>
              <NumberInput label="Width" value={Math.round(box.width * 10) / 10} onChange={(v) => setBox({ width: Math.max(1, v) })} step={0.5} />
              <NumberInput label="Height" value={Math.round(box.height * 10) / 10} onChange={(v) => setBox({ height: Math.max(1, v) })} step={0.5} />
            </Stack>
            <NumberInput label="Rotation (°)" value={Math.round(box.rotation)} onChange={(v) => setBox({ rotation: v })} />
            <Stack direction="row" spacing={1}>
              <Button size="small" onClick={() => setBox({ x: 50 - box.width / 2 })}>Center H</Button>
              <Button size="small" onClick={() => setBox({ y: 50 - box.height / 2 })}>Center V</Button>
              <Button size="small" onClick={() => setBox({ x: 0, y: 0, width: 100, height: 100 })}>Fill</Button>
            </Stack>
            <Typography variant="caption" color="text.secondary">Stacking</Typography>
            <ButtonGroup size="small">
              <Button onClick={() => dispatch(E.reorderOverlay({ id: o.id, to: 'front' }))} startIcon={<FlipToFrontIcon />}>Front</Button>
              <Button onClick={() => dispatch(E.reorderOverlay({ id: o.id, to: 'forward' }))}>+1</Button>
              <Button onClick={() => dispatch(E.reorderOverlay({ id: o.id, to: 'backward' }))}>−1</Button>
              <Button onClick={() => dispatch(E.reorderOverlay({ id: o.id, to: 'back' }))} startIcon={<FlipToBackIcon />}>Back</Button>
            </ButtonGroup>
            <Box>
              <Typography variant="caption" color="text.secondary">Opacity: {o.attributes.opacity ?? 1}</Typography>
              <Slider size="small" min={0} max={1} step={0.05} value={o.attributes.opacity ?? 1} onChange={(_, v) => attr({ opacity: v })} />
            </Box>
            <HoverEditor value={o.attributes.hoverStyle} onChange={(v) => attr({ hoverStyle: v })} />
            <Stack direction="row">
              <FormControlLabel control={<Switch size="small" checked={o.locked} onChange={(e) => upd({ locked: e.target.checked })} />} label="Lock" />
              <FormControlLabel control={<Switch size="small" checked={o.hidden} onChange={(e) => upd({ hidden: e.target.checked })} />} label="Hide" />
            </Stack>
            <SectionTitle>Box motion (keyframes)</SectionTitle>
            <Typography variant="caption" color="text.secondary">Add keyframes, then move or resize the overlay at other times: it glides between them.</Typography>
            <Button size="small" variant="outlined" startIcon={<KeyIcon />} onClick={() => upd({ keyframes: upsertKeyframe(o, Math.max(o.start, Math.min(o.end, refs.currentTime)), {}) })}>Add keyframe at playhead</Button>
            {[...o.keyframes].sort((a, b) => a.time - b.time).map((k, i) => (
              <Stack key={i} direction="row" spacing={1} alignItems="center">
                <Chip size="small" icon={<KeyIcon />} label={formatTime(k.time, true)} onClick={() => onSeek(k.time)} />
                <Box sx={{ flex: 1 }}><EaseSelect label="Ease to next" value={k.ease ?? 'easeInOut'} onChange={(e) => upd({ keyframes: o.keyframes.map((x) => (x === k ? { ...x, ease: e ?? 'easeInOut' } : x)) })} /></Box>
                <Tooltip title="Go to"><IconButton size="small" onClick={() => onSeek(k.time)}><MyLocationIcon fontSize="small" /></IconButton></Tooltip>
                <IconButton size="small" onClick={() => upd({ keyframes: o.keyframes.filter((x) => x !== k) })}><DeleteIcon fontSize="small" /></IconButton>
              </Stack>
            ))}
            {o.keyframes.length > 0 && <Button size="small" color="warning" onClick={() => upd({ keyframes: [], ...boxAt(o, refs.currentTime) })}>Remove motion</Button>}
          </Stack>
        )}
        {tab === 2 && (
          <Stack spacing={2.5}>
            <Typography variant="caption" color="text.secondary">Entrance plays just before the start (or right after it, at 0:00), exit just after the end. Scrub the timeline to preview every frame.</Typography>
            <PhaseEditor label="Entrance" defs={presetsFor(IN_DEFS, o.type)} value={anim.in} onChange={(p) => setAnim('in', p)} />
            <PhaseEditor label="Emphasis (loop while shown)" defs={EMPHASIS_DEFS} value={anim.emphasis} onChange={(p) => setAnim('emphasis', p)} extra="emphasis" />
            <PhaseEditor label="Exit" defs={presetsFor(OUT_DEFS, o.type)} value={anim.out} onChange={(p) => setAnim('out', p)} />
            {o.type === 'text' && <PhaseEditor label="Text reveal (plays from the start)" defs={TEXT_DEFS} value={anim.text} onChange={(p) => setAnim('text', p)} extra="text" />}
            {o.type === 'hotspot' && <Typography variant="caption" color="text.secondary">Draw / Erase trace the hotspot's outline in and out.</Typography>}
            <Button size="small" onClick={() => onSeek(Math.max(0, o.start - 1))}>Preview from 1 s before</Button>
          </Stack>
        )}
        {tab === 3 && (
          <Stack spacing={2.5}>
            {clickable && <ActionListEditor label="When clicked" value={o.events?.onClick} onChange={(a) => upd({ events: { ...o.events, onClick: a } })} refs={refs} />}
            {o.type === 'quiz' && o.attributes.questionType === 'multipleChoice' && <Typography variant="body2" color="text.secondary">Each answer has its own action (Content tab). The chosen answer decides what happens.</Typography>}
            {o.type === 'quiz' && o.attributes.questionType !== 'multipleChoice' && (
              <Box>
                <Typography variant="subtitle2" sx={{ mb: 1 }}>After answering</Typography>
                <Stack spacing={1}>
                  <ActionEditor refs={refs} allowed={['', 'pause', 'openUrl', 'jumpToTime', 'jumpToHypervideo', 'setVariable']}
                    value={{ type: o.attributes.onAnswered?.action ?? '', target: o.attributes.onAnswered?.actionTarget, targetTime: o.attributes.onAnswered?.actionTargetTime, set: o.attributes.onAnswered?.set }}
                    onChange={(x) => attr({ onAnswered: { ...o.attributes.onAnswered, action: x.type, actionTarget: x.target, actionTargetTime: x.targetTime, set: x.set } })} />
                  <TextField size="small" label="Feedback" value={o.attributes.onAnswered?.feedback ?? ''} onChange={(e) => attr({ onAnswered: { ...o.attributes.onAnswered, feedback: e.target.value } })} />
                </Stack>
              </Box>
            )}
            <ActionListEditor label="When it appears" value={o.events?.onStart} onChange={(a) => upd({ events: { ...o.events, onStart: a } })} refs={refs} />
            <ActionListEditor label="When it ends" value={o.events?.onEnd} onChange={(a) => upd({ events: { ...o.events, onEnd: a } })} refs={refs} />
          </Stack>
        )}
        {tab === 4 && (
          <Stack spacing={2}>
            <Typography variant="subtitle2">Who sees it (viewer variables)</Typography>
            <ConditionEditor value={o.condition} onChange={(c) => upd({ condition: c })} variables={refs.variables} />
            <SectionTitle>Values from variables</SectionTitle>
            <Typography variant="caption" color="text.secondary">An attribute takes the variable's value when the viewer has one; the stored value is the fallback.</Typography>
            {Object.entries(o.bindings ?? {}).map(([k, v]) => (
              <Stack key={k} direction="row" spacing={1} alignItems="center">
                <Chip size="small" label={k} />
                <Typography>←</Typography>
                <TextField size="small" value={v} onChange={(e) => upd({ bindings: { ...o.bindings, [k]: e.target.value } })} sx={{ flex: 1 }} />
                <IconButton size="small" onClick={() => { const b = { ...o.bindings }; delete b[k]; upd({ bindings: Object.keys(b).length ? b : null }); }}><DeleteIcon fontSize="small" /></IconButton>
              </Stack>
            ))}
            <TextField size="small" select label="Bind an attribute" value="" onChange={(e) => upd({ bindings: { ...(o.bindings ?? {}), [e.target.value]: refs.variables[0]?.name ?? 'name' } })}>
              {bindable.filter((k) => !o.bindings?.[k]).map((k) => <MenuItem key={k} value={k}>{k}</MenuItem>)}
            </TextField>
            <SectionTitle>Tags</SectionTitle>
            <Autocomplete multiple size="small" options={tags.map((t) => t.key)} value={o.tags} freeSolo
              getOptionLabel={(k) => tags.find((t) => t.key === k)?.label ?? k}
              onChange={(_, v) => upd({ tags: v as string[] })}
              renderTags={(v, getProps) => v.map((k, i) => { const t = tags.find((x) => x.key === k); return <Chip size="small" {...getProps({ index: i })} key={k} label={t?.label ?? k} sx={{ bgcolor: t?.color, color: t ? '#fff' : undefined }} />; })}
              renderInput={(p) => <TextField {...p} label="Tags" />} />
            {tags.length === 0 && <Button size="small" startIcon={<AddIcon />} href="/tags" target="_blank">Manage tags</Button>}
          </Stack>
        )}
      </Box>
    </Box>
  );
}
