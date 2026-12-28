import React, { useState } from 'react';
import { Calendar, ExternalLink, FileText, Package, Search } from 'lucide-react';
import { useStudentData } from '../../context/StudentDataContext';
import {
  formatDateTimeIST,
  formatShortDate,
  sanitizeExternalUrl,
} from '../../lib/urlSafety';
import {
  LiveStatusTag,
  SessionTypeTag,
  TuteDispatchTag,
} from '../shared/StatusBadge';

export function StudentTutes() {
  const { profile, liveClasses, lessons } = useStudentData();
  const [search, setSearch] = useState('');

  const tuteLessons = lessons.filter((l) => {
    if (!l.drive_tute_url) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (l.tute_title || '').toLowerCase().includes(q) ||
      l.title.toLowerCase().includes(q) ||
      l.month.toLowerCase().includes(q)
    );
  });

  const tutePacks = profile?.tute_packs || [];
  const dispatchedCount = tutePacks.filter((p) => p.status === 'dispatched').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E4E4E7]">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
            Schedule & PDF Tutes
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Track your printed tute packs, upcoming live sessions, and view-only PDF workbooks.
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs bg-white border border-[#E4E4E7] rounded-sm px-3.5 py-2 shrink-0 font-mono tabular-nums">
          <Package className="w-3.5 h-3.5 text-[#D81B60]" />
          <span className="text-neutral-600">
            Printed Packs:{' '}
            <strong className="text-[#0A0A0A]">
              {dispatchedCount}/{tutePacks.length}
            </strong>{' '}
            Dispatched
          </span>
        </div>
      </div>

      {/* Printed Tute Packs & Dispatch Status (Supports Multiple Packs) */}
      <section className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Package className="w-4 h-4 text-[#D81B60]" />
            <h3 className="text-sm font-semibold text-[#0A0A0A]">
              Printed Tute Packs & Dispatch Status
            </h3>
          </div>
          <span className="font-mono text-xs text-neutral-500 tabular-nums">
            {tutePacks.length} {tutePacks.length === 1 ? 'Pack' : 'Packs'}
          </span>
        </div>
        {tutePacks.length === 0 ? (
          <div className="p-6 text-xs text-neutral-500 text-center">
            No printed tute packs have been recorded for your account yet.
          </div>
        ) : (
          <div className="divide-y divide-[#E4E4E7]">
            {tutePacks.map((pack) => {
              const safeUrl = sanitizeExternalUrl(pack.tracking_url);
              return (
                <div
                  key={pack.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7F7F6]/60"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="text-sm font-semibold text-[#0A0A0A]">{pack.title}</h4>
                      <TuteDispatchTag status={pack.status} />
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-500 tabular-nums">
                      {pack.month && <span>{pack.month}</span>}
                      {pack.batch_name && (
                        <>
                          {pack.month && <span aria-hidden="true">·</span>}
                          <span>{pack.batch_name}</span>
                        </>
                      )}
                      {pack.dispatched_at && (
                        <>
                          {(pack.month || pack.batch_name) && <span aria-hidden="true">·</span>}
                          <span>Dispatched {formatShortDate(pack.dispatched_at)}</span>
                        </>
                      )}
                    </div>
                  </div>
                  {safeUrl && (
                    <a
                      href={safeUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-[#E4E4E7] hover:border-[#0A0A0A] text-[#0A0A0A] rounded-sm transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
                    >
                      <span>Track Package</span>
                      <ExternalLink className="w-3.5 h-3.5 text-[#D81B60]" />
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Upcoming Flexible Schedule */}
      <section className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center gap-2">
          <Calendar className="w-4 h-4 text-[#D81B60]" />
          <h3 className="text-sm font-semibold text-[#0A0A0A]">
            Upcoming Classes (Regular, Extra & Updates)
          </h3>
        </div>
        {liveClasses.length === 0 ? (
          <div className="p-6 text-xs text-neutral-500 text-center">
            No scheduled live sessions for your batches.
          </div>
        ) : (
          <div className="divide-y divide-[#E4E4E7]">
            {liveClasses.map((session) => {
              const isCancelled = session.status === 'cancelled';
              return (
                <div
                  key={session.id}
                  className={`px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                    isCancelled ? 'bg-[#F7F7F6] opacity-70' : ''
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <SessionTypeTag type={session.session_type} />
                      <LiveStatusTag status={session.status} />
                      <span className="text-xs font-medium text-neutral-600">
                        {session.batch_name}
                      </span>
                    </div>
                    <h4
                      className={`text-sm font-semibold ${
                        isCancelled ? 'line-through text-neutral-500' : 'text-[#0A0A0A]'
                      }`}
                    >
                      {session.title}
                    </h4>
                    {session.change_note && (
                      <p className="text-xs text-neutral-600">{session.change_note}</p>
                    )}
                  </div>
                  <div className="text-xs font-mono tabular-nums text-right shrink-0">
                    {session.status === 'rescheduled' && session.original_scheduled_at && (
                      <div className="text-neutral-400 line-through">
                        {formatDateTimeIST(session.original_scheduled_at)}
                      </div>
                    )}
                    <div className={session.status === 'rescheduled' ? 'text-[#D81B60] font-semibold' : 'text-neutral-700'}>
                      {formatDateTimeIST(session.scheduled_at)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Google Drive PDF Tutes Archive */}
      <section className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E4E7] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0A0A0A]">PDF Tute Library</h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              View-only Google Drive links attached to your syllabus recordings
            </p>
          </div>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tutes..."
              className="w-full sm:w-56 pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
            />
          </div>
        </div>

        {tuteLessons.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            No PDF tutes available yet.
          </div>
        ) : (
          <div className="divide-y divide-[#E4E4E7]">
            {tuteLessons.map((lesson) => {
              const safeDrive = sanitizeExternalUrl(lesson.drive_tute_url);
              return (
                <div
                  key={lesson.id}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7F7F6]/60"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-neutral-500">
                      <span className="font-mono font-semibold text-[#0A0A0A]">
                        {lesson.lesson_number}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{lesson.batch_name}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{lesson.month}</span>
                    </div>
                    <h4 className="text-sm font-semibold text-[#0A0A0A] mt-0.5">
                      {lesson.tute_title || lesson.title}
                    </h4>
                    <p className="text-xs text-neutral-500 mt-0.5 truncate">
                      {lesson.title}
                      {lesson.tute_pages > 0 ? ` · ${lesson.tute_pages} pages` : ''}
                    </p>
                  </div>
                  {safeDrive && (
                    <a
                      href={safeDrive}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0A0A0A] text-white hover:bg-neutral-800 rounded-sm transition-colors whitespace-nowrap shrink-0"
                    >
                      <FileText className="w-3.5 h-3.5 text-[#F4C400]" />
                      <span>Open Drive PDF</span>
                    </a>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
