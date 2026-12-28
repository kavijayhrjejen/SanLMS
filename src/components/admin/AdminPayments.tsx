import React, { useState } from 'react';
import {
  Banknote,
  Check,
  Eye,
  MessageCircle,
  Plus,
  Trash2,
  X,
  XCircle,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAdminData } from '../../context/AdminDataContext';
import { apiFetch } from '../../lib/api';
import {
  buildSlipWhatsAppUrl,
  formatLKR,
  formatShortDate,
} from '../../lib/urlSafety';
import { PaymentRecord, PaymentStatus } from '../../types/lms';
import { PaymentStatusTag } from '../shared/StatusBadge';

export function AdminPayments() {
  const { siteSettings, pushToast } = useAuth();
  const { payments, students, batches, refresh } = useAdminData();

  const [statusFilter, setStatusFilter] = useState<'all' | PaymentStatus>('pending');
  const [inspectingSlip, setInspectingSlip] = useState<PaymentRecord | null>(null);
  const [signedSlipUrl, setSignedSlipUrl] = useState('');
  const [loadingSlip, setLoadingSlip] = useState(false);

  const [rejectMode, setRejectMode] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [zoomed, setZoomed] = useState(false);
  const [busy, setBusy] = useState(false);

  // Manual / WhatsApp Payment Modal
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualForm, setManualForm] = useState({
    user_id: '',
    batch_id: '',
    month: '',
    amount: '',
    reference_no: '',
  });

  // Post-decision state so Admin gets an immediate 1-Click Notify on WhatsApp CTA right inside the modal
  const [reviewedOutcome, setReviewedOutcome] = useState<{
    status: 'approved' | 'rejected';
    reason?: string;
  } | null>(null);

  const counts = {
    pending: payments.filter((p) => p.status === 'pending').length,
    approved: payments.filter((p) => p.status === 'approved').length,
    rejected: payments.filter((p) => p.status === 'rejected').length,
    all: payments.length,
  };

  const filteredSlips =
    statusFilter === 'all'
      ? payments
      : payments.filter((p) => p.status === statusFilter);

  const openModal = async (slip: PaymentRecord) => {
    setInspectingSlip(slip);
    setRejectMode(false);
    setRejectionReason(slip.rejection_reason || '');
    setZoomed(false);
    setReviewedOutcome(
      slip.status === 'approved' || slip.status === 'rejected'
        ? { status: slip.status, reason: slip.rejection_reason || undefined }
        : null
    );
    setSignedSlipUrl('');

    if (slip.slip_key) {
      setLoadingSlip(true);
      try {
        const res = await apiFetch<{ url: string }>(
          `/api/payments/${encodeURIComponent(slip.id)}/slip-url`
        );
        setSignedSlipUrl(res.url);
      } catch (err) {
        pushToast(err instanceof Error ? err.message : 'Unable to load payment slip', 'warning');
      } finally {
        setLoadingSlip(false);
      }
    }
  };

  const handleApprove = async () => {
    if (!inspectingSlip) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/payments/${encodeURIComponent(inspectingSlip.id)}/approve`, {
        method: 'POST',
      });
      setReviewedOutcome({ status: 'approved' });
      setInspectingSlip({ ...inspectingSlip, status: 'approved', rejection_reason: null });
      pushToast(`Approved slip for ${inspectingSlip.student_name}`, 'success');
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Approval failed', 'warning');
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectingSlip) return;
    setBusy(true);
    const reason =
      rejectionReason.trim() || 'Transfer reference number could not be verified.';
    try {
      await apiFetch(`/api/admin/payments/${encodeURIComponent(inspectingSlip.id)}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      setReviewedOutcome({ status: 'rejected', reason });
      setRejectMode(false);
      setInspectingSlip({ ...inspectingSlip, status: 'rejected', rejection_reason: reason });
      pushToast('Slip rejected with feedback', 'warning');
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Rejection failed', 'warning');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteR2Slip = async () => {
    if (!inspectingSlip || !inspectingSlip.slip_key) return;
    setBusy(true);
    try {
      await apiFetch(`/api/admin/payments/${encodeURIComponent(inspectingSlip.id)}/slip`, {
        method: 'DELETE',
      });
      setSignedSlipUrl('');
      setInspectingSlip({ ...inspectingSlip, slip_key: '', slip_file_name: 'Slip deleted' });
      pushToast('Stored bank slip deleted', 'default');
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to delete slip', 'warning');
    } finally {
      setBusy(false);
    }
  };

  const modalWhatsAppUrl =
    inspectingSlip && reviewedOutcome
      ? buildSlipWhatsAppUrl({
          phone: inspectingSlip.student_phone || '',
          studentName: inspectingSlip.student_name || 'Student',
          batchName: inspectingSlip.batch_name || 'Batch',
          month: inspectingSlip.month,
          status: reviewedOutcome.status,
          rejectionReason: reviewedOutcome.reason,
          siteName: siteSettings.site_name,
        })
      : null;

  const openManualPaymentModal = () => {
    setManualForm({
      user_id: '',
      batch_id: '',
      month: siteSettings.current_month || '',
      amount: '',
      reference_no: '',
    });
    setManualModalOpen(true);
  };

  const handleManualStudentChange = (studentId: string) => {
    const stu = students.find((s) => s.id === studentId);
    const enrolled = stu?.enrolled_batch_ids || [];
    const defaultBatchId = enrolled[0] || batches[0]?.id || '';
    const foundBatch = batches.find((b) => b.id === defaultBatchId);
    setManualForm((prev) => ({
      ...prev,
      user_id: studentId,
      batch_id: defaultBatchId,
      amount: foundBatch ? String(foundBatch.monthly_fee) : prev.amount,
    }));
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await apiFetch('/api/admin/payments/manual', {
        method: 'POST',
        body: JSON.stringify({
          user_id: manualForm.user_id,
          batch_id: manualForm.batch_id,
          month: manualForm.month,
          amount: manualForm.amount === '' ? undefined : Number(manualForm.amount),
          reference_no: manualForm.reference_no,
        }),
      });
      const stu = students.find((s) => s.id === manualForm.user_id);
      pushToast(
        `Recorded manual payment for ${stu?.full_name || 'student'} (${manualForm.month})`,
        'success'
      );
      setManualModalOpen(false);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to record manual payment', 'warning');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E4E4E7]">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
            Payment Slip Verification
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Inspect uploaded bank transfer slips, record manual WhatsApp payments, and notify students in one click.
          </p>
        </div>
        <button
          type="button"
          onClick={openManualPaymentModal}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold uppercase tracking-wide bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm transition-colors cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Manual / WhatsApp Payment</span>
        </button>
      </div>

      {/* Filter Tabs */}
      <div className="inline-flex flex-wrap items-center p-1 bg-white border border-[#E4E4E7] rounded-sm gap-1">
        {(
          [
            { id: 'pending', label: `Pending (${counts.pending})` },
            { id: 'approved', label: `Approved (${counts.approved})` },
            { id: 'rejected', label: `Rejected (${counts.rejected})` },
            { id: 'all', label: `All (${counts.all})` },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3.5 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
              statusFilter === tab.id
                ? 'bg-[#0A0A0A] text-[#F4C400]'
                : 'text-neutral-600 hover:text-[#0A0A0A]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Slips Table */}
      <section className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
        {filteredSlips.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">
            No payment slips in this queue.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E4E4E7] bg-[#F7F7F6] text-neutral-500">
                  <th className="py-3 px-5 font-semibold">Student</th>
                  <th className="py-3 px-4 font-semibold">Batch & Month</th>
                  <th className="py-3 px-4 font-semibold">Reference</th>
                  <th className="py-3 px-4 font-semibold text-right">Amount</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredSlips.map((slip) => {
                  const rowWaUrl =
                    slip.status === 'approved' || slip.status === 'rejected'
                      ? buildSlipWhatsAppUrl({
                          phone: slip.student_phone || '',
                          studentName: slip.student_name || 'Student',
                          batchName: slip.batch_name || 'Batch',
                          month: slip.month,
                          status: slip.status,
                          rejectionReason: slip.rejection_reason,
                          siteName: siteSettings.site_name,
                        })
                      : null;

                  return (
                    <tr key={slip.id} className="hover:bg-[#F7F7F6]/60">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#0A0A0A]">{slip.student_name}</div>
                        <div className="font-mono text-[11px] text-neutral-500 tabular-nums">
                          {slip.student_code} · {slip.student_phone}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-medium text-[#0A0A0A]">{slip.batch_name}</div>
                        <div className="text-[11px] text-neutral-500 tabular-nums">{slip.month}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <div className="font-mono text-neutral-800 tabular-nums">
                          {slip.reference_no || '—'}
                        </div>
                        <div className="text-[11px] text-neutral-500 tabular-nums">
                          {formatShortDate(slip.created_at)}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#0A0A0A] tabular-nums whitespace-nowrap">
                        {formatLKR(slip.amount)}
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <PaymentStatusTag status={slip.status} />
                      </td>
                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {rowWaUrl && (
                            <a
                              href={rowWaUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#F4C400] text-[#0A0A0A] hover:bg-[#e5b800] rounded-sm transition-colors"
                              title="Notify student on WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>WhatsApp</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => openModal(slip)}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer ${
                              slip.status === 'pending'
                                ? 'bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800'
                                : 'border border-[#E4E4E7] hover:border-[#0A0A0A] text-[#0A0A0A]'
                            }`}
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{slip.status === 'pending' ? 'Inspect Slip' : 'Details'}</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Split-View R2 Slip Inspection & 1-Click WhatsApp Modal */}
      {inspectingSlip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Inspect Bank Payment Slip"
        >
          <div className="w-full max-w-4xl bg-white border border-[#0A0A0A] rounded-md overflow-hidden flex flex-col max-h-[92vh]">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <span className="text-sm font-semibold">{inspectingSlip.student_name}</span>
                <span className="text-neutral-500">·</span>
                <span className="font-mono text-xs text-[#F4C400]">
                  {inspectingSlip.batch_name} ({inspectingSlip.month})
                </span>
              </div>
              <button
                type="button"
                onClick={() => setInspectingSlip(null)}
                className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 flex-1 overflow-y-auto">
              {/* Left: R2 Receipt Viewer */}
              <div className="md:col-span-7 bg-[#F7F7F6] border-b md:border-b-0 md:border-r border-[#E4E4E7] p-5 flex flex-col items-center justify-center relative min-h-[300px]">
                {signedSlipUrl && (
                  <button
                    type="button"
                    onClick={() => setZoomed((z) => !z)}
                    className="absolute top-3 right-3 inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-[#E4E4E7] hover:border-[#0A0A0A] rounded-sm text-[#0A0A0A] cursor-pointer z-10"
                  >
                    {zoomed ? <ZoomOut className="w-3.5 h-3.5" /> : <ZoomIn className="w-3.5 h-3.5" />}
                    <span>{zoomed ? 'Fit' : 'Zoom'}</span>
                  </button>
                )}

                {loadingSlip ? (
                  <p className="text-xs text-neutral-500">Loading receipt...</p>
                ) : signedSlipUrl ? (
                  <div className="overflow-auto max-h-[56vh] w-full flex justify-center">
                    <img
                      src={signedSlipUrl}
                      alt={inspectingSlip.slip_file_name}
                      referrerPolicy="no-referrer"
                      className={`rounded-sm border border-[#E4E4E7] bg-white transition-transform duration-200 ${
                        zoomed ? 'w-full max-w-none scale-110 origin-top' : 'max-h-[52vh] w-auto object-contain'
                      }`}
                    />
                  </div>
                ) : (
                  <div className="text-center space-y-2 max-w-xs">
                    <Banknote className="w-6 h-6 text-neutral-400 mx-auto" />
                    <p className="text-xs text-neutral-600">
                      {inspectingSlip.slip_key
                        ? 'Unable to preview receipt image.'
                        : inspectingSlip.slip_file_name === 'Manual / WhatsApp Payment'
                          ? 'Recorded manually by administrator (WhatsApp / Cash payment — no slip uploaded in portal).'
                          : 'Slip image has been deleted.'}
                    </p>
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between gap-3 w-full text-[11px] font-mono text-neutral-500">
                  <span className="truncate">File: {inspectingSlip.slip_file_name || '—'}</span>
                  {inspectingSlip.slip_key && inspectingSlip.status !== 'pending' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleDeleteR2Slip}
                      className="inline-flex items-center gap-1 text-[#D81B60] hover:underline cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Delete Slip File</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Right: Details + Approve/Reject + 1-Click Notify on WhatsApp */}
              <div className="md:col-span-5 p-5 flex flex-col justify-between space-y-5 bg-white">
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                      Slip Details
                    </span>
                    <PaymentStatusTag status={inspectingSlip.status} />
                  </div>

                  <dl className="divide-y divide-[#E4E4E7] border-y border-[#E4E4E7] text-xs">
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-neutral-500">Student</dt>
                      <dd className="font-semibold text-[#0A0A0A] text-right">
                        {inspectingSlip.student_name}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-neutral-500">Phone</dt>
                      <dd className="font-mono text-[#0A0A0A] tabular-nums">
                        {inspectingSlip.student_phone || '—'}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-neutral-500">Batch</dt>
                      <dd className="font-semibold text-[#0A0A0A] text-right">
                        {inspectingSlip.batch_name}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-neutral-500">Month</dt>
                      <dd className="text-[#0A0A0A] tabular-nums">{inspectingSlip.month}</dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-neutral-500">Amount</dt>
                      <dd className="font-mono font-bold text-[#0A0A0A] tabular-nums">
                        {formatLKR(inspectingSlip.amount)}
                      </dd>
                    </div>
                    <div className="py-2.5 flex justify-between gap-2">
                      <dt className="text-neutral-500">Reference</dt>
                      <dd className="font-mono text-[#0A0A0A] tabular-nums">
                        {inspectingSlip.reference_no || '—'}
                      </dd>
                    </div>
                  </dl>

                  {inspectingSlip.rejection_reason && (
                    <div className="p-3 bg-[#F7F7F6] border-l-2 border-[#D81B60] text-xs">
                      <p className="font-semibold text-[#D81B60]">Rejection Reason</p>
                      <p className="text-neutral-700 mt-0.5">{inspectingSlip.rejection_reason}</p>
                    </div>
                  )}
                </div>

                <div className="space-y-3 pt-2">
                  {/* Immediate 1-Click Notify on WhatsApp Button after Approve/Reject */}
                  {reviewedOutcome && modalWhatsAppUrl && (
                    <div className="p-3.5 bg-[#0A0A0A] text-white rounded-sm space-y-2.5">
                      <p className="text-xs font-semibold text-[#F4C400]">
                        {reviewedOutcome.status === 'approved'
                          ? 'Approved — Send Student Confirmation'
                          : 'Rejected — Send Feedback to Student'}
                      </p>
                      <a
                        href={modalWhatsAppUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-bold uppercase tracking-wide bg-[#F4C400] text-[#0A0A0A] hover:bg-[#e5b800] rounded-sm transition-colors"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Notify on WhatsApp</span>
                      </a>
                    </div>
                  )}

                  {rejectMode ? (
                    <form onSubmit={handleReject} className="space-y-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#0A0A0A] mb-1">
                          Rejection Reason
                        </label>
                        <textarea
                          rows={3}
                          required
                          value={rejectionReason}
                          onChange={(e) => setRejectionReason(e.target.value)}
                          className="w-full px-3 py-2 text-xs border border-[#D81B60] focus:outline-none rounded-sm resize-none"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setRejectMode(false)}
                          className="py-2 text-xs font-medium border border-[#E4E4E7] rounded-sm cursor-pointer"
                        >
                          Back
                        </button>
                        <button
                          type="submit"
                          disabled={busy}
                          className="py-2 text-xs font-semibold bg-[#D81B60] text-white rounded-sm cursor-pointer disabled:opacity-50"
                        >
                          {busy ? 'Rejecting...' : 'Confirm Reject'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="space-y-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleApprove}
                        className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-bold uppercase tracking-wide bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 disabled:opacity-50 rounded-sm transition-colors cursor-pointer"
                      >
                        <Check className="w-4 h-4" />
                        <span>Approve & Activate Card</span>
                      </button>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setRejectMode(true)}
                        className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 text-xs font-semibold border border-[#D81B60] text-[#D81B60] hover:bg-[#D81B60] hover:text-white rounded-sm transition-colors cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Reject with Reason</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Manual / WhatsApp Payment Entry Modal */}
      {manualModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Record Manual or WhatsApp Payment"
        >
          <div className="w-full max-w-md bg-white border border-[#0A0A0A] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white border-l-4 border-[#F4C400] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Record Manual / WhatsApp Payment</h3>
                <p className="text-[11px] text-neutral-400">
                  Mark a student paid when they send their receipt via WhatsApp or cash
                </p>
              </div>
              <button
                type="button"
                onClick={() => setManualModalOpen(false)}
                className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleManualSubmit} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">Student *</label>
                <select
                  required
                  value={manualForm.user_id}
                  onChange={(e) => handleManualStudentChange(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                >
                  <option value="" disabled>
                    Select a student
                  </option>
                  {students.map((stu) => (
                    <option key={stu.id} value={stu.id}>
                      {stu.full_name} ({stu.student_code || stu.phone})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">Batch *</label>
                <select
                  required
                  value={manualForm.batch_id}
                  onChange={(e) => {
                    const bId = e.target.value;
                    const found = batches.find((b) => b.id === bId);
                    setManualForm({
                      ...manualForm,
                      batch_id: bId,
                      amount: found ? String(found.monthly_fee) : manualForm.amount,
                    });
                  }}
                  className="w-full px-3 py-2 bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                >
                  <option value="" disabled>
                    Select a batch
                  </option>
                  {batches.map((b) => {
                    const selectedStudent = students.find((s) => s.id === manualForm.user_id);
                    const isEnrolled = (selectedStudent?.enrolled_batch_ids || []).includes(b.id);
                    return (
                      <option key={b.id} value={b.id}>
                        {b.name} — {formatLKR(b.monthly_fee)}
                        {isEnrolled ? ' (Enrolled)' : ''}
                      </option>
                    );
                  })}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">Class Month *</label>
                  <input
                    type="text"
                    required
                    value={manualForm.month}
                    onChange={(e) => setManualForm({ ...manualForm, month: e.target.value })}
                    className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#0A0A0A] mb-1">
                    Amount (LKR) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={manualForm.amount}
                    onChange={(e) => setManualForm({ ...manualForm, amount: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">
                  Reference / Note (Optional)
                </label>
                <input
                  type="text"
                  value={manualForm.reference_no}
                  onChange={(e) => setManualForm({ ...manualForm, reference_no: e.target.value })}
                  className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
                <button
                  type="button"
                  onClick={() => setManualModalOpen(false)}
                  className="px-4 py-2 border border-[#E4E4E7] rounded-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || !manualForm.user_id || !manualForm.batch_id}
                  className="px-4 py-2 font-bold uppercase tracking-wide bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm cursor-pointer disabled:opacity-50"
                >
                  {busy ? 'Recording...' : 'Mark as Paid'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
