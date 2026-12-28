import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [admin, setAdmin] = useState(null);
  const [loading, setLoading] = useState(true);
  const [needsSetup, setNeedsSetup] = useState(false);

  const checkSession = useCallback(async () => {
    setLoading(true);
    try {
      const statusRes = await api.get('/auth/status');
      setNeedsSetup(Boolean(statusRes.data?.needsSetup));

      if (statusRes.data?.needsSetup) {
        setAdmin(null);
        return;
      }

      const meRes = await api.get('/auth/me');
      setAdmin(meRes.data?.admin || null);
    } catch {
      setAdmin(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    if (res.data?.token) {
      localStorage.setItem('tiffin_token', res.data.token);
    }
    setAdmin(res.data.admin);
    setNeedsSetup(false);
    return res.data;
  };

  const setupAdmin = async (username, email, password) => {
    const res = await api.post('/auth/setup', { username, email, password });
    if (res.data?.token) {
      localStorage.setItem('tiffin_token', res.data.token);
    }
    setAdmin(res.data.admin);
    setNeedsSetup(false);
    return res.data;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      localStorage.removeItem('tiffin_token');
      setAdmin(null);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        admin,
        loading,
        needsSetup,
        isAuthenticated: Boolean(admin),
        login,
        setupAdmin,
        logout,
        checkSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}
