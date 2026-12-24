import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, refreshSession, setAccessToken } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(false);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    let active = true;
    const handleExpired = () => {
      setAccessToken(null);
      setUser(null);
      setAuthError('Your secure session expired. Please sign in again.');
    };
    window.addEventListener('vci:session-expired', handleExpired);
    refreshSession()
      .then(({ data }) => {
        if (!active) return;
        setAccessToken(data.data.accessToken);
        setUser(data.data.user);
      })
      .catch((error) => {
        if (active) {
          setAccessToken(null);
          setUser(null);
          if (error.response?.status === 401) {
            setAuthError('');
          } else {
            setAuthError('The secure session could not be restored. Check the API connection and try signing in again.');
          }
        }
      })
      .finally(() => { if (active) setReady(true); });
    return () => {
      active = false;
      window.removeEventListener('vci:session-expired', handleExpired);
    };
  }, []);

  const signIn = useCallback(async (loginId, password) => {
    setAuthError('');
    const { data } = await api.post('/auth/login', { loginId, password });
    setAccessToken(data.data.accessToken);
    setUser(data.data.user);
    return data.data.user;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setAccessToken(null);
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, ready, authError, signIn, signOut, setUser }), [user, ready, authError, signIn, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
}
