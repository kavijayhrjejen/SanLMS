import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import {
  Batch,
  BatchNotice,
  Lesson,
  LiveClass,
  PaymentRecord,
  SiteSettings,
  UserProfile,
} from '../types/lms';
import { useAuth } from './AuthContext';

interface AdminBootstrapResponse {
  siteSettings: SiteSettings;
  batches: Batch[];
  liveClasses: LiveClass[];
  notices: BatchNotice[];
  lessons: Lesson[];
  students: UserProfile[];
  payments: PaymentRecord[];
}

interface AdminDataContextValue {
  batches: Batch[];
  liveClasses: LiveClass[];
  notices: BatchNotice[];
  lessons: Lesson[];
  students: UserProfile[];
  payments: PaymentRecord[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

const AdminDataContext = createContext<AdminDataContextValue | null>(null);

export function AdminDataProvider({ children }: { children: React.ReactNode }) {
  const { user, setSiteSettingsLocal } = useAuth();
  const [batches, setBatches] = useState<Batch[]>([]);
  const [liveClasses, setLiveClasses] = useState<LiveClass[]>([]);
  const [notices, setNotices] = useState<BatchNotice[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [students, setStudents] = useState<UserProfile[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<AdminBootstrapResponse>('/api/admin/bootstrap');
      setBatches(res.batches || []);
      setLiveClasses(res.liveClasses || []);
      setNotices(res.notices || []);
      setLessons(res.lessons || []);
      setStudents(res.students || []);
      setPayments(res.payments || []);
      if (res.siteSettings) {
        setSiteSettingsLocal(res.siteSettings);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin console data.');
    } finally {
      setLoading(false);
    }
  }, [user, setSiteSettingsLocal]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return (
    <AdminDataContext.Provider
      value={{
        batches,
        liveClasses,
        notices,
        lessons,
        students,
        payments,
        loading,
        error,
        refresh,
      }}
    >
      {children}
    </AdminDataContext.Provider>
  );
}

export function useAdminData() {
  const ctx = useContext(AdminDataContext);
  if (!ctx) throw new Error('useAdminData must be used within AdminDataProvider');
  return ctx;
}
