import { useEffect, useRef, useState } from 'react';
import {
  Box, Button, Checkbox, FormControlLabel, IconButton, InputAdornment, MenuItem, Paper, Slider, Stack, Switch, TextField, Tooltip, Typography, Divider, Radio,
} from '@mui/material';
import FormatBoldIcon from '@mui/icons-material/FormatBold';
import FormatItalicIcon from '@mui/icons-material/FormatItalic';
import FormatUnderlinedIcon from '@mui/icons-material/FormatUnderlined';
import FormatListBulletedIcon from '@mui/icons-material/FormatListBulleted';
import FormatListNumberedIcon from '@mui/icons-material/FormatListNumbered';
import InsertLinkIcon from '@mui/icons-material/InsertLink';
import FormatClearIcon from '@mui/icons-material/FormatClear';
import FormatColorTextIcon from '@mui/icons-material/FormatColorText';
import TitleIcon from '@mui/icons-material/Title';
import DeleteIcon from '@mui/icons-material/Delete';
import AddIcon from '@mui/icons-material/Add';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import DataObjectIcon from '@mui/icons-material/DataObject';
import type { Action, ActionType, Condition, ConditionClause, Overlay, VariableDef } from '../api/types';
import type { Field } from '../interactive/overlayTypes';
import { formatTime, parseTime, uid } from '../interactive/utils';
import { ResourcePickerDialog } from '../pages/ResourcesPage';

export interface EditorRefs {
  projects: { id: string; title: string }[];
  overlays: Overlay[];
  variables: VariableDef[];
  currentTime: number;
  duration: number;
}

/* ---------- small inputs ---------- */

export function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const hex = /^#[0-9a-f]{6}$/i.test(value ?? '') ? value : '#000000';
  return (
    <TextField size="small" label={label} value={value ?? ''} onChange={(e) => onChange(e.target.value)} fullWidth placeholder="none"
      InputProps={{
        startAdornment: (
          <InputAdornment position="start">
            <Box component="label" sx={{ width: 22, height: 22, borderRadius: 0.5, border: '1px solid', borderColor: 'divider', background: value || 'repeating-conic-gradient(#ccc 0 25%, #fff 0 50%) 0 0/8px 8px', cursor: 'pointer', position: 'relative' }}>
              <input type="color" value={hex} onChange={(e) => onChange(e.target.value)} style={{ opacity: 0, position: 'absolute', inset: 0, width: '100%', height: '100%', cursor: 'pointer' }} />
            </Box>
          </InputAdornment>
        ),
      }} />
  );
}

export function TimeInput({ label, value, onChange, refs, min, max }: { label: string; value: number; onChange: (v: number) => void; refs?: EditorRefs; min?: number; max?: number }) {
  const [text, setText] = useState(formatTime(value, true));
  useEffect(() => setText(formatTime(value, true)), [value]);
  const commit = () => {
    const v = parseTime(text);
    if (v === null) return setText(formatTime(value, true));
    onChange(Math.max(min ?? 0, Math.min(max ?? Infinity, v)));
  };
  return (
    <TextField size="small" label={label} value={text} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} fullWidth
      InputProps={refs ? { endAdornment: <InputAdornment position="end"><Tooltip title="Set to playhead"><Button size="small" sx={{ minWidth: 0, px: 0.5, fontSize: 11 }} onClick={() => onChange(Math.round(refs.currentTime * 100) / 100)}>▼now</Button></Tooltip></InputAdornment> } : undefined} />
  );
}

export function NumberInput({ label, value, onChange, step = 1 }: { label: string; value: number; onChange: (v: number) => void; step?: number }) {
  return <TextField size="small" type="number" label={label} value={Number.isFinite(value) ? value : ''} inputProps={{ step }} onChange={(e) => onChange(e.target.value === '' ? 0 : Number(e.target.value))} fullWidth />;
}

/* ---------- rich text ---------- */

