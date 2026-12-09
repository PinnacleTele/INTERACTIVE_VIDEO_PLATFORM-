import { useState } from 'react';
import { Link as RouterLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AppBar, Avatar, Box, Button, Chip, Divider, Drawer, IconButton, List, ListItemButton, ListItemIcon, ListItemText, Menu, MenuItem, Toolbar, Typography, useMediaQuery, useTheme } from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import ShieldIcon from '@mui/icons-material/Shield';
import InsightsIcon from '@mui/icons-material/Insights';
import ApartmentIcon from '@mui/icons-material/Apartment';
import ManageAccountsIcon from '@mui/icons-material/ManageAccounts';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import LogoutIcon from '@mui/icons-material/Logout';
import { useAppDispatch, useAppSelector } from '../store';
import { logout } from '../store/authSlice';

const DRAWER = 248;
// A deliberately different palette from the tenant app so operators always know they are in the platform console.
const BG = '#0f172a';        // slate-900
const BG2 = '#1e293b';       // slate-800
const ACCENT = '#f43f5e';    // rose-500
const TEXT = '#e2e8f0';      // slate-200
const MUTED = '#94a3b8';     // slate-400

const ADMIN_NAV = [
  { to: '/admin', label: 'Overview', icon: <InsightsIcon />, end: true },
  { to: '/admin/organizations', label: 'Organizations', icon: <ApartmentIcon /> },
  { to: '/admin/users', label: 'All Users', icon: <ManageAccountsIcon /> },
];

export default function AdminLayout() {
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down('md'));
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { user } = useAppSelector((s) => s.auth);
  const loc = useLocation();
  const nav = useNavigate();
  const dispatch = useAppDispatch();

  if (!user?.isSuperAdmin) return <Navigate to="/dashboard" replace />;

  const current = ADMIN_NAV.find((n) => (n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to)));

  const drawer = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column', bgcolor: BG, color: TEXT }}>
      <Toolbar sx={{ gap: 1.25 }}>
        <Box sx={{ width: 34, height: 34, borderRadius: 2, bgcolor: ACCENT, color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}><ShieldIcon sx={{ fontSize: 20 }} /></Box>
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 800, lineHeight: 1.1, color: '#fff' }}>InteractiV</Typography>
          <Typography variant="caption" sx={{ color: ACCENT, fontWeight: 700, letterSpacing: 1 }}>PLATFORM CONSOLE</Typography>
        </Box>
      </Toolbar>
      <Divider sx={{ borderColor: BG2 }} />
      <List sx={{ px: 1, flex: 1, mt: 1 }}>
        {ADMIN_NAV.map((n) => {
          const selected = n.end ? loc.pathname === n.to : loc.pathname.startsWith(n.to);
          return (
            <ListItemButton key={n.to} component={RouterLink} to={n.to} selected={selected} onClick={() => setOpen(false)}
              sx={{ borderRadius: 2, mb: 0.5, color: selected ? '#fff' : TEXT,
                '& .MuiListItemIcon-root': { color: selected ? ACCENT : MUTED },
                '&.Mui-selected': { bgcolor: BG2 }, '&.Mui-selected:hover': { bgcolor: BG2 }, '&:hover': { bgcolor: 'rgba(255,255,255,0.04)' } }}>
              <ListItemIcon sx={{ minWidth: 38 }}>{n.icon}</ListItemIcon>
              <ListItemText primary={n.label} primaryTypographyProps={{ fontSize: 14, fontWeight: 600 }} />
            </ListItemButton>
          );
        })}
      </List>
      <Divider sx={{ borderColor: BG2 }} />
      <Box sx={{ p: 1 }}>
        <ListItemButton component={RouterLink} to="/dashboard" sx={{ borderRadius: 2, color: TEXT, '& .MuiListItemIcon-root': { color: MUTED }, '&:hover': { bgcolor: 'rgba(255,255,255,0.04)' } }}>
          <ListItemIcon sx={{ minWidth: 38 }}><ArrowBackIcon /></ListItemIcon>
          <ListItemText primary="Back to app" primaryTypographyProps={{ fontSize: 14, fontWeight: 600 }} />
        </ListItemButton>
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: theme.palette.mode === 'dark' ? 'background.default' : '#f1f5f9' }}>
      <AppBar position="fixed" elevation={0} sx={{ ml: { md: `${DRAWER}px` }, width: { md: `calc(100% - ${DRAWER}px)` }, bgcolor: BG2, color: TEXT, borderBottom: `2px solid ${ACCENT}` }}>
        <Toolbar>
          {mobile && <IconButton edge="start" onClick={() => setOpen(true)} sx={{ mr: 1, color: TEXT }}><MenuIcon /></IconButton>}
          <ShieldIcon sx={{ color: ACCENT, mr: 1 }} />
          <Typography variant="h6" sx={{ fontWeight: 700, color: '#fff' }}>Platform Administration</Typography>
          <Chip size="small" label={current?.label ?? 'Console'} sx={{ ml: 1.5, bgcolor: BG, color: MUTED, fontWeight: 600 }} />
          <Box sx={{ flex: 1 }} />
          <Button component={RouterLink} to="/dashboard" startIcon={<ArrowBackIcon />} sx={{ color: TEXT, mr: 1, display: { xs: 'none', sm: 'inline-flex' } }}>Exit console</Button>
          <IconButton onClick={(e) => setAnchor(e.currentTarget)}>
            <Avatar sx={{ width: 32, height: 32, bgcolor: ACCENT, fontSize: 14 }}>{user?.name?.[0]?.toUpperCase()}</Avatar>
          </IconButton>
          <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
            <Box sx={{ px: 2, py: 1 }}>
              <Typography variant="subtitle2">{user?.name}</Typography>
              <Typography variant="caption" color="text.secondary">{user?.email} · Super-admin</Typography>
            </Box>
            <Divider />
            <MenuItem onClick={() => { setAnchor(null); nav('/dashboard'); }}>Back to app</MenuItem>
            <MenuItem onClick={() => { dispatch(logout()); nav('/login'); }}><LogoutIcon fontSize="small" sx={{ mr: 1 }} />Log out</MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>
      <Box component="nav" sx={{ width: { md: DRAWER }, flexShrink: { md: 0 } }}>
        <Drawer variant={mobile ? 'temporary' : 'permanent'} open={mobile ? open : true} onClose={() => setOpen(false)} sx={{ '& .MuiDrawer-paper': { width: DRAWER, boxSizing: 'border-box', border: 'none' } }}>
          {drawer}
        </Drawer>
      </Box>
      <Box component="main" sx={{ flex: 1, minWidth: 0, p: { xs: 2, md: 3 }, mt: 8 }}>
        <Outlet />
      </Box>
    </Box>
  );
}
