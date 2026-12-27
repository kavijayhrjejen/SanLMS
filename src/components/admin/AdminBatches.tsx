import React, { useState } from 'react';
import {
  Ban,
  Calendar,
  Clock,
  Edit2,
  Plus,
  Radio,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAdminData } from '../../context/AdminDataContext';
import { apiFetch } from '../../lib/api';
import { formatDateTimeIST, formatLKR } from '../../lib/urlSafety';
import {
  Batch,
  LiveClass,
  LiveSessionType,
} from '../../types/lms';
import {
  LiveIndicator,
  LiveStatusTag,
  SessionTypeTag,
} from '../shared/StatusBadge';

function toDatetimeLocalValue(iso: string | null | undefined): string {
  const date = iso ? new Date(iso) : new Date(Date.now() + 3600 * 1000);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function AdminBatches() {
  const { siteSettings, pushToast } = useAuth();
  const { batches, liveClasses, refresh } = useAdminData();

  const [subTab, setSubTab] = useState<'live' | 'batches'>('live');
  const [saving, setSaving] = useState(false);

  // Batch Modal State
  const [batchModalOpen, setBatchModalOpen] = useState(false);
  const [editingBatch, setEditingBatch] = useState<Batch | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchForm, setBatchForm] = useState({
    name: '',
    exam_type: '',
    subject: '',
    instructor: siteSettings.instructor_name || '',
    monthly_fee: '',
    medium: 'English',
    schedule_summary: '',
  });

  // Schedule Live Class Modal State
  const [liveModalOpen, setLiveModalOpen] = useState(false);
  const [editingLive, setEditingLive] = useState<LiveClass | null>(null);
  const [liveForm, setLiveForm] = useState({
    batch_id: '',
    title: '',
    topic: '',
    session_type: 'regular' as LiveSessionType,
    platform: 'Zoom' as 'Zoom' | 'YouTube Live',
    meeting_url: '',
    scheduled_at_local: toDatetimeLocalValue(null),
    duration_minutes: 120,
    instructor: siteSettings.instructor_name,
    is_live_now: false,
  });

  // 1-Click Reschedule Modal State
  const [rescheduleTarget, setRescheduleTarget] = useState<LiveClass | null>(null);
  const [rescheduleTimeLocal, setRescheduleTimeLocal] = useState('');
  const [rescheduleNote, setRescheduleNote] = useState('');

  // Cancel Class Modal State
  const [cancelTarget, setCancelTarget] = useState<LiveClass | null>(null);
  const [cancelNote, setCancelNote] = useState('');

  // --- Batch Handlers ---
  const openCreateBatch = () => {
    setEditingBatch(null);
    setBatchError(null);
    setBatchForm({
      name: '',
      exam_type: '',
      subject: '',
      instructor: siteSettings.instructor_name || '',
      monthly_fee: '',
      medium: 'English',
      schedule_summary: '',
    });
    setBatchModalOpen(true);
  };

  const openEditBatch = (b: Batch) => {
    setEditingBatch(b);
    setBatchError(null);
    setBatchForm({
      name: b.name,
      exam_type: b.exam_type || '',
      subject: b.subject || '',
      instructor: b.instructor || '',
      monthly_fee: b.monthly_fee === undefined || b.monthly_fee === null ? '' : String(b.monthly_fee),
      medium: b.medium || 'English',
      schedule_summary: b.schedule_summary || '',
    });
    setBatchModalOpen(true);
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setBatchError(null);
    try {
      const payload = {
        ...batchForm,
        monthly_fee: Math.max(0, Number(batchForm.monthly_fee) || 0),
      };
      if (editingBatch) {
        await apiFetch(`/api/admin/batches/${encodeURIComponent(editingBatch.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        pushToast('Batch updated', 'success');
      } else {
        await apiFetch('/api/admin/batches', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        pushToast(`Created batch "${batchForm.name}"`, 'success');
      }
      setBatchModalOpen(false);
      await refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save batch';
      setBatchError(msg);
      pushToast(msg, 'warning');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBatch = async (batch: Batch) => {
    try {
      await apiFetch(`/api/admin/batches/${encodeURIComponent(batch.id)}`, {
        method: 'DELETE',
      });
      pushToast(`Deleted batch "${batch.name}"`, 'warning');
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete batch', 'warning');
    }
  };

  // --- Flexible Live Class Handlers ---
  const openCreateLive = (presetType: LiveSessionType = 'regular') => {
    setEditingLive(null);
    setLiveForm({
      batch_id: batches[0]?.id || '',
      title: '',
      topic: '',
      session_type: presetType,
      platform: 'Zoom',
      meeting_url: '',
      scheduled_at_local: toDatetimeLocalValue(null),
      duration_minutes: 120,
      instructor: siteSettings.instructor_name,
      is_live_now: false,
    });
    setLiveModalOpen(true);
  };

  const openEditLive = (lc: LiveClass) => {
    setEditingLive(lc);
    setLiveForm({
      batch_id: lc.batch_id,
      title: lc.title,
      topic: lc.topic,
      session_type: lc.session_type,
      platform: lc.platform,
      meeting_url: lc.meeting_url,
      scheduled_at_local: toDatetimeLocalValue(lc.scheduled_at),
      duration_minutes: lc.duration_minutes,
      instructor: lc.instructor,
      is_live_now: lc.is_live_now,
    });
    setLiveModalOpen(true);
  };

  const handleSaveLive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveForm.batch_id) {
      pushToast('Please create a batch first.', 'warning');
      return;
    }
    setSaving(true);
    try {
      const iso = new Date(liveForm.scheduled_at_local).toISOString();
      const payload = {
        batch_id: liveForm.batch_id,
        title: liveForm.title,
        topic: liveForm.topic,
        session_type: liveForm.session_type,
        platform: liveForm.platform,
        meeting_url: liveForm.meeting_url,
        scheduled_at: iso,
        duration_minutes: liveForm.duration_minutes,
        instructor: liveForm.instructor,
        is_live_now: liveForm.is_live_now,
      };
      if (editingLive) {
        await apiFetch(`/api/admin/live-classes/${encodeURIComponent(editingLive.id)}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        pushToast('Live class updated', 'success');
      } else {
        await apiFetch('/api/admin/live-classes', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        pushToast('Targeted live class scheduled', 'success');
      }
      setLiveModalOpen(false);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to save session', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const openRescheduleModal = (lc: LiveClass) => {
    setRescheduleTarget(lc);
    setRescheduleTimeLocal(toDatetimeLocalValue(lc.scheduled_at));
    setRescheduleNote(lc.change_note || '');
  };

  const handleConfirmReschedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleTimeLocal) return;
    setSaving(true);
    try {
      await apiFetch(
        `/api/admin/live-classes/${encodeURIComponent(rescheduleTarget.id)}/reschedule`,
        {
          method: 'POST',
          body: JSON.stringify({
            new_scheduled_at: new Date(rescheduleTimeLocal).toISOString(),
            change_note: rescheduleNote,
          }),
        }
      );
      pushToast('Class rescheduled — students will see old time crossed out and note', 'success');
      setRescheduleTarget(null);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Reschedule failed', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const openCancelModal = (lc: LiveClass) => {
    setCancelTarget(lc);
    setCancelNote(lc.change_note || '');
  };

  const handleConfirmCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelTarget) return;
    setSaving(true);
    try {
      await apiFetch(
        `/api/admin/live-classes/${encodeURIComponent(cancelTarget.id)}/cancel`,
        {
          method: 'POST',
          body: JSON.stringify({ change_note: cancelNote }),
        }
      );
      pushToast('Session marked cancelled with reason visible to students', 'warning');
      setCancelTarget(null);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Cancel failed', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLive = async (lc: LiveClass) => {
    try {
      await apiFetch(`/api/admin/live-classes/${encodeURIComponent(lc.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_live_now: !lc.is_live_now }),
      });
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to toggle live', 'warning');
    }
  };

  const handleDeleteLive = async (id: string) => {
    try {
      await apiFetch(`/api/admin/live-classes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      pushToast('Live class deleted', 'warning');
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
            Batches & Flexible Class Scheduling
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Schedule Regular, Extra, Revision, or Paper Discussion classes per batch, with 1-click Reschedule and Cancel updates.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={openCreateBatch}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-[#0A0A0A] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-white rounded-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Batch</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateLive('extra')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#F4C400] text-[#0A0A0A] hover:bg-[#e5b800] rounded-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Extra Class</span>
          </button>
          <button
            type="button"
            onClick={() => openCreateLive('regular')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <Radio className="w-3.5 h-3.5" />
            <span>Schedule Session</span>
          </button>
        </div>
      </div>

      {/* Sub-Navigation Toggle */}
      <div className="inline-flex items-center p-1 bg-white border border-[#E4E4E7] rounded-sm">
        <button
          type="button"
          onClick={() => setSubTab('live')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'live'
              ? 'bg-[#0A0A0A] text-[#F4C400]'
              : 'text-neutral-600 hover:text-[#0A0A0A]'
          }`}
        >
          Flexible Live Schedule ({liveClasses.length})
        </button>
        <button
          type="button"
          onClick={() => setSubTab('batches')}
          className={`px-4 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
            subTab === 'batches'
              ? 'bg-[#0A0A0A] text-[#F4C400]'
              : 'text-neutral-600 hover:text-[#0A0A0A]'
          }`}
        >
          Batches ({batches.length})
        </button>
      </div>

      {subTab === 'live' ? (
        <section className="space-y-3">
          {liveClasses.length === 0 ? (
            <div className="bg-white border border-[#E4E4E7] rounded-sm p-10 text-center text-xs text-neutral-500">
              No live classes scheduled yet. Click "Schedule Session" or "Add Extra Class" to create one.
            </div>
          ) : (
            liveClasses.map((session) => {
              const isCancelled = session.status === 'cancelled';
              return (
                <div
                  key={session.id}
                  className={`bg-white border border-[#E4E4E7] rounded-sm p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-4 ${
                    session.is_live_now && !isCancelled
                      ? 'border-l-4 border-l-[#D81B60]'
                      : isCancelled
                        ? 'opacity-75 bg-[#F7F7F6]'
                        : ''
                  }`}
                >
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <SessionTypeTag type={session.session_type} />
                      <LiveStatusTag status={session.status} />
                      {session.is_live_now && !isCancelled && (
                        <LiveIndicator label="LIVE NOW" />
                      )}
                      <span className="font-semibold text-[#0A0A0A]">
                        {session.batch_name}
                      </span>
                      <span className="text-neutral-300">·</span>
                      <span className="text-neutral-500">{session.platform}</span>
                    </div>

                    <h3
                      className={`text-sm sm:text-base font-bold ${
                        isCancelled ? 'line-through text-neutral-500' : 'text-[#0A0A0A]'
                      }`}
                    >
                      {session.title}
                    </h3>

                    {session.topic && (
                      <p className="text-xs text-neutral-600">{session.topic}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs pt-0.5 tabular-nums">
                      {session.status === 'rescheduled' && session.original_scheduled_at && (
                        <span className="text-neutral-400 line-through">
                          Was: {formatDateTimeIST(session.original_scheduled_at)}
                        </span>
                      )}
                      <span
                        className={`inline-flex items-center gap-1 ${
                          session.status === 'rescheduled'
                            ? 'font-semibold text-[#D81B60]'
                            : 'text-neutral-600'
                        }`}
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        {formatDateTimeIST(session.scheduled_at)} ({session.duration_minutes}m)
                      </span>
                    </div>

                    {session.change_note && (
                      <p className="text-xs text-neutral-700 bg-[#F7F7F6] border-l-2 border-[#D81B60] pl-2.5 py-1">
                        {session.change_note}
                      </p>
                    )}
                  </div>

                  {/* 1-Click Reschedule, Cancel, Live Toggle, Edit, Delete */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isCancelled && (
                      <>
                        <button
                          type="button"
                          onClick={() => handleToggleLive(session)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                            session.is_live_now
                              ? 'border border-[#D81B60] text-[#D81B60] hover:bg-[#D81B60] hover:text-white'
                              : 'bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800'
                          }`}
                        >
                          {session.is_live_now ? 'End Live' : 'Set Live'}
                        </button>

                        <button
                          type="button"
                          onClick={() => openRescheduleModal(session)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold bg-[#F4C400] text-[#0A0A0A] hover:bg-[#e5b800] rounded-sm transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>Reschedule</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openCancelModal(session)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-[#D81B60] text-[#D81B60] hover:bg-[#D81B60] hover:text-white rounded-sm transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Ban className="w-3.5 h-3.5" />
                          <span>Cancel Class</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => openEditLive(session)}
                      className="p-2 border border-[#E4E4E7] hover:border-[#0A0A0A] rounded-sm text-neutral-700 cursor-pointer"
                      aria-label="Edit session"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteLive(session.id)}
                      className="p-2 border border-[#E4E4E7] hover:border-[#D81B60] rounded-sm text-neutral-700 hover:text-[#D81B60] cursor-pointer"
                      aria-label="Delete session"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </section>
      ) : (
        <section className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
          {batches.length === 0 ? (
            <div className="p-10 text-center text-xs text-neutral-500">
              No batches created yet. Click "New Batch" to create your first class or course batch.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E4E4E7] bg-[#F7F7F6] text-neutral-500">
                    <th className="py-3 px-5 font-semibold">Batch Name</th>
                    <th className="py-3 px-4 font-semibold">Category & Subject</th>
                    <th className="py-3 px-4 font-semibold">Typical Schedule</th>
                    <th className="py-3 px-4 font-semibold text-right">Monthly Fee</th>
                    <th className="py-3 px-4 font-semibold text-right">Enrolled</th>
                    <th className="py-3 px-5 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7]">
                  {batches.map((batch) => (
                    <tr key={batch.id} className="hover:bg-[#F7F7F6]/60">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#0A0A0A]">{batch.name}</div>
                        <div className="text-[11px] text-neutral-500">
                          {batch.instructor} · {batch.medium} Medium
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        {batch.exam_type ? (
                          <>
                            <span className="font-mono font-semibold text-[#D81B60]">
                              {batch.exam_type}
                            </span>
                            <span className="text-neutral-400 mx-1.5">·</span>
                          </>
                        ) : null}
                        <span className="text-neutral-700">{batch.subject}</span>
                      </td>
                      <td className="py-3.5 px-4 text-neutral-600">
                        {batch.schedule_summary || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#0A0A0A] tabular-nums whitespace-nowrap">
                        {formatLKR(batch.monthly_fee)}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono text-neutral-700 tabular-nums">
                        {batch.enrolled_count ?? 0}
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openEditBatch(batch)}
                            className="p-1.5 border border-[#E4E4E7] hover:border-[#0A0A0A] rounded-sm text-neutral-700 cursor-pointer"
                            aria-label={`Edit ${batch.name}`}
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteBatch(batch)}
                            className="p-1.5 border border-[#E4E4E7] hover:border-[#D81B60] rounded-sm text-neutral-700 hover:text-[#D81B60] cursor-pointer"
                            aria-label={`Delete ${batch.name}`}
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
      )}

      {/* Create / Edit Batch Modal */}
      {batchModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white border border-[#0A0A0A] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                {editingBatch ? 'Edit Batch' : 'Create New Batch'}
              </h3>
              <button type="button" onClick={() => setBatchModalOpen(false)} className="p-1 text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBatch} className="p-5 space-y-4 text-xs">
              {batchError && (
                <div
                  role="alert"
                  className="p-3 bg-[#F7F7F6] border-l-2 border-[#D81B60] text-[#D81B60] font-mono text-[11px] break-words"
                >
                  {batchError}
                </div>
              )}
              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">Batch Name</label>
                <input
                  type="text"
                  required
                  value={batchForm.name}
                  onChange={(e) => setBatchForm({ ...batchForm, name: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">
                    Category / Level (Optional)
                  </label>
                  <input
                    type="text"
                    value={batchForm.exam_type}
                    onChange={(e) => setBatchForm({ ...batchForm, exam_type: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Monthly Fee (LKR)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    step={100}
                    value={batchForm.monthly_fee}
                    onChange={(e) => setBatchForm({ ...batchForm, monthly_fee: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Subject / Course</label>
                  <input
                    type="text"
                    required
                    value={batchForm.subject}
                    onChange={(e) => setBatchForm({ ...batchForm, subject: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Medium</label>
                  <select
                    value={batchForm.medium}
                    onChange={(e) => setBatchForm({ ...batchForm, medium: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm bg-white"
                  >
                    <option value="English">English</option>
                    <option value="Sinhala">Sinhala</option>
                    <option value="Tamil">Tamil</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Instructor</label>
                  <input
                    type="text"
                    value={batchForm.instructor}
                    onChange={(e) => setBatchForm({ ...batchForm, instructor: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Schedule Summary (Optional)</label>
                  <input
                    type="text"
                    value={batchForm.schedule_summary}
                    onChange={(e) => setBatchForm({ ...batchForm, schedule_summary: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
                <button type="button" onClick={() => setBatchModalOpen(false)} className="px-4 py-2 border border-[#E4E4E7] rounded-sm cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 font-semibold bg-[#0A0A0A] text-[#F4C400] rounded-sm cursor-pointer disabled:opacity-50">
                  {saving ? 'Saving...' : editingBatch ? 'Save Changes' : 'Create Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Schedule / Edit Flexible Live Class Modal */}
      {liveModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-lg bg-white border border-[#0A0A0A] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white border-l-4 border-[#D81B60] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">
                  {editingLive ? 'Edit Live Class' : 'Schedule Targeted Live Class'}
                </h3>
                <p className="text-[11px] text-neutral-400">
                  Regular, Extra Class, Revision, or Paper Discussion — visible strictly to selected batch
                </p>
              </div>
              <button type="button" onClick={() => setLiveModalOpen(false)} className="p-1 text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveLive} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Target Batch</label>
                  <select
                    required
                    value={liveForm.batch_id}
                    onChange={(e) => setLiveForm({ ...liveForm, batch_id: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm bg-white"
                  >
                    {batches.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Session Type</label>
                  <select
                    value={liveForm.session_type}
                    onChange={(e) => setLiveForm({ ...liveForm, session_type: e.target.value as LiveSessionType })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm bg-white"
                  >
                    <option value="regular">Regular Class</option>
                    <option value="extra">Extra Class (EXTRA Tag)</option>
                    <option value="revision">Revision</option>
                    <option value="paper_discussion">Paper Discussion</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">Session Title</label>
                <input
                  type="text"
                  required
                  value={liveForm.title}
                  onChange={(e) => setLiveForm({ ...liveForm, title: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">Topic / Notes (Optional)</label>
                <input
                  type="text"
                  value={liveForm.topic}
                  onChange={(e) => setLiveForm({ ...liveForm, topic: e.target.value })}
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Date & Start Time</label>
                  <input
                    type="datetime-local"
                    required
                    value={liveForm.scheduled_at_local}
                    onChange={(e) => setLiveForm({ ...liveForm, scheduled_at_local: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Duration (Minutes)</label>
                  <input
                    type="number"
                    min={15}
                    max={480}
                    required
                    value={liveForm.duration_minutes}
                    onChange={(e) => setLiveForm({ ...liveForm, duration_minutes: Number(e.target.value) })}
                    className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Platform</label>
                  <select
                    value={liveForm.platform}
                    onChange={(e) => setLiveForm({ ...liveForm, platform: e.target.value as 'Zoom' | 'YouTube Live' })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm bg-white"
                  >
                    <option value="Zoom">Zoom</option>
                    <option value="YouTube Live">YouTube Live</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Instructor</label>
                  <input
                    type="text"
                    value={liveForm.instructor}
                    onChange={(e) => setLiveForm({ ...liveForm, instructor: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">Zoom / YouTube Live URL</label>
                <input
                  type="url"
                  required
                  value={liveForm.meeting_url}
                  onChange={(e) => setLiveForm({ ...liveForm, meeting_url: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={liveForm.is_live_now}
                  onChange={(e) => setLiveForm({ ...liveForm, is_live_now: e.target.checked })}
                  className="w-4 h-4 accent-[#D81B60]"
                />
                <span className="font-medium text-[#0A0A0A]">
                  Mark as <span className="text-[#D81B60] font-semibold">LIVE NOW</span>
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
                <button type="button" onClick={() => setLiveModalOpen(false)} className="px-4 py-2 border border-[#E4E4E7] rounded-sm cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 font-semibold bg-[#F4C400] text-[#0A0A0A] rounded-sm cursor-pointer disabled:opacity-50">
                  {saving ? 'Saving...' : editingLive ? 'Update Session' : 'Publish Session'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 1-Click Reschedule / Time Change Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-[#0A0A0A] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white border-l-4 border-[#D81B60] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Reschedule Class</h3>
                <p className="text-[11px] text-neutral-400 truncate max-w-xs">
                  {rescheduleTarget.title}
                </p>
              </div>
              <button type="button" onClick={() => setRescheduleTarget(null)} className="p-1 text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmReschedule} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-[#F7F7F6] border border-[#E4E4E7] rounded-sm">
                <p className="text-neutral-500">Current Scheduled Time (will be crossed out)</p>
                <p className="font-mono font-semibold text-[#0A0A0A] mt-0.5 tabular-nums">
                  {formatDateTimeIST(rescheduleTarget.scheduled_at)}
                </p>
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">New Date & Start Time</label>
                <input
                  type="datetime-local"
                  required
                  value={rescheduleTimeLocal}
                  onChange={(e) => setRescheduleTimeLocal(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">
                  Reason / Change Note (Shown to Students)
                </label>
                <textarea
                  rows={2}
                  value={rescheduleNote}
                  onChange={(e) => setRescheduleNote(e.target.value)}
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm resize-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
                <button type="button" onClick={() => setRescheduleTarget(null)} className="px-4 py-2 border border-[#E4E4E7] rounded-sm cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 font-semibold bg-[#D81B60] text-white rounded-sm cursor-pointer disabled:opacity-50">
                  {saving ? 'Updating...' : 'Confirm Reschedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Class Modal */}
      {cancelTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-[#0A0A0A] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between">
              <h3 className="text-sm font-semibold">Cancel Scheduled Class</h3>
              <button type="button" onClick={() => setCancelTarget(null)} className="p-1 text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmCancel} className="p-5 space-y-4 text-xs">
              <p className="text-neutral-600">
                The session <strong className="text-[#0A0A0A]">{cancelTarget.title}</strong> will remain visible to students as{' '}
                <strong className="text-[#0A0A0A]">CANCELLED</strong> with your explanation so nobody waits in the Zoom room.
              </p>
              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">
                  Cancellation Reason
                </label>
                <textarea
                  rows={2}
                  required
                  value={cancelNote}
                  onChange={(e) => setCancelNote(e.target.value)}
                  className="w-full px-3 py-2 border border-[#D81B60] focus:outline-none rounded-sm resize-none"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
                <button type="button" onClick={() => setCancelTarget(null)} className="px-4 py-2 border border-[#E4E4E7] rounded-sm cursor-pointer">
                  Back
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 font-semibold bg-[#D81B60] text-white rounded-sm cursor-pointer disabled:opacity-50">
                  {saving ? 'Cancelling...' : 'Mark Class Cancelled'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
