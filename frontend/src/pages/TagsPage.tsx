import { useEffect, useState } from 'react';
import { Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField } from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import { api, errorMessage } from '../api/client';
import type { Tag } from '../api/types';
import PageHeader from '../components/PageHeader';
import { useNotify } from '../components/Notify';
import { useCan } from '../components/hooks';
import ConfirmDialog from '../components/ConfirmDialog';

export default function TagsPage() {
  const [tags, setTags] = useState<Tag[]>([]);
  const [edit, setEdit] = useState<Partial<Tag> | null>(null);
  const [del, setDel] = useState<Tag | null>(null);
  const notify = useNotify();
  const canEdit = useCan('EDITOR');
  const load = () => api.get('/tags').then((r) => setTags(r.data));
  useEffect(() => { load(); }, []);
  const save = async () => {
    try {
      if (edit?.id) await api.put(`/tags/${edit.id}`, { label: edit.label, description: edit.description, color: edit.color, group: edit.group || null });
      else await api.post('/tags', { label: edit?.label, description: edit?.description, color: edit?.color, group: edit?.group || null });
      setEdit(null); load(); notify('Tag saved');
    } catch (e) { notify(errorMessage(e), 'error'); }
  };
  return (
    <>
      <PageHeader title="Tags" subtitle="Label overlays and annotations; filter the editor timeline and the player's notes by tag."
        actions={canEdit && <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEdit({ label: '', color: '#607d8b', description: '', group: '' })}>New tag</Button>} />
      <Card>
        <Table>
          <TableHead><TableRow><TableCell>Tag</TableCell><TableCell>Key</TableCell><TableCell>Group</TableCell><TableCell>Description</TableCell><TableCell width={100} /></TableRow></TableHead>
          <TableBody>
            {tags.map((t) => (
              <TableRow key={t.id} hover>
                <TableCell><Chip label={t.label} sx={{ bgcolor: t.color, color: '#fff' }} /></TableCell>
                <TableCell><code>{t.key}</code></TableCell>
                <TableCell>{t.group}</TableCell>
                <TableCell>{t.description}</TableCell>
                <TableCell>{canEdit && <Box sx={{ display: 'flex' }}><IconButton size="small" onClick={() => setEdit(t)}><EditIcon fontSize="small" /></IconButton><IconButton size="small" onClick={() => setDel(t)}><DeleteIcon fontSize="small" /></IconButton></Box>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <Dialog open={!!edit} onClose={() => setEdit(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{edit?.id ? 'Edit tag' : 'New tag'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Label" value={edit?.label ?? ''} onChange={(e) => setEdit({ ...edit, label: e.target.value })} required autoFocus />
            <TextField label="Group (optional)" value={edit?.group ?? ''} onChange={(e) => setEdit({ ...edit, group: e.target.value })} helperText="Tags of one group are values of one scale (e.g. shot size)." />
            <TextField label="Description" value={edit?.description ?? ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} multiline />
            <TextField label="Color" type="color" value={edit?.color ?? '#607d8b'} onChange={(e) => setEdit({ ...edit, color: e.target.value })} />
          </Stack>
        </DialogContent>
        <DialogActions><Button onClick={() => setEdit(null)}>Cancel</Button><Button variant="contained" onClick={save} disabled={!edit?.label}>Save</Button></DialogActions>
      </Dialog>
      <ConfirmDialog open={!!del} title="Delete tag?" message={`"${del?.label}" will be removed from the list. Items keep the tag key.`} onConfirm={async () => { await api.delete(`/tags/${del!.id}`); load(); }} onClose={() => setDel(null)} />
    </>
  );
}
