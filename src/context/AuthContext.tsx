import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  apiFetch,
  clearMemoryTokens,
  onSessionConflict,
  setMemoryTokens,
} from '../lib/api';
import { sanitizeAssetUrl } from '../lib/urlSafety';
import {
  SiteSettings,
  SystemConfigStatus,
  ToastMessage,
  UserProfile,
} from '../types/lms';

const SETTINGS_CACHE_KEY = 'lms_cached_site_settings_v1';

const EMPTY_SETTINGS: SiteSettings = {
  id: 1,
  site_name: '',
  logo_url: '',
  favicon_url: '',
  support_whatsapp: '',
  instructor_name: '',
  current_month: '',
  bank_details: {
    bankName: '',
    branchName: '',
    accountName: '',
    accountNumber: '',
    instructions: '',
  },
};

function readCachedSettings(): SiteSettings | null {
  try {
    const raw = window.localStorage.getItem(SETTINGS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SiteSettings>;
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      ...EMPTY_SETTINGS,
      ...parsed,
      bank_details: {
        ...EMPTY_SETTINGS.bank_details,
        ...(parsed.bank_details || {}),
      },
    };
  } catch {
    return null;
  }
}

function writeCachedSettings(settings: SiteSettings) {
  try {
    window.localStorage.setItem(SETTINGS_CACHE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

interface AuthContextValue {
  user: UserProfile | null;
  authLoading: boolean;
  settingsLoaded: boolean;
  siteSettings: SiteSettings;
  configStatus: SystemConfigStatus;
  login: (email: string, password: string) => Promise<UserProfile>;
  register: (payload: {
    fullName: string;
    email: string;
    password: string;
    phone: string;
    school: string;
    district: string;
  }) => Promise<{ message: string; studentCode?: string }>;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  setSiteSettingsLocal: (settings: SiteSettings) => void;
  toasts: ToastMessage[];
  pushToast: (message: string, tone?: ToastMessage['tone']) => void;
  dismissToast: (id: string) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();

  const [user, setUser] = useState<UserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [cachedInitial] = useState<SiteSettings | null>(() => readCachedSettings());
  const [siteSettings, setSiteSettings] = useState<SiteSettings>(
    () => cachedInitial || EMPTY_SETTINGS
  );
  const [settingsLoaded, setSettingsLoaded] = useState<boolean>(() => Boolean(cachedInitial));
  const [configStatus, setConfigStatus] = useState<SystemConfigStatus>({
    supabaseConfigured: true,
    r2Configured: true,
  });
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback((message: string, tone: ToastMessage['tone'] = 'default') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const setSiteSettingsLocal = useCallback((nextSettings: SiteSettings) => {
    setSiteSettings(nextSettings);
    setSettingsLoaded(true);
    writeCachedSettings(nextSettings);
  }, []);

  const refreshSettings = useCallback(async () => {
    try {
      const res = await apiFetch<{
        settings: SiteSettings;
        configStatus: SystemConfigStatus;
      }>('/api/public/settings');
      if (res.settings) {
        setSiteSettings(res.settings);
        writeCachedSettings(res.settings);
      }
      if (res.configStatus) setConfigStatus(res.configStatus);
    } catch {
      // Keep cached or empty settings on transient failure
    } finally {
      setSettingsLoaded(true);
    }
  }, []);

  const refreshSession = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/me');
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSettings();
    refreshSession();
  }, [refreshSettings, refreshSession]);

  // Single Device / Session Lock listener: immediately sign out and redirect
  useEffect(() => {
    return onSessionConflict(() => {
      setUser(null);
      clearMemoryTokens();
      navigate('/login?reason=logged_in_elsewhere', { replace: true });
    });
  }, [navigate]);

  // Sync browser tab title and favicon dynamically with White-Label Site Settings
  useEffect(() => {
    document.title = siteSettings.site_name || 'Learning Management System';
    const safeFavicon = sanitizeAssetUrl(siteSettings.favicon_url);
    const existingIcons = document.querySelectorAll<HTMLLinkElement>("link[rel~='icon']");
    if (safeFavicon) {
      if (existingIcons.length === 0) {
        const link = document.createElement('link');
        link.rel = 'icon';
        link.href = safeFavicon;
        document.head.appendChild(link);
      } else {
        existingIcons.forEach((link) => {
          link.href = safeFavicon;
        });
      }
    } else {
      existingIcons.forEach((link) => link.remove());
    }
  }, [siteSettings.site_name, siteSettings.favicon_url]);

  const login = useCallback(async (email: string, password: string) => {
    const res = await apiFetch<{
      user: UserProfile;
      accessToken: string;
      sessionToken: string;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setMemoryTokens(res.accessToken, res.sessionToken);
    setUser(res.user);
    return res.user;
  }, []);

  const register = useCallback(
    async (payload: {
      fullName: string;
      email: string;
      password: string;
      phone: string;
      school: string;
      district: string;
    }) => {
      return apiFetch<{ message: string; studentCode?: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on sign out
    }
    clearMemoryTokens();
    setUser(null);
    navigate('/login', { replace: true });
  }, [navigate]);

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        settingsLoaded,
        siteSettings,
        configStatus,
        login,
        register,
        logout,
        refreshSession,
        refreshSettings,
        setSiteSettingsLocal,
        toasts,
        pushToast,
        dismissToast,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
