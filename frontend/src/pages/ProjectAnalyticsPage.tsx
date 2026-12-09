import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Box, Button, Card, CardContent, CircularProgress, Grid, LinearProgress, Table, TableBody, TableCell, TableHead, TableRow, Typography } from '@mui/material';
import { LineChart } from '@mui/x-charts/LineChart';
import { BarChart } from '@mui/x-charts/BarChart';
import VisibilityIcon from '@mui/icons-material/Visibility';
import PeopleIcon from '@mui/icons-material/People';
import FlagIcon from '@mui/icons-material/Flag';
import PercentIcon from '@mui/icons-material/Percent';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import { api } from '../api/client';
import PageHeader from '../components/PageHeader';
import StatCard from './StatCard';

interface Stats {
  project: { id: string; title: string };
  totals: { views: number; sessions: number; completes: number; completionRate: number };
  byType: Record<string, number>;
  overlays: { overlayId: string; name: string; type: string; clicks: number; interactions: number; answers: number }[];
  quiz: { overlayId: string; question: string; answers: Record<string, number>; correct: number; total: number }[];
  retention: { percent: number; sessions: number }[];
  branches: { target: string; count: number }[];
  series: { date: string; views: number; interactions: number }[];
}

export default function ProjectAnalyticsPage() {
  const { id } = useParams();
  const nav = useNavigate();
  const [s, setS] = useState<Stats | null>(null);
  useEffect(() => { api.get(`/analytics/projects/${id}`).then((r) => setS(r.data)); }, [id]);
  if (!s) return <Box sx={{ display: 'flex', justifyContent: 'center', mt: 8 }}><CircularProgress /></Box>;
  return (
    <>
      <PageHeader title={`Analytics: ${s.project.title}`} actions={<><Button startIcon={<ArrowBackIcon />} onClick={() => nav('/projects')}>Back</Button><Button variant="contained" onClick={() => nav(`/projects/${id}/edit`)}>Open editor</Button></>} />
      <Grid container spacing={2} sx={{ mb: 2 }}>
        <Grid item xs={6} md={3}><StatCard label="Views" value={s.totals.views} icon={<VisibilityIcon />} color="#1e88e5" /></Grid>
        <Grid item xs={6} md={3}><StatCard label="Unique sessions" value={s.totals.sessions} icon={<PeopleIcon />} color="#8e24aa" /></Grid>
        <Grid item xs={6} md={3}><StatCard label="Watched to the end" value={s.totals.completes} icon={<FlagIcon />} color="#43a047" /></Grid>
        <Grid item xs={6} md={3}><StatCard label="Completion rate" value={`${Math.round(s.totals.completionRate * 100)}%`} icon={<PercentIcon />} color="#f4511e" /></Grid>
      </Grid>
      <Grid container spacing={2}>
        <Grid item xs={12} lg={8}>
          <Card><CardContent>
            <Typography variant="h6">Last 30 days</Typography>
            <Box sx={{ height: 280 }}>
              <LineChart xAxis={[{ scaleType: 'point', data: s.series.map((x) => x.date.slice(5)) }]}
                series={[{ data: s.series.map((x) => x.views), label: 'Views', area: true, color: '#3f51e0' }, { data: s.series.map((x) => x.interactions), label: 'Interactions', color: '#ff7043' }]}
                margin={{ left: 40, right: 20, top: 40, bottom: 30 }} />
            </Box>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} lg={4}>
          <Card sx={{ height: '100%' }}><CardContent>
            <Typography variant="h6">Audience retention</Typography>
            <Box sx={{ height: 280 }}>
              <BarChart xAxis={[{ scaleType: 'band', data: s.retention.map((r) => `${r.percent}%`) }]} series={[{ data: s.retention.map((r) => r.sessions), label: 'Sessions reaching', color: '#00897b' }]} margin={{ left: 40, right: 10, top: 40, bottom: 30 }} />
            </Box>
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} md={7}>
          <Card><CardContent>
            <Typography variant="h6" gutterBottom>Interactions by overlay</Typography>
            <Table size="small">
              <TableHead><TableRow><TableCell>Overlay</TableCell><TableCell>Type</TableCell><TableCell align="right">Clicks</TableCell><TableCell align="right">Answers</TableCell><TableCell align="right">Other</TableCell></TableRow></TableHead>
              <TableBody>
                {s.overlays.map((o) => <TableRow key={o.overlayId}><TableCell>{o.name}</TableCell><TableCell>{o.type}</TableCell><TableCell align="right">{o.clicks}</TableCell><TableCell align="right">{o.answers}</TableCell><TableCell align="right">{o.interactions}</TableCell></TableRow>)}
                {s.overlays.length === 0 && <TableRow><TableCell colSpan={5}><Typography variant="body2" color="text.secondary">No interactions yet.</Typography></TableCell></TableRow>}
              </TableBody>
            </Table>
            {s.branches.length > 0 && (
              <>
                <Typography variant="h6" sx={{ mt: 3 }} gutterBottom>Branches taken</Typography>
                {s.branches.map((b) => <Typography key={b.target} variant="body2">→ {b.target}: <b>{b.count}</b></Typography>)}
              </>
            )}
          </CardContent></Card>
        </Grid>
        <Grid item xs={12} md={5}>
          <Card><CardContent>
            <Typography variant="h6" gutterBottom>Question results</Typography>
            {s.quiz.length === 0 && <Typography variant="body2" color="text.secondary">No answers yet.</Typography>}
            {s.quiz.map((q) => (
              <Box key={q.overlayId} sx={{ mb: 3 }}>
                <Typography variant="subtitle2">{q.question}</Typography>
                <Typography variant="caption" color="text.secondary">{q.total} answers{q.correct ? ` · ${Math.round((q.correct / q.total) * 100)}% correct` : ''}</Typography>
                {Object.entries(q.answers).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([ans, n]) => (
                  <Box key={ans} sx={{ mt: 0.8 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><Typography variant="body2" noWrap sx={{ maxWidth: '80%' }}>{ans}</Typography><Typography variant="body2">{n}</Typography></Box>
                    <LinearProgress variant="determinate" value={(n / q.total) * 100} />
                  </Box>
                ))}
              </Box>
            ))}
          </CardContent></Card>
        </Grid>
      </Grid>
    </>
  );
}
