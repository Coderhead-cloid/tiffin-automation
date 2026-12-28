import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import api from '../api/client';

const AuthContext = createContext(null);
const ADMIN_CACHE_KEY = 'tiffin_cached_admin';

function readCachedAdmin() {
  try {
    const raw = sessionStorage.getItem(ADMIN_CACHE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCachedAdmin(admin) {
  try {
    if (admin) sessionStorage.setItem(ADMIN_CACHE_KEY, JSON.stringify(admin));
    else sessionStorage.removeItem(ADMIN_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function AuthProvider({ children }) {
  const cached = readCachedAdmin();
  const [admin, setAdmin] = useState(cached);
  const [loading, setLoading] = useState(!cached);
  const [needsSetup, setNeedsSetup] = useState(false);

  const checkSession = useCallback(async () => {
    try {
      const meRes = await api.get('/auth/me');
      const nextAdmin = meRes.data?.admin || null;
      setAdmin(nextAdmin);
      setNeedsSetup(false);
      writeCachedAdmin(nextAdmin);
    } catch {
      setAdmin(null);
      writeCachedAdmin(null);
      try {
        const statusRes = await api.get('/auth/status');
        setNeedsSetup(Boolean(statusRes.data?.needsSetup));
      } catch {
        setNeedsSetup(false);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
  }, [checkSession]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    setAdmin(res.data.admin);
    writeCachedAdmin(res.data.admin);
    setNeedsSetup(false);
    return res.data;
  };

  const setupAdmin = async (username, email, password) => {
    const res = await api.post('/auth/setup', { username, email, password });
    setAdmin(res.data.admin);
    writeCachedAdmin(res.data.admin);
    setNeedsSetup(false);
    return res.data;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      writeCachedAdmin(null);
      sessionStorage.removeItem('tiffin_overview_cache');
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
