// Session context: user, permissions (served by the API, AUTH-007), counts for nav badges.
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, setToken, onAuthLost, tryRefresh } from './api.js';

const AuthCtx = createContext(null);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ status: 'loading', user: null, permissions: [] });
  const qc = useQueryClient();

  const loadMe = useCallback(async () => {
    const me = await api('/auth/me');
    setState({ status: 'in', user: me.user, permissions: me.permissions, prefs: me.prefs });
    qc.setQueryData(['me'], me);
    return me;
  }, [qc]);

  useEffect(() => {
    (async () => {
      if (await tryRefresh()) { try { await loadMe(); return; } catch { /* fall through */ } }
      setState({ status: 'out', user: null, permissions: [] });
    })();
    return onAuthLost(() => { setToken(null); qc.clear(); setState({ status: 'out', user: null, permissions: [] }); });
  }, [loadMe, qc]);

  const login = async (email, password) => {
    const r = await api('/auth/login', { method: 'POST', body: { email, password } });
    setToken(r.accessToken);
    await loadMe();
    return r;
  };
  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => {});
    setToken(null); qc.clear(); setState({ status: 'out', user: null, permissions: [] });
  };
  const can = p => state.permissions.includes(p);

  return <AuthCtx.Provider value={{ ...state, login, logout, can, reload: loadMe }}>{children}</AuthCtx.Provider>;
}

export const useAuth = () => useContext(AuthCtx);
export const useCan = () => useContext(AuthCtx).can;

/** Live counts for the nav badges and the bell (refreshes every 60 s). */
export function useCounts() {
  const { status } = useAuth();
  const q = useQuery({ queryKey: ['me'], queryFn: () => api('/auth/me'), enabled: status === 'in', refetchInterval: 60_000, staleTime: 30_000 });
  return q.data?.counts || {};
}
