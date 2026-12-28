import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import {
  Bell,
  BookOpen,
  CreditCard,
  FileCheck2,
  FileText,
  GraduationCap,
  Layers,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  PlaySquare,
  Settings,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { sanitizeAssetUrl, sanitizeExternalUrl } from '../../lib/urlSafety';

interface NavItem {
  to: string;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
  matchPaths?: string[];
}

const STUDENT_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard },
  { to: '/classes', label: 'My Classes', shortLabel: 'Classes', icon: Layers },
  {
    to: '/recordings',
    label: 'Recordings',
    shortLabel: 'Lessons',
    icon: PlaySquare,
    matchPaths: ['/recordings', '/lessons'],
  },
  { to: '/payments', label: 'Class Cards & Fees', shortLabel: 'Payments', icon: CreditCard },
  { to: '/tutes', label: 'Tutes & Schedule', shortLabel: 'Tutes', icon: FileText },
];

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: 'Overview', shortLabel: 'Overview', icon: LayoutDashboard },
  { to: '/admin/batches', label: 'Batches & Live', shortLabel: 'Batches', icon: Layers },
  { to: '/admin/lessons', label: 'Lessons & Tutes', shortLabel: 'Lessons', icon: BookOpen },
  { to: '/admin/notices', label: 'Notice Board', shortLabel: 'Notices', icon: Bell },
  { to: '/admin/students', label: 'Students', shortLabel: 'Students', icon: Users },
  { to: '/admin/payments', label: 'Slip Verification', shortLabel: 'Payments', icon: FileCheck2 },
  { to: '/admin/income', label: 'Income & Reports', shortLabel: 'Income', icon: Wallet },
  { to: '/admin/settings', label: 'Site Settings', shortLabel: 'Settings', icon: Settings },
];

const MOBILE_ADMIN_NAV: NavItem[] = [
  ADMIN_NAV[0], // Overview
  ADMIN_NAV[1], // Batches & Live
  ADMIN_NAV[4], // Students
  ADMIN_NAV[5], // Payments
  ADMIN_NAV[6], // Income
];