export function RichTextEditor({ value, onChange, variables }: { value: string; onChange: (html: string) => void; variables?: VariableDef[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const last = useRef(value);
  useEffect(() => {
    if (ref.current && value !== last.current) { ref.current.innerHTML = value ?? ''; last.current = value; }
  }, [value]);
  useEffect(() => { if (ref.current) ref.current.innerHTML = value ?? ''; /* eslint-disable-next-line */ }, []);
  const exec = (cmd: string, arg?: string) => { ref.current?.focus(); document.execCommand(cmd, false, arg); emit(); };
  const emit = () => { const html = ref.current?.innerHTML ?? ''; last.current = html; onChange(html); };
  const btn = (title: string, icon: JSX.Element, fn: () => void) => <Tooltip title={title}><IconButton size="small" onMouseDown={(e) => { e.preventDefault(); fn(); }}>{icon}</IconButton></Tooltip>;
  return (
    <Paper variant="outlined" sx={{ overflow: 'hidden' }}>
      <Box sx={{ display: 'flex', flexWrap: 'wrap', borderBottom: '1px solid', borderColor: 'divider', bgcolor: 'action.hover', px: 0.5 }}>
        {btn('Bold', <FormatBoldIcon fontSize="small" />, () => exec('bold'))}
        {btn('Italic', <FormatItalicIcon fontSize="small" />, () => exec('italic'))}
        {btn('Underline', <FormatUnderlinedIcon fontSize="small" />, () => exec('underline'))}
        {btn('Heading', <TitleIcon fontSize="small" />, () => exec('formatBlock', '<h3>'))}
        {btn('Bulleted list', <FormatListBulletedIcon fontSize="small" />, () => exec('insertUnorderedList'))}
        {btn('Numbered list', <FormatListNumberedIcon fontSize="small" />, () => exec('insertOrderedList'))}
        {btn('Link', <InsertLinkIcon fontSize="small" />, () => { const u = prompt('Link URL (https://…)'); if (u && /^(https?:|mailto:|#)/.test(u)) exec('createLink', u); })}
        <Tooltip title="Text color">
          <IconButton size="small" component="label" onMouseDown={(e) => e.preventDefault()}>
            <FormatColorTextIcon fontSize="small" />
            <input type="color" style={{ opacity: 0, position: 'absolute', width: 1, height: 1 }} onChange={(e) => exec('foreColor', e.target.value)} />
          </IconButton>
        </Tooltip>
        {variables && variables.length > 0 && btn('Insert variable', <DataObjectIcon fontSize="small" />, () => {
          const name = prompt(`Variable name (${variables.map((v) => v.name).join(', ')})`);
          if (name) exec('insertHTML', `<span data-var="${name.replace(/[^a-zA-Z0-9_.-]/g, '')}">${name}</span>&nbsp;`);
        })}
        {btn('Clear formatting', <FormatClearIcon fontSize="small" />, () => exec('removeFormat'))}
      </Box>
      <Box ref={ref} contentEditable suppressContentEditableWarning onInput={emit} onBlur={emit}
        sx={{ minHeight: 90, maxHeight: 240, overflow: 'auto', p: 1.2, outline: 'none', fontSize: 14, '& p': { m: 0 }, '& [data-var]': { bgcolor: 'rgba(63,81,224,.15)', borderRadius: 0.5, px: 0.3 } }} />
    </Paper>
  );
}

/* ---------- actions ---------- */

const ACTION_LABELS: Record<ActionType, string> = {
  '': 'Do nothing', play: 'Continue playing', pause: 'Pause', openUrl: 'Open a link', jumpToTime: 'Jump to time', jumpToHypervideo: 'Branch to interactive video',
  setVariable: 'Set variables', showOverlay: 'Show overlay', hideOverlay: 'Hide overlay', nextChapter: 'Next chapter',
};

export function SetVarsEditor({ value, onChange, variables }: { value?: Record<string, unknown>; onChange: (v: Record<string, unknown> | undefined) => void; variables: VariableDef[] }) {
  const rows = Object.entries(value ?? {});
  const update = (list: [string, unknown][]) => onChange(list.length ? Object.fromEntries(list.filter(([k]) => k)) : undefined);
  return (
    <Stack spacing={1}>
      {rows.map(([k, v], i) => (
        <Stack direction="row" spacing={1} key={i}>
          <TextField size="small" label="Variable" value={k} select={variables.length > 0} onChange={(e) => update(rows.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))} sx={{ flex: 1 }}>
            {variables.map((d) => <MenuItem key={d.name} value={d.name}>{d.name}</MenuItem>)}
            {k && !variables.some((d) => d.name === k) && <MenuItem value={k}>{k}</MenuItem>}
          </TextField>
          <TextField size="small" label="Value (empty = remove)" value={v === null ? '' : String(v)} onChange={(e) => update(rows.map((r, j) => (j === i ? [r[0], e.target.value === '' ? null : e.target.value] : r)))} sx={{ flex: 1 }} />
          <IconButton size="small" onClick={() => update(rows.filter((_, j) => j !== i))}><DeleteIcon fontSize="small" /></IconButton>
        </Stack>
      ))}
      <Button size="small" startIcon={<AddIcon />} onClick={() => update([...rows, [variables[0]?.name ?? 'name', '']])} sx={{ alignSelf: 'flex-start' }}>Set a variable</Button>
    </Stack>
  );
}

export function ActionEditor({ value, onChange, refs, allowed }: { value: Action; onChange: (a: Action) => void; refs: EditorRefs; allowed?: ActionType[] }) {
  const types = allowed ?? (['', 'play', 'pause', 'openUrl', 'jumpToTime', 'jumpToHypervideo', 'setVariable', 'showOverlay', 'hideOverlay', 'nextChapter'] as ActionType[]);
  return (
    <Stack spacing={1}>
      <TextField size="small" select label="Action" value={value.type ?? ''} onChange={(e) => onChange({ ...value, type: e.target.value as ActionType })} fullWidth>
        {types.map((t) => <MenuItem key={t} value={t}>{ACTION_LABELS[t]}</MenuItem>)}
      </TextField>
      {value.type === 'openUrl' && (
        <>
          <TextField size="small" label="URL" placeholder="https://… or #hash" value={value.target ?? ''} onChange={(e) => onChange({ ...value, target: e.target.value })} fullWidth />
          <FormControlLabel control={<Switch size="small" checked={value.newTab !== false} onChange={(e) => onChange({ ...value, newTab: e.target.checked })} />} label="Open in new tab" />
        </>
      )}
      {value.type === 'jumpToTime' && <TimeInput label="Jump to" value={Number(value.target) || 0} onChange={(v) => onChange({ ...value, target: v })} refs={refs} max={refs.duration} />}
      {value.type === 'jumpToHypervideo' && (
        <>
          <TextField size="small" select label="Interactive video" value={value.target ?? ''} onChange={(e) => onChange({ ...value, target: e.target.value })} fullWidth
            helperText="Branch targets must be published for viewers.">
            {refs.projects.map((p) => <MenuItem key={p.id} value={p.id}>{p.title}</MenuItem>)}
          </TextField>
          <NumberInput label="Start at (seconds)" value={Number(value.targetTime) || 0} onChange={(v) => onChange({ ...value, targetTime: v })} />
        </>
      )}
      {(value.type === 'showOverlay' || value.type === 'hideOverlay') && (
        <TextField size="small" select label="Overlay" value={value.target ?? ''} onChange={(e) => onChange({ ...value, target: e.target.value })} fullWidth>
          {refs.overlays.map((o) => <MenuItem key={o.id} value={o.id}>{o.name || o.type} ({formatTime(o.start)})</MenuItem>)}
        </TextField>
      )}
      {(value.type === 'setVariable' || (value.set && Object.keys(value.set).length > 0)) && (
        <SetVarsEditor value={value.set} onChange={(set) => onChange({ ...value, set })} variables={refs.variables} />
      )}
      {value.type !== 'setVariable' && !(value.set && Object.keys(value.set).length) && refs.variables.length > 0 && (
        <Button size="small" onClick={() => onChange({ ...value, set: { [refs.variables[0].name]: '' } })} sx={{ alignSelf: 'flex-start' }}>+ also set a variable</Button>
      )}
    </Stack>
  );
}

export function ActionListEditor({ label, value, onChange, refs }: { label: string; value: Action[] | undefined; onChange: (a: Action[]) => void; refs: EditorRefs }) {
  const list = value ?? [];
  return (
    <Box>
      <Typography variant="subtitle2" sx={{ mb: 1 }}>{label}</Typography>
      <Stack spacing={1.5}>
        {list.map((a, i) => (
          <Paper key={i} variant="outlined" sx={{ p: 1.2, position: 'relative' }}>
            <IconButton size="small" onClick={() => onChange(list.filter((_, j) => j !== i))} sx={{ position: 'absolute', right: 2, top: 2, zIndex: 1 }}><DeleteIcon fontSize="small" /></IconButton>
            <Box sx={{ pr: 4 }}><ActionEditor value={a} onChange={(n) => onChange(list.map((x, j) => (j === i ? n : x)))} refs={refs} /></Box>
          </Paper>
        ))}
        <Button size="small" variant="outlined" startIcon={<AddIcon />} onClick={() => onChange([...list, { type: 'openUrl', target: 'https://', newTab: true }])} sx={{ alignSelf: 'flex-start' }}>Add action</Button>
      </Stack>
    </Box>
  );
}

/* ---------- conditions ---------- */

type Op = 'is' | 'in' | 'notIn' | 'empty' | 'set';
const clauseToRow = (name: string, c: ConditionClause): { name: string; op: Op; values: string } => {
  if (c === null) return { name, op: 'empty', values: '' };
  if (Array.isArray(c)) return { name, op: 'in', values: c.map(String).join(', ') };
  if (typeof c === 'object') return (c as { not: unknown }).not === null ? { name, op: 'set', values: '' } : { name, op: 'notIn', values: ((c as { not: unknown[] }).not ?? []).map(String).join(', ') };
  return { name, op: 'is', values: String(c) };
};
const rowToClause = (r: { op: Op; values: string }): ConditionClause => {
  const list = r.values.split(',').map((s) => s.trim()).filter(Boolean);
  switch (r.op) {
    case 'empty': return null;
    case 'set': return { not: null };
    case 'in': return list;
    case 'notIn': return { not: list };
    default: return r.values.trim();
  }
};

export function ConditionEditor({ value, onChange, variables }: { value: Condition | null | undefined; onChange: (c: Condition | null) => void; variables: VariableDef[] }) {
  const rows = Object.entries(value ?? {}).map(([k, v]) => clauseToRow(k, v));
  const update = (list: typeof rows) => onChange(list.length ? Object.fromEntries(list.filter((r) => r.name).map((r) => [r.name, rowToClause(r)])) : null);
  return (
    <Stack spacing={1}>
      <Typography variant="caption" color="text.secondary">Shown only to viewers for whom every rule holds. Empty = everyone.</Typography>
      {rows.map((r, i) => (
        <Paper key={i} variant="outlined" sx={{ p: 1 }}>
          <Stack spacing={1}>
            <Stack direction="row" spacing={1}>
              <TextField size="small" label="Variable" value={r.name} select={variables.length > 0} onChange={(e) => update(rows.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} sx={{ flex: 1 }}>
                {variables.map((d) => <MenuItem key={d.name} value={d.name}>{d.name}</MenuItem>)}
                {['now.daypart', 'now.hour', 'language'].map((n) => <MenuItem key={n} value={n}>{n} (built-in)</MenuItem>)}
              </TextField>
              <IconButton size="small" onClick={() => update(rows.filter((_, j) => j !== i))}><DeleteIcon fontSize="small" /></IconButton>
            </Stack>
            <Stack direction="row" spacing={1}>
              <TextField size="small" select label="Rule" value={r.op} onChange={(e) => update(rows.map((x, j) => (j === i ? { ...x, op: e.target.value as Op } : x)))} sx={{ width: 150 }}>
                <MenuItem value="is">is</MenuItem><MenuItem value="in">is one of</MenuItem><MenuItem value="notIn">is none of</MenuItem>
                <MenuItem value="empty">has no value</MenuItem><MenuItem value="set">has a value</MenuItem>
              </TextField>
              {['is', 'in', 'notIn'].includes(r.op) && (
                <TextField size="small" label={r.op === 'is' ? 'Value' : 'Values (comma separated)'} value={r.values} onChange={(e) => update(rows.map((x, j) => (j === i ? { ...x, values: e.target.value } : x)))} sx={{ flex: 1 }} />
              )}
            </Stack>
          </Stack>
        </Paper>
      ))}
      <Button size="small" startIcon={<AddIcon />} onClick={() => update([...rows, { name: variables[0]?.name ?? '', op: 'is', values: '' }])} sx={{ alignSelf: 'flex-start' }}>Add rule</Button>
    </Stack>
  );
}

/* ---------- complex attribute fields ---------- */

function AnswersEditor({ value, onChange, refs, single }: { value: any[]; onChange: (v: any[]) => void; refs: EditorRefs; single: boolean }) {
  const list = value ?? [];
  const set = (i: number, patch: Record<string, unknown>) => onChange(list.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  return (
    <Stack spacing={1.5}>
      {list.map((a, i) => (
        <Paper key={a.id ?? i} variant="outlined" sx={{ p: 1.2 }}>
          <Stack spacing={1}>
            <Stack direction="row" spacing={0.5} alignItems="center">
              <TextField size="small" label={`Answer ${i + 1}`} value={a.text} onChange={(e) => set(i, { text: e.target.value })} sx={{ flex: 1 }} />
              <Tooltip title="Correct answer"><Checkbox size="small" checked={!!a.correct} onChange={(e) => set(i, { correct: e.target.checked })} /></Tooltip>
              <IconButton size="small" disabled={i === 0} onClick={() => { const n = [...list]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; onChange(n); }}><ArrowUpwardIcon fontSize="small" /></IconButton>
              <IconButton size="small" disabled={i === list.length - 1} onClick={() => { const n = [...list]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; onChange(n); }}><ArrowDownwardIcon fontSize="small" /></IconButton>
              <IconButton size="small" onClick={() => onChange(list.filter((_, j) => j !== i))}><DeleteIcon fontSize="small" /></IconButton>
            </Stack>
            <TextField size="small" label="Feedback after answering" value={a.feedback ?? ''} onChange={(e) => set(i, { feedback: e.target.value })} />
            <TextField size="small" label="Voice keywords (comma separated)" placeholder="e.g. yes, happy, satisfied" value={a.keywords ?? ''} onChange={(e) => set(i, { keywords: e.target.value })}
              helperText="Spoken phrases that pick this answer, besides its text" />
            {single && (
              <>
                <ActionEditor refs={refs} allowed={['', 'pause', 'openUrl', 'jumpToTime', 'jumpToHypervideo', 'setVariable']}
                  value={{ type: (a.action || '') as ActionType, target: a.actionTarget, targetTime: a.actionTargetTime, set: a.set }}
                  onChange={(x) => set(i, { action: x.type, actionTarget: x.target, actionTargetTime: x.targetTime, set: x.set })} />
                <FormControlLabel control={<Radio size="small" checked={!!a.default} onChange={() => onChange(list.map((x, j) => ({ ...x, default: j === i })))} />} label="Default answer (when skipped)" />
              </>
            )}
          </Stack>
        </Paper>
      ))}
      <Button size="small" startIcon={<AddIcon />} onClick={() => onChange([...list, { id: uid(), text: `Option ${String.fromCharCode(65 + list.length)}`, correct: false, action: '', actionTarget: '', feedback: '' }])} sx={{ alignSelf: 'flex-start' }}>Add answer</Button>
    </Stack>
  );
}

function FormFieldsEditor({ value, onChange }: { value: any[]; onChange: (v: any[]) => void }) {
  const list = value ?? [];
  return (
    <Stack spacing={1}>
      {list.map((f, i) => (
        <Stack direction="row" spacing={0.5} key={f.id ?? i} alignItems="center">
          <TextField size="small" label="Label" value={f.label} onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} sx={{ flex: 1 }} />
          <TextField size="small" select label="Type" value={f.type} onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, type: e.target.value } : x)))} sx={{ width: 100 }}>
            {['text', 'email', 'tel', 'number', 'textarea'].map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>)}
          </TextField>
          <Tooltip title="Required"><Checkbox size="small" checked={!!f.required} onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, required: e.target.checked } : x)))} /></Tooltip>
          <IconButton size="small" onClick={() => onChange(list.filter((_, j) => j !== i))}><DeleteIcon fontSize="small" /></IconButton>
        </Stack>
      ))}
      <Button size="small" startIcon={<AddIcon />} onClick={() => onChange([...list, { id: uid(), label: 'Field', type: 'text', required: false }])} sx={{ alignSelf: 'flex-start' }}>Add field</Button>
    </Stack>
  );
}

