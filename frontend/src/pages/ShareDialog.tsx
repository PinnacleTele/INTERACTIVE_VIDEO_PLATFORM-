import { Button, Dialog, DialogActions, DialogContent, DialogTitle, InputAdornment, IconButton, Stack, TextField, Typography, Alert } from '@mui/material';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import type { Project } from '../api/types';
import { useNotify } from '../components/Notify';

export default function ShareDialog({ project, onClose, onRegenerate }: { project: Project | null; onClose: () => void; onRegenerate?: () => void }) {
  const notify = useNotify();
  if (!project) return null;
  const url = `${location.origin}/watch/${project.publicSlug}`;
  const embed = `<iframe src="${location.origin}/embed/${project.publicSlug}" width="960" height="540" style="border:0;max-width:100%;aspect-ratio:16/9" allow="autoplay; fullscreen" allowfullscreen></iframe>`;
  const copy = (t: string) => { navigator.clipboard.writeText(t); notify('Copied'); };
  const field = (label: string, value: string, multiline = false) => (
    <TextField label={label} value={value} fullWidth multiline={multiline} minRows={multiline ? 3 : undefined} InputProps={{ readOnly: true, endAdornment: <InputAdornment position="end"><IconButton onClick={() => copy(value)}><ContentCopyIcon /></IconButton></InputAdornment> }} />
  );
  return (
    <Dialog open onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle>Share "{project.title}"</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {project.status !== 'PUBLISHED' && <Alert severity="warning">This interactive video is a draft. Publish it so the link works for viewers.</Alert>}
          {field('Public link', url)}
          {field('Embed code', embed, true)}
          <Typography variant="caption" color="text.secondary">Add <code>?t=30</code> to start at 30 s, or <code>?var.name=value</code> to set a viewer variable.</Typography>
        </Stack>
      </DialogContent>
      <DialogActions>
        {onRegenerate && <Button color="warning" onClick={onRegenerate}>New link (old one stops working)</Button>}
        <Button href={url} target="_blank" rel="noopener">Open</Button>
        <Button variant="contained" onClick={onClose}>Done</Button>
      </DialogActions>
    </Dialog>
  );
}
