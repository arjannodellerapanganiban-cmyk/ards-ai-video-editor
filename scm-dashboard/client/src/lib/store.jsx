import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from './api.js';
import { ENTITY_KEYS, can as canDo } from '@shared/schema.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

export function AppProvider({ children }) {
  const [auth, setAuth] = useState({ loading: true, user: null, demoLogins: [], demoPasswordHint: null });
  const [records, setRecords] = useState(() => Object.fromEntries(ENTITY_KEYS.map((k) => [k, []])));
  const [loaded, setLoaded] = useState(false);
  const [toasts, setToasts] = useState([]);

  const toast = useCallback((message, tone = 'green') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, message, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'red' ? 7000 : 3500);
  }, []);

  const refreshAuth = useCallback(async () => {
    const r = await api.get('/api/auth/me');
    setAuth({ loading: false, ...r });
    return r.user;
  }, []);

  const reload = useCallback(async () => {
    const all = await api.get('/api/records');
    setRecords(all);
    setLoaded(true);
  }, []);

  useEffect(() => { refreshAuth().catch(() => setAuth((a) => ({ ...a, loading: false }))); }, [refreshAuth]);
  useEffect(() => { if (auth.user) reload().catch((e) => toast(e.message, 'red')); }, [auth.user, reload, toast]);

  const upsert = useCallback((entity, rec) => {
    setRecords((all) => {
      const list = all[entity] || [];
      const exists = list.some((r) => r.id === rec.id);
      let next = exists ? list.map((r) => (r.id === rec.id ? rec : r)) : [rec, ...list];
      if (rec.archived_at) next = next.filter((r) => r.id !== rec.id);
      return { ...all, [entity]: next };
    });
  }, []);

  const value = useMemo(() => ({
    auth, user: auth.user, records, loaded, reload, upsert, toast, toasts, refreshAuth,
    can: (action) => canDo(auth.user, action),
    login: async (username, password) => { await api.post('/api/auth/login', { username, password }); await refreshAuth(); },
    logout: async () => { await api.post('/api/auth/logout'); setLoaded(false); await refreshAuth(); },
  }), [auth, records, loaded, reload, upsert, toast, toasts, refreshAuth]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
