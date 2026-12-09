import { useState } from 'react';
import { Link as RouterLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AppBar, Avatar, Box, Divider, Drawer, IconButton, List, ListItemButton, ListItemIcon, ListItemText, Menu, MenuItem, Toolbar, Tooltip, Typography, useMediaQuery, useTheme } from '@mui/material';
import MenuIcon from '@mui/icons-material/Menu';
import DashboardIcon from '@mui/icons-material/Dashboard';
import VideoLibraryIcon from '@mui/icons-material/VideoLibrary';
import SmartDisplayIcon from '@mui/icons-material/SmartDisplay';
import AccountTreeIcon from '@mui/icons-material/AccountTree';
import PermMediaIcon from '@mui/icons-material/PermMedia';
import LocalOfferIcon from '@mui/icons-material/LocalOffer';
import GroupIcon from '@mui/icons-material/Group';
import SettingsIcon from '@mui/icons-material/Settings';
import DarkModeIcon from '@mui/icons-material/DarkMode';
import LightModeIcon from '@mui/icons-material/LightMode';
import ShieldIcon from '@mui/icons-material/Shield';
import { useAppDispatch, useAppSelector } from '../store';
import { logout } from '../store/authSlice';
import { useColorMode } from '../App';

const DRAWER = 240;
// `content: true` marks the video-authoring surface (interactive videos, media,
// branching, etc). Platform super-admins are operators, not content editors, so
// these are hidden from them — only org roles (owner/admin/editor/viewer) get them.
const NAV = [
  { to: '/dashboard', label: 'Dashboard', icon: <DashboardIcon /> },
  { to: '/videos', label: 'Video Library', icon: <VideoLibraryIcon />, content: true },
  { to: '/projects', label: 'Interactive Videos', icon: <SmartDisplayIcon />, content: true },
  { to: '/map', label: 'Branching Map', icon: <AccountTreeIcon />, content: true },
  { to: '/resources', label: 'Resources', icon: <PermMediaIcon />, content: true },
  { to: '/tags', label: 'Tags', icon: <LocalOfferIcon />, content: true },
  { to: '/users', label: 'Team', icon: <GroupIcon /> },
  { to: '/settings', label: 'Settings', icon: <SettingsIcon /> },
];

export default function AppLayout() {
  const theme = useTheme();
  const mobile = useMediaQuery(theme.breakpoints.down('md'));
  const [open, setOpen] = useState(false);
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const { user, organization } = useAppSelector((s) => s.auth);
  const loc = useLocation();
  const nav = useNavigate();
  const dispatch = useAppDispatch();
  const { mode, toggle } = useColorMode();

  const drawer = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Toolbar sx={{ gap: 1 }}>
        <Box sx={{ width: 32, height: 32, borderRadius: 2, bgcolor: 'primary.main', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800 }}>▶</Box>
        <Box>
          <Typography variant="subtitle1" sx={{ fontWeight: 800, lineHeight: 1.1 }}>InteractiV</Typography>
          <Typography variant="caption" color="text.secondary" noWrap sx={{ display: 'block', maxWidth: 160 }}>{organization?.name}</Typography>
        </Box>
      </Toolbar>
      <Divider />
      <List sx={{ px: 1, flex: 1 }}>
        {NAV.filter((n) => !(user?.isSuperAdmin && n.content)).map((n) => (
          <ListItemButton key={n.to} component={RouterLink} to={n.to} selected={loc.pathname.startsWith(n.to)} onClick={() => setOpen(false)} sx={{ borderRadius: 2, mb: 0.5 }}>
            <ListItemIcon sx={{ minWidth: 38 }}>{n.icon}</ListItemIcon>
            <ListItemText primary={n.label} primaryTypographyProps={{ fontSize: 14, fontWeight: 500 }} />
          </ListItemButton>
        ))}
      </List>
      {user?.isSuperAdmin && (
        <Box sx={{ p: 1 }}>
          <Divider sx={{ mb: 1 }} />
          <ListItemButton component={RouterLink} to="/admin" onClick={() => setOpen(false)}
            sx={{ borderRadius: 2, bgcolor: 'rgba(244,63,94,0.08)', color: '#e11d48', '&:hover': { bgcolor: 'rgba(244,63,94,0.16)' } }}>
            <ListItemIcon sx={{ minWidth: 38, color: '#e11d48' }}><ShieldIcon /></ListItemIcon>
            <ListItemText primary="Platform Admin" secondary="Manage all tenants" primaryTypographyProps={{ fontSize: 14, fontWeight: 700 }} secondaryTypographyProps={{ fontSize: 11 }} />
          </ListItemButton>
        </Box>
      )}
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh' }}>
      <AppBar position="fixed" color="inherit" elevation={0} sx={{ ml: { md: `${DRAWER}px` }, width: { md: `calc(100% - ${DRAWER}px)` }, borderBottom: '1px solid', borderColor: 'divider' }}>
        <Toolbar>
          {mobile && <IconButton edge="start" onClick={() => setOpen(true)} sx={{ mr: 1 }}><MenuIcon /></IconButton>}
          <Box sx={{ flex: 1 }} />
          <Tooltip title="Toggle theme"><IconButton onClick={toggle}>{mode === 'dark' ? <LightModeIcon /> : <DarkModeIcon />}</IconButton></Tooltip>
          <IconButton onClick={(e) => setAnchor(e.currentTarget)}>
            <Avatar sx={{ width: 32, height: 32, bgcolor: user?.color, fontSize: 14 }}>{user?.name?.[0]?.toUpperCase()}</Avatar>
          </IconButton>
          <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
            <Box sx={{ px: 2, py: 1 }}>
              <Typography variant="subtitle2">{user?.name}</Typography>
              <Typography variant="caption" color="text.secondary">{user?.email} · {user?.role}</Typography>
            </Box>
            <Divider />
            <MenuItem onClick={() => { setAnchor(null); nav('/settings'); }}>Profile & settings</MenuItem>
            <MenuItem onClick={() => { dispatch(logout()); nav('/login'); }}>Log out</MenuItem>
          </Menu>
        </Toolbar>
      </AppBar>
      <Box component="nav" sx={{ width: { md: DRAWER }, flexShrink: { md: 0 } }}>
        <Drawer variant={mobile ? 'temporary' : 'permanent'} open={mobile ? open : true} onClose={() => setOpen(false)} sx={{ '& .MuiDrawer-paper': { width: DRAWER, boxSizing: 'border-box' } }}>
          {drawer}
        </Drawer>
      </Box>
      <Box component="main" sx={{ flex: 1, minWidth: 0, p: { xs: 2, md: 3 }, mt: 8 }}>
        <Outlet />
      </Box>
    </Box>
  );
}
