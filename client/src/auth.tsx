import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, Identity, RegisterBody } from './api';

type AuthValue = {
  identity: Identity | null;
  loading: boolean;
  refresh: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<void>;
  register: (body: RegisterBody) => Promise<void>;
  logout: () => Promise<void>;
  setIdentity: (identity: Identity | null) => void;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await api.me();
      setIdentity(me);
    } catch {
      setIdentity(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const value = useMemo<AuthValue>(
    () => ({
      identity,
      loading,
      refresh,
      login: async (identifier, password) => {
        const result = await api.login({ identifier, password });
        setIdentity(result);
      },
      register: async (body) => {
        const result = await api.register(body);
        setIdentity(result);
      },
      logout: async () => {
        await api.logout();
        setIdentity(null);
      },
      setIdentity,
    }),
    [identity, loading, refresh],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
