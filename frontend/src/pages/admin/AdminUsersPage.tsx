import { useEffect, useState } from 'react';
import {
  Avatar, Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel,
  IconButton, InputAdornment, MenuItem, Stack, Switch, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import PersonAddIcon from '@mui/icons-material/PersonAdd';
import SearchIcon from '@mui/icons-material/Search';
import EditIcon from '@mui/icons-material/Edit';
import DeleteIcon from '@mui/icons-material/Delete';
import ShieldIcon from '@mui/icons-material/Shield';
import { api, errorMessage } from '../../api/client';
import type { AdminUser, OrgSummary, Role } from '../../api/types';
import PageHeader from '../../components/PageHeader';
import { useNotify } from '../../components/Notify';
import ConfirmDialog from '../../components/ConfirmDialog';
import { useAppSelector } from '../../store';

const ROLES: Role[] = ['OWNER', 'ADMIN', 'EDITOR', 'VIEWER'];

interface Draft { id?: string; name: string; email: string; password: string; role: Role; organizationId: string; isSuperAdmin: boolean }

export default function AdminUsersPage() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [orgs, setOrgs] = useState<OrgSummary[]>([]);
  const [search, setSearch] = useState('');
  const [dlg, setDlg] = useState<Draft | null>(null);
  const [del, setDel] = useState<AdminUser | null>(null);
  const me = useAppSelector((s) => s.auth.user);
  const notify = useNotify();

  const load = () => api.get('/admin/users', { params: search ? { search } : {} }).then((r) => setUsers(r.data)).catch((e) => notify(errorMessage(e), 'error'));
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [search]);
  useEffect(() => { api.get('/admin/organizations').then((r) => setOrgs(r.data)).catch(() => undefined); }, []);

  const save = async () => {
    try {
      if (dlg!.id) {
        await api.put(`/admin/users/${dlg!.id}`, { name: dlg!.name, role: dlg!.role, isSuperAdmin: dlg!.isSuperAdmin, ...(dlg!.password ? { password: dlg!.password } : {}) });
      } else {
        await api.post('/admin/users', { name: dlg!.name, email: dlg!.email, password: dlg!.password, role: dlg!.role, organizationId: dlg!.organizationId, isSuperAdmin: dlg!.isSuperAdmin });
      }
      setDlg(null); load(); notify('Saved');
    } catch (e) { notify(errorMessage(e), 'error'); }
  };
  const toggleActive = async (u: AdminUser) => { try { await api.put(`/admin/users/${u.id}`, { active: !u.active }); load(); } catch (e) { notify(errorMessage(e), 'error'); } };

  const newUser = (): Draft => ({ name: '', email: '', password: '', role: 'EDITOR', organizationId: orgs[0]?.id ?? '', isSuperAdmin: false });

  return (
    <>
      <PageHeader title="Users" subtitle="Every account across every tenant"
        actions={<Button variant="contained" startIcon={<PersonAddIcon />} disabled={!orgs.length} onClick={() => setDlg(newUser())}>Add user</Button>} />

      <TextField size="small" placeholder="Search by name or email" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ mb: 2, width: { xs: '100%', sm: 320 } }}
        InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />

      <Card>
        <Table>
          <TableHead><TableRow><TableCell>User</TableCell><TableCell>Organization</TableCell><TableCell>Role</TableCell><TableCell>Last login</TableCell><TableCell>Active</TableCell><TableCell width={100} align="right">Actions</TableCell></TableRow></TableHead>
          <TableBody>
            {users.map((u) => (
              <TableRow key={u.id} hover>
                <TableCell>
                  <Stack direction="row" spacing={1.5} alignItems="center">
                    <Avatar sx={{ bgcolor: u.color, width: 34, height: 34 }}>{u.name[0]?.toUpperCase()}</Avatar>
                    <Box>
                      <Typography variant="body2" fontWeight={600}>
                        {u.name}{u.id === me?.id ? ' (you)' : ''}
                        {u.isSuperAdmin && <Tooltip title="Platform super-admin"><ShieldIcon color="primary" sx={{ fontSize: 14, ml: 0.5, verticalAlign: 'middle' }} /></Tooltip>}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">{u.email}</Typography>
                    </Box>
                  </Stack>
                </TableCell>
                <TableCell><Typography variant="body2">{u.organization.name}</Typography>{u.organization.suspended && <Chip size="small" color="error" label="suspended" sx={{ height: 18 }} />}</TableCell>
                <TableCell><Chip size="small" label={u.role} color={u.role === 'OWNER' ? 'secondary' : u.role === 'ADMIN' ? 'primary' : 'default'} /></TableCell>
                <TableCell>{u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString() : '—'}</TableCell>
                <TableCell><Switch checked={u.active} disabled={u.id === me?.id} onChange={() => toggleActive(u)} /></TableCell>
                <TableCell align="right">
                  <IconButton size="small" onClick={() => setDlg({ id: u.id, name: u.name, email: u.email, password: '', role: u.role, organizationId: u.organizationId, isSuperAdmin: u.isSuperAdmin })}><EditIcon fontSize="small" /></IconButton>
                  {u.id !== me?.id && <IconButton size="small" color="error" onClick={() => setDel(u)}><DeleteIcon fontSize="small" /></IconButton>}
                </TableCell>
              </TableRow>
            ))}
            {!users.length && <TableRow><TableCell colSpan={6}><Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>No users found.</Typography></TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>

      <Dialog open={!!dlg} onClose={() => setDlg(null)} maxWidth="xs" fullWidth>
        <DialogTitle>{dlg?.id ? 'Edit user' : 'Add user'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Name" value={dlg?.name ?? ''} onChange={(e) => setDlg(dlg && { ...dlg, name: e.target.value })} required />
            <TextField label="Email" type="email" value={dlg?.email ?? ''} disabled={!!dlg?.id} onChange={(e) => setDlg(dlg && { ...dlg, email: e.target.value })} required />
            {!dlg?.id && (
              <TextField select label="Organization" value={dlg?.organizationId ?? ''} onChange={(e) => setDlg(dlg && { ...dlg, organizationId: e.target.value })} required>
                {orgs.map((o) => <MenuItem key={o.id} value={o.id}>{o.name}</MenuItem>)}
              </TextField>
            )}
            <TextField label={dlg?.id ? 'New password (optional)' : 'Initial password'} type="password" value={dlg?.password ?? ''} onChange={(e) => setDlg(dlg && { ...dlg, password: e.target.value })} required={!dlg?.id} helperText={dlg?.id ? undefined : 'Minimum 6 characters'} />
            <TextField select label="Role" value={dlg?.role ?? 'EDITOR'} onChange={(e) => setDlg(dlg && { ...dlg, role: e.target.value as Role })}>
              {ROLES.map((role) => <MenuItem key={role} value={role}>{role}</MenuItem>)}
            </TextField>
            <FormControlLabel
              control={<Switch checked={dlg?.isSuperAdmin ?? false} disabled={dlg?.id === me?.id} onChange={(e) => setDlg(dlg && { ...dlg, isSuperAdmin: e.target.checked })} />}
              label="Platform super-admin" />
          </Stack>
        </DialogContent>
        <DialogActions><Button onClick={() => setDlg(null)}>Cancel</Button><Button variant="contained" onClick={save} disabled={!dlg?.name || (!dlg?.id && (!dlg?.email || !dlg?.organizationId || (dlg?.password?.length ?? 0) < 6))}>Save</Button></DialogActions>
      </Dialog>

      <ConfirmDialog open={!!del} title="Delete user?" message={`${del?.name} (${del?.email}) will be permanently removed from "${del?.organization.name}".`}
        onConfirm={async () => { try { await api.delete(`/admin/users/${del!.id}`); load(); notify('User deleted'); } catch (e) { notify(errorMessage(e), 'error'); } }}
        onClose={() => setDel(null)} />
    </>
  );
}
