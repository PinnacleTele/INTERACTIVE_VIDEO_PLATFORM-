import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Avatar, Box, Button, Card, CardContent, CircularProgress, Grid, List, ListItem, ListItemAvatar, ListItemButton, ListItemText, Typography } from '@mui/material';
import { LineChart } from '@mui/x-charts/LineChart';
import VideoLibraryIcon from '@mui/icons-material/VideoLibrary';
import PublicIcon from '@mui/icons-material/Public';
import VisibilityIcon from '@mui/icons-material/Visibility';
import TouchAppIcon from '@mui/icons-material/TouchApp';
import AdsClickIcon from '@mui/icons-material/AdsClick';
import SmartDisplayIcon from '@mui/icons-material/SmartDisplay';
import CloudUploadIcon from '@mui/icons-material/CloudUpload';
import EditIcon from '@mui/icons-material/Edit';
import AddIcon from '@mui/icons-material/Add';
import { api } from '../api/client';
import type { Project, Video } from '../api/types';
import PageHeader from '../components/PageHeader';
import StatCard from './StatCard';
import { useAppSelector } from '../store';

interface Dash {
  totals: { videos: number; projects: number; published: number; views: number; interactions: number; clicks: number; quizAnswers: number };
  series: { date: string; views: number; interactions: number }[];
  topProjects: { id: string; title: string; views: number }[];
  recentVideos: Video[];
  recentProjects: Project[];
  activity: { kind: string; at: string; title: string; by: string | null; id: string }[];
}

const kindLabel = (k: string) => ({
  upload: 'Video uploaded', publish: 'Published', edit: 'Edited', 'event:VIEW': 'Viewed', 'event:CLICK': 'Clicked', 'event:QUIZ_ANSWER': 'Question answered',
  'event:INTERACTION': 'Form submitted', 'event:PLAY': 'Played', 'event:COMPLETE': 'Watched to the end', 'event:BRANCH': 'Branched', 'event:PROGRESS': 'Progress',
}[k] ?? k);

const kindIcon = (k: string) => (k === 'upload' ? <CloudUploadIcon /> : k === 'publish' ? <PublicIcon /> : k === 'edit' ? <EditIcon /> : k.includes('CLICK') ? <AdsClickIcon /> : <VisibilityIcon />);

export default function DashboardPage() {
  const [d, setD] = useState<Dash | null>(null);
  const nav = useNavigate();
  const isSuperAdmin = useAppSelector((s) => s.auth.user?.isSuperAdmin);
  useEffect(() => { api.get('/analytics/dashboard').then((r) => setD(r.data)); }, []);
  if (!d) return <Box sx={{ display: 'flex', justifyContent: 'center', mt: 8 }}><CircularProgress /></Box>;
  const t = d.totals;
  return (
    <>
      <PageHeader title="Dashboard" subtitle="How your interactive videos are doing"
        actions={isSuperAdmin ? undefined : <><Button variant="outlined" startIcon={<CloudUploadIcon />} onClick={() => nav('/videos?upload=1')}>Upload video</Button><Button variant="contained" startIcon={<AddIcon />} onClick={() => nav('/projects?new=1')}>New interactive video</Button></>} />
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={12} sm={6} lg={2}><StatCard label="Uploaded videos" value={t.videos} icon={<VideoLibraryIcon />} color="#3f51e0" /></Grid>
        <Grid item xs={12} sm={6} lg={2}><StatCard label="Interactive videos" value={t.projects} icon={<SmartDisplayIcon />} color="#00897b" /></Grid>
        <Grid item xs={12} sm={6} lg={2}><StatCard label="Published" value={t.published} icon={<PublicIcon />} color="#43a047" /></Grid>
        <Grid item xs={12} sm={6} lg={2}><StatCard label="Total views" value={t.views.toLocaleString()} icon={<VisibilityIcon />} color="#1e88e5" /></Grid>
        <Grid item xs={12} sm={6} lg={2}><StatCard label="Interactions" value={t.interactions.toLocaleString()} icon={<TouchAppIcon />} color="#8e24aa" /></Grid>
        <Grid item xs={12} sm={6} lg={2}><StatCard label="Clicks" value={t.clicks.toLocaleString()} icon={<AdsClickIcon />} color="#f4511e" /></Grid>
      </Grid>
      <Grid container spacing={2}>
        <Grid item xs={12} lg={8}>
          <Card>
            <CardContent>
              <Typography variant="h6">Views & interactions — last 30 days</Typography>
              <Box sx={{ height: 300 }}>
                <LineChart
                  xAxis={[{ scaleType: 'point', data: d.series.map((s) => s.date.slice(5)) }]}
                  series={[{ data: d.series.map((s) => s.views), label: 'Views', area: true, color: '#3f51e0' }, { data: d.series.map((s) => s.interactions), label: 'Interactions', color: '#ff7043' }]}
                  margin={{ left: 40, right: 20, top: 40, bottom: 30 }}
                />
              </Box>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} lg={4}>
          <Card sx={{ height: '100%' }}>
            <CardContent>
              <Typography variant="h6" gutterBottom>Top interactive videos</Typography>
              {d.topProjects.length === 0 && <Typography color="text.secondary" variant="body2">No views yet. Publish an interactive video and share its link.</Typography>}
              <List dense>
                {d.topProjects.map((p, i) => (
                  <ListItemButton key={p.id} onClick={() => nav(`/projects/${p.id}/analytics`)}>
                    <ListItemAvatar><Avatar sx={{ bgcolor: 'primary.main', width: 30, height: 30, fontSize: 14 }}>{i + 1}</Avatar></ListItemAvatar>
                    <ListItemText primary={p.title} secondary={`${p.views} views`} />
                  </ListItemButton>
                ))}
              </List>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Recent activity</Typography>
              {d.activity.length === 0 && <Typography color="text.secondary" variant="body2">Nothing yet — upload your first video.</Typography>}
              <List dense>
                {d.activity.map((a, i) => (
                  <ListItem key={i} disableGutters>
                    <ListItemAvatar><Avatar sx={{ width: 32, height: 32, bgcolor: 'action.selected', color: 'text.primary' }}>{kindIcon(a.kind)}</Avatar></ListItemAvatar>
                    <ListItemText primary={`${kindLabel(a.kind)}: ${a.title}`} secondary={`${new Date(a.at).toLocaleString()}${a.by ? ` · ${a.by}` : ''}`} />
                  </ListItem>
                ))}
              </List>
            </CardContent>
          </Card>
        </Grid>
        <Grid item xs={12} md={6}>
          <Card>
            <CardContent>
              <Typography variant="h6" gutterBottom>Recently edited</Typography>
              <List dense>
                {d.recentProjects.map((p) => (
                  <ListItemButton key={p.id} onClick={() => nav(`/projects/${p.id}/edit`)}>
                    <ListItemAvatar><Avatar variant="rounded" src={p.video?.thumbnailUrl ?? undefined} sx={{ width: 56, height: 32, mr: 1 }}><SmartDisplayIcon /></Avatar></ListItemAvatar>
                    <ListItemText primary={p.title} secondary={`${p.status === 'PUBLISHED' ? 'Published' : 'Draft'} · ${new Date(p.updatedAt).toLocaleString()}`} />
                  </ListItemButton>
                ))}
              </List>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </>
  );
}
