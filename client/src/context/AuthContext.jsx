import { createContext, useContext, useEffect, useState } from 'react';
import { authApi } from '../api/endpoints.js';
import { getToken, setToken, setUnauthorizedHandler } from '../api/client.js';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!getToken());

  // Any API call that comes back 401 (expired token, deleted user) logs us out centrally.
  useEffect(() => { setUnauthorizedHandler(() => setUser(null)); return () => setUnauthorizedHandler(null); }, []);

  // Restore session on page load.
  useEffect(() => {
    if (!getToken()) return;
    authApi.me().then((d) => setUser(d.user)).catch(() => setToken(null)).finally(() => setLoading(false));
  }, []);

  const handle = (d) => { setToken(d.token); setUser(d.user); };
  const value = {
    user, loading,
    login: async (b) => handle(await authApi.login(b)),
    register: async (b) => handle(await authApi.register(b)),
    logout: () => { authApi.logout().catch(() => {}); setToken(null); setUser(null); },
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
