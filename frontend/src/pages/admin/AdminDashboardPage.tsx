import { useEffect, useState } from 'react';
import { Box, Card, Chip, Grid, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import ApartmentIcon from '@mui/icons-material/Apartment';
import GroupIcon from '@mui/icons-material/Group';
import VideoLibraryIcon from '@mui/icons-material/VideoLibrary';
import SmartDisplayIcon from '@mui/icons-material/SmartDisplay';
import StorageIcon from '@mui/icons-material/Storage';
import InsightsIcon from '@mui/icons-material/Insights';
import { Link as RouterLink } from 'react-router-dom';
import { api, errorMessage } from '../../api/client';
import type { PlatformStats } from '../../api/types';
import PageHeader from '../../components/PageHeader';
import StatCard from '../StatCard';
import { useNotify } from '../../components/Notify';

export function formatBytes(n: number): string {
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(units.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${units[i]}`;
}

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const notify = useNotify();
  useEffect(() => { api.get('/admin/stats').then((r) => setStats(r.data)).catch((e) => notify(errorMessage(e), 'error')); }, [notify]);

  const t = stats?.totals;
  const cards = [
    { label: 'Organizations', value: t?.organizations ?? '—', icon: <ApartmentIcon />, color: '#1976d2' },
    { label: 'Users', value: t?.users ?? '—', icon: <GroupIcon />, color: '#9c27b0' },
    { label: 'Source videos', value: t?.videos ?? '—', icon: <VideoLibraryIcon />, color: '#2e7d32' },
    { label: 'Interactive videos', value: t?.projects ?? '—', icon: <SmartDisplayIcon />, color: '#ed6c02' },
    { label: 'Storage used', value: t ? formatBytes(t.storageBytes) : '—', icon: <StorageIcon />, color: '#0288d1' },
    { label: 'Analytics events', value: t?.events ?? '—', icon: <InsightsIcon />, color: '#d32f2f' },
  ];

  return (
    <>
      <PageHeader title="Platform overview" subtitle="Everything across every tenant on this installation" />
      <Grid container spacing={2}>
        {cards.map((c) => (
          <Grid key={c.label} item xs={12} sm={6} md={4}><StatCard {...c} /></Grid>
        ))}
      </Grid>

      <Box sx={{ mt: 3, mb: 1, display: 'flex', gap: 3, flexWrap: 'wrap' }}>
        <Typography variant="body2" color="text.secondary">Active tenants: <b>{t?.activeOrganizations ?? '—'}</b></Typography>
        <Typography variant="body2" color="text.secondary">Suspended: <b>{t?.suspended ?? '—'}</b></Typography>
        <Typography variant="body2" color="text.secondary">Super-admins: <b>{t?.superAdmins ?? '—'}</b></Typography>
        <Typography variant="body2" color="text.secondary">Published videos: <b>{t?.published ?? '—'}</b></Typography>
      </Box>

      <Typography variant="h6" sx={{ mt: 2, mb: 1 }}>Newest organizations</Typography>
      <Card>
        <Table>
          <TableHead><TableRow><TableCell>Name</TableCell><TableCell>Users</TableCell><TableCell>Videos</TableCell><TableCell>Interactive</TableCell><TableCell>Status</TableCell><TableCell>Created</TableCell></TableRow></TableHead>
          <TableBody>
            {(stats?.recentOrganizations ?? []).map((o) => (
              <TableRow key={o.id} hover component={RouterLink} to="/admin/organizations" sx={{ textDecoration: 'none' }}>
                <TableCell><Typography variant="body2" fontWeight={600}>{o.name}</Typography><Typography variant="caption" color="text.secondary">{o.slug}</Typography></TableCell>
                <TableCell>{o.counts.users}</TableCell>
                <TableCell>{o.counts.videos}</TableCell>
                <TableCell>{o.counts.projects}</TableCell>
                <TableCell>{o.suspended ? <Chip size="small" color="error" label="Suspended" /> : <Chip size="small" color="success" label="Active" />}</TableCell>
                <TableCell>{new Date(o.createdAt).toLocaleDateString()}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>
    </>
  );
}
