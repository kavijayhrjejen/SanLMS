import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import {
  Batch,
  BatchNotice,
  Lesson,
  LiveClass,
  MonthlyCardStatus,
  PaymentRecord,
  UserProfile,
} from '../types/lms';
import { useAuth } from './AuthContext';

interface StudentDashboardResponse {
  profile: UserProfile;
  enrolledBatches: Batch[];
  liveClasses: LiveClass[];
  notices: BatchNotice[];
  lessons: Lesson[];
  payments: PaymentRecord[];
}

interface StudentDataContextValue {
  profile: UserProfile | null;
  enrolledBatches: Batch[];
  liveClasses: LiveClass[];
  notices: BatchNotice[];
  lessons: Lesson[];
  payments: PaymentRecord[];
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  getCardStatus: (batchId: string, month?: string) => MonthlyCardStatus;
}

const StudentDataContext = createContext<StudentDataContextValue | null>(null);

export function StudentDataProvider({ children }: { children: React.ReactNode }) {
  const { user, siteSettings } = useAuth();
  const [data, setData] = useState<StudentDashboardResponse>({
    profile: user,
    enrolledBatches: [],
    liveClasses: [],
    notices: [],
    lessons: [],
    payments: [],
  } as StudentDashboardResponse);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!user || user.role !== 'student') return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<StudentDashboardResponse>('/api/student/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load portal data.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const getCardStatus = useCallback(
    (batchId: string, month: string = siteSettings.current_month): MonthlyCardStatus => {
      const matching = data.payments.filter(
        (p) => p.batch_id === batchId && p.month === month
      );
      if (matching.some((p) => p.status === 'approved')) return 'paid';
      if (matching.some((p) => p.status === 'pending')) return 'pending';
      return 'unpaid';
    },
    [data.payments, siteSettings.current_month]
  );

  return (
    <StudentDataContext.Provider
      value={{
        profile: data.profile || user,
        enrolledBatches: data.enrolledBatches,
        liveClasses: data.liveClasses,
        notices: data.notices,
        lessons: data.lessons,
        payments: data.payments,
        loading,
        error,
        refresh,
        getCardStatus,
      }}
    >
      {children}
    </StudentDataContext.Provider>
  );
}

export function useStudentData() {
  const ctx = useContext(StudentDataContext);
  if (!ctx) throw new Error('useStudentData must be used within StudentDataProvider');
  return ctx;
}
