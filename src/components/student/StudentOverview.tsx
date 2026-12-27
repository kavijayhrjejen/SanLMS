import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  Calendar,
  Clock,
  ExternalLink,
  FileText,
  Play,
  RefreshCw,
  User,
  Video,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStudentData } from '../../context/StudentDataContext';
import {
  formatDateTimeIST,
  formatShortDate,
  sanitizeExternalUrl,
} from '../../lib/urlSafety';
import { LiveClass } from '../../types/lms';
import {
  LiveIndicator,
  LiveStatusTag,
  SessionTypeTag,
  TuteDispatchTag,
} from '../shared/StatusBadge';
import { LiveJoinModal } from '../shared/LiveJoinModal';

export function StudentOverview() {
  const { siteSettings } = useAuth();
  const {
    profile,
    enrolledBatches,
    liveClasses,
    notices,
    lessons,
    loading,
    error,
    refresh,
    getCardStatus,
  } = useStudentData();

  const [joiningSession, setJoiningSession] = useState<LiveClass | null>(null);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-20 bg-white border border-[#E4E4E7] rounded-sm animate-pulse" />
        <div className="h-44 bg-[#0A0A0A]/90 rounded-sm animate-pulse" />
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
        <div className="text-xs text-[#D81B60] font-medium">{error}</div>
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

  // Primary featured session: prioritize live now, then next non-cancelled scheduled/rescheduled
  const activeOrUpcoming = liveClasses
    .filter((lc) => lc.status !== 'cancelled' && lc.status !== 'completed')
    .sort((a, b) => {
      if (a.is_live_now !== b.is_live_now) return Number(b.is_live_now) - Number(a.is_live_now);
      return new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime();
    });

  const primarySession = activeOrUpcoming[0] ?? null;

  // All non-completed sessions (including rescheduled & cancelled so students see updates)
  const visibleSchedule = liveClasses.filter((lc) => lc.status !== 'completed');

  const recentTutes = lessons.filter((l) => Boolean(l.drive_tute_url)).slice(0, 5);

  const paidBatchCount = enrolledBatches.filter(
    (b) => getCardStatus(b.id) === 'paid'
  ).length;

  const safeTrackingUrl = sanitizeExternalUrl(profile?.tute_tracking_url);

  return (
    <div className="space-y-6">
      {/* Batch Notice Board Banner (strictly enrolled batches only) */}
      {notices.length > 0 && (
        <section
          aria-label="Batch Notices"
          className="bg-[#0A0A0A] text-white border border-[#0A0A0A] rounded-sm overflow-hidden"
        >
          <div className="px-4 py-2 bg-[#F4C400] text-[#0A0A0A] flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-[0.08em]">
            <span className="inline-flex items-center gap-1.5">
              <Bell className="w-3.5 h-3.5" />
              <span>Batch Notice Board</span>
            </span>
            <span className="font-mono tabular-nums">
              {notices.length} {notices.length === 1 ? 'Announcement' : 'Announcements'}
            </span>
          </div>
          <div className="divide-y divide-neutral-800">
            {notices.slice(0, 3).map((notice) => (
              <div
                key={notice.id}
                className="px-4 py-3 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1.5"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-[#F4C400] mr-2">
                    {notice.batch_name}
                  </span>
                  <span className="text-xs font-semibold text-white">
                    {notice.title}
                  </span>
                  <p className="text-xs text-neutral-300 mt-0.5 leading-relaxed">
                    {notice.message}
                  </p>
                </div>
                <span className="text-[11px] font-mono text-neutral-500 whitespace-nowrap shrink-0 tabular-nums">
                  {formatShortDate(notice.created_at)}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Greeting & Enrolled Batches Context Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E4E4E7]">
        <div>
          <p className="text-xs font-medium text-neutral-500">
            {profile?.school || siteSettings.site_name}
          </p>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-[#0A0A0A] mt-0.5">
            {profile?.full_name}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-600 mt-1.5">
            <span className="font-mono text-[#0A0A0A] font-medium tabular-nums">
              {profile?.student_code || profile?.email}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              Enrolled:{' '}
              {enrolledBatches.length > 0
                ? enrolledBatches.map((b) => b.name).join(', ')
                : 'No batches assigned yet'}
            </span>
          </div>
        </div>
        <Link
          to="/recordings"
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold bg-[#0A0A0A] text-white hover:bg-neutral-800 rounded-sm transition-colors whitespace-nowrap shrink-0"
        >
          <Play className="w-3.5 h-3.5 text-[#F4C400]" />
          <span>Open Recordings</span>
        </Link>
      </div>

      {/* Prominent Targeted Live Class Card */}
      {primarySession ? (
        <section
          className="bg-[#0A0A0A] text-white border-l-4 border-[#D81B60] rounded-sm p-5 sm:p-6"
          aria-label="Targeted Live Class"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                {primarySession.is_live_now ? (
                  <LiveIndicator label="LIVE NOW" />
                ) : (
                  <span className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#F4C400]">
                    NEXT SESSION
                  </span>
                )}
                <SessionTypeTag type={primarySession.session_type} />
                <LiveStatusTag status={primarySession.status} />
                <span className="text-neutral-600" aria-hidden="true">/</span>
                <span className="text-xs font-medium text-neutral-300">
                  {primarySession.batch_name}
                </span>
              </div>

              <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white leading-snug">
                {primarySession.title}
              </h3>

              {primarySession.topic && (
                <p className="text-xs sm:text-sm text-neutral-400 max-w-2xl">
                  {primarySession.topic}
                </p>
              )}

              {primarySession.status === 'rescheduled' && (
                <div className="text-xs space-y-0.5 pt-1">
                  {primarySession.original_scheduled_at && (
                    <p className="text-neutral-500 line-through tabular-nums">
                      Previously: {formatDateTimeIST(primarySession.original_scheduled_at)}
                    </p>
                  )}
                  {primarySession.change_note && (
                    <p className="text-[#F4C400] font-medium">
                      Note: {primarySession.change_note}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-1 text-xs text-neutral-300 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-neutral-400" />
                  {formatDateTimeIST(primarySession.scheduled_at)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-neutral-400" />
                  {primarySession.duration_minutes} min
                </span>
                {primarySession.instructor && (
                  <span className="inline-flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-neutral-400" />
                    {primarySession.instructor}
                  </span>
                )}
              </div>
            </div>

            <div className="flex sm:flex-row lg:flex-col items-stretch sm:items-center lg:items-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setJoiningSession(primarySession)}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-xs font-bold uppercase tracking-wide bg-[#F4C400] text-[#0A0A0A] hover:bg-[#e5b800] rounded-sm transition-colors cursor-pointer whitespace-nowrap"
              >
                <Video className="w-4 h-4" />
                <span>Join Class</span>
              </button>
              <span className="text-[11px] text-neutral-400 text-center lg:text-right">
                {primarySession.platform} · {primarySession.batch_name}
              </span>
            </div>
          </div>
        </section>
      ) : (
        <section className="bg-[#0A0A0A] text-white border-l-4 border-[#D81B60] rounded-sm p-5 sm:p-6">
          <p className="text-xs uppercase tracking-[0.08em] text-[#F4C400] font-semibold">
            Live Schedule
          </p>
          <h3 className="text-base font-semibold mt-1">
            No upcoming live sessions scheduled for your enrolled batches
          </h3>
          <p className="text-xs text-neutral-400 mt-1">
            Regular, Extra, Revision, and Paper Discussion sessions assigned to your batch will appear here automatically.
          </p>
        </section>
      )}

      {/* 4-Column Hairline-Bordered Metrics Row */}
      <section
        className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-[#E4E4E7] rounded-sm divide-y lg:divide-y-0 divide-x divide-[#E4E4E7]"
        aria-label="Academic summary metrics"
      >
        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-neutral-500">Active Batches</p>
          <p className="text-2xl font-bold text-[#0A0A0A] mt-1.5 tabular-nums">
            {enrolledBatches.length}
          </p>
          <p className="text-xs text-neutral-500 mt-1 tabular-nums">
            {paidBatchCount} of {enrolledBatches.length} paid for {siteSettings.current_month}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-neutral-500">Recorded Lessons</p>
          <p className="text-2xl font-bold text-[#0A0A0A] mt-1.5 tabular-nums">
            {lessons.length}
          </p>
          <p className="text-xs text-neutral-500 mt-1">
            Accessible across enrolled batches
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-neutral-500">Last Paper Score</p>
          <p className="text-2xl font-bold text-[#0A0A0A] mt-1.5 tabular-nums">
            {profile?.last_paper_score != null ? `${profile.last_paper_score}%` : '—'}
          </p>
          <p className="text-xs text-neutral-500 mt-1 tabular-nums">
            {profile?.last_paper_rank != null
              ? `Batch Rank #${profile.last_paper_rank}`
              : 'No paper marks recorded yet'}
          </p>
        </div>

        <div className="p-4 sm:p-5">
          <p className="text-xs font-medium text-neutral-500">Tute Dispatch</p>
          <div className="mt-2">
            <TuteDispatchTag
              status={profile?.tute_dispatch_status || 'not_dispatched'}
            />
          </div>
          {safeTrackingUrl ? (
            <a
              href={safeTrackingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs font-medium text-[#D81B60] hover:underline mt-2"
            >
              <span>Open Tracking Link</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          ) : (
            <p className="text-xs text-neutral-500 mt-1.5">
              {siteSettings.current_month} printed pack
            </p>
          )}
        </div>
      </section>

      {/* Two-Column Split: Flexible Class Schedule & Recent PDF Tutes */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Flexible Schedule (Regular, Extra, Rescheduled, Cancelled) */}
        <section className="lg:col-span-7 bg-white border border-[#E4E4E7] rounded-sm">
          <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#0A0A0A]">
                Upcoming Sessions & Schedule Updates
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Regular, Extra, Rescheduled, and Cancelled classes for your enrolled batches
              </p>
            </div>
            <Link
              to="/classes"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A0A0A] hover:text-[#D81B60] whitespace-nowrap"
            >
              <span>My Classes</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {visibleSchedule.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-500">
              No scheduled sessions for your batches right now.
            </div>
          ) : (
            <div className="divide-y divide-[#E4E4E7]">
              {visibleSchedule.map((session) => {
                const isCancelled = session.status === 'cancelled';
                const isRescheduled = session.status === 'rescheduled';
                return (
                  <div
                    key={session.id}
                    className={`px-5 py-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 ${
                      isCancelled ? 'bg-[#F7F7F6] opacity-70' : 'hover:bg-[#F7F7F6]/60'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <SessionTypeTag type={session.session_type} />
                        <LiveStatusTag status={session.status} />
                        {session.is_live_now && !isCancelled && (
                          <LiveIndicator label="LIVE NOW" />
                        )}
                        <span className="text-xs font-medium text-neutral-600">
                          {session.batch_name}
                        </span>
                      </div>

                      <h4
                        className={`text-sm font-semibold ${
                          isCancelled
                            ? 'text-neutral-500 line-through'
                            : 'text-[#0A0A0A]'
                        }`}
                      >
                        {session.title}
                      </h4>

                      <div className="text-xs tabular-nums space-y-0.5">
                        {isRescheduled && session.original_scheduled_at && (
                          <p className="text-neutral-400 line-through">
                            Was: {formatDateTimeIST(session.original_scheduled_at)}
                          </p>
                        )}
                        <p
                          className={
                            isRescheduled
                              ? 'font-semibold text-[#D81B60]'
                              : isCancelled
                                ? 'text-neutral-500'
                                : 'text-neutral-600'
                          }
                        >
                          {isRescheduled ? 'New Time: ' : ''}
                          {formatDateTimeIST(session.scheduled_at)} · {session.duration_minutes}m
                        </p>
                      </div>

                      {session.change_note && (
                        <p className="text-xs text-neutral-700 bg-[#F7F7F6] border-l-2 border-[#D81B60] pl-2.5 py-1 mt-1">
                          {session.change_note}
                        </p>
                      )}
                    </div>

                    {!isCancelled && (
                      <button
                        type="button"
                        onClick={() => setJoiningSession(session)}
                        className="px-3 py-1.5 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0 self-start"
                      >
                        {session.is_live_now ? 'Join Now' : 'Details'}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Right: Recent Google Drive PDF Tutes */}
        <section className="lg:col-span-5 bg-white border border-[#E4E4E7] rounded-sm">
          <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#0A0A0A]">
                Recent PDF Tutes
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Google Drive view-only study packs
              </p>
            </div>
            <Link
              to="/tutes"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#0A0A0A] hover:text-[#D81B60] whitespace-nowrap"
            >
              <span>All Tutes</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {recentTutes.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-500">
              No PDF tutes linked for your batches yet.
            </div>
          ) : (
            <div className="divide-y divide-[#E4E4E7]">
              {recentTutes.map((lesson) => {
                const safeDrive = sanitizeExternalUrl(lesson.drive_tute_url);
                return (
                  <div
                    key={lesson.id}
                    className="px-5 py-3.5 flex items-start justify-between gap-3 hover:bg-[#F7F7F6]/60"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0A0A0A] truncate">
                        {lesson.tute_title || lesson.title}
                      </p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-neutral-500 mt-1 tabular-nums">
                        <span>{lesson.batch_name}</span>
                        <span aria-hidden="true">·</span>
                        <span>{lesson.month}</span>
                        {lesson.tute_pages > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{lesson.tute_pages} pages</span>
                          </>
                        )}
                      </div>
                    </div>
                    {safeDrive && (
                      <a
                        href={safeDrive}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-[#E4E4E7] hover:border-[#0A0A0A] rounded-sm text-[#0A0A0A] transition-colors whitespace-nowrap shrink-0"
                      >
                        <FileText className="w-3.5 h-3.5 text-[#D81B60]" />
                        <span>Open PDF</span>
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <LiveJoinModal session={joiningSession} onClose={() => setJoiningSession(null)} />
    </div>
  );
}
