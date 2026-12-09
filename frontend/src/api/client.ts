import axios, { AxiosError } from 'axios';

export const TOKEN_KEY = 'ivp_token';

export const api = axios.create({ baseURL: import.meta.env.VITE_API_URL ?? '/api' });

api.interceptors.request.use((cfg) => {
  const t = localStorage.getItem(TOKEN_KEY);
  if (t) cfg.headers.Authorization = `Bearer ${t}`;
  return cfg;
});

api.interceptors.response.use(
  (r) => r,
  (err: AxiosError) => {
    if (err.response?.status === 401 && !err.config?.url?.startsWith('/auth/')) {
      localStorage.removeItem(TOKEN_KEY);
      if (!location.pathname.startsWith('/login') && !location.pathname.startsWith('/watch') && !location.pathname.startsWith('/embed')) {
        location.href = '/login';
      }
    }
    return Promise.reject(err);
  },
);

export function errorMessage(e: unknown, fallback = 'Something went wrong'): string {
  const ax = e as AxiosError<{ error?: string; details?: { fieldErrors?: Record<string, string[]> } }>;
  const d = ax?.response?.data;
  if (d?.details?.fieldErrors) {
    const first = Object.entries(d.details.fieldErrors)[0];
    if (first) return `${first[0]}: ${first[1][0]}`;
  }
  return d?.error ?? ax?.message ?? fallback;
}
