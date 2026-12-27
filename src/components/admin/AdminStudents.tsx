import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Layers,
  Package,
  Search,
  ShieldBan,
  Upload,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useAdminData } from '../../context/AdminDataContext';
import { apiFetch } from '../../lib/api';
import {
  MonthlyCardStatus,
  TuteDispatchStatus,
  UserProfile,
} from '../../types/lms';
import {
  AccountStatusTag,
  CardStatusTag,
  TuteDispatchTag,
} from '../shared/StatusBadge';

interface ParsedCsvStudent {
  row: number;
  full_name: string;
  email: string;
  password: string;
  phone: string;
  school: string;
  district: string;
  status: 'active' | 'pending';
  batch_names: string[];
}

interface BulkImportResult {
  createdCount: number;
  failedCount: number;
  errors: Array<{ row: number; email: string; reason: string }>;
}

const CSV_TEMPLATE_HEADERS = [
  'full_name',
  'email',
  'password',
  'phone',
  'school',
  'district',
  'status',
  'batches',
];

const CSV_COLUMN_GUIDE = [
  {
    column: 'full_name',
    required: true,
    description: 'Student full name',
  },
  {
    column: 'email',
    required: true,
    description: 'Unique login email address',
  },
  {
    column: 'password',
    required: true,
    description: 'Initial login password (minimum 6 characters)',
  },
  {
    column: 'phone',
    required: true,
    description: 'WhatsApp phone number',
  },
  {
    column: 'school',
    required: false,
    description: 'School name',
  },
  {
    column: 'district',
    required: false,
    description: 'District',
  },
  {
    column: 'status',
    required: false,
    description: 'active or pending (defaults to active if blank)',
  },
  {
    column: 'batches',
    required: false,
    description: 'Exact batch names separated by semicolon (;) or select batches below',
  },
];

function parseCsvMatrix(text: string): string[][] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const next = cleaned[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);

  return rows;
}

function normalizeHeaderName(raw: string): string {
  const key = raw.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (key === 'fullname' || key === 'name' || key === 'studentname') return 'full_name';
  if (key === 'email' || key === 'emailaddress') return 'email';
  if (key === 'password' || key === 'pass') return 'password';
  if (key === 'phone' || key === 'phonenumber' || key === 'whatsapp' || key === 'whatsappphone' || key === 'mobile') {
    return 'phone';
  }
  if (key === 'school') return 'school';
  if (key === 'district') return 'district';
  if (key === 'status') return 'status';
  if (key === 'batches' || key === 'batch') return 'batches';
  return key;
}

