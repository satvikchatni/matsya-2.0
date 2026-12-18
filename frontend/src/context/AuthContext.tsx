import axios from 'axios';
import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getTesterConfig } from './testerAuth';
import {
  clearAuthTokens,
  completeOnboardingSetup,
  fetchMyProfile,
  getAuthToken,
  loginAccount,
  saveAuthTokens,
  signupAccount,
  type AuthSessionOut,
  type UserProfileOut,
  type UserRole,
} from '../services/api';

interface AuthContextValue {
  user: UserProfileOut | null;
  loading: boolean;
  isAuthenticated: boolean;
  setupCompleted: boolean;
  login: (phoneNumber: string, password: string) => Promise<AuthSessionOut>;
  signup: (payload: {
    phone_number: string;
    password: string;
    full_name: string;
    role: UserRole;
  }) => Promise<AuthSessionOut>;
  completeSetup: (payload: {
    preferred_language: string;
    emergency_contact_1: { name: string; phone: string };
    emergency_contact_2: { name: string; phone: string };
  }) => Promise<UserProfileOut>;
  testerLogin: () => Promise<AuthSessionOut>;
  refreshProfile: () => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);
const USER_CACHE_KEY = 'matsya_user_profile';

// Clear any legacy localStorage auth profile without touching offline SOS outbox or preferences
if (typeof window !== 'undefined') {
  try {
    window.localStorage.removeItem(USER_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function readCachedUser(): UserProfileOut | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(USER_CACHE_KEY);
    return raw ? (JSON.parse(raw) as UserProfileOut) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(user: UserProfileOut | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (user) {
      window.sessionStorage.setItem(USER_CACHE_KEY, JSON.stringify(user));
    } else {
      window.sessionStorage.removeItem(USER_CACHE_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfileOut | null>(() =>
    getAuthToken() ? readCachedUser() : null,
  );
  const [loading, setLoading] = useState<boolean>(() => Boolean(getAuthToken()));

  const refreshProfile = useCallback(async () => {
    const token = getAuthToken();
    if (!token) {
      setUser(null);
      writeCachedUser(null);
      setLoading(false);
      return;
    }
    try {
      const profile = await fetchMyProfile();
      setUser(profile);
      writeCachedUser(profile);
    } catch (err) {
      // Only a rejected token signs out; being offline keeps the cached session.
      const status = axios.isAxiosError(err) ? err.response?.status : undefined;
      if (status === 401 || status === 403) {
        clearAuthTokens();
        setUser(null);
        writeCachedUser(null);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshProfile();
  }, [refreshProfile]);

  const login = useCallback(async (phoneNumber: string, password: string) => {
    const session = await loginAccount({ phone_number: phoneNumber, password });
    saveAuthTokens(session.access_token, session.refresh_token);
    setUser(session.user);
    writeCachedUser(session.user);
    return session;
  }, []);

  const signup = useCallback(
    async (payload: {
      phone_number: string;
      password: string;
      full_name: string;
      role: UserRole;
    }) => {
      const session = await signupAccount(payload);
      saveAuthTokens(session.access_token, session.refresh_token);
      setUser(session.user);
      writeCachedUser(session.user);
      return session;
    },
    [],
  );

  const completeSetup = useCallback(
    async (payload: {
      preferred_language: string;
      emergency_contact_1: { name: string; phone: string };
      emergency_contact_2: { name: string; phone: string };
    }) => {
      const updated = await completeOnboardingSetup(payload);
      setUser(updated);
      writeCachedUser(updated);
      return updated;
    },
    [],
  );

  // Dev/demo convenience: sign in as the configured tester account, creating it on first use.
  const testerLogin = useCallback(async (): Promise<AuthSessionOut> => {
    const cfg = getTesterConfig();
    if (!cfg) {
      throw new Error(
        'Tester account not configured. Set VITE_TESTER_PHONE and VITE_TESTER_PASSWORD in frontend/.env.local.',
      );
    }
    let session: AuthSessionOut;
    try {
      session = await loginAccount({ phone_number: cfg.phone, password: cfg.password });
    } catch (err) {
      // 401 = no such account (or wrong password). Try to create it; a 409 below means the
      // account exists with a different password, which we surface as-is.
      if (!axios.isAxiosError(err) || err.response?.status !== 401) throw err;
      session = await signupAccount({
        phone_number: cfg.phone,
        password: cfg.password,
        full_name: cfg.fullName,
        role: 'fisherman',
      });
    }
    saveAuthTokens(session.access_token, session.refresh_token);

    if (!session.setup_completed && cfg.contacts) {
      const updated = await completeOnboardingSetup({
        preferred_language: 'en',
        emergency_contact_1: cfg.contacts[0],
        emergency_contact_2: cfg.contacts[1],
      });
      setUser(updated);
      writeCachedUser(updated);
      return { ...session, setup_completed: true, user: updated };
    }

    setUser(session.user);
    writeCachedUser(session.user);
    return session;
  }, []);

  const logout = useCallback(() => {
    clearAuthTokens();
    setUser(null);
    writeCachedUser(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        isAuthenticated: Boolean(user && getAuthToken()),
        setupCompleted: Boolean(user?.setup_completed),
        login,
        signup,
        completeSetup,
        testerLogin,
        refreshProfile,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
