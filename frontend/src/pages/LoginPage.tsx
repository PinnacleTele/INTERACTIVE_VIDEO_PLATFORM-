import { FormEvent, useState } from 'react';
import { Link as RouterLink, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Link, Stack, TextField, Typography } from '@mui/material';
import { api, errorMessage } from '../api/client';
import { useAppDispatch, useAppSelector } from '../store';
import { setSession } from '../store/authSlice';
import AuthLayout from './AuthLayout';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dispatch = useAppDispatch();
  const nav = useNavigate();
  const loc = useLocation();
  const token = useAppSelector((s) => s.auth.token);
  if (token) return <Navigate to="/dashboard" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { data } = await api.post('/auth/login', { email, password });
      dispatch(setSession(data));
      nav((loc.state as { from?: string })?.from ?? '/dashboard', { replace: true });
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <AuthLayout title="Welcome back" subtitle="Sign in to build interactive videos.">
      <form onSubmit={submit}>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus fullWidth />
          <TextField label="Password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required fullWidth />
          <Button type="submit" variant="contained" size="large" disabled={busy}>Sign in</Button>
          <Typography variant="body2" textAlign="center">No account? <Link component={RouterLink} to="/register">Create your organization</Link></Typography>
        </Stack>
      </form>
    </AuthLayout>
  );
}
