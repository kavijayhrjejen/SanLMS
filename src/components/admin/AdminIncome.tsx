import React, { useMemo, useState } from 'react';
import {
  Banknote,
  Calendar,
  CheckCircle2,
  Clock,
  MessageCircle,
  Search,
  TrendingUp,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAdminData } from '../../context/AdminDataContext';
import { apiFetch } from '../../lib/api';
import { formatLKR, formatShortDate } from '../../lib/urlSafety';
import { MonthlyCardStatus, PaymentRecord } from '../../types/lms';
import { CardStatusTag } from '../shared/StatusBadge';

type PeriodMode = 'monthly' | 'yearly' | 'all';

function extractYear(monthLabel: string, createdAt?: string): string {
  const fromMonth = monthLabel.match(/\b(20\d{2})\b/);
  if (fromMonth) return fromMonth[1];
  if (createdAt) {
    const d = new Date(createdAt);
    if (!Number.isNaN(d.getTime())) return String(d.getFullYear());
  }
  return String(new Date().getFullYear());
}

function buildReminderWhatsAppUrl(params: {
  phone: string;
  studentName: string;
  batchName: string;
  month: string;
  fee: number;
  siteName: string;
}): string | null {
  const digits = params.phone.replace(/[^\d]/g, '');
  if (!digits) return null;
  const intl = digits.startsWith('0') ? `94${digits.slice(1)}` : digits;
  const msg = `Hello ${params.studentName}, this is a gentle reminder from ${params.siteName} regarding your ${params.month} class fee (${formatLKR(params.fee)}) for ${params.batchName}. Please upload your transfer slip on the portal or reply here once paid.`;
  return `https://wa.me/${intl}?text=${encodeURIComponent(msg)}`;
}

interface EnrollmentStatusRow {
  key: string;
  studentId: string;
  studentName: string;
  studentCode: string;
  studentPhone: string;
  batchId: string;
  batchName: string;
  monthlyFee: number;
  status: MonthlyCardStatus;
  payment?: PaymentRecord;
}

