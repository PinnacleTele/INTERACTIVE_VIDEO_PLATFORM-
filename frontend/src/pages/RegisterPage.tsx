import { FormEvent, useState } from 'react';
import { Link as RouterLink, useNavigate } from 'react-router-dom';
import { Alert, Button, Link, Stack, TextField, Typography } from '@mui/material';
import { api, errorMessage } from '../api/client';
import { useAppDispatch } from '../store';
import { setSession } from '../store/authSlice';
import AuthLayout from './AuthLayout';

export default function RegisterPage() {
  const [f, setF] = useState({ name: '', email: '', password: '', organizationName: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const dispatch = useAppDispatch();
  const nav = useNavigate();
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      const { data } = await api.post('/auth/register', f);
      dispatch(setSession(data));
      nav('/dashboard', { replace: true });
    } catch (err) { setError(errorMessage(err)); } finally { setBusy(false); }
  };

  return (
    <AuthLayout title="Create your workspace" subtitle="Your organization's videos and data stay private to your team.">
      <form onSubmit={submit}>
        <Stack spacing={2}>
          {error && <Alert severity="error">{error}</Alert>}
          <TextField label="Organization name" value={f.organizationName} onChange={set('organizationName')} required autoFocus />
          <TextField label="Your name" value={f.name} onChange={set('name')} required />
          <TextField label="Email" type="email" value={f.email} onChange={set('email')} required />
          <TextField label="Password" type="password" value={f.password} onChange={set('password')} required helperText="At least 6 characters" />
          <Button type="submit" variant="contained" size="large" disabled={busy}>Create account</Button>
          <Typography variant="body2" textAlign="center">Already registered? <Link component={RouterLink} to="/login">Sign in</Link></Typography>
        </Stack>
      </form>
    </AuthLayout>
  );
}
