import { Box, LinearProgress, Typography } from '@mui/material';
import { formatBytes } from '../interactive/utils';

/** "3.2 GB of 10 GB used" with a bar that turns orange at 80 % and red at 95 %. */
export default function StorageBar({ used, quota, dense = false }: { used: number; quota: number | null; dense?: boolean }) {
  const pct = quota ? Math.min(100, (used / quota) * 100) : 0;
  const color = !quota ? 'primary' : pct >= 95 ? 'error' : pct >= 80 ? 'warning' : 'primary';
  return (
    <Box sx={{ minWidth: dense ? 140 : undefined }}>
      <Typography variant={dense ? 'caption' : 'body2'} color={color === 'primary' ? 'text.secondary' : `${color}.main`}>
        {formatBytes(used)} {quota ? `of ${formatBytes(quota)} used` : 'used · no limit'}
      </Typography>
      {quota != null && <LinearProgress variant="determinate" value={pct} color={color} sx={{ mt: 0.5, height: dense ? 4 : 8, borderRadius: 4 }} />}
    </Box>
  );
}
