import React from 'react';
import {
  BrowserRouter,
  Navigate,
  Outlet,
  Route,
  Routes,
} from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { StudentDataProvider } from './context/StudentDataContext';
import { AdminDataProvider } from './context/AdminDataContext';
import { AppShell } from './components/layout/AppShell';
import { LoginPage } from './pages/LoginPage';
import { StudentOverview } from './components/student/StudentOverview';
import { StudentClasses } from './components/student/StudentClasses';
import { StudentRecordings } from './components/student/StudentRecordings';
import { StudentLessonDetail } from './components/student/StudentLessonDetail';
import { StudentPayments } from './components/student/StudentPayments';
import { StudentTutes } from './components/student/StudentTutes';
import { AdminOverview } from './components/admin/AdminOverview';
import { AdminBatches } from './components/admin/AdminBatches';
import { AdminLessons } from './components/admin/AdminLessons';
import { AdminNotices } from './components/admin/AdminNotices';
import { AdminStudents } from './components/admin/AdminStudents';
import { AdminPayments } from './components/admin/AdminPayments';
import { AdminIncome } from './components/admin/AdminIncome';
import { AdminSettings } from './components/admin/AdminSettings';

function AuthLoadingScreen() {
  return (
    <div className="min-h-screen bg-[#F7F7F6] flex items-center justify-center p-6">
      <div className="text-xs font-mono uppercase tracking-widest text-neutral-500">
        Verifying session...
      </div>
    </div>
  );
}

function HomeRedirect() {
  const { user, authLoading } = useAuth();
  if (authLoading) return <AuthLoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace />;
}

function StudentLayout() {
  const { user, authLoading } = useAuth();
  if (authLoading) return <AuthLoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'student') return <Navigate to="/admin" replace />;

  return (
    <StudentDataProvider>
      <AppShell>
        <Outlet />
      </AppShell>
    </StudentDataProvider>
  );
}

function AdminLayout() {
  const { user, authLoading } = useAuth();
  if (authLoading) return <AuthLoadingScreen />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'admin') return <Navigate to="/dashboard" replace />;

  return (
    <AdminDataProvider>
      <AppShell>
        <Outlet />
      </AppShell>
    </AdminDataProvider>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/" element={<HomeRedirect />} />

          {/* Protected Student Portal Routes */}
          <Route element={<StudentLayout />}>
            <Route path="/dashboard" element={<StudentOverview />} />
            <Route path="/classes" element={<StudentClasses />} />
            <Route path="/recordings" element={<StudentRecordings />} />
            <Route path="/lessons/:id" element={<StudentLessonDetail />} />
            <Route path="/payments" element={<StudentPayments />} />
            <Route path="/tutes" element={<StudentTutes />} />
          </Route>

          {/* Protected Admin Console Routes */}
          <Route path="/admin" element={<AdminLayout />}>
            <Route index element={<AdminOverview />} />
            <Route path="batches" element={<AdminBatches />} />
            <Route path="lessons" element={<AdminLessons />} />
            <Route path="notices" element={<AdminNotices />} />
            <Route path="students" element={<AdminStudents />} />
            <Route path="payments" element={<AdminPayments />} />
            <Route path="income" element={<AdminIncome />} />
            <Route path="settings" element={<AdminSettings />} />
          </Route>

          <Route path="*" element={<HomeRedirect />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
