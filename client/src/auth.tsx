import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, Identity, RegisterBody } from './api';
import { useI18n } from './i18n';

type AuthValue = {
  identity: Identity | null;
  loading: boolean;
  refresh: () => Promise<void>;
  login: (identifier: string, password: string) => Promise<Identity | { mfa: string; challenge: string }>;
  completeLogin: (identity: Identity) => void;
  register: (body: RegisterBody) => Promise<void>;
  logout: () => Promise<void>;
  setIdentity: (identity: Identity | null) => void;
};

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const { setLang } = useI18n();
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [loading, setLoading] = useState(true);

  // The account's saved language wins over the device default.
  const applyLanguage = useCallback((next: Identity | null) => {
    const locale = next?.profile?.locale;
    if (locale === 'ar' || locale === 'en') setLang(locale);
  }, [setLang]);

  const refresh = useCallback(async () => {
    try {
      const me = await api.me();
      setIdentity(me);
      applyLanguage(me);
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
        if ('mfa' in result) return result;
        setIdentity(result);
        applyLanguage(result);
        return result;
      },
      completeLogin: (next: Identity) => {
        setIdentity(next);
        applyLanguage(next);
      },
      register: async (body) => {
        const result = await api.register(body);
        setIdentity(result);
        applyLanguage(result);
      },
      logout: async () => {
        await api.logout();
        setIdentity(null);
      },
      setIdentity,
    }),
    [identity, loading, refresh, applyLanguage],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