export function AdminIncome() {
  const { siteSettings, pushToast } = useAuth();
  const { students, batches, payments, lessons, refresh } = useAdminData();

  const currentMonth = siteSettings.current_month || 'May 2026';

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    if (currentMonth) set.add(currentMonth);
    payments.forEach((p) => {
      if (p.month) set.add(p.month);
    });
    lessons.forEach((l) => {
      if (l.month) set.add(l.month);
    });
    return Array.from(set);
  }, [currentMonth, payments, lessons]);

  const availableYears = useMemo(() => {
    const set = new Set<string>();
    set.add(extractYear(currentMonth));
    payments.forEach((p) => set.add(extractYear(p.month, p.created_at)));
    return Array.from(set).sort((a, b) => Number(b) - Number(a));
  }, [currentMonth, payments]);

  const [periodMode, setPeriodMode] = useState<PeriodMode>('monthly');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonth);
  const [selectedYear, setSelectedYear] = useState<string>(() => extractYear(currentMonth));
  const [batchFilter, setBatchFilter] = useState<string>('all');

  // Student breakdown controls
  const [rosterMonth, setRosterMonth] = useState<string>(currentMonth);
  const [rosterStatusFilter, setRosterStatusFilter] = useState<'all' | MonthlyCardStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick Manual / WhatsApp Mark Paid Modal
  const [payingRow, setPayingRow] = useState<EnrollmentStatusRow | null>(null);
  const [payAmount, setPayAmount] = useState('');
  const [payRef, setPayRef] = useState('');
  const [saving, setSaving] = useState(false);

  const effectiveRosterMonth = periodMode === 'monthly' ? selectedMonth : rosterMonth;

  // Payments matching period + batch filters
  const scopedPayments = useMemo(() => {
    return payments.filter((p) => {
      if (batchFilter !== 'all' && p.batch_id !== batchFilter) return false;
      if (periodMode === 'monthly') {
        return p.month === selectedMonth;
      }
      if (periodMode === 'yearly') {
        return extractYear(p.month, p.created_at) === selectedYear;
      }
      return true;
    });
  }, [payments, batchFilter, periodMode, selectedMonth, selectedYear]);

  const incomeSummary = useMemo(() => {
    let collectedTotal = 0;
    let approvedCount = 0;
    let pendingTotal = 0;
    let pendingCount = 0;

    scopedPayments.forEach((p) => {
      if (p.status === 'approved') {
        collectedTotal += Number(p.amount) || 0;
        approvedCount += 1;
      } else if (p.status === 'pending') {
        pendingTotal += Number(p.amount) || 0;
        pendingCount += 1;
      }
    });

    return { collectedTotal, approvedCount, pendingTotal, pendingCount };
  }, [scopedPayments]);

  // Monthly breakdown table for Yearly / All Time view
  const monthlyBreakdown = useMemo(() => {
    const map = new Map<
      string,
      { month: string; approvedCount: number; pendingCount: number; collected: number; pendingAmount: number }
    >();

    scopedPayments.forEach((p) => {
      const m = p.month || 'Unspecified';
      const entry = map.get(m) || {
        month: m,
        approvedCount: 0,
        pendingCount: 0,
        collected: 0,
        pendingAmount: 0,
      };
      if (p.status === 'approved') {
        entry.approvedCount += 1;
        entry.collected += Number(p.amount) || 0;
      } else if (p.status === 'pending') {
        entry.pendingCount += 1;
        entry.pendingAmount += Number(p.amount) || 0;
      }
      map.set(m, entry);
    });

    return Array.from(map.values()).sort((a, b) => b.collected - a.collected);
  }, [scopedPayments]);

  // Paid / Pending / Unpaid enrollment rows for effectiveRosterMonth
  const enrollmentRows = useMemo<EnrollmentStatusRow[]>(() => {
    const batchMap = new Map(batches.map((b) => [b.id, b]));
    const monthPayments = payments.filter((p) => p.month === effectiveRosterMonth);

    const paymentByKey = new Map<string, PaymentRecord>();
    monthPayments.forEach((p) => {
      const k = `${p.user_id}::${p.batch_id}`;
      const existing = paymentByKey.get(k);
      // Prioritize approved > pending > rejected
      if (!existing) {
        paymentByKey.set(k, p);
      } else if (p.status === 'approved' && existing.status !== 'approved') {
        paymentByKey.set(k, p);
      } else if (p.status === 'pending' && existing.status === 'rejected') {
        paymentByKey.set(k, p);
      }
    });

    const rows: EnrollmentStatusRow[] = [];
    students.forEach((stu) => {
      if (stu.status === 'blocked') return;
      const enrolledIds = stu.enrolled_batch_ids || [];
      enrolledIds.forEach((bid) => {
        if (batchFilter !== 'all' && bid !== batchFilter) return;
        const batch = batchMap.get(bid);
        if (!batch) return;
        const k = `${stu.id}::${bid}`;
        const pay = paymentByKey.get(k);
        let status: MonthlyCardStatus = 'unpaid';
        if (pay?.status === 'approved') status = 'paid';
        else if (pay?.status === 'pending') status = 'pending';

        rows.push({
          key: k,
          studentId: stu.id,
          studentName: stu.full_name,
          studentCode: stu.student_code || stu.email,
          studentPhone: stu.phone || '',
          batchId: bid,
          batchName: batch.name,
          monthlyFee: Number(batch.monthly_fee) || 0,
          status,
          payment: pay,
        });
      });
    });

    return rows.sort((a, b) => {
      const order: Record<MonthlyCardStatus, number> = { unpaid: 0, pending: 1, paid: 2 };
      if (order[a.status] !== order[b.status]) return order[a.status] - order[b.status];
      return a.studentName.localeCompare(b.studentName);
    });
  }, [students, batches, payments, effectiveRosterMonth, batchFilter]);

  const rosterStats = useMemo(() => {
    let paidCount = 0;
    let pendingCount = 0;
    let unpaidCount = 0;
    let unpaidExpectedLkr = 0;

    enrollmentRows.forEach((r) => {
      if (r.status === 'paid') paidCount += 1;
      else if (r.status === 'pending') pendingCount += 1;
      else {
        unpaidCount += 1;
        unpaidExpectedLkr += r.monthlyFee;
      }
    });

    const total = enrollmentRows.length;
    const paidPct = total > 0 ? Math.round((paidCount / total) * 100) : 0;

    return { paidCount, pendingCount, unpaidCount, unpaidExpectedLkr, total, paidPct };
  }, [enrollmentRows]);

  const filteredRosterRows = useMemo(() => {
    return enrollmentRows.filter((row) => {
      if (rosterStatusFilter !== 'all' && row.status !== rosterStatusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          row.studentName.toLowerCase().includes(q) ||
          row.studentCode.toLowerCase().includes(q) ||
          row.studentPhone.toLowerCase().includes(q) ||
          row.batchName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [enrollmentRows, rosterStatusFilter, searchQuery]);

  const openQuickMarkPaid = (row: EnrollmentStatusRow) => {
    setPayingRow(row);
    setPayAmount(String(row.monthlyFee));
    setPayRef('');
  };

  const handleConfirmQuickPaid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!payingRow) return;
    setSaving(true);
    try {
      await apiFetch('/api/admin/payments/manual', {
        method: 'POST',
        body: JSON.stringify({
          user_id: payingRow.studentId,
          batch_id: payingRow.batchId,
          month: effectiveRosterMonth,
          amount: payAmount === '' ? payingRow.monthlyFee : Number(payAmount),
          reference_no: payRef,
        }),
      });
      pushToast(
        `Marked ${payingRow.studentName} as PAID for ${effectiveRosterMonth}`,
        'success'
      );
      setPayingRow(null);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to record manual payment', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const periodLabel =
    periodMode === 'monthly'
      ? selectedMonth
      : periodMode === 'yearly'
        ? `Year ${selectedYear}`
        : 'All Time';

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E4E4E7]">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
            Income & Payment Reports
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Track monthly, yearly, and total academy income alongside paid and unpaid student balances.
          </p>
        </div>
        <span className="font-mono text-xs text-neutral-500 tabular-nums">
          Scope: {periodLabel}
        </span>
      </div>

      {/* Period & Batch Filter Bar */}
      <div className="bg-white border border-[#E4E4E7] rounded-sm p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center p-1 bg-[#F7F7F6] border border-[#E4E4E7] rounded-sm gap-1">
          {(
            [
              { id: 'monthly', label: 'Monthly' },
              { id: 'yearly', label: 'Yearly' },
              { id: 'all', label: 'All Time' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => setPeriodMode(mode.id)}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer whitespace-nowrap ${
                periodMode === mode.id
                  ? 'bg-[#0A0A0A] text-[#F4C400]'
                  : 'text-neutral-600 hover:text-[#0A0A0A]'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {periodMode === 'monthly' && (
            <div className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-neutral-400" />
              <select
                value={selectedMonth}
                onChange={(e) => {
                  setSelectedMonth(e.target.value);
                  setRosterMonth(e.target.value);
                }}
                aria-label="Select month"
                className="px-3 py-2 text-xs font-medium bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
              >
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          )}

          {periodMode === 'yearly' && (
            <div className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-neutral-400" />
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                aria-label="Select year"
                className="px-3 py-2 text-xs font-mono font-medium bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm tabular-nums"
              >
                {availableYears.map((y) => (
                  <option key={y} value={y}>
                    {y}
                  </option>
                ))}
              </select>
            </div>
          )}

          <select
            value={batchFilter}
            onChange={(e) => setBatchFilter(e.target.value)}
            aria-label="Filter by batch"
            className="px-3 py-2 text-xs font-medium bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
          >
            <option value="all">All Batches</option>
            {batches.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* 4 Editorial KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#0A0A0A] text-white border border-[#0A0A0A] border-l-4 border-l-[#F4C400] rounded-sm p-5">
          <div className="flex items-center justify-between text-xs text-neutral-400">
            <span>Total Collected Income</span>
            <TrendingUp className="w-4 h-4 text-[#F4C400]" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-white mt-2 font-mono tabular-nums">
            {formatLKR(incomeSummary.collectedTotal)}
          </p>
          <p className="text-[11px] text-neutral-400 mt-1 tabular-nums">
            {incomeSummary.approvedCount} approved{' '}
            {incomeSummary.approvedCount === 1 ? 'payment' : 'payments'} ({periodLabel})
          </p>
        </div>

        <div className="bg-white border border-[#E4E4E7] rounded-sm p-5">
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span>Pending Verification</span>
            <Clock className="w-4 h-4 text-[#F4C400]" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-[#0A0A0A] mt-2 font-mono tabular-nums">
            {formatLKR(incomeSummary.pendingTotal)}
          </p>
          <p className="text-[11px] text-neutral-500 mt-1 tabular-nums">
            {incomeSummary.pendingCount} pending {incomeSummary.pendingCount === 1 ? 'slip' : 'slips'} awaiting review
          </p>
        </div>

        <div className="bg-white border border-[#E4E4E7] rounded-sm p-5">
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span>Paid ({effectiveRosterMonth})</span>
            <CheckCircle2 className="w-4 h-4 text-[#0A0A0A]" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-[#0A0A0A] mt-2 font-mono tabular-nums">
            {rosterStats.paidCount}{' '}
            <span className="text-sm font-normal text-neutral-400">/ {rosterStats.total}</span>
          </p>
          <p className="text-[11px] text-neutral-500 mt-1 tabular-nums">
            {rosterStats.paidPct}% of active batch enrollments settled
          </p>
        </div>

        <div className="bg-white border border-[#E4E4E7] border-l-4 border-l-[#D81B60] rounded-sm p-5">
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span>Unpaid ({effectiveRosterMonth})</span>
            <Users className="w-4 h-4 text-[#D81B60]" />
          </div>
          <p className="text-2xl font-bold tracking-tight text-[#D81B60] mt-2 font-mono tabular-nums">
            {rosterStats.unpaidCount}
          </p>
          <p className="text-[11px] text-neutral-600 mt-1 font-mono tabular-nums">
            Expected balance: {formatLKR(rosterStats.unpaidExpectedLkr)}
          </p>
        </div>
      </section>

      {/* Monthly Summary Breakdown (Visible in Yearly or All Time mode) */}
      {periodMode !== 'monthly' && (
        <section className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#E4E4E7] flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-[#0A0A0A]">
                Monthly Income Breakdown ({periodLabel})
              </h3>
              <p className="text-xs text-neutral-500 mt-0.5">
                Collected revenue grouped by class month
              </p>
            </div>
            <span className="font-mono text-xs text-neutral-500 tabular-nums">
              {monthlyBreakdown.length} {monthlyBreakdown.length === 1 ? 'Month' : 'Months'}
            </span>
          </div>

          {monthlyBreakdown.length === 0 ? (
            <div className="p-8 text-center text-xs text-neutral-500">
              No payment records found for {periodLabel}.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E4E4E7] bg-[#F7F7F6] text-neutral-500">
                    <th className="py-3 px-5 font-semibold">Class Month</th>
                    <th className="py-3 px-4 font-semibold text-right">Approved Slips</th>
                    <th className="py-3 px-4 font-semibold text-right">Pending Slips</th>
                    <th className="py-3 px-4 font-semibold text-right">Collected Income</th>
                    <th className="py-3 px-5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E4E7]">
                  {monthlyBreakdown.map((item) => (
                    <tr key={item.month} className="hover:bg-[#F7F7F6]/60">
                      <td className="py-3 px-5 font-semibold text-[#0A0A0A]">{item.month}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-700">
                        {item.approvedCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-neutral-500">
                        {item.pendingCount}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold text-[#0A0A0A] tabular-nums">
                        {formatLKR(item.collected)}
                      </td>
                      <td className="py-3 px-5 text-right">
                        <button
                          type="button"
                          onClick={() => setRosterMonth(item.month)}
                          className={`px-2.5 py-1 text-[11px] font-semibold rounded-sm border transition-colors cursor-pointer ${
                            rosterMonth === item.month
                              ? 'bg-[#0A0A0A] text-[#F4C400] border-[#0A0A0A]'
                              : 'border-[#E4E4E7] text-[#0A0A0A] hover:border-[#0A0A0A]'
                          }`}
                        >
                          {rosterMonth === item.month ? 'Inspecting' : 'View Paid / Unpaid'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Paid vs Unpaid Student Payment Status Breakdown */}
      <section className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E4E4E7] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-[#0A0A0A]">
              Paid & Unpaid Student Roster — {effectiveRosterMonth}
            </h3>
            <p className="text-xs text-neutral-500 mt-0.5">
              See who has paid and who has not paid yet, mark WhatsApp payments as paid, or send a reminder.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {periodMode !== 'monthly' && (
              <select
                value={rosterMonth}
                onChange={(e) => setRosterMonth(e.target.value)}
                aria-label="Inspect month roster"
                className="px-2.5 py-1.5 text-xs font-medium bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
              >
                {availableMonths.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search student or batch..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm w-48 sm:w-56"
              />
            </div>
          </div>
        </div>

        {/* Status Filter Tabs */}
        <div className="px-5 py-3 bg-[#F7F7F6] border-b border-[#E4E4E7] flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'all', label: `All (${rosterStats.total})` },
                { id: 'unpaid', label: `Unpaid (${rosterStats.unpaidCount})` },
                { id: 'pending', label: `Pending (${rosterStats.pendingCount})` },
                { id: 'paid', label: `Paid (${rosterStats.paidCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setRosterStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer tabular-nums whitespace-nowrap ${
                  rosterStatusFilter === tab.id
                    ? 'bg-[#0A0A0A] text-[#F4C400]'
                    : 'bg-white border border-[#E4E4E7] text-neutral-600 hover:text-[#0A0A0A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <span className="font-mono text-[11px] text-neutral-500 tabular-nums">
            Showing {filteredRosterRows.length} enrollment{filteredRosterRows.length === 1 ? '' : 's'}
          </span>
        </div>

        {filteredRosterRows.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">
            No student enrollments match the selected filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E4E4E7] bg-white text-neutral-500">
                  <th className="py-3 px-5 font-semibold">Student</th>
                  <th className="py-3 px-4 font-semibold">Batch</th>
                  <th className="py-3 px-4 font-semibold text-right">Monthly Fee</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold">Payment Details</th>
                  <th className="py-3 px-5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredRosterRows.map((row) => {
                  const reminderUrl =
                    row.status === 'unpaid'
                      ? buildReminderWhatsAppUrl({
                          phone: row.studentPhone,
                          studentName: row.studentName,
                          batchName: row.batchName,
                          month: effectiveRosterMonth,
                          fee: row.monthlyFee,
                          siteName: siteSettings.site_name,
                        })
                      : null;

                  return (
                    <tr key={row.key} className="hover:bg-[#F7F7F6]/60">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#0A0A0A]">{row.studentName}</div>
                        <div className="font-mono text-[11px] text-neutral-500 tabular-nums">
                          {row.studentCode}
                          {row.studentPhone ? ` · ${row.studentPhone}` : ''}
                        </div>
                      </td>

                      <td className="py-3.5 px-4 font-medium text-[#0A0A0A]">{row.batchName}</td>

                      <td className="py-3.5 px-4 text-right font-mono font-semibold text-[#0A0A0A] tabular-nums whitespace-nowrap">
                        {formatLKR(row.monthlyFee)}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <CardStatusTag status={row.status} />
                      </td>

                      <td className="py-3.5 px-4">
                        {row.payment && row.status !== 'unpaid' ? (
                          <div>
                            <div className="font-mono text-[#0A0A0A] tabular-nums">
                              {formatLKR(row.payment.amount)} · {row.payment.reference_no || '—'}
                            </div>
                            <div className="text-[11px] text-neutral-500 tabular-nums">
                              {formatShortDate(row.payment.reviewed_at || row.payment.created_at)}
                            </div>
                          </div>
                        ) : (
                          <span className="text-neutral-400">Not settled</span>
                        )}
                      </td>

                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          {row.status !== 'paid' && (
                            <button
                              type="button"
                              onClick={() => openQuickMarkPaid(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm transition-colors cursor-pointer"
                            >
                              <Banknote className="w-3.5 h-3.5" />
                              <span>Mark Paid</span>
                            </button>
                          )}
                          {reminderUrl && (
                            <a
                              href={reminderUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold bg-[#F4C400] text-[#0A0A0A] hover:bg-[#e5b800] rounded-sm transition-colors"
                              title="Send WhatsApp fee reminder"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                              <span>Remind</span>
                            </a>
                          )}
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

      {/* Quick Mark Paid Modal (WhatsApp / Manual) */}
      {payingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Mark Student Paid"
        >
          <div className="w-full max-w-md bg-white border border-[#0A0A0A] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white border-l-4 border-[#F4C400] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Mark Payment as Paid</h3>
                <p className="text-[11px] text-neutral-400 font-mono">
                  {payingRow.studentName} · {payingRow.batchName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayingRow(null)}
                className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleConfirmQuickPaid} className="p-5 space-y-4 text-xs">
              <div className="p-3 bg-[#F7F7F6] border border-[#E4E4E7] rounded-sm flex items-center justify-between">
                <span className="text-neutral-500">Class Month</span>
                <span className="font-semibold text-[#0A0A0A]">{effectiveRosterMonth}</span>
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">
                  Amount Collected (LKR) *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm tabular-nums"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1">
                  Reference / Note (Optional)
                </label>
                <input
                  type="text"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
                <button
                  type="button"
                  onClick={() => setPayingRow(null)}
                  className="px-4 py-2 border border-[#E4E4E7] rounded-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 font-bold uppercase tracking-wide bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Recording...' : 'Confirm Paid'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