function PointsEditor({ value, onChange, drawing, onToggleDraw }: { value: any[]; onChange: (v: any[]) => void; drawing: boolean; onToggleDraw: () => void }) {
  const list = value ?? [];
  return (
    <Stack spacing={1}>
      <Stack direction="row" spacing={1}>
        <Button size="small" variant={drawing ? 'contained' : 'outlined'} color={drawing ? 'secondary' : 'primary'} onClick={onToggleDraw}>{drawing ? 'Done drawing' : 'Draw outline'}</Button>
        <Button size="small" onClick={() => onChange([])} disabled={!list.length}>Clear</Button>
      </Stack>
      <Typography variant="caption" color="text.secondary">{list.length} points. While drawing, click inside the hotspot's box on the video to add points.</Typography>
      <Box sx={{ maxHeight: 160, overflow: 'auto' }}>
        {list.map((p, i) => (
          <Stack key={i} direction="row" spacing={1} alignItems="center">
            <Typography variant="caption" sx={{ width: 110 }}>{i + 1}: {Math.round(p.x)}%, {Math.round(p.y)}%</Typography>
            <FormControlLabel control={<Checkbox size="small" checked={!!p.smooth} onChange={(e) => onChange(list.map((x, j) => (j === i ? { ...x, smooth: e.target.checked } : x)))} />} label={<Typography variant="caption">smooth</Typography>} />
            <IconButton size="small" onClick={() => onChange(list.filter((_, j) => j !== i))}><DeleteIcon fontSize="small" /></IconButton>
          </Stack>
        ))}
      </Box>
    </Stack>
  );
}

