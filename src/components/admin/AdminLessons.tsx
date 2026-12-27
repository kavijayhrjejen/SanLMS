import React, { useState } from 'react';
import {
  Edit2,
  FileText,
  Plus,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAdminData } from '../../context/AdminDataContext';
import { apiFetch } from '../../lib/api';
import { extractYouTubeId } from '../../lib/urlSafety';
import { Lesson } from '../../types/lms';

export function AdminLessons() {
  const { siteSettings, pushToast } = useAuth();
  const { batches, lessons, refresh } = useAdminData();

  const [filterBatchId, setFilterBatchId] = useState<string>('all');
  const [filterMonth, setFilterMonth] = useState<string>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingLesson, setEditingLesson] = useState<Lesson | null>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    batch_id: '',
    month: siteSettings.current_month,
    lesson_number: 'L-01',
    title: '',
    description: '',
    duration_minutes: 90,
    youtube_video_id: '',
    tute_title: '',
    drive_tute_url: '',
    tute_pages: 0,
  });

  const months = Array.from(new Set(lessons.map((l) => l.month))).filter(Boolean);

  const filteredLessons = lessons.filter((l) => {
    if (filterBatchId !== 'all' && l.batch_id !== filterBatchId) return false;
    if (filterMonth !== 'all' && l.month !== filterMonth) return false;
    return true;
  });

  const openCreate = () => {
    setEditingLesson(null);
    setForm({
      batch_id: batches[0]?.id || '',
      month: siteSettings.current_month,
      lesson_number: `L-${String(lessons.length + 1).padStart(2, '0')}`,
      title: '',
      description: '',
      duration_minutes: 90,
      youtube_video_id: '',
      tute_title: '',
      drive_tute_url: '',
      tute_pages: 0,
    });
    setModalOpen(true);
  };

  const openEdit = (lesson: Lesson) => {
    setEditingLesson(lesson);
    setForm({
      batch_id: lesson.batch_id,
      month: lesson.month,
      lesson_number: lesson.lesson_number,
      title: lesson.title,
      description: lesson.description,
      duration_minutes: lesson.duration_minutes,
      youtube_video_id: lesson.youtube_video_id,
      tute_title: lesson.tute_title,
      drive_tute_url: lesson.drive_tute_url,
      tute_pages: lesson.tute_pages,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.batch_id) {
      pushToast('Please create a batch first.', 'warning');
      return;
    }
    setSaving(true);
    try {
      if (editingLesson) {
        await apiFetch(`/api/admin/lessons/${encodeURIComponent(editingLesson.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
        pushToast('Lesson updated', 'success');
      } else {
        await apiFetch('/api/admin/lessons', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        pushToast('Lesson & tute published', 'success');
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save lesson', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/admin/lessons/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      pushToast('Lesson deleted', 'warning');
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Delete failed', 'warning');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#E4E4E7]">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
            Lessons & Tutes Manager
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Zero-cost hosting: store YouTube Unlisted video IDs and Google Drive View-Only PDF links per batch and month.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Lesson & Tute</span>
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E4E4E7] rounded-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={filterBatchId}
            onChange={(e) => setFilterBatchId(e.target.value)}
            aria-label="Filter lessons by batch"
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
          >
            <option value="all">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>

          <select
            value={filterMonth}
            onChange={(e) => setFilterMonth(e.target.value)}
            aria-label="Filter lessons by month"
            className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
          >
            <option value="all">All Months</option>
            {months.map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </div>
        <span className="font-mono text-xs text-neutral-500 tabular-nums">
          {filteredLessons.length} {filteredLessons.length === 1 ? 'Lesson' : 'Lessons'}
        </span>
      </div>

      {/* Lessons Table */}
      <section className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
        {filteredLessons.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">
            No lessons published yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E4E4E7] bg-[#F7F7F6] text-neutral-500">
                  <th className="py-3 px-5 font-semibold">Lesson & Topic</th>
                  <th className="py-3 px-4 font-semibold">Batch & Month</th>
                  <th className="py-3 px-4 font-semibold">YouTube ID</th>
                  <th className="py-3 px-4 font-semibold">Google Drive Tute</th>
                  <th className="py-3 px-5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredLessons.map((lesson) => (
                  <tr key={lesson.id} className="hover:bg-[#F7F7F6]/60">
                    <td className="py-3.5 px-5 max-w-xs">
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold text-[#D81B60]">
                          {lesson.lesson_number}
                        </span>
                        <span className="font-semibold text-[#0A0A0A] truncate">
                          {lesson.title}
                        </span>
                      </div>
                      <div className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                        {lesson.duration_minutes} minutes
                      </div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <div className="font-medium text-[#0A0A0A]">{lesson.batch_name}</div>
                      <div className="text-[11px] text-neutral-500 tabular-nums">{lesson.month}</div>
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-neutral-700 bg-[#F7F7F6] border border-[#E4E4E7] px-2 py-0.5 rounded-sm">
                        <Video className="w-3 h-3 text-[#D81B60]" />
                        {lesson.youtube_video_id}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 max-w-[220px]">
                      {lesson.drive_tute_url ? (
                        <div className="flex items-center gap-1.5 text-neutral-800 truncate">
                          <FileText className="w-3.5 h-3.5 text-neutral-400 shrink-0" />
                          <span className="truncate">{lesson.tute_title || 'Drive PDF'}</span>
                        </div>
                      ) : (
                        <span className="text-neutral-400">None</span>
                      )}
                    </td>
                    <td className="py-3.5 px-5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEdit(lesson)}
                          className="p-1.5 border border-[#E4E4E7] hover:border-[#0A0A0A] rounded-sm text-neutral-700 cursor-pointer"
                          aria-label="Edit lesson"
                        >
                          <Edit2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(lesson.id)}
                          className="p-1.5 border border-[#E4E4E7] hover:border-[#D81B60] rounded-sm text-neutral-700 hover:text-[#D81B60] cursor-pointer"
                          aria-label="Delete lesson"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Add / Edit Lesson Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-xl bg-white border border-[#0A0A0A] rounded-md overflow-hidden max-h-[90vh] flex flex-col">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between shrink-0">
              <h3 className="text-sm font-semibold">
                {editingLesson ? 'Edit Lesson & PDF Tute' : 'Publish Lesson & PDF Tute'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Batch</label>
                  <select
                    required
                    value={form.batch_id}
                    onChange={(e) => setForm({ ...form, batch_id: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm bg-white"
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Month</label>
                  <input
                    type="text"
                    required
                    value={form.month}
                    onChange={(e) => setForm({ ...form, month: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Code</label>
                  <input
                    type="text"
                    required
                    value={form.lesson_number}
                    onChange={(e) => setForm({ ...form, lesson_number: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Lesson Title</label>
                  <input
                    type="text"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Minutes</label>
                  <input
                    type="number"
                    min={5}
                    value={form.duration_minutes}
                    onChange={(e) => setForm({ ...form, duration_minutes: Number(e.target.value) })}
                    className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">Summary</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm resize-none"
                />
              </div>

              <div className="p-3.5 bg-[#F7F7F6] border border-[#E4E4E7] rounded-sm space-y-3">
                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    YouTube Unlisted URL or Video ID
                  </label>
                  <input
                    type="text"
                    required
                    value={form.youtube_video_id}
                    onChange={(e) => setForm({ ...form, youtube_video_id: e.target.value })}
                    className="w-full px-3 py-2 font-mono bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                  {form.youtube_video_id && (
                    <p className="text-[11px] font-mono text-neutral-500 mt-1">
                      Parsed Video ID: {extractYouTubeId(form.youtube_video_id)}
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-medium text-neutral-700 mb-1">PDF Tute Title</label>
                    <input
                      type="text"
                      value={form.tute_title}
                      onChange={(e) => setForm({ ...form, tute_title: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                    />
                  </div>
                  <div>
                    <label className="block font-medium text-neutral-700 mb-1">Pages</label>
                    <input
                      type="number"
                      min={0}
                      value={form.tute_pages}
                      onChange={(e) => setForm({ ...form, tute_pages: Number(e.target.value) })}
                      className="w-full px-3 py-2 font-mono bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm tabular-nums"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-medium text-neutral-700 mb-1">
                    Google Drive View-Only PDF Link
                  </label>
                  <input
                    type="url"
                    value={form.drive_tute_url}
                    onChange={(e) => setForm({ ...form, drive_tute_url: e.target.value })}
                    className="w-full px-3 py-2 font-mono bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-[#E4E4E7] rounded-sm cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 font-semibold bg-[#0A0A0A] text-[#F4C400] rounded-sm cursor-pointer disabled:opacity-50">
                  {saving ? 'Saving...' : editingLesson ? 'Update Lesson' : 'Publish Lesson'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
