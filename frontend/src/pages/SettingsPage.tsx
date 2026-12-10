import { useEffect, useState } from 'react';
import { Button, Card, CardContent, Grid, Stack, TextField, Typography } from '@mui/material';
import { api, errorMessage } from '../api/client';
import PageHeader from '../components/PageHeader';
import { useNotify } from '../components/Notify';
import { useAppDispatch, useAppSelector } from '../store';
import { setOrganization, setUser } from '../store/authSlice';
import { useCan } from '../components/hooks';
import StorageBar from '../components/StorageBar';
import type { StorageLimits } from '../api/types';
import { formatBytes, formatMinutes } from '../interactive/utils';

export default function SettingsPage() {
  const { user, organization } = useAppSelector((s) => s.auth);
  const dispatch = useAppDispatch();
  const notify = useNotify();
  const isOwner = useCan('OWNER');
  const [profile, setProfile] = useState({ name: user?.name ?? '', color: user?.color ?? '#1976d2' });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '' });
  const [orgName, setOrgName] = useState(organization?.name ?? '');

  const saveProfile = async () => { try { const { data } = await api.put('/auth/me', profile); dispatch(setUser(data.user)); notify('Profile saved'); } catch (e) { notify(errorMessage(e), 'error'); } };
  const savePw = async () => { try { await api.put('/auth/me', pw); setPw({ currentPassword: '', newPassword: '' }); notify('Password changed'); } catch (e) { notify(errorMessage(e), 'error'); } };
  const saveOrg = async () => { try { const { data } = await api.put('/organization', { name: orgName }); dispatch(setOrganization(data)); notify('Organization saved'); } catch (e) { notify(errorMessage(e), 'error'); } };

  const [limits, setLimits] = useState<StorageLimits | null>(null);
  useEffect(() => { if (!user?.isSuperAdmin) api.get('/organization/usage').then((r) => setLimits(r.data)).catch(() => undefined); }, [user?.isSuperAdmin]);

  return (
    <>
      <PageHeader title="Settings" />
      <Grid container spacing={2}>
        <Grid item xs={12} md={6}>
          <Card><CardContent>
            <Typography variant="h6" gutterBottom>Profile</Typography>
            <Stack spacing={2}>
              <TextField label="Name" value={profile.name} onChange={(e) => setProfile({ ...profile, name: e.target.value })} />
              <TextField label="Email" value={user?.email ?? ''} disabled />
              <TextField label="Your color (annotations)" type="color" value={profile.color} onChange={(e) => setProfile({ ...profile, color: e.target.value })} />
              <Button variant="contained" onClick={saveProfile} sx={{ alignSelf: 'flex-start' }}>Save profile</Button>
            </Stack>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} md={6}>
          <Card><CardContent>
            <Typography variant="h6" gutterBottom>Change password</Typography>
            <Stack spacing={2}>
              <TextField label="Current password" type="password" value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} />
              <TextField label="New password" type="password" value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} helperText="At least 6 characters" />
              <Button variant="contained" onClick={savePw} disabled={!pw.currentPassword || pw.newPassword.length < 6} sx={{ alignSelf: 'flex-start' }}>Change password</Button>
            </Stack>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} md={6}>
          <Card><CardContent>
            <Typography variant="h6" gutterBottom>Organization</Typography>
            <Stack spacing={2}>
              <TextField label="Organization name" value={orgName} onChange={(e) => setOrgName(e.target.value)} disabled={!isOwner} />
              <TextField label="Workspace ID" value={organization?.slug ?? ''} disabled />
              {isOwner && <Button variant="contained" onClick={saveOrg} sx={{ alignSelf: 'flex-start' }}>Save organization</Button>}
            </Stack>
          </CardContent></Card>
        </Grid>
        {limits && (
          <Grid item xs={12} md={6}>
            <Card><CardContent>
              <Typography variant="h6" gutterBottom>Storage</Typography>
              <StorageBar used={limits.usage.used} quota={limits.quotaBytes} />
              <Stack spacing={0.5} sx={{ mt: 2 }}>
                <Typography variant="body2" color="text.secondary">Uploaded videos: {formatBytes(limits.usage.videos)}</Typography>
                <Typography variant="body2" color="text.secondary">Optimized versions (1080p / 720p): {formatBytes(limits.usage.renditions)}</Typography>
                <Typography variant="body2" color="text.secondary">Resources (images, audio, PDFs…): {formatBytes(limits.usage.resources)}</Typography>
              </Stack>
              <Typography variant="body2" sx={{ mt: 2 }}>
                Limits: up to {formatBytes(limits.maxUploadBytes)} per file{limits.maxVideoSec ? `, videos up to ${formatMinutes(limits.maxVideoSec)}` : ''}.
                {limits.quotaBytes != null && ' Need more space? Ask your platform administrator.'}
              </Typography>
            </CardContent></Card>
          </Grid>
        )}
      </Grid>
    </>
  );
}
