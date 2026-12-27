import React, { useState } from 'react';
import { Bell, Edit2, Plus, Trash2, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAdminData } from '../../context/AdminDataContext';
import { apiFetch } from '../../lib/api';
import { formatShortDate } from '../../lib/urlSafety';
import { BatchNotice } from '../../types/lms';

export function AdminNotices() {
  const { pushToast } = useAuth();
  const { batches, notices, refresh } = useAdminData();

  const [filterBatchId, setFilterBatchId] = useState('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BatchNotice | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    batch_id: '',
    title: '',
    message: '',
  });

  const filteredNotices =
    filterBatchId === 'all'
      ? notices
      : notices.filter((n) => n.batch_id === filterBatchId);

  const openCreate = () => {
    setEditing(null);
    setForm({
      batch_id: batches[0]?.id || '',
      title: '',
      message: '',
    });
    setModalOpen(true);
  };

  const openEdit = (notice: BatchNotice) => {
    setEditing(notice);
    setForm({
      batch_id: notice.batch_id,
      title: notice.title,
      message: notice.message,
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
      if (editing) {
        await apiFetch(`/api/admin/notices/${encodeURIComponent(editing.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(form),
        });
        pushToast('Notice updated', 'success');
      } else {
        await apiFetch('/api/admin/notices', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        pushToast('Batch notice published', 'success');
      }
      setModalOpen(false);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save notice', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/admin/notices/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      pushToast('Notice deleted', 'warning');
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete notice', 'warning');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#E4E4E7]">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
            Batch Notice Board
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Post targeted announcements that appear in the high-contrast Notice Banner strictly for enrolled students of that batch.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Post Batch Notice</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white border border-[#E4E4E7] rounded-sm p-4 flex items-center justify-between gap-3">
        <select
          value={filterBatchId}
          onChange={(e) => setFilterBatchId(e.target.value)}
          aria-label="Filter notices by batch"
          className="px-3 py-1.5 text-xs font-medium bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
        >
          <option value="all">All Batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>
        <span className="font-mono text-xs text-neutral-500 tabular-nums">
          {filteredNotices.length} {filteredNotices.length === 1 ? 'Notice' : 'Notices'}
        </span>
      </div>

      {/* Notices List */}
      <section className="bg-white border border-[#E4E4E7] rounded-sm divide-y divide-[#E4E4E7]">
        {filteredNotices.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">
            No announcements posted yet. Click "Post Batch Notice" to notify students.
          </div>
        ) : (
          filteredNotices.map((notice) => (
            <div
              key={notice.id}
              className="p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-[#F7F7F6]/60"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 font-semibold text-[#D81B60]">
                    <Bell className="w-3.5 h-3.5" />
                    {notice.batch_name}
                  </span>
                  <span className="text-neutral-300">·</span>
                  <span className="font-mono text-[11px] text-neutral-500 tabular-nums">
                    {formatShortDate(notice.created_at)}
                  </span>
                </div>
                <h3 className="text-sm font-bold text-[#0A0A0A]">{notice.title}</h3>
                <p className="text-xs text-neutral-600 leading-relaxed max-w-3xl">
                  {notice.message}
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(notice)}
                  className="p-1.5 border border-[#E4E4E7] hover:border-[#0A0A0A] rounded-sm text-neutral-700 cursor-pointer"
                  aria-label="Edit notice"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => handleDelete(notice.id)}
                  className="p-1.5 border border-[#E4E4E7] hover:border-[#D81B60] rounded-sm text-neutral-700 hover:text-[#D81B60] cursor-pointer"
                  aria-label="Delete notice"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </section>

      {/* Post / Edit Notice Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white border border-[#0A0A0A] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {editing ? 'Edit Batch Notice' : 'Post Targeted Batch Notice'}
              </h3>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSave} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">Target Batch</label>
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
                <label className="block font-semibold text-[#0A0A0A] mb-1">Headline</label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">Announcement Message</label>
                <textarea
                  rows={4}
                  required
                  value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 border border-[#E4E4E7] rounded-sm cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 font-semibold bg-[#0A0A0A] text-[#F4C400] rounded-sm cursor-pointer disabled:opacity-50">
                  {saving ? 'Publishing...' : editing ? 'Save Changes' : 'Publish Notice'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
