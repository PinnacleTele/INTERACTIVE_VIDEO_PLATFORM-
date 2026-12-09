import { createAsyncThunk, createSlice, PayloadAction } from '@reduxjs/toolkit';
import { api, TOKEN_KEY } from '../api/client';
import type { Organization, User } from '../api/types';

interface AuthState {
  token: string | null;
  user: User | null;
  organization: Organization | null;
  status: 'idle' | 'loading' | 'ready';
}

const initialState: AuthState = { token: localStorage.getItem(TOKEN_KEY), user: null, organization: null, status: 'idle' };

export const loadMe = createAsyncThunk('auth/me', async () => (await api.get('/auth/me')).data as { user: User; organization: Organization });

const slice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setSession(s, a: PayloadAction<{ token: string; user: User; organization: Organization }>) {
      localStorage.setItem(TOKEN_KEY, a.payload.token);
      s.token = a.payload.token; s.user = a.payload.user; s.organization = a.payload.organization; s.status = 'ready';
    },
    setUser(s, a: PayloadAction<User>) { s.user = a.payload; },
    setOrganization(s, a: PayloadAction<Organization>) { s.organization = a.payload; },
    logout(s) {
      localStorage.removeItem(TOKEN_KEY);
      s.token = null; s.user = null; s.organization = null; s.status = 'ready';
    },
  },
  extraReducers: (b) => {
    b.addCase(loadMe.pending, (s) => { s.status = 'loading'; });
    b.addCase(loadMe.fulfilled, (s, a) => { s.user = a.payload.user; s.organization = a.payload.organization; s.status = 'ready'; });
    b.addCase(loadMe.rejected, (s) => { s.token = null; s.user = null; s.status = 'ready'; localStorage.removeItem(TOKEN_KEY); });
  },
});

export const { setSession, setUser, setOrganization, logout } = slice.actions;
export default slice.reducer;