function getPageTitle(pathname: string, role: 'student' | 'admin'): string {
  if (role === 'student') {
    if (pathname.startsWith('/classes')) return 'My Enrolled Classes';
    if (pathname.startsWith('/recordings') || pathname.startsWith('/lessons'))
      return 'Recorded Lessons & Tutes';
    if (pathname.startsWith('/payments')) return 'Class Cards & Bank Payments';
    if (pathname.startsWith('/tutes')) return 'Schedule & PDF Tutes';
    return 'Student Overview';
  }
  if (pathname.startsWith('/admin/batches')) return 'Batches & Flexible Live Schedule';
  if (pathname.startsWith('/admin/lessons')) return 'Lessons & Tutes Manager';
  if (pathname.startsWith('/admin/notices')) return 'Batch Notice Board';
  if (pathname.startsWith('/admin/students')) return 'Student Directory & Access';
  if (pathname.startsWith('/admin/payments')) return 'Payment Slip Verification';
  if (pathname.startsWith('/admin/income')) return 'Income & Payment Reports';
  if (pathname.startsWith('/admin/settings')) return 'Site Settings';
  return 'Academy Operations';
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, siteSettings, logout, toasts, dismissToast } = useAuth();
  const location = useLocation();
  const [logoError, setLogoError] = useState(false);

  const safeLogoUrl = sanitizeAssetUrl(siteSettings.logo_url);
  const safeWhatsAppUrl = sanitizeExternalUrl(siteSettings.support_whatsapp);

  useEffect(() => {
    setLogoError(false);
  }, [siteSettings.logo_url]);

  if (!user) return null;

  const isAdmin = user.role === 'admin';
  const navItems = isAdmin ? ADMIN_NAV : STUDENT_NAV;
  const mobileNavItems = isAdmin ? MOBILE_ADMIN_NAV : STUDENT_NAV;

  const initials = siteSettings.site_name
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const userInitials = user.full_name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const isNavActive = (item: NavItem) => {
    if (item.to === '/admin') return location.pathname === '/admin';
    if (item.to === '/dashboard') return location.pathname === '/dashboard';
    if (item.matchPaths) {
      return item.matchPaths.some((p) => location.pathname.startsWith(p));
    }
    return location.pathname.startsWith(item.to);
  };

  const pageTitle = getPageTitle(location.pathname, user.role);

  return (
    <div className="min-h-[100dvh] w-full overflow-x-clip bg-[#F7F7F6] text-[#0A0A0A] flex">
      {/* Desktop Fixed Left Sidebar (w-60, solid #0A0A0A) */}
      <aside className="hidden md:flex md:flex-col md:fixed md:inset-y-0 md:left-0 w-60 bg-[#0A0A0A] text-white z-30 border-r border-neutral-900">
        {/* Brand Header */}
        <div className="px-5 py-5 border-b border-neutral-800/90">
          <div className="flex items-center gap-3">
            {safeLogoUrl && !logoError ? (
              <img
                src={safeLogoUrl}
                alt={`${siteSettings.site_name} logo`}
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-8 h-8 object-contain bg-white rounded-sm p-0.5 shrink-0"
              />
            ) : (
              <div className="w-8 h-8 bg-[#F4C400] text-[#0A0A0A] rounded-sm flex items-center justify-center font-bold text-xs tracking-tight shrink-0">
                {initials || 'LMS'}
              </div>
            )}
            <div className="min-w-0">
              <div className="text-sm font-bold tracking-tight text-white truncate min-h-[20px]">
                {siteSettings.site_name}
              </div>
              <div className="text-[11px] text-neutral-400 truncate">
                {isAdmin ? 'Admin Console' : 'Student Portal'}
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Links */}
        <nav className="flex-1 py-4 px-2.5 space-y-1 overflow-y-auto" aria-label="Main navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = isNavActive(item);
            return (
              <Link
                key={item.to}
                to={item.to}
                className={`relative w-full flex items-center gap-3 px-3 py-2.5 text-[13px] font-medium rounded-sm transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-white/[0.08] text-white'
                    : 'text-neutral-400 hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-1.5 bottom-1.5 w-[3px] bg-[#F4C400]"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#F4C400]' : 'text-neutral-400'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Sidebar Footer: Direct WhatsApp Support + Profile + Sign Out (No Role Switcher) */}
        <div className="p-3.5 border-t border-neutral-800/90 space-y-3">
          {!isAdmin && safeWhatsAppUrl && (
            <a
              href={safeWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2.5 px-3 py-2 bg-white/[0.05] hover:bg-white/[0.1] border border-neutral-800 rounded-sm text-xs text-neutral-200 transition-colors"
            >
              <MessageCircle className="w-3.5 h-3.5 text-[#F4C400] shrink-0" />
              <span className="font-medium truncate">WhatsApp Support</span>
            </a>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-sm bg-neutral-800 border border-neutral-700 flex items-center justify-center text-xs font-semibold text-white shrink-0">
                {userInitials || 'US'}
              </div>
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate">
                  {user.full_name}
                </div>
                <div className="text-[11px] font-mono text-neutral-400 truncate tabular-nums">
                  {isAdmin ? 'Academy Admin' : user.student_code || user.email}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              aria-label="Sign out"
              className="p-1.5 text-neutral-400 hover:text-[#F4C400] rounded-sm transition-colors cursor-pointer shrink-0"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 flex flex-col min-w-0 md:pl-60">
        {/* Top Header Bar */}
        <header className="sticky top-0 z-20 h-14 bg-white border-b border-[#E4E4E7] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex md:hidden items-center gap-2 shrink-0">
              {safeLogoUrl && !logoError ? (
                <img
                  src={safeLogoUrl}
                  alt={`${siteSettings.site_name} logo`}
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="w-7 h-7 object-contain bg-white border border-[#E4E4E7] rounded-sm p-0.5 shrink-0"
                />
              ) : (
                <div className="w-7 h-7 bg-[#0A0A0A] text-[#F4C400] rounded-sm flex items-center justify-center font-bold text-[11px]">
                  {initials || 'LMS'}
                </div>
              )}
            </div>
            <h1 className="text-sm sm:text-base font-semibold tracking-tight text-[#0A0A0A] truncate">
              {pageTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <div className="hidden lg:flex items-center gap-2 text-xs text-neutral-500 whitespace-nowrap">
              <GraduationCap className="w-3.5 h-3.5 text-neutral-400" />
              <span>Term: {siteSettings.current_month}</span>
            </div>

            {isAdmin && (
              <>
                <Link
                  to="/admin/lessons"
                  className={`md:hidden p-2 rounded-sm border transition-colors ${
                    location.pathname.startsWith('/admin/lessons')
                      ? 'bg-[#0A0A0A] text-[#F4C400] border-[#0A0A0A]'
                      : 'bg-white text-[#0A0A0A] border-[#E4E4E7]'
                  }`}
                  aria-label="Lessons and Tutes"
                >
                  <BookOpen className="w-4 h-4" />
                </Link>
                <Link
                  to="/admin/notices"
                  className={`md:hidden p-2 rounded-sm border transition-colors ${
                    location.pathname.startsWith('/admin/notices')
                      ? 'bg-[#0A0A0A] text-[#F4C400] border-[#0A0A0A]'
                      : 'bg-white text-[#0A0A0A] border-[#E4E4E7]'
                  }`}
                  aria-label="Notice Board"
                >
                  <Bell className="w-4 h-4" />
                </Link>
                <Link
                  to="/admin/settings"
                  className={`md:hidden p-2 rounded-sm border transition-colors ${
                    location.pathname.startsWith('/admin/settings')
                      ? 'bg-[#0A0A0A] text-[#F4C400] border-[#0A0A0A]'
                      : 'bg-white text-[#0A0A0A] border-[#E4E4E7]'
                  }`}
                  aria-label="Site Settings"
                >
                  <Settings className="w-4 h-4" />
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={logout}
              className="md:hidden p-2 rounded-sm border border-[#E4E4E7] text-[#0A0A0A] hover:border-[#0A0A0A] cursor-pointer"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Sticky Bottom Navigation Bar (5 items, solid #0A0A0A, #F4C400 active + top indicator border) */}
      <nav
        className="md:hidden fixed bottom-0 inset-x-0 z-30 min-h-16 pb-[env(safe-area-inset-bottom)] bg-[#0A0A0A] border-t border-neutral-800 grid grid-cols-5"
        aria-label="Mobile navigation"
      >
        {mobileNavItems.map((item) => {
          const Icon = item.icon;
          const active = isNavActive(item);
          return (
            <Link
              key={item.to}
              to={item.to}
              className={`relative flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? 'text-[#F4C400] border-t-2 border-[#F4C400]'
                  : 'text-neutral-400 border-t-2 border-transparent hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="text-[10px] font-medium leading-none tracking-tight whitespace-nowrap">
                {item.shortLabel}
              </span>
            </Link>
          );
        })}
      </nav>

      {/* Toast Notification Stack */}
      {toasts.length > 0 && (
        <div
          className="fixed bottom-20 md:bottom-6 right-4 sm:right-6 z-50 flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] sm:w-auto"
          aria-live="polite"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`flex items-center justify-between gap-3 px-4 py-3 rounded-sm border text-xs font-medium shadow-sm ${
                toast.tone === 'warning'
                  ? 'bg-[#0A0A0A] text-white border-[#D81B60]'
                  : 'bg-[#0A0A0A] text-white border-neutral-800'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    toast.tone === 'warning' ? 'bg-[#D81B60]' : 'bg-[#F4C400]'
                  }`}
                  aria-hidden="true"
                />
                <span className="leading-snug">{toast.message}</span>
              </div>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="text-neutral-400 hover:text-white cursor-pointer shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
