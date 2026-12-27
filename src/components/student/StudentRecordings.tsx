import React, { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Clock, FileText, Play, Search } from 'lucide-react';
import { useStudentData } from '../../context/StudentDataContext';

export function StudentRecordings() {
  const { enrolledBatches, lessons, loading } = useStudentData();
  const [searchParams] = useSearchParams();

  const [selectedBatchId, setSelectedBatchId] = useState<string>(
    searchParams.get('batch') || 'all'
  );
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  useEffect(() => {
    const batchParam = searchParams.get('batch');
    if (batchParam) setSelectedBatchId(batchParam);
  }, [searchParams]);

  const months = Array.from(new Set(lessons.map((l) => l.month))).filter(Boolean);

  const filteredLessons = lessons.filter((lesson) => {
    if (selectedBatchId !== 'all' && lesson.batch_id !== selectedBatchId) return false;
    if (selectedMonth !== 'all' && lesson.month !== selectedMonth) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        lesson.title.toLowerCase().includes(q) ||
        lesson.lesson_number.toLowerCase().includes(q) ||
        (lesson.tute_title || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-14 bg-white border border-[#E4E4E7] rounded-sm animate-pulse" />
        <div className="h-32 bg-white border border-[#E4E4E7] rounded-sm animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E4E4E7]">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
            Recorded Lessons
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Protected YouTube Unlisted lessons and Google Drive PDF tutes strictly for your enrolled batches.
          </p>
        </div>
        <div className="text-xs font-mono text-neutral-500 tabular-nums">
          {filteredLessons.length} {filteredLessons.length === 1 ? 'Lesson' : 'Lessons'}
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-[#E4E4E7] rounded-sm p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedBatchId('all')}
            className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
              selectedBatchId === 'all'
                ? 'bg-[#0A0A0A] text-[#F4C400]'
                : 'bg-[#F7F7F6] text-neutral-700 hover:text-[#0A0A0A]'
            }`}
          >
            All Enrolled Batches
          </button>
          {enrolledBatches.map((batch) => (
            <button
              key={batch.id}
              type="button"
              onClick={() => setSelectedBatchId(batch.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                selectedBatchId === batch.id
                  ? 'bg-[#0A0A0A] text-[#F4C400]'
                  : 'bg-[#F7F7F6] text-neutral-700 hover:text-[#0A0A0A]'
              }`}
            >
              {batch.name}
            </button>
          ))}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="Filter by month"
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm text-[#0A0A0A]"
          >
            <option value="all">All Months</option>
            {months.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <div className="relative">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search topic or tute..."
              className="w-full sm:w-56 pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm text-[#0A0A0A] placeholder:text-neutral-400"
            />
          </div>
        </div>
      </div>

      {/* Lessons List */}
      {filteredLessons.length === 0 ? (
        <div className="bg-white border border-[#E4E4E7] rounded-sm p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-[#0A0A0A]">
            No recordings found
          </p>
          <p className="text-xs text-neutral-500">
            Published recordings for your enrolled batches will appear here.
          </p>
        </div>
      ) : (
        <div className="bg-white border border-[#E4E4E7] rounded-sm divide-y divide-[#E4E4E7]">
          {filteredLessons.map((lesson) => (
            <div
              key={lesson.id}
              className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 hover:bg-[#F7F7F6]/60 transition-colors"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-neutral-500">
                  <span className="font-mono font-semibold text-[#D81B60]">
                    {lesson.lesson_number}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-medium text-[#0A0A0A]">{lesson.batch_name}</span>
                  <span aria-hidden="true">·</span>
                  <span className="tabular-nums">{lesson.month}</span>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="w-3 h-3" />
                    {lesson.duration_minutes}m
                  </span>
                </div>

                <h3 className="text-sm sm:text-base font-bold text-[#0A0A0A] leading-snug">
                  {lesson.title}
                </h3>

                {lesson.description && (
                  <p className="text-xs text-neutral-600 line-clamp-2 max-w-3xl">
                    {lesson.description}
                  </p>
                )}

                {lesson.tute_title && (
                  <div className="flex items-center gap-1.5 text-[11px] text-neutral-500 pt-0.5">
                    <FileText className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                    <span className="truncate">
                      Tute: {lesson.tute_title}
                      {lesson.tute_pages > 0 ? ` (${lesson.tute_pages} pages)` : ''}
                    </span>
                  </div>
                )}
              </div>

              <Link
                to={`/lessons/${lesson.id}`}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold bg-[#0A0A0A] text-white hover:bg-neutral-800 rounded-sm transition-colors whitespace-nowrap shrink-0 self-start md:self-center"
              >
                <Play className="w-3.5 h-3.5 text-[#F4C400] fill-current" />
                <span>Watch Lesson</span>
              </Link>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
