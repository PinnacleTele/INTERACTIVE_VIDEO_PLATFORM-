import { useEffect, useState } from 'react';
import {
  Box, Button, Card, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, FormControlLabel,
  IconButton, InputAdornment, Stack, Switch, Table, TableBody, TableCell, TableHead, TableRow, TextField, Tooltip, Typography,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import SearchIcon from '@mui/icons-material/Search';
import DeleteIcon from '@mui/icons-material/Delete';
import GroupIcon from '@mui/icons-material/Group';
import { api, errorMessage } from '../../api/client';
import type { OrgDetail, OrgSummary } from '../../api/types';
import PageHeader from '../../components/PageHeader';
import { useNotify } from '../../components/Notify';
import ConfirmDialog from '../../components/ConfirmDialog';
import { useAppSelector } from '../../store';
import StorageBar from '../../components/StorageBar';
import StorageIcon from '@mui/icons-material/Storage';

interface CreateState { name: string; withOwner: boolean; ownerName: string; ownerEmail: string; ownerPassword: string }
const emptyCreate: CreateState = { name: '', withOwner: true, ownerName: '', ownerEmail: '', ownerPassword: '' };

export default function AdminOrganizationsPage() {
  const [orgs, setOrgs] = useState<OrgSummary[]>([]);
  const [search, setSearch] = useState('');
  const [create, setCreate] = useState<CreateState | null>(null);
  const [del, setDel] = useState<OrgSummary | null>(null);
  const [detail, setDetail] = useState<OrgDetail | null>(null);
  const [quota, setQuota] = useState<{ org: OrgSummary; gb: string; unlimited: boolean } | null>(null);
  const me = useAppSelector((s) => s.auth.user);
  const notify = useNotify();

  const load = () => api.get('/admin/organizations', { params: search ? { search } : {} }).then((r) => setOrgs(r.data)).catch((e) => notify(errorMessage(e), 'error'));
  useEffect(() => { const t = setTimeout(load, 200); return () => clearTimeout(t); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [search]);

  const saveCreate = async () => {
    try {
      const body = create!.withOwner
        ? { name: create!.name, owner: { name: create!.ownerName, email: create!.ownerEmail, password: create!.ownerPassword } }
        : { name: create!.name };
      await api.post('/admin/organizations', body);
      setCreate(null); load(); notify('Organization created');
    } catch (e) { notify(errorMessage(e), 'error'); }
  };
  const toggleSuspend = async (o: OrgSummary) => {
    try { await api.put(`/admin/organizations/${o.id}`, { suspended: !o.suspended }); load(); notify(o.suspended ? 'Reactivated' : 'Suspended'); }
    catch (e) { notify(errorMessage(e), 'error'); }
  };
  const saveQuota = async () => {
    if (!quota) return;
    try {
      await api.put(`/admin/organizations/${quota.org.id}`, { storageQuotaMb: quota.unlimited ? null : Math.round(Number(quota.gb) * 1024) });
      setQuota(null); load(); notify('Storage limit saved');
    } catch (e) { notify(errorMessage(e), 'error'); }
  };
  const openDetail = (o: OrgSummary) => api.get(`/admin/organizations/${o.id}`).then((r) => setDetail(r.data)).catch((e) => notify(errorMessage(e), 'error'));

  return (
    <>
      <PageHeader title="Organizations" subtitle="Every tenant on the platform"
        actions={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreate({ ...emptyCreate })}>New organization</Button>} />

      <TextField size="small" placeholder="Search by name or slug" value={search} onChange={(e) => setSearch(e.target.value)} sx={{ mb: 2, width: { xs: '100%', sm: 320 } }}
        InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment> }} />

      <Card>
        <Table>
          <TableHead><TableRow><TableCell>Organization</TableCell><TableCell>Users</TableCell><TableCell>Videos</TableCell><TableCell>Interactive</TableCell><TableCell>Resources</TableCell><TableCell>Storage</TableCell><TableCell>Status</TableCell><TableCell>Created</TableCell><TableCell width={140} align="right">Actions</TableCell></TableRow></TableHead>
          <TableBody>
            {orgs.map((o) => (
              <TableRow key={o.id} hover>
                <TableCell>
                  <Typography variant="body2" fontWeight={600} sx={{ cursor: 'pointer' }} onClick={() => openDetail(o)}>{o.name}{o.id === me?.organizationId ? ' (yours)' : ''}</Typography>
                  <Typography variant="caption" color="text.secondary">{o.slug}</Typography>
                </TableCell>
                <TableCell>{o.counts.users}</TableCell>
                <TableCell>{o.counts.videos}</TableCell>
                <TableCell>{o.counts.projects}</TableCell>
                <TableCell>{o.counts.resources}</TableCell>
                <TableCell>
                  <Stack direction="row" alignItems="center" spacing={0.5}>
                    <StorageBar dense used={o.storage.usedBytes} quota={o.storage.quotaMb == null ? null : o.storage.quotaMb * 1024 * 1024} />
                    <Tooltip title="Change storage limit">
                      <IconButton size="small" onClick={() => setQuota({ org: o, gb: o.storage.quotaMb == null ? '10' : String(+(o.storage.quotaMb / 1024).toFixed(2)), unlimited: o.storage.quotaMb == null })}><StorageIcon fontSize="small" /></IconButton>
                    </Tooltip>
                  </Stack>
                </TableCell>
                <TableCell>{o.suspended ? <Chip size="small" color="error" label="Suspended" /> : <Chip size="small" color="success" label="Active" />}</TableCell>
                <TableCell>{new Date(o.createdAt).toLocaleDateString()}</TableCell>
                <TableCell align="right">
                  <Tooltip title="View users"><IconButton size="small" onClick={() => openDetail(o)}><GroupIcon fontSize="small" /></IconButton></Tooltip>
                  {o.id !== me?.organizationId && (
                    <Tooltip title={o.suspended ? 'Reactivate' : 'Suspend'}>
                      <Switch size="small" checked={!o.suspended} onChange={() => toggleSuspend(o)} />
                    </Tooltip>
                  )}
                  {o.id !== me?.organizationId && (
                    <Tooltip title="Delete organization"><IconButton size="small" color="error" onClick={() => setDel(o)}><DeleteIcon fontSize="small" /></IconButton></Tooltip>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!orgs.length && <TableRow><TableCell colSpan={9}><Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: 'center' }}>No organizations found.</Typography></TableCell></TableRow>}
          </TableBody>
        </Table>
      </Card>

      {/* Create organization */}
      <Dialog open={!!create} onClose={() => setCreate(null)} maxWidth="xs" fullWidth>
        <DialogTitle>New organization</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            <TextField label="Organization name" value={create?.name ?? ''} onChange={(e) => setCreate(create && { ...create, name: e.target.value })} required autoFocus />
            <FormControlLabel control={<Switch checked={create?.withOwner ?? false} onChange={(e) => setCreate(create && { ...create, withOwner: e.target.checked })} />} label="Create an owner account" />
            {create?.withOwner && <>
              <Divider />
              <TextField label="Owner name" value={create.ownerName} onChange={(e) => setCreate({ ...create, ownerName: e.target.value })} required />
              <TextField label="Owner email" type="email" value={create.ownerEmail} onChange={(e) => setCreate({ ...create, ownerEmail: e.target.value })} required />
              <TextField label="Initial password" type="password" value={create.ownerPassword} onChange={(e) => setCreate({ ...create, ownerPassword: e.target.value })} required helperText="Minimum 6 characters" />
            </>}
          </Stack>
        </DialogContent>
        <DialogActions><Button onClick={() => setCreate(null)}>Cancel</Button><Button variant="contained" onClick={saveCreate} disabled={!create?.name || (create?.withOwner && (!create.ownerName || !create.ownerEmail || create.ownerPassword.length < 6))}>Create</Button></DialogActions>
      </Dialog>

      {/* Org detail: users */}
      <Dialog open={!!detail} onClose={() => setDetail(null)} maxWidth="sm" fullWidth>
        <DialogTitle>{detail?.name}<Typography variant="caption" color="text.secondary" display="block">{detail?.slug} · {detail?.counts.users} users · {detail?.counts.videos} videos · {detail?.counts.projects} interactive</Typography></DialogTitle>
        <DialogContent>
          <Table size="small">
            <TableHead><TableRow><TableCell>Member</TableCell><TableCell>Role</TableCell><TableCell>Active</TableCell></TableRow></TableHead>
            <TableBody>
              {detail?.users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell><Typography variant="body2" fontWeight={600}>{u.name}{u.isSuperAdmin ? ' ★' : ''}</Typography><Typography variant="caption" color="text.secondary">{u.email}</Typography></TableCell>
                  <TableCell><Chip size="small" label={u.role} /></TableCell>
                  <TableCell><Chip size="small" color={u.active ? 'success' : 'default'} label={u.active ? 'Yes' : 'No'} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Box sx={{ mt: 1 }}><Typography variant="caption" color="text.secondary">★ = platform super-admin. Manage individual users on the Users page.</Typography></Box>
        </DialogContent>
        <DialogActions><Button onClick={() => setDetail(null)}>Close</Button></DialogActions>
      </Dialog>

      {/* Storage limit */}
      <Dialog open={!!quota} onClose={() => setQuota(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Storage limit<Typography variant="caption" color="text.secondary" display="block">{quota?.org.name}</Typography></DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {quota && <StorageBar used={quota.org.storage.usedBytes} quota={quota.unlimited ? null : Number(quota.gb) * 1024 ** 3} />}
            <FormControlLabel control={<Switch checked={quota?.unlimited ?? false} onChange={(e) => setQuota(quota && { ...quota, unlimited: e.target.checked })} />} label="Unlimited" />
            {!quota?.unlimited && (
              <TextField label="Limit" type="number" value={quota?.gb ?? ''} onChange={(e) => setQuota(quota && { ...quota, gb: e.target.value })}
                InputProps={{ endAdornment: <InputAdornment position="end">GB</InputAdornment> }} inputProps={{ min: 0, step: 1 }}
                helperText="Counts uploaded videos, their optimized versions and resources. Uploads that would go over it are refused." />
            )}
          </Stack>
        </DialogContent>
        <DialogActions><Button onClick={() => setQuota(null)}>Cancel</Button><Button variant="contained" onClick={saveQuota} disabled={!quota?.unlimited && !(Number(quota?.gb) >= 0 && quota?.gb !== '')}>Save</Button></DialogActions>
      </Dialog>

      <ConfirmDialog open={!!del} title="Delete organization?"
        message={`"${del?.name}" and ALL its users, videos, interactive videos, resources, tags and analytics will be permanently removed. This cannot be undone.`}
        confirmLabel="Delete everything"
        onConfirm={async () => { try { await api.delete(`/admin/organizations/${del!.id}`); load(); notify('Organization deleted'); } catch (e) { notify(errorMessage(e), 'error'); } }}
        onClose={() => setDel(null)} />
    </>
  );
}
