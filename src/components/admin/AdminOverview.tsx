import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Check,
  MessageCircle,
  Plus,
  Radio,
  RefreshCw,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAdminData } from '../../context/AdminDataContext';
import { apiFetch } from '../../lib/api';
import {
  buildSlipWhatsAppUrl,
  formatDateTimeIST,
  formatLKR,
} from '../../lib/urlSafety';
import { PaymentRecord } from '../../types/lms';
import {
  LiveIndicator,
  LiveStatusTag,
  PaymentStatusTag,
  SessionTypeTag,
} from '../shared/StatusBadge';

export function AdminOverview() {
  const { siteSettings, pushToast } = useAuth();
  const {
    students,
    batches,
    payments,
    liveClasses,
    notices,
    loading,
    error,
    refresh,
  } = useAdminData();

  const [justApprovedSlip, setJustApprovedSlip] = useState<PaymentRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-16 bg-white border border-[#E4E4E7] rounded-sm animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="h-24 bg-white border border-[#E4E4E7] rounded-sm animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white border border-[#D81B60] rounded-sm p-6 flex items-center justify-between gap-4">
        <span className="text-xs font-medium text-[#D81B60]">{error}</span>
        <button
          type="button"
          onClick={refresh}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] rounded-sm cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Retry</span>
        </button>
      </div>
    );
  }

  const pendingSlips = payments.filter((p) => p.status === 'pending');
  const activeStudents = students.filter((s) => s.status === 'active').length;
  const activeBatches = batches.filter((b) => b.active).length;
  const upcomingLive = liveClasses.filter(
    (lc) => lc.status !== 'cancelled' && lc.status !== 'completed'
  );
  const liveNowCount = upcomingLive.filter((lc) => lc.is_live_now).length;

  const handleQuickApprove = async (slip: PaymentRecord) => {
    setBusyId(slip.id);
    try {
      await apiFetch(`/api/admin/payments/${encodeURIComponent(slip.id)}/approve`, {
        method: 'POST',
      });
      setJustApprovedSlip(slip);
      pushToast(`Approved ${slip.student_name}'s payment for ${slip.batch_name}`, 'success');
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Approval failed', 'warning');
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleLive = async (id: string, currentLive: boolean) => {
    setBusyId(id);
    try {
      await apiFetch(`/api/admin/live-classes/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_live_now: !currentLive }),
      });
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to update live status', 'warning');
    } finally {
      setBusyId(null);
    }
  };

  const approvedWhatsAppUrl = justApprovedSlip
    ? buildSlipWhatsAppUrl({
        phone: justApprovedSlip.student_phone || '',
        studentName: justApprovedSlip.student_name || 'Student',
        batchName: justApprovedSlip.batch_name || 'Batch',
        month: justApprovedSlip.month,
        status: 'approved',
        siteName: siteSettings.site_name,
      })
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E4E4E7]">
        <div>
          <p className="text-xs font-medium text-neutral-500">
            {siteSettings.site_name} · {siteSettings.current_month} Term
          </p>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0A0A0A] mt-0.5">
            Academy Operations Overview
          </h2>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/admin/batches"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Schedule Live Class</span>
          </Link>
          <Link
            to="/admin/notices"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-[#E4E4E7] hover:border-[#0A0A0A] text-[#0A0A0A] rounded-sm transition-colors whitespace-nowrap"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Post Notice ({notices.length})</span>
          </Link>
        </div>
      </div>

      {/* 1-Click WhatsApp Notification Banner after Quick Approval */}
      {justApprovedSlip && approvedWhatsAppUrl && (
        <div className="bg-[#0A0A0A] text-white border-l-4 border-[#F4C400] rounded-sm p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-semibold text-[#F4C400]">
              Payment Approved — {justApprovedSlip.student_name}
            </p>
            <p className="text-neutral-300 mt-0.5">
              {justApprovedSlip.batch_name} ({justApprovedSlip.month}) is now active. Send instant WhatsApp confirmation:
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={approvedWhatsAppUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-[#F4C400] text-[#0A0A0A] hover:bg-[#e5b800] rounded-sm whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Notify on WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => setJustApprovedSlip(null)}
              className="px-2.5 py-2 text-xs text-neutral-400 hover:text-white cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* 4-Column Summary Metrics */}
      <section
        className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E4E4E7] rounded-sm divide-y lg:divide-y-0 divide-x divide-[#E4E4E7]"
        aria-label="Admin summary metrics"
      >
        <Link to="/admin/students" className="block p-4 sm:p-5 hover:bg-[#F7F7F6]/60 transition-colors">
          <p className="text-xs font-medium text-neutral-500">Total Students</p>
          <p className="text-2xl font-bold text-[#0A0A0A] mt-1.5 tabular-nums">{students.length}</p>
          <p className="text-xs text-neutral-500 mt-1 tabular-nums">
            {activeStudents} active · {students.length - activeStudents} pending/blocked
          </p>
        </Link>

        <Link to="/admin/payments" className="block p-4 sm:p-5 hover:bg-[#F7F7F6]/60 transition-colors">
          <p className="text-xs font-medium text-neutral-500">Pending Slips</p>
          <p className="text-2xl font-bold text-[#D81B60] mt-1.5 tabular-nums">
            {pendingSlips.length}
          </p>
          <p className="text-xs text-neutral-500 mt-1">Awaiting bank slip verification</p>
        </Link>

        <Link to="/admin/batches" className="block p-4 sm:p-5 hover:bg-[#F7F7F6]/60 transition-colors">
          <p className="text-xs font-medium text-neutral-500">Active Batches</p>
          <p className="text-2xl font-bold text-[#0A0A0A] mt-1.5 tabular-nums">{activeBatches}</p>
          <p className="text-xs text-neutral-500 mt-1">Running classes & courses</p>
        </Link>

        <Link to="/admin/batches" className="block p-4 sm:p-5 hover:bg-[#F7F7F6]/60 transition-colors">
          <p className="text-xs font-medium text-neutral-500">Upcoming Live Sessions</p>
          <p className="text-2xl font-bold text-[#0A0A0A] mt-1.5 tabular-nums">
            {upcomingLive.length}
          </p>
          <p className="text-xs text-neutral-500 mt-1 tabular-nums">
            {liveNowCount} live right now
          </p>
        </Link>
      </section>

      {/* Two-Column Actionable Operational Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-7 bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#0A0A0A]">Pending Bank Slips</h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Approve directly or open Verification to inspect the uploaded receipt
              </p>
            </div>
            <Link
              to="/admin/payments"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A0A0A] hover:text-[#D81B60] whitespace-nowrap"
            >
              <span>Review All</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {pendingSlips.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-500">
              No pending payment slips awaiting verification.
            </div>
          ) : (
            <div className="divide-y divide-[#E4E4E7]">
              {pendingSlips.slice(0, 5).map((slip) => (
                <div
                  key={slip.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7F7F6]/60"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-semibold text-[#0A0A0A]">{slip.student_name}</span>
                      <span className="text-neutral-400">·</span>
                      <span className="font-mono text-[11px] text-neutral-500 tabular-nums">
                        {slip.student_code}
                      </span>
                    </div>
                    <p className="text-xs text-neutral-600 mt-0.5 tabular-nums">
                      {slip.batch_name} · {slip.month} ·{' '}
                      <span className="font-mono font-semibold text-[#0A0A0A]">
                        {formatLKR(slip.amount)}
                      </span>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <PaymentStatusTag status={slip.status} />
                    <button
                      type="button"
                      disabled={busyId === slip.id}
                      onClick={() => handleQuickApprove(slip)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 disabled:opacity-50 rounded-sm transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Approve</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-5 bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#0A0A0A]">Scheduled Live Sessions</h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Flexible regular, extra, and rescheduled sessions
              </p>
            </div>
            <Link
              to="/admin/batches"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A0A0A] hover:text-[#D81B60] whitespace-nowrap"
            >
              <span>Manage</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {upcomingLive.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-500">
              No upcoming sessions scheduled.
            </div>
          ) : (
            <div className="divide-y divide-[#E4E4E7]">
              {upcomingLive.slice(0, 5).map((session) => (
                <div key={session.id} className="px-5 py-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <SessionTypeTag type={session.session_type} />
                      <LiveStatusTag status={session.status} />
                      <span className="text-[11px] font-semibold text-neutral-500">
                        {session.batch_name}
                      </span>
                    </div>
                    {session.is_live_now && <LiveIndicator label="LIVE NOW" />}
                  </div>
                  <p className="text-xs font-semibold text-[#0A0A0A] leading-snug">
                    {session.title}
                  </p>
                  <div className="flex items-center justify-between gap-2 pt-0.5">
                    <span className="text-[11px] text-neutral-500 tabular-nums">
                      {formatDateTimeIST(session.scheduled_at)}
                    </span>
                    <button
                      type="button"
                      disabled={busyId === session.id}
                      onClick={() => handleToggleLive(session.id, session.is_live_now)}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                        session.is_live_now
                          ? 'border border-[#D81B60] text-[#D81B60] hover:bg-[#D81B60] hover:text-white'
                          : 'bg-[#0A0A0A] text-white hover:bg-neutral-800'
                      }`}
                    >
                      <Radio className="w-3 h-3" />
                      <span>{session.is_live_now ? 'End Live' : 'Set Live'}</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
