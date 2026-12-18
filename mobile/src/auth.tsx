import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, loadToken, setToken, setUnauthorizedHandler } from './api';
import type { Merchant, User } from './types';

type AuthState = {
  ready: boolean;
  user: User | null;
  merchant: Merchant | null;
  unlocked: boolean;
  signIn: (token: string, user: User, merchant: Merchant) => Promise<void>;
  signOut: () => Promise<void>;
  switchUser: (token: string, user: User) => Promise<void>;
  setUnlocked: (v: boolean) => void;
  refresh: () => Promise<void>;
  can: (p: keyof User['permissions']) => boolean;
};

const Ctx = createContext<AuthState>(null as unknown as AuthState);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [merchant, setMerchant] = useState<Merchant | null>(null);
  const [unlocked, setUnlocked] = useState(false);

  const signOut = useCallback(async () => {
    await setToken(null);
    setUser(null);
    setMerchant(null);
    setUnlocked(false);
  }, []);

  const refresh = useCallback(async () => {
    const me = await api.get<{ user: User; merchant: Merchant }>('/api/account/me');
    setUser(me.user);
    setMerchant(me.merchant);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => void signOut());
    (async () => {
      if (await loadToken()) await refresh().catch(() => {});
      setReady(true);
    })();
  }, [refresh, signOut]);

  const value: AuthState = {
    ready,
    user,
    merchant,
    unlocked,
    setUnlocked,
    refresh,
    signOut,
    signIn: async (t, u, m) => {
      await setToken(t);
      setUser(u);
      setMerchant(m);
      setUnlocked(true); // just proved the phone number
    },
    switchUser: async (t, u) => {
      await setToken(t);
      setUser(u);
    },
    can: (p) => !!user && (user.role === 'owner' || !!user.permissions?.[p]),
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);
