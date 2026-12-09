import { createContext, ReactNode, useCallback, useContext, useState } from 'react';
import { Alert, Snackbar } from '@mui/material';

type Severity = 'success' | 'error' | 'info' | 'warning';
const Ctx = createContext<(msg: string, severity?: Severity) => void>(() => undefined);

export function NotifyProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ msg: string; severity: Severity; key: number } | null>(null);
  const notify = useCallback((msg: string, severity: Severity = 'success') => setState({ msg, severity, key: Date.now() }), []);
  return (
    <Ctx.Provider value={notify}>
      {children}
      <Snackbar key={state?.key} open={!!state} autoHideDuration={3500} onClose={() => setState(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'center' }}>
        <Alert severity={state?.severity ?? 'info'} variant="filled" onClose={() => setState(null)} sx={{ minWidth: 280 }}>{state?.msg}</Alert>
      </Snackbar>
    </Ctx.Provider>
  );
}

export const useNotify = () => useContext(Ctx);
