import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiGet, apiPostJson } from '../services/api';
import type { AdminUser } from '../types';

interface AuthContextValue {
  user: AdminUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<AdminUser>;
  logout: () => Promise<void>;
  markOnboardingDone: () => Promise<void>;
  refresh: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AdminUser | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    try {
      const res = await apiGet<{ authenticated: boolean; user: AdminUser | null }>('/api/auth/me');
      setUser(res.authenticated ? res.user : null);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  const login = async (email: string, password: string): Promise<AdminUser> => {
    const res = await apiPostJson<{ user: AdminUser }>('/api/auth/login', { email, password });
    setUser(res.user);
    return res.user;
  };

  const logout = async () => {
    await apiPostJson('/api/auth/logout', {});
    setUser(null);
  };

  const markOnboardingDone = async () => {
    await apiPostJson('/api/auth/onboarding-complete', {});
    setUser((prev) => (prev ? { ...prev, onboarding_completed: true } : null));
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, logout, markOnboardingDone, refresh }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
