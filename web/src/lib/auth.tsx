import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, getToken, setToken } from './api';
import { piLogin } from './pi';
import { getPreview, previewUser, setPreview, type PreviewRole } from './preview';

export type User = { id: string; pi_username: string; role: 'customer' | 'technician' | 'admin' | string };

type Ctx = {
  user: User | null;
  loading: boolean;
  login: () => Promise<void>;
  startPreview: (r: PreviewRole) => void;
  logout: () => void;
};

const AuthContext = createContext<Ctx>(null as unknown as Ctx);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const pv = getPreview();
    if (pv) {
      setUser(previewUser(pv));
      return setLoading(false);
    }
    if (!getToken()) return setLoading(false);
    api<{ user: User }>('/auth/me')
      .then((r) => setUser(r.user))
      .catch(() => setToken(null))
      .finally(() => setLoading(false));
  }, []);

  const login = async () => {
    const r = await piLogin();
    setToken(r.token);
    setUser(r.user);
  };
  const startPreview = (r: PreviewRole) => {
    setPreview(r);
    setUser(previewUser(r));
  };
  const logout = () => {
    setPreview(null);
    setToken(null);
    setUser(null);
  };

  return <AuthContext.Provider value={{ user, loading, login, logout, startPreview }}>{children}</AuthContext.Provider>;
}
