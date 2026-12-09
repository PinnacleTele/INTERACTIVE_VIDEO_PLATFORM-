import { useEffect, useState } from 'react';
import { Avatar, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, MenuItem, Stack, Switch, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography, Alert } from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import { api, errorMessage } from '../api/client';
import type { Role, User } from '../api/types';
import PageHeader from '../components/PageHeader';
import { useNotify } from '../components/Notify';
import { useCan } from '../components/hooks';
import ConfirmDialog from '../components/ConfirmDialog';
import { useAppSelector } from '../store';

const ROLES: { value: Role; label: string; desc: string }[] = [
  { value: 'OWNER', label: 'Owner', desc: 'Everything, including organization settings and owners' },
  { value: 'ADMIN', label: 'Admin', desc: 'Manage team members and all content' },
  { value: 'EDITOR', label: 'Editor', desc: 'Upload videos, create and edit interactive videos' },
  { value: 'VIEWER', label: 'Viewer', desc: 'Read-only access to content and analytics' },
];

export default function UsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [dlg, setDlg] = useState<{ id?: string; name: string; email: string; password: string; role: Role } | null>(null);
  const [del, setDel] = useState<User | null>(null);
  const me = useAppSelector((s) => s.auth.user);
  const isAdmin = useCan('ADMIN');
  const notify = useNotify();
  const load = () => api.get('/users').then((r) => setUsers(r.data));
  useEffect(() => { load(); }, []);

  const save = async () => {
    try {
      if (dlg!.id) await api.put(`/users/${dlg!.id}`, { name: dlg!.name, role: dlg!.role, ...(dlg!.password ? { password: dlg!.password } : {}) });
      else await api.post('/users', dlg);
      setDlg(null); load(); notify('Saved');
    } catch (e) { notify(errorMessage(e), 'error'); }
  };
  const toggleActive = async (u: User) => { try { await api.put(`/users/${u.id}`, { active: !u.active }); load(); } catch (e) { notify(errorMessage(e), 'error'); } };

  return (
    <>
      <PageHeader title="Team" subtitle="People in your organization and what they may do"
        actions={isAdmin && <Button variant="contained" startIcon={<PersonAddIcon />} onClick={() => setDlg({ name: '', email: '', password: '', role: 'EDITOR' })}>Add member</Button>} />
      {!isAdmin && <Alert severity="info" sx={{ mb: 2 }}>Only admins and owners can manage team members.</Alert>}
      <Card>
        <Table>
          <TableHead><TableRow><TableCell>Member</TableCell><TableCell>Role</TableCell><TableCell>Last login</TableCell><TableCell>Active</TableCell><TableCell width={100} /></TableRow></TableHead>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id} hover>
                <TableCell>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Avatar sx={{ bgcolor: u.color, width: 34, height: 34 }}>{u.name[0]?.toUpperCase()}</Avatar>
                    <Box><Typography variant="body2" fontWeight={600}>{u.name}{u.id === me?.id ? ' (you)' : ''}</Typography><Typography variant="caption" color="text.secondary">{u.email}</Typography></Box>
                  </Stack>
                </TableCell>
                <TableCell><Chip size="small" label={u.role} color={u.role === 'OWNER' ? 'secondary' : u.role === 'ADMIN' ? 'primary' : 'default'} /></TableCell>
                <TableCell>{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : '—'}</TableCell>
                <TableCell><Switch checked={u.active} disabled={!isAdmin || u.id === me?.id} onChange={() => toggleActive(u)} /></TableCell>
                <TableCell>{isAdmin && u.id !== me?.id && <Box sx={{ display: 'flex' }}>
                  <IconButton size="small" onClick={() => setDlg({ id: u.id, name: u.name, email: u.email, password: '', role: u.role })}><EditIcon fontSize="small" /></IconButton>
                  <IconButton size="small" onClick={() => setDel(u)}><DeleteIcon fontSize="small" /></IconButton>
                </Box>}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
      <Dialog open={!!dlg} onClose={() => setDlg(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{dlg?.id ? 'Edit member' : 'Add member'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Name" value={dlg?.name ?? ''} onChange={(e) => setDlg(dlg && { ...dlg, name: e.target.value })} required />
            <TextField label="Email" type="email" value={dlg?.email ?? ''} disabled={!!dlg?.id} onChange={(e) => setDlg(dlg && { ...dlg, email: e.target.value })} required />
            <TextField label={dlg?.id ? 'New password (optional)' : 'Initial password'} type="password" value={dlg?.password ?? ''} onChange={(e) => setDlg(dlg && { ...dlg, password: e.target.value })} required={!dlg?.id} />
            <TextField select label="Role" value={dlg?.role ?? 'EDITOR'} onChange={(e) => setDlg(dlg && { ...dlg, role: e.target.value as Role })}>
              {ROLES.filter((r) => r.value !== 'OWNER' || me?.role === 'OWNER').map((r) => (
                <MenuItem key={r.value} value={r.value}><Box><Typography>{r.label}</Typography><Typography variant="caption" color="text.secondary">{r.desc}</Typography></Box></MenuItem>
              ))}
            </TextField>
          </Stack>
        </DialogContent>
        <DialogActions><Button onClick={() => setDlg(null)}>Cancel</Button><Button variant="contained" onClick={save}>Save</Button></DialogActions>
      </Dialog>
      <ConfirmDialog open={!!del} title="Remove member?" message={`${del?.name} will lose access. Their annotations stay without an author.`} onConfirm={async () => { try { await api.delete(`/users/${del!.id}`); load(); } catch (e) { notify(errorMessage(e), 'error'); } }} onClose={() => setDel(null)} />
    </>
  );
}