export function FieldEditor({ field, attrs, onChange, refs, drawing, onToggleDraw }: {
  field: Field; attrs: Record<string, any>; onChange: (patch: Record<string, unknown>) => void; refs: EditorRefs;
  drawing?: boolean; onToggleDraw?: () => void;
}) {
  const [picker, setPicker] = useState(false);
  if (field.when && !field.when(attrs)) return null;
  const v = attrs[field.key];
  const set = (val: unknown) => onChange({ [field.key]: val });
  const opts = (field.options ?? []).map((o) => (typeof o === 'string' ? { value: o, label: o } : o));
  switch (field.kind) {
    case 'text': case 'url':
      return <TextField size="small" label={field.label} value={Array.isArray(v) ? v.join(', ') : v ?? ''} onChange={(e) => set(e.target.value)} helperText={field.help} fullWidth />;
    case 'textarea':
      return <TextField size="small" label={field.label} value={v ?? ''} onChange={(e) => set(e.target.value)} helperText={field.help} multiline minRows={3} maxRows={12} fullWidth inputProps={{ style: { fontFamily: field.key === 'html' ? 'monospace' : undefined, fontSize: 13 } }} />;
    case 'richtext':
      return <Box><Typography variant="caption" color="text.secondary">{field.label}</Typography><RichTextEditor value={v ?? ''} onChange={set} variables={refs.variables} /></Box>;
    case 'number':
      return <NumberInput label={field.label} value={Number(v)} onChange={set} step={field.step ?? 1} />;
    case 'slider':
      return (
        <Box sx={{ px: 0.5 }}>
          <Typography variant="caption" color="text.secondary">{field.label}: {v}</Typography>
          <Slider size="small" min={field.min} max={field.max} step={field.step} value={Number(v) || 0} onChange={(_, n) => set(n)} />
        </Box>
      );
    case 'color':
      return <ColorInput label={field.label} value={v ?? ''} onChange={set} />;
    case 'select':
      return (
        <TextField size="small" select label={field.label} value={v === undefined || v === null ? '' : String(v)} helperText={field.help}
          onChange={(e) => set(typeof v === 'number' && !isNaN(Number(e.target.value)) ? Number(e.target.value) : e.target.value)} fullWidth>
          {opts.map((o) => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}
        </TextField>
      );
    case 'switch':
      return <FormControlLabel control={<Switch size="small" checked={!!v} onChange={(e) => set(e.target.checked)} />} label={field.label} />;
    case 'resource':
      return (
        <Box>
          <Stack direction="row" spacing={1}>
            <TextField size="small" label={field.label} value={v ?? ''} onChange={(e) => set(e.target.value)} fullWidth placeholder="URL" />
            <Button variant="outlined" size="small" onClick={() => setPicker(true)}>Choose</Button>
          </Stack>
          {field.resourceType === 'image' && v && <img src={v} alt="" style={{ maxWidth: '100%', maxHeight: 90, marginTop: 6, borderRadius: 4 }} />}
          <ResourcePickerDialog open={picker} type={field.resourceType} onClose={() => setPicker(false)} onPick={(r) => { set(r.url); setPicker(false); }} />
        </Box>
      );
    case 'answers':
      return <Box><Typography variant="subtitle2" sx={{ mb: 1 }}>{field.label}</Typography><AnswersEditor value={v} onChange={set} refs={refs} single={attrs.questionType === 'multipleChoice'} /></Box>;
    case 'formFields':
      return <Box><Typography variant="subtitle2" sx={{ mb: 1 }}>{field.label}</Typography><FormFieldsEditor value={v} onChange={set} /></Box>;
    case 'points':
      return <Box><Typography variant="subtitle2" sx={{ mb: 1 }}>{field.label}</Typography><PointsEditor value={v} onChange={set} drawing={!!drawing} onToggleDraw={onToggleDraw ?? (() => undefined)} /></Box>;
    default:
      return null;
  }
}

export const SectionTitle = ({ children }: { children: React.ReactNode }) => (
  <><Divider sx={{ my: 1 }} /><Typography variant="overline" color="text.secondary">{children}</Typography></>
);
