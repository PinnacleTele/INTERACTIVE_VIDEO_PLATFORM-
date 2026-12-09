import { ReactNode } from 'react';
import { Box, Card, CardContent, Typography } from '@mui/material';

export default function AuthLayout({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <Box sx={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', p: 2, background: 'linear-gradient(135deg, #1a237e 0%, #3f51e0 50%, #ff7043 130%)' }}>
      <Card sx={{ width: '100%', maxWidth: 420, borderRadius: 3 }} elevation={8}>
        <CardContent sx={{ p: 4 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, mb: 3 }}>
            <Box sx={{ width: 40, height: 40, borderRadius: 2, bgcolor: 'primary.main', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 20 }}>▶</Box>
            <Typography variant="h6" sx={{ fontWeight: 800 }}>InteractiV</Typography>
          </Box>
          <Typography variant="h5" gutterBottom>{title}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>{subtitle}</Typography>
          {children}
        </CardContent>
      </Card>
    </Box>
  );
}
