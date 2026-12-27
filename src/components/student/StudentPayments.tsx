import React, { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Building2,
  Check,
  Copy,
  Eye,
  FileImage,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useStudentData } from '../../context/StudentDataContext';
import { apiFetch } from '../../lib/api';
import { formatLKR, formatShortDate } from '../../lib/urlSafety';
import { PaymentRecord } from '../../types/lms';
import { PaymentStatusTag } from '../shared/StatusBadge';

export function StudentPayments() {
  const { user, siteSettings, pushToast } = useAuth();
  const { enrolledBatches, payments, refresh } = useStudentData();
  const [searchParams] = useSearchParams();

  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>(siteSettings.current_month);
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [localPreview, setLocalPreview] = useState<string>('');
  const [isDragging, setIsDragging] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedAcc, setCopiedAcc] = useState(false);

  const [inspectingSlip, setInspectingSlip] = useState<PaymentRecord | null>(null);
  const [signedSlipUrl, setSignedSlipUrl] = useState<string>('');
  const [loadingSlipUrl, setLoadingSlipUrl] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const paramBatch = searchParams.get('batch');
    if (paramBatch && enrolledBatches.some((b) => b.id === paramBatch)) {
      setSelectedBatchId(paramBatch);
    } else if (!selectedBatchId && enrolledBatches.length > 0) {
      setSelectedBatchId(enrolledBatches[0].id);
    }
  }, [enrolledBatches, searchParams, selectedBatchId]);

  useEffect(() => {
    setSelectedMonth(siteSettings.current_month);
  }, [siteSettings.current_month]);

  const selectedBatch = enrolledBatches.find((b) => b.id === selectedBatchId);

  const handleCopyAccount = () => {
    navigator.clipboard?.writeText(siteSettings.bank_details.accountNumber).catch(() => {});
    setCopiedAcc(true);
    pushToast('Bank account number copied');
    window.setTimeout(() => setCopiedAcc(false), 2000);
  };

  const handleFileSelected = (file: File) => {
    setSelectedFile(file);
    if (file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') setLocalPreview(reader.result);
      };
      reader.readAsDataURL(file);
    } else {
      setLocalPreview('');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBatchId || !selectedFile) {
      pushToast('Please select a batch and attach your bank transfer slip.', 'warning');
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append('batchId', selectedBatchId);
      formData.append('month', selectedMonth.trim());
      formData.append('referenceNo', referenceNo.trim());
      formData.append('slip', selectedFile);

      await apiFetch('/api/student/payments/upload', {
        method: 'POST',
        body: formData,
      });

      pushToast('Bank slip uploaded — Pending Verification', 'success');
      setReferenceNo('');
      setSelectedFile(null);
      setLocalPreview('');
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Slip upload failed.', 'warning');
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenSlipModal = async (slip: PaymentRecord) => {
    setInspectingSlip(slip);
    setSignedSlipUrl('');
    if (!slip.slip_key) return;
    setLoadingSlipUrl(true);
    try {
      const res = await apiFetch<{ url: string }>(
        `/api/payments/${encodeURIComponent(slip.id)}/slip-url`
      );
      setSignedSlipUrl(res.url);
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Unable to load receipt', 'warning');
    } finally {
      setLoadingSlipUrl(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[#E4E4E7]">
        <h2 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
          Class Cards & Bank Payments
        </h2>
        <p className="text-xs text-neutral-500 mt-0.5">
          Transfer monthly class fees to the academy account below and upload your slip for verification.
        </p>
      </div>

      {/* Top Two-Column Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Dynamic Bank Account Details from Supabase site_settings */}
        <section className="lg:col-span-5 bg-[#0A0A0A] text-white rounded-sm p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-3 pb-4 border-b border-neutral-800">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#F4C400]">
                Official Bank Account
              </p>
              <h3 className="text-base font-bold mt-1 text-white">
                {siteSettings.bank_details.bankName}
              </h3>
              <p className="text-xs text-neutral-400 mt-0.5">
                {siteSettings.bank_details.branchName}
              </p>
            </div>
            <Building2 className="w-5 h-5 text-neutral-500 shrink-0" />
          </div>

          <div className="space-y-3.5 text-xs">
            <div>
              <p className="text-neutral-400">Account Holder Name</p>
              <p className="text-sm font-semibold text-white mt-0.5">
                {siteSettings.bank_details.accountName}
              </p>
            </div>

            <div className="p-3.5 bg-white/[0.06] border border-neutral-800 rounded-sm flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] text-neutral-400 uppercase tracking-wide">
                  Account Number
                </p>
                <p className="font-mono text-base font-bold text-[#F4C400] mt-0.5 tabular-nums tracking-wider">
                  {siteSettings.bank_details.accountNumber}
                </p>
              </div>
              <button
                type="button"
                onClick={handleCopyAccount}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white text-[#0A0A0A] hover:bg-[#F4C400] rounded-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedAcc ? (
                  <Check className="w-3.5 h-3.5 text-[#D81B60]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                <span>{copiedAcc ? 'Copied' : 'Copy'}</span>
              </button>
            </div>

            <div className="pt-1 text-xs text-neutral-300 leading-relaxed border-t border-neutral-800/80">
              <p className="font-semibold text-white mb-1">Transfer Instructions</p>
              <p className="text-neutral-400">{siteSettings.bank_details.instructions}</p>
              <p className="font-mono text-[11px] text-neutral-300 mt-2">
                Your Reference:{' '}
                <span className="text-[#F4C400]">
                  {user?.student_code || user?.email}
                </span>
              </p>
            </div>
          </div>
        </section>

        {/* Upload Slip Form (Cloudflare R2 + Supabase payments) */}
        <section className="lg:col-span-7 bg-white border border-[#E4E4E7] rounded-sm p-5 sm:p-6">
          <h3 className="text-sm font-bold text-[#0A0A0A]">
            Upload Bank Transfer Slip
          </h3>
          <p className="text-xs text-neutral-500 mt-0.5 mb-5">
            Upload a clear transfer receipt for administrator verification.
          </p>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Enrolled Batch
                </label>
                <select
                  value={selectedBatchId}
                  onChange={(e) => setSelectedBatchId(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-xs bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm text-[#0A0A0A]"
                >
                  {enrolledBatches.length === 0 && (
                    <option value="">No enrolled batches</option>
                  )}
                  {enrolledBatches.map((batch) => (
                    <option key={batch.id} value={batch.id}>
                      {batch.name} — {formatLKR(batch.monthly_fee)}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Class Month
                </label>
                <input
                  type="text"
                  required
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  className="w-full px-3 py-2 text-xs bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm text-[#0A0A0A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Transfer Reference / Receipt No.
                </label>
                <input
                  type="text"
                  value={referenceNo}
                  onChange={(e) => setReferenceNo(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm text-[#0A0A0A]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                  Amount Payable
                </label>
                <div className="w-full px-3 py-2 text-xs font-mono font-semibold bg-[#F7F7F6] border border-[#E4E4E7] rounded-sm text-[#0A0A0A] tabular-nums">
                  {selectedBatch ? formatLKR(selectedBatch.monthly_fee) : 'LKR 0'}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0A0A0A] mb-1.5">
                Transfer Slip Image / PDF (Max 5 MB)
              </label>
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleFileSelected(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border border-dashed rounded-sm p-5 text-center cursor-pointer transition-colors ${
                  isDragging
                    ? 'border-[#D81B60] bg-[#D81B60]/5'
                    : 'border-neutral-300 hover:border-[#0A0A0A] bg-[#F7F7F6]/60'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,application/pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleFileSelected(file);
                  }}
                />
                {selectedFile ? (
                  <div className="flex items-center justify-center gap-4 text-left">
                    {localPreview && (
                      <img
                        src={localPreview}
                        alt="Selected bank slip preview"
                        className="w-14 h-16 object-cover border border-[#E4E4E7] rounded-sm shrink-0"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#0A0A0A] truncate">
                        {selectedFile.name}
                      </p>
                      <p className="text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                        {(selectedFile.size / 1024).toFixed(0)} KB · Click to replace
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Upload className="w-5 h-5 text-neutral-500 mx-auto" />
                    <p className="text-xs font-medium text-[#0A0A0A]">
                      Drop bank slip image here, or click to select file
                    </p>
                    <p className="text-[11px] text-neutral-500">
                      JPG, PNG, WebP, or PDF (Max 5 MB)
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="flex items-center justify-end pt-1">
              <button
                type="submit"
                disabled={submitting || enrolledBatches.length === 0 || !selectedFile}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 disabled:opacity-40 rounded-sm transition-colors cursor-pointer"
              >
                <FileImage className="w-3.5 h-3.5" />
                <span>{submitting ? 'Uploading Slip...' : 'Submit Slip for Verification'}</span>
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Payment History Table */}
      <section className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-[#0A0A0A]">
              Payment Submission History
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              Verification status and rejection feedback from academy review
            </p>
          </div>
          <span className="font-mono text-xs text-neutral-500 tabular-nums">
            {payments.length} {payments.length === 1 ? 'Record' : 'Records'}
          </span>
        </div>

        {payments.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            You have not submitted any bank slips yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E4E4E7] bg-[#F7F7F6] text-neutral-500">
                  <th className="py-2.5 px-5 font-semibold">Reference</th>
                  <th className="py-2.5 px-4 font-semibold">Batch & Month</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Amount</th>
                  <th className="py-2.5 px-4 font-semibold">Submitted</th>
                  <th className="py-2.5 px-4 font-semibold">Status</th>
                  <th className="py-2.5 px-5 font-semibold text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {payments.map((slip) => (
                  <tr key={slip.id} className="hover:bg-[#F7F7F6]/60">
                    <td className="py-3.5 px-5 font-mono text-[#0A0A0A] tabular-nums">
                      {slip.reference_no || '—'}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-[#0A0A0A]">{slip.batch_name}</div>
                      <div className="text-[11px] text-neutral-500 tabular-nums">{slip.month}</div>
                      {slip.rejection_reason && (
                        <p className="text-[11px] text-[#D81B60] mt-1 max-w-xs">
                          Note: {slip.rejection_reason}
                        </p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#0A0A0A] tabular-nums">
                      {formatLKR(slip.amount)}
                    </td>
                    <td className="py-3.5 px-4 text-neutral-600 tabular-nums whitespace-nowrap">
                      {formatShortDate(slip.created_at)}
                    </td>
                    <td className="py-3.5 px-4">
                      <PaymentStatusTag status={slip.status} />
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      {slip.slip_key ? (
                        <button
                          type="button"
                          onClick={() => handleOpenSlipModal(slip)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium border border-[#E4E4E7] hover:border-[#0A0A0A] rounded-sm text-[#0A0A0A] transition-colors cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>View</span>
                        </button>
                      ) : (
                        <span className="text-neutral-400">Archived</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Slip Viewer Modal */}
      {inspectingSlip && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Submitted Payment Slip"
        >
          <div className="w-full max-w-lg bg-white border border-[#0A0A0A] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold">{inspectingSlip.batch_name}</p>
                <p className="text-xs text-neutral-400">{inspectingSlip.month}</p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingSlip(null)}
                className="p-1 text-neutral-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 bg-[#F7F7F6] flex justify-center min-h-[260px] items-center">
              {loadingSlipUrl ? (
                <p className="text-xs text-neutral-500">Loading receipt...</p>
              ) : signedSlipUrl ? (
                <img
                  src={signedSlipUrl}
                  alt={inspectingSlip.slip_file_name}
                  referrerPolicy="no-referrer"
                  className="max-h-[55vh] w-auto object-contain border border-[#E4E4E7] rounded-sm bg-white"
                />
              ) : (
                <p className="text-xs text-neutral-500">Receipt preview unavailable.</p>
              )}
            </div>
            <div className="px-5 py-3.5 bg-white border-t border-[#E4E4E7] flex items-center justify-between text-xs">
              <PaymentStatusTag status={inspectingSlip.status} />
              <span className="font-mono font-semibold text-[#0A0A0A] tabular-nums">
                {formatLKR(inspectingSlip.amount)} · {inspectingSlip.reference_no}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
