import { createTheme } from '@mui/material/styles';

export const makeTheme = (mode: 'light' | 'dark') =>
  createTheme({
    palette: {
      mode,
      primary: { main: '#3f51e0' },
      secondary: { main: '#ff7043' },
      background: mode === 'light' ? { default: '#f4f6fb', paper: '#ffffff' } : { default: '#0f1216', paper: '#171b21' },
    },
    shape: { borderRadius: 10 },
    typography: { fontFamily: 'Inter, Roboto, "Segoe UI", system-ui, sans-serif', h4: { fontWeight: 700 }, h5: { fontWeight: 700 }, h6: { fontWeight: 600 } },
    components: {
      MuiButton: { styleOverrides: { root: { textTransform: 'none', fontWeight: 600 } } },
      MuiCard: { defaultProps: { elevation: 0 }, styleOverrides: { root: { border: '1px solid', borderColor: mode === 'light' ? '#e3e7ef' : '#262b33' } } },
      MuiPaper: { styleOverrides: { root: { backgroundImage: 'none' } } },
      MuiTab: { styleOverrides: { root: { textTransform: 'none', fontWeight: 600 } } },
    },
  });
