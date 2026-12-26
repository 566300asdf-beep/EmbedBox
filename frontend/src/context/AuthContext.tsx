import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export interface AuthUser {
  id: number;
  username: string;
  role: string;
}

export type UserRole = 'admin' | 'guest';

interface AuthContextValue {
  loading: boolean;
  authenticated: boolean;
  role: UserRole;
  user: AuthUser | null;
  domain: string;
  usingDefaultPassword: boolean;
  authModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  refreshAuth: () => Promise<void>;
  login: (username: string, password: string) => Promise<{ ok: boolean; message?: string }>;
  logout: () => Promise<void>;
  changePassword: (
    currentPassword: string,
    newPassword: string,
  ) => Promise<{ ok: boolean; message?: string }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [loading, setLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [role, setRole] = useState<UserRole>('guest');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [domain, setDomain] = useState(() =>
    typeof window !== 'undefined' && window.location.host ? window.location.host : 'localhost',
  );
  const [usingDefaultPassword, setUsingDefaultPassword] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const refreshAuth = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/me', { credentials: 'include' });
      if (!res.ok) throw new Error('Auth check failed');
      const data = await res.json();
      const isAdmin = Boolean(data.authenticated) && data.role === 'admin';
      setAuthenticated(isAdmin);
      setRole(isAdmin ? 'admin' : 'guest');
      setUser(isAdmin ? data.user || null : null);
      if (data.domain) setDomain(data.domain);
      setUsingDefaultPassword(Boolean(data.usingDefaultPassword));
    } catch {
      setAuthenticated(false);
      setRole('guest');
      setUser(null);
      setUsingDefaultPassword(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAuth();
  }, [refreshAuth]);

  const login = useCallback(async (username: string, password: string) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ username, password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, message: data.message || 'Sign in failed. Please check your credentials.' };
      }
      setAuthenticated(true);
      setRole('admin');
      setUser(data.user);
      setUsingDefaultPassword(Boolean(data.usingDefaultPassword));
      return { ok: true };
    } catch {
      return { ok: false, message: 'Unable to reach the backend service.' };
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } finally {
      setAuthenticated(false);
      setRole('guest');
      setUser(null);
      setUsingDefaultPassword(false);
    }
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, message: data.message || 'Failed to update password.' };
      }
      setUsingDefaultPassword(false);
      return { ok: true, message: data.message || 'Administrator password updated.' };
    } catch {
      return { ok: false, message: 'Network error.' };
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        loading,
        authenticated,
        role,
        user,
        domain,
        usingDefaultPassword,
        authModalOpen,
        openAuthModal: () => setAuthModalOpen(true),
        closeAuthModal: () => setAuthModalOpen(false),
        refreshAuth,
        login,
        logout,
        changePassword,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
