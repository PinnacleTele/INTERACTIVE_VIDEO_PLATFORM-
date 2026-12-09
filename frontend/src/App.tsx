import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Box, CircularProgress, CssBaseline, ThemeProvider } from '@mui/material';
import { makeTheme } from './theme';
import { useAppDispatch, useAppSelector } from './store';
import { loadMe } from './store/authSlice';
import { NotifyProvider } from './components/Notify';
import AppLayout from './components/AppLayout';
import AdminLayout from './components/AdminLayout';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import DashboardPage from './pages/DashboardPage';
import VideoLibraryPage from './pages/VideoLibraryPage';
import ProjectsPage from './pages/ProjectsPage';
import BranchingMapPage from './pages/BranchingMapPage';
import ResourcesPage from './pages/ResourcesPage';
import TagsPage from './pages/TagsPage';
import UsersPage from './pages/UsersPage';
import SettingsPage from './pages/SettingsPage';
import ProjectAnalyticsPage from './pages/ProjectAnalyticsPage';
import AdminDashboardPage from './pages/admin/AdminDashboardPage';
import AdminOrganizationsPage from './pages/admin/AdminOrganizationsPage';
import AdminUsersPage from './pages/admin/AdminUsersPage';
import EditorPage from './editor/EditorPage';
import WatchPage from './pages/WatchPage';

const ColorModeCtx = createContext<{ mode: 'light' | 'dark'; toggle: () => void }>({ mode: 'light', toggle: () => undefined });
export const useColorMode = () => useContext(ColorModeCtx);

function Protected({ children }: { children: JSX.Element }) {
  const { token, user, status } = useAppSelector((s) => s.auth);
  const loc = useLocation();
  if (!token) return <Navigate to="/login" state={{ from: loc.pathname }} replace />;
  if (!user || status === 'loading') return <Box sx={{ display: 'flex', height: '100vh', alignItems: 'center', justifyContent: 'center' }}><CircularProgress /></Box>;
  return children;
}

/**
 * Content-authoring routes (interactive-video editor, media, branching...) are
 * for org roles only. Platform super-admins are operators and get redirected to
 * their console, so even a hand-typed URL can't open the video editor for them.
 */
function TenantContent({ children }: { children: JSX.Element }) {
  const user = useAppSelector((s) => s.auth.user);
  if (user?.isSuperAdmin) return <Navigate to="/admin" replace />;
  return children;
}

export default function App() {
  const dispatch = useAppDispatch();
  const token = useAppSelector((s) => s.auth.token);
  const user = useAppSelector((s) => s.auth.user);
  const [mode, setMode] = useState<'light' | 'dark'>(() => (localStorage.getItem('ivp_mode') as 'light' | 'dark') ?? 'light');
  const theme = useMemo(() => makeTheme(mode), [mode]);
  const colorMode = useMemo(() => ({ mode, toggle: () => setMode((m) => { const n = m === 'light' ? 'dark' : 'light'; localStorage.setItem('ivp_mode', n); return n; }) }), [mode]);

  useEffect(() => { if (token && !user) dispatch(loadMe()); }, [token, user, dispatch]);

  return (
    <ColorModeCtx.Provider value={colorMode}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <NotifyProvider>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/register" element={<RegisterPage />} />
            <Route path="/watch/:slug" element={<WatchPage mode="public" />} />
            <Route path="/embed/:slug" element={<WatchPage mode="embed" />} />
            <Route path="/projects/:id/edit" element={<Protected><TenantContent><EditorPage /></TenantContent></Protected>} />
            <Route element={<Protected><AppLayout /></Protected>}>
              <Route path="/dashboard" element={<DashboardPage />} />
              <Route path="/videos" element={<TenantContent><VideoLibraryPage /></TenantContent>} />
              <Route path="/projects" element={<TenantContent><ProjectsPage /></TenantContent>} />
              <Route path="/projects/:id/analytics" element={<TenantContent><ProjectAnalyticsPage /></TenantContent>} />
              <Route path="/map" element={<TenantContent><BranchingMapPage /></TenantContent>} />
              <Route path="/resources" element={<TenantContent><ResourcesPage /></TenantContent>} />
              <Route path="/tags" element={<TenantContent><TagsPage /></TenantContent>} />
              <Route path="/users" element={<UsersPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
            <Route element={<Protected><AdminLayout /></Protected>}>
              <Route path="/admin" element={<AdminDashboardPage />} />
              <Route path="/admin/organizations" element={<AdminOrganizationsPage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
            </Route>
            <Route path="*" element={<Navigate to={token ? '/dashboard' : '/login'} replace />} />
          </Routes>
        </NotifyProvider>
      </ThemeProvider>
    </ColorModeCtx.Provider>
  );
}
