import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { get, post } from './api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined);
  const [site, setSite] = useState({});

  const refresh = useCallback(async () => {
    try {
      const r = await get('/auth/me');
      setUser(r.user);
      return r.user;
    } catch {
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refresh();
    get('/site').then(setSite).catch(() => {});
  }, [refresh]);

  const logout = useCallback(async () => {
    await post('/auth/logout').catch(() => {});
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, setUser, refresh, logout, site }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);

/** Van-e joga bármelyik adminoldalhoz (a médiás jog önmagában nem az). */
export const isStaff = (u) => Boolean(u?.perms?.some((k) => k !== 'media'));
/** Konkrét jog (az admin mindent megkap a szervertől). */
export const can = (u, key) => Boolean(u?.perms?.includes(key));