export function AdminStudents() {
  const { siteSettings, pushToast } = useAuth();
  const { students, batches, refresh } = useAdminData();

  const [searchQuery, setSearchQuery] = useState('');
  const [batchFilter, setBatchFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | MonthlyCardStatus>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'pending' | 'blocked'>('all');

  const [assignModalStudent, setAssignModalStudent] = useState<UserProfile | null>(null);
  const [selectedBatchIds, setSelectedBatchIds] = useState<string[]>([]);

  const [tuteModalStudent, setTuteModalStudent] = useState<UserProfile | null>(null);
  const [tuteStatus, setTuteStatus] = useState<TuteDispatchStatus>('not_dispatched');
  const [tuteTrackingUrl, setTuteTrackingUrl] = useState('');

  // Add Student Modal (Manual Entry + CSV Upload)
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addTab, setAddTab] = useState<'manual' | 'csv'>('manual');
  const [manualForm, setManualForm] = useState({
    full_name: '',
    email: '',
    password: '',
    phone: '',
    school: '',
    district: '',
    status: 'active' as 'active' | 'pending',
    batch_ids: [] as string[],
  });

  // CSV Upload state
  const csvFileInputRef = useRef<HTMLInputElement | null>(null);
  const [csvFileName, setCsvFileName] = useState('');
  const [csvRows, setCsvRows] = useState<ParsedCsvStudent[]>([]);
  const [csvParseError, setCsvParseError] = useState<string | null>(null);
  const [csvDefaultBatchIds, setCsvDefaultBatchIds] = useState<string[]>([]);
  const [csvImporting, setCsvImporting] = useState(false);
  const [csvResult, setCsvResult] = useState<BulkImportResult | null>(null);

  const [saving, setSaving] = useState(false);

  const getPrimaryPaymentStatus = (student: UserProfile): MonthlyCardStatus => {
    const enrolled = student.enrolled_batch_ids || [];
    if (enrolled.length === 0) return 'unpaid';
    const statusMap = student.monthly_card_status || {};
    const statuses = enrolled.map((bid) => statusMap[bid] || 'unpaid');
    if (statuses.every((s) => s === 'paid')) return 'paid';
    if (statuses.includes('pending')) return 'pending';
    return 'unpaid';
  };

  const filteredStudents = students.filter((student) => {
    const enrolled = student.enrolled_batch_ids || [];
    if (batchFilter !== 'all' && !enrolled.includes(batchFilter)) return false;
    if (statusFilter !== 'all' && student.status !== statusFilter) return false;
    if (paymentFilter !== 'all') {
      const statusMap = student.monthly_card_status || {};
      const matched =
        batchFilter !== 'all'
          ? (statusMap[batchFilter] || 'unpaid') === paymentFilter
          : getPrimaryPaymentStatus(student) === paymentFilter;
      if (!matched) return false;
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        student.full_name.toLowerCase().includes(q) ||
        (student.student_code || '').toLowerCase().includes(q) ||
        student.email.toLowerCase().includes(q) ||
        student.phone.toLowerCase().includes(q) ||
        (student.school || '').toLowerCase().includes(q)
      );
    }
    return true;
  });

  const getBatchName = (batchId: string) =>
    batches.find((b) => b.id === batchId)?.name || 'Batch';

  const openAddModal = () => {
    setAddTab('manual');
    setManualForm({
      full_name: '',
      email: '',
      password: '',
      phone: '',
      school: '',
      district: '',
      status: 'active',
      batch_ids: [],
    });
    setCsvFileName('');
    setCsvRows([]);
    setCsvParseError(null);
    setCsvDefaultBatchIds([]);
    setCsvResult(null);
    setAddModalOpen(true);
  };

  const handleCreateManualStudent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/admin/students', {
        method: 'POST',
        body: JSON.stringify(manualForm),
      });
      pushToast(`Added student ${manualForm.full_name}`, 'success');
      setAddModalOpen(false);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to add student', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadCsvTemplate = () => {
    const content = `${CSV_TEMPLATE_HEADERS.join(',')}\n`;
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'students_template.csv';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleCsvFileSelected = async (file: File) => {
    setCsvParseError(null);
    setCsvResult(null);
    setCsvFileName(file.name);
    setCsvRows([]);

    try {
      const text = await file.text();
      const matrix = parseCsvMatrix(text);
      if (matrix.length < 2) {
        setCsvParseError('The CSV file must contain a header row and at least one student row.');
        return;
      }

      const headers = matrix[0].map(normalizeHeaderName);
      const requiredHeaders = ['full_name', 'email', 'password', 'phone'];
      const missingHeaders = requiredHeaders.filter((h) => !headers.includes(h));

      if (missingHeaders.length > 0) {
        setCsvParseError(
          `Missing required columns: ${missingHeaders.join(', ')}. Download the CSV template to match the required headers.`
        );
        return;
      }

      const idx = (name: string) => headers.indexOf(name);
      const parsed: ParsedCsvStudent[] = [];

      for (let r = 1; r < matrix.length; r++) {
        const cols = matrix[r];
        const getVal = (name: string) => {
          const i = idx(name);
          return i >= 0 && i < cols.length ? cols[i].trim() : '';
        };

        const rawBatches = getVal('batches');
        const batchNames = rawBatches
          ? rawBatches
              .split(';')
              .map((b) => b.trim())
              .filter(Boolean)
          : [];

        parsed.push({
          row: r + 1,
          full_name: getVal('full_name'),
          email: getVal('email'),
          password: getVal('password'),
          phone: getVal('phone'),
          school: getVal('school'),
          district: getVal('district'),
          status: getVal('status').toLowerCase() === 'pending' ? 'pending' : 'active',
          batch_names: batchNames,
        });
      }

      if (parsed.length > 200) {
        setCsvParseError('Maximum 200 students can be uploaded per CSV file. Split larger files into batches.');
        return;
      }

      setCsvRows(parsed);
    } catch {
      setCsvParseError('Could not read the selected CSV file.');
    }
  };

  const handleBulkImport = async () => {
    if (csvRows.length === 0) return;
    setCsvImporting(true);
    setCsvResult(null);
    try {
      const res = await apiFetch<BulkImportResult>('/api/admin/students/bulk', {
        method: 'POST',
        body: JSON.stringify({
          students: csvRows,
          default_batch_ids: csvDefaultBatchIds,
        }),
      });
      setCsvResult(res);
      if (res.createdCount > 0) {
        pushToast(
          `Imported ${res.createdCount} student${res.createdCount === 1 ? '' : 's'}`,
          'success'
        );
        await refresh();
      } else {
        pushToast('No students were imported. Check the row errors below.', 'warning');
      }
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'CSV import failed', 'warning');
    } finally {
      setCsvImporting(false);
    }
  };

  const openAssignModal = (student: UserProfile) => {
    setAssignModalStudent(student);
    setSelectedBatchIds([...(student.enrolled_batch_ids || [])]);
  };

  const handleSaveBatches = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignModalStudent) return;
    setSaving(true);
    try {
      await apiFetch(
        `/api/admin/students/${encodeURIComponent(assignModalStudent.id)}/batches`,
        {
          method: 'PUT',
          body: JSON.stringify({ batch_ids: selectedBatchIds }),
        }
      );
      pushToast(`Updated batch enrollments for ${assignModalStudent.full_name}`, 'success');
      setAssignModalStudent(null);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update batches', 'warning');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAccountStatus = async (student: UserProfile) => {
    const nextStatus = student.status === 'active' ? 'blocked' : 'active';
    try {
      await apiFetch(`/api/admin/students/${encodeURIComponent(student.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      pushToast(
        `${student.full_name} account ${nextStatus === 'active' ? 'approved' : 'blocked'}`,
        nextStatus === 'active' ? 'success' : 'warning'
      );
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Status update failed', 'warning');
    }
  };

  const openTuteModal = (student: UserProfile) => {
    setTuteModalStudent(student);
    setTuteStatus(student.tute_dispatch_status || 'not_dispatched');
    setTuteTrackingUrl(student.tute_tracking_url || '');
  };

  const handleSaveTuteDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tuteModalStudent) return;
    setSaving(true);
    try {
      await apiFetch(`/api/admin/students/${encodeURIComponent(tuteModalStudent.id)}`, {
        method: 'PATCH',
        body: JSON.stringify({
          tute_dispatch_status: tuteStatus,
          tute_tracking_url: tuteTrackingUrl.trim() || null,
        }),
      });
      pushToast(`Updated tute dispatch status for ${tuteModalStudent.full_name}`, 'success');
      setTuteModalStudent(null);
      await refresh();
    } catch (err) {
      pushToast(err instanceof Error ? err.message : 'Failed to update tute status', 'warning');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pb-4 border-b border-[#E4E4E7]">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-[#0A0A0A]">
            Student Directory & Batch Enrollment
          </h2>
          <p className="text-xs text-neutral-500 mt-0.5">
            Add students manually or via CSV, manage batch enrollments, approve or block accounts, and track printed tute dispatch.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span className="font-mono text-xs text-neutral-500 tabular-nums hidden sm:inline">
            {filteredStudents.length} / {students.length} students
          </span>
          <button
            type="button"
            onClick={openAddModal}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold uppercase tracking-wide bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Add Student</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-[#E4E4E7] rounded-sm p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search name, ID, phone, school..."
            className="w-full pl-8 pr-3 py-2 text-xs bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
          />
        </div>

        <select
          value={batchFilter}
          onChange={(e) => setBatchFilter(e.target.value)}
          aria-label="Filter by batch"
          className="px-3 py-2 text-xs font-medium bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
        >
          <option value="all">All Batches</option>
          {batches.map((b) => (
            <option key={b.id} value={b.id}>{b.name}</option>
          ))}
        </select>

        <select
          value={paymentFilter}
          onChange={(e) => setPaymentFilter(e.target.value as 'all' | MonthlyCardStatus)}
          aria-label="Filter by payment status"
          className="px-3 py-2 text-xs font-medium bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
        >
          <option value="all">All Payment Status ({siteSettings.current_month})</option>
          <option value="paid">Paid</option>
          <option value="pending">Pending Verification</option>
          <option value="unpaid">Unpaid</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as 'all' | 'active' | 'pending' | 'blocked')
          }
          aria-label="Filter by account status"
          className="px-3 py-2 text-xs font-medium bg-white border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
        >
          <option value="all">All Account Status</option>
          <option value="active">Active</option>
          <option value="pending">Pending Approval</option>
          <option value="blocked">Blocked</option>
        </select>
      </div>

      {/* Students Table */}
      <section className="bg-white border border-[#E4E4E7] rounded-sm overflow-hidden">
        {filteredStudents.length === 0 ? (
          <div className="p-10 text-center text-xs text-neutral-500">
            No students found matching your filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[#E4E4E7] bg-[#F7F7F6] text-neutral-500">
                  <th className="py-3 px-5 font-semibold">Student</th>
                  <th className="py-3 px-4 font-semibold">Assigned Batches</th>
                  <th className="py-3 px-4 font-semibold">{siteSettings.current_month} Card</th>
                  <th className="py-3 px-4 font-semibold">Tute Pack</th>
                  <th className="py-3 px-4 font-semibold">Account</th>
                  <th className="py-3 px-5 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E4E4E7]">
                {filteredStudents.map((student) => {
                  const enrolled = student.enrolled_batch_ids || [];
                  const overallCard = getPrimaryPaymentStatus(student);
                  return (
                    <tr key={student.id} className="hover:bg-[#F7F7F6]/60">
                      <td className="py-3.5 px-5">
                        <div className="font-semibold text-[#0A0A0A]">{student.full_name}</div>
                        <div className="font-mono text-[11px] text-neutral-500 mt-0.5 tabular-nums">
                          {student.student_code || student.email} · {student.phone}
                        </div>
                        {student.school && (
                          <div className="text-[11px] text-neutral-500">{student.school}</div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 max-w-xs">
                        {enrolled.length === 0 ? (
                          <span className="text-neutral-400">Unassigned</span>
                        ) : (
                          <div className="space-y-0.5">
                            {enrolled.map((bid) => (
                              <div key={bid} className="text-neutral-800 font-medium">
                                {getBatchName(bid)}
                              </div>
                            ))}
                          </div>
                        )}
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <CardStatusTag status={overallCard} />
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openTuteModal(student)}
                          className="cursor-pointer hover:opacity-80 transition-opacity"
                          title="Update tute dispatch status"
                        >
                          <TuteDispatchTag status={student.tute_dispatch_status || 'not_dispatched'} />
                        </button>
                      </td>

                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <AccountStatusTag status={student.status} />
                      </td>

                      <td className="py-3.5 px-5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openAssignModal(student)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium border border-[#E4E4E7] hover:border-[#0A0A0A] rounded-sm text-[#0A0A0A] cursor-pointer"
                          >
                            <Layers className="w-3.5 h-3.5" />
                            <span>Batches</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => openTuteModal(student)}
                            className="p-1.5 border border-[#E4E4E7] hover:border-[#0A0A0A] rounded-sm text-neutral-700 cursor-pointer"
                            title="Update Tute Dispatch"
                            aria-label="Update tute dispatch"
                          >
                            <Package className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleAccountStatus(student)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-sm transition-colors cursor-pointer ${
                              student.status === 'active'
                                ? 'border border-[#D81B60] text-[#D81B60] hover:bg-[#D81B60] hover:text-white'
                                : 'bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800'
                            }`}
                          >
                            {student.status === 'active' ? (
                              <>
                                <ShieldBan className="w-3.5 h-3.5" />
                                <span>Block</span>
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Approve</span>
                              </>
                            )}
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

      {/* Add Student Modal (Manual Entry & CSV Bulk Upload) */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-2xl bg-white border border-[#0A0A0A] rounded-md overflow-hidden my-auto max-h-[92vh] flex flex-col">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white border-l-4 border-[#F4C400] flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-sm font-semibold">Add Student</h3>
                <p className="text-[11px] text-neutral-400">
                  Create a student account manually or bulk import using a CSV file
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                aria-label="Close modal"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Mode Switcher Tabs */}
            <div className="grid grid-cols-2 border-b border-[#E4E4E7] bg-[#F7F7F6] shrink-0">
              <button
                type="button"
                onClick={() => setAddTab('manual')}
                className={`py-3 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  addTab === 'manual'
                    ? 'bg-white text-[#0A0A0A] border-b-2 border-[#D81B60]'
                    : 'text-neutral-500 hover:text-[#0A0A0A]'
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Manual Entry</span>
              </button>
              <button
                type="button"
                onClick={() => setAddTab('csv')}
                className={`py-3 text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  addTab === 'csv'
                    ? 'bg-white text-[#0A0A0A] border-b-2 border-[#D81B60]'
                    : 'text-neutral-500 hover:text-[#0A0A0A]'
                }`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>CSV Upload</span>
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1">
              {addTab === 'manual' ? (
                <form onSubmit={handleCreateManualStudent} className="space-y-4 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block font-semibold text-[#0A0A0A] mb-1">
                        Full Name *
                      </label>
                      <input
                        type="text"
                        required
                        value={manualForm.full_name}
                        onChange={(e) =>
                          setManualForm({ ...manualForm, full_name: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#0A0A0A] mb-1">
                        Email Address *
                      </label>
                      <input
                        type="email"
                        required
                        value={manualForm.email}
                        onChange={(e) =>
                          setManualForm({ ...manualForm, email: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div>
                      <label className="block font-semibold text-[#0A0A0A] mb-1">
                        Initial Password (min 6 characters) *
                      </label>
                      <input
                        type="password"
                        required
                        minLength={6}
                        value={manualForm.password}
                        onChange={(e) =>
                          setManualForm({ ...manualForm, password: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#0A0A0A] mb-1">
                        WhatsApp Phone *
                      </label>
                      <input
                        type="tel"
                        required
                        value={manualForm.phone}
                        onChange={(e) =>
                          setManualForm({ ...manualForm, phone: e.target.value })
                        }
                        className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    <div>
                      <label className="block font-semibold text-[#0A0A0A] mb-1">
                        School
                      </label>
                      <input
                        type="text"
                        value={manualForm.school}
                        onChange={(e) =>
                          setManualForm({ ...manualForm, school: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#0A0A0A] mb-1">
                        District
                      </label>
                      <input
                        type="text"
                        value={manualForm.district}
                        onChange={(e) =>
                          setManualForm({ ...manualForm, district: e.target.value })
                        }
                        className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#0A0A0A] mb-1">
                        Account Status
                      </label>
                      <select
                        value={manualForm.status}
                        onChange={(e) =>
                          setManualForm({
                            ...manualForm,
                            status: e.target.value as 'active' | 'pending',
                          })
                        }
                        className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm bg-white"
                      >
                        <option value="active">Active (Immediate Access)</option>
                        <option value="pending">Pending Approval</option>
                      </select>
                    </div>
                  </div>

                  {batches.length > 0 && (
                    <div>
                      <span className="block font-semibold text-[#0A0A0A] mb-1.5">
                        Assign Batches (Optional)
                      </span>
                      <div className="max-h-36 overflow-y-auto divide-y divide-[#E4E4E7] border border-[#E4E4E7] rounded-sm">
                        {batches.map((batch) => {
                          const checked = manualForm.batch_ids.includes(batch.id);
                          return (
                            <label
                              key={batch.id}
                              className="flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-[#F7F7F6]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setManualForm((prev) => ({
                                    ...prev,
                                    batch_ids: prev.batch_ids.includes(batch.id)
                                      ? prev.batch_ids.filter((id) => id !== batch.id)
                                      : [...prev.batch_ids, batch.id],
                                  }))
                                }
                                className="w-4 h-4 accent-[#D81B60]"
                              />
                              <span className="font-medium text-[#0A0A0A]">{batch.name}</span>
                              {(batch.exam_type || batch.subject) && (
                                <span className="text-[11px] text-neutral-500">
                                  ({batch.exam_type || batch.subject})
                                </span>
                              )}
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E4E7]">
                    <button
                      type="button"
                      onClick={() => setAddModalOpen(false)}
                      className="px-4 py-2 border border-[#E4E4E7] rounded-sm cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={saving}
                      className="px-4 py-2 font-bold uppercase tracking-wide bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm cursor-pointer disabled:opacity-50"
                    >
                      {saving ? 'Adding...' : 'Create Student'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-5 text-xs">
                  {/* CSV Template Instructions & Column Guide */}
                  <div className="border border-[#E4E4E7] rounded-sm overflow-hidden">
                    <div className="px-4 py-3 bg-[#F7F7F6] border-b border-[#E4E4E7] flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-[#0A0A0A]">Required CSV Template Format</h4>
                        <p className="text-[11px] text-neutral-500 mt-0.5">
                          First row must include the column headers below (UTF-8 CSV, up to 200 students per upload).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleDownloadCsvTemplate}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm transition-colors cursor-pointer shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download CSV Template</span>
                      </button>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-[11px]">
                        <thead>
                          <tr className="border-b border-[#E4E4E7] bg-white text-neutral-500">
                            <th className="py-2 px-3 font-semibold">Column Header</th>
                            <th className="py-2 px-3 font-semibold">Requirement</th>
                            <th className="py-2 px-3 font-semibold">Details</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E4E4E7] bg-white">
                          {CSV_COLUMN_GUIDE.map((item) => (
                            <tr key={item.column}>
                              <td className="py-2 px-3 font-mono font-semibold text-[#0A0A0A]">
                                {item.column}
                              </td>
                              <td className="py-2 px-3 whitespace-nowrap">
                                {item.required ? (
                                  <span className="font-semibold text-[#D81B60]">Required</span>
                                ) : (
                                  <span className="text-neutral-500">Optional</span>
                                )}
                              </td>
                              <td className="py-2 px-3 text-neutral-600">{item.description}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Optional Batch Assignment for all CSV Rows */}
                  {batches.length > 0 && (
                    <div>
                      <span className="block font-semibold text-[#0A0A0A] mb-1.5">
                        Enroll All Imported Students In (Optional)
                      </span>
                      <div className="max-h-32 overflow-y-auto divide-y divide-[#E4E4E7] border border-[#E4E4E7] rounded-sm">
                        {batches.map((batch) => {
                          const checked = csvDefaultBatchIds.includes(batch.id);
                          return (
                            <label
                              key={batch.id}
                              className="flex items-center gap-2.5 px-3 py-2 cursor-pointer hover:bg-[#F7F7F6]"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setCsvDefaultBatchIds((prev) =>
                                    prev.includes(batch.id)
                                      ? prev.filter((id) => id !== batch.id)
                                      : [...prev, batch.id]
                                  )
                                }
                                className="w-4 h-4 accent-[#D81B60]"
                              />
                              <span className="font-medium text-[#0A0A0A]">{batch.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* CSV File Drop / Picker */}
                  <div className="p-4 bg-[#F7F7F6] border border-dashed border-neutral-400 rounded-sm flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-[#0A0A0A]">
                        {csvFileName ? csvFileName : 'Select a .csv file to import'}
                      </p>
                      <p className="text-[11px] text-neutral-500 mt-0.5">
                        {csvRows.length > 0
                          ? `${csvRows.length} student row${csvRows.length === 1 ? '' : 's'} ready for import`
                          : 'Accepted format: .csv (comma-separated values)'}
                      </p>
                    </div>
                    <div>
                      <input
                        ref={csvFileInputRef}
                        type="file"
                        accept=".csv,text/csv"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (file) handleCsvFileSelected(file);
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => csvFileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 font-semibold bg-white border border-[#0A0A0A] text-[#0A0A0A] hover:bg-[#0A0A0A] hover:text-[#F4C400] rounded-sm transition-colors cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{csvFileName ? 'Choose Another File' : 'Upload CSV File'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Parse Error */}
                  {csvParseError && (
                    <div className="p-3 bg-white border border-[#D81B60] rounded-sm flex items-start gap-2 text-[#D81B60]">
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{csvParseError}</span>
                    </div>
                  )}

                  {/* Preview Table (First 5 Rows) */}
                  {csvRows.length > 0 && !csvResult && (
                    <div className="border border-[#E4E4E7] rounded-sm overflow-hidden">
                      <div className="px-3 py-2 bg-[#F7F7F6] border-b border-[#E4E4E7] flex items-center justify-between text-[11px] font-semibold text-neutral-600">
                        <span>Preview (showing first {Math.min(5, csvRows.length)} of {csvRows.length})</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-[11px]">
                          <thead>
                            <tr className="border-b border-[#E4E4E7] bg-white text-neutral-500">
                              <th className="py-2 px-3">Row</th>
                              <th className="py-2 px-3">Full Name</th>
                              <th className="py-2 px-3">Email</th>
                              <th className="py-2 px-3">Phone</th>
                              <th className="py-2 px-3">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E4E4E7] bg-white">
                            {csvRows.slice(0, 5).map((r) => (
                              <tr key={`${r.row}-${r.email}`}>
                                <td className="py-1.5 px-3 font-mono text-neutral-500">{r.row}</td>
                                <td className="py-1.5 px-3 font-medium text-[#0A0A0A]">{r.full_name || '—'}</td>
                                <td className="py-1.5 px-3 font-mono text-neutral-600">{r.email || '—'}</td>
                                <td className="py-1.5 px-3 font-mono text-neutral-600">{r.phone || '—'}</td>
                                <td className="py-1.5 px-3 uppercase font-semibold">{r.status}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Bulk Import Result Report */}
                  {csvResult && (
                    <div className="space-y-2.5">
                      <div className="p-3.5 bg-[#0A0A0A] text-white border-l-4 border-[#F4C400] rounded-sm flex items-center justify-between gap-3">
                        <span className="font-semibold">
                          Import Complete: {csvResult.createdCount} added, {csvResult.failedCount} failed
                        </span>
                      </div>
                      {csvResult.errors.length > 0 && (
                        <div className="max-h-36 overflow-y-auto border border-[#D81B60] rounded-sm divide-y divide-[#E4E4E7] bg-white">
                          {csvResult.errors.map((errItem) => (
                            <div
                              key={`${errItem.row}-${errItem.email}`}
                              className="px-3 py-2 text-[11px] flex items-start justify-between gap-2"
                            >
                              <span className="font-mono text-neutral-600 shrink-0">
                                Row {errItem.row} ({errItem.email})
                              </span>
                              <span className="text-[#D81B60] text-right">{errItem.reason}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex justify-end gap-2 pt-3 border-t border-[#E4E4E7]">
                    <button
                      type="button"
                      onClick={() => setAddModalOpen(false)}
                      className="px-4 py-2 border border-[#E4E4E7] rounded-sm cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      disabled={csvImporting || csvRows.length === 0}
                      onClick={handleBulkImport}
                      className="px-4 py-2 font-bold uppercase tracking-wide bg-[#0A0A0A] text-[#F4C400] hover:bg-neutral-800 rounded-sm cursor-pointer disabled:opacity-50"
                    >
                      {csvImporting
                        ? 'Importing...'
                        : `Import ${csvRows.length > 0 ? csvRows.length : ''} Students`}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Assign Batches Modal */}
      {assignModalStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-[#0A0A0A] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Assign Batches</h3>
                <p className="text-[11px] text-neutral-400 font-mono">
                  {assignModalStudent.full_name}
                </p>
              </div>
              <button type="button" onClick={() => setAssignModalStudent(null)} className="p-1 text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBatches} className="p-5 space-y-4">
              <div className="divide-y divide-[#E4E4E7] border border-[#E4E4E7] rounded-sm">
                {batches.map((batch) => {
                  const checked = selectedBatchIds.includes(batch.id);
                  return (
                    <label
                      key={batch.id}
                      className="flex items-start gap-3 p-3.5 cursor-pointer hover:bg-[#F7F7F6]"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedBatchIds((prev) =>
                            prev.includes(batch.id)
                              ? prev.filter((id) => id !== batch.id)
                              : [...prev, batch.id]
                          )
                        }
                        className="mt-0.5 w-4 h-4 accent-[#D81B60]"
                      />
                      <div className="text-xs">
                        <div className="font-semibold text-[#0A0A0A]">{batch.name}</div>
                        <div className="text-neutral-500 mt-0.5">
                          {[batch.exam_type, batch.subject].filter(Boolean).join(' · ')}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
                <button type="button" onClick={() => setAssignModalStudent(null)} className="px-4 py-2 text-xs border border-[#E4E4E7] rounded-sm cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 text-xs font-semibold bg-[#0A0A0A] text-[#F4C400] rounded-sm cursor-pointer disabled:opacity-50">
                  {saving ? 'Saving...' : 'Save Enrollments'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Simple Tute Dispatch Modal */}
      {tuteModalStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true">
          <div className="w-full max-w-md bg-white border border-[#0A0A0A] rounded-md overflow-hidden">
            <div className="px-5 py-3.5 bg-[#0A0A0A] text-white flex items-center justify-between">
              <h3 className="text-sm font-semibold">
                Tute Dispatch — {tuteModalStudent.full_name}
              </h3>
              <button type="button" onClick={() => setTuteModalStudent(null)} className="p-1 text-neutral-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <form onSubmit={handleSaveTuteDispatch} className="p-5 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1.5">
                  Printed Tute Status
                </label>
                <select
                  value={tuteStatus}
                  onChange={(e) => setTuteStatus(e.target.value as TuteDispatchStatus)}
                  className="w-full px-3 py-2 border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm bg-white"
                >
                  <option value="not_dispatched">Not Dispatched</option>
                  <option value="dispatched">Dispatched</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#0A0A0A] mb-1.5">
                  Optional Tracking Link
                </label>
                <input
                  type="url"
                  value={tuteTrackingUrl}
                  onChange={(e) => setTuteTrackingUrl(e.target.value)}
                  className="w-full px-3 py-2 font-mono border border-[#E4E4E7] focus:border-[#D81B60] focus:outline-none rounded-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#E4E4E7]">
                <button type="button" onClick={() => setTuteModalStudent(null)} className="px-4 py-2 border border-[#E4E4E7] rounded-sm cursor-pointer">
                  Cancel
                </button>
                <button type="submit" disabled={saving} className="px-4 py-2 font-semibold bg-[#0A0A0A] text-[#F4C400] rounded-sm cursor-pointer disabled:opacity-50">
                  {saving ? 'Saving...' : 'Save Dispatch Status'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
