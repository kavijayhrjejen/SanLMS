import dotenv from 'dotenv';
import crypto from 'crypto';
import express, { NextFunction, Request, Response } from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import {
  checkSupabaseAdminConfigured,
  checkSupabaseConfigured,
  requireSupabaseAdmin,
  requireSupabaseClient,
} from '../lib/supabase.js';
import {
  checkR2Configured,
  deleteBrandingAssetFromR2,
  deleteSlipFromR2,
  getBrandingAssetFromR2,
  getSlipSignedUrl,
  uploadBrandingAssetToR2,
  uploadSlipToR2,
} from '../lib/r2.js';
import {
  extractYouTubeId,
  sanitizeAssetUrl,
  sanitizeExternalUrl,
} from '../lib/urlSafety.js';
import type { SiteSettings, TutePack, UserProfile } from '../types/lms.js';

// Load local env files if present without overriding runtime-injected secrets
dotenv.config({ path: '.env.local' });
dotenv.config();

const DEFAULT_SETTINGS: SiteSettings = {
  id: 1,
  site_name: 'Meridian Academy',
  logo_url: '',
  favicon_url: '',
  support_whatsapp: 'https://wa.me/94772104890',
  instructor_name: 'Academy Instructor',
  current_month: 'May 2026',
  bank_details: {
    bankName: 'Commercial Bank of Ceylon PLC',
    branchName: 'Colombo Branch',
    accountName: 'Meridian Academy',
    accountNumber: '8004 5921 7730',
    instructions: 'Include your Student ID and Batch Name in the transfer remark.',
  },
};

const ALLOWED_SLIP_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const ALLOWED_BRANDING_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/x-icon',
  'image/vnd.microsoft.icon',
]);

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB max
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_SLIP_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only JPG, PNG, WebP, or PDF bank slips are allowed.'));
    }
  },
});

const brandingUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }, // 2 MB max
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_BRANDING_MIME_TYPES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only PNG, JPG, WebP, or ICO files are allowed for logo and favicon.'));
    }
  },
});

interface AuthenticatedRequest extends Request {
  authUser?: UserProfile;
  accessToken?: string;
  sessionToken?: string;
}

function isSecureRequest(req: Request): boolean {
  return (
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    process.env.NODE_ENV === 'production'
  );
}

function buildCookieHeader(
  name: string,
  value: string,
  maxAgeSec: number,
  secure: boolean
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  return parts.join('; ');
}

function setAuthCookies(
  req: Request,
  res: Response,
  accessToken: string,
  sessionToken: string
) {
  const secure = isSecureRequest(req);
  const maxAge = 60 * 60 * 24 * 7; // 7 days
  res.setHeader('Set-Cookie', [
    buildCookieHeader('lms_access_token', accessToken, maxAge, secure),
    buildCookieHeader('lms_session_token', sessionToken, maxAge, secure),
  ]);
}

function clearAuthCookies(req: Request, res: Response) {
  const secure = isSecureRequest(req);
  res.setHeader('Set-Cookie', [
    buildCookieHeader('lms_access_token', '', 0, secure),
    buildCookieHeader('lms_session_token', '', 0, secure),
  ]);
}

function extractTokens(req: Request): { accessToken: string; sessionToken: string } {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : '';
  const cookieAccess =
    typeof req.cookies?.lms_access_token === 'string'
      ? req.cookies.lms_access_token
      : '';

  const headerSession =
    typeof req.headers['x-session-token'] === 'string'
      ? req.headers['x-session-token'].trim()
      : '';
  const cookieSession =
    typeof req.cookies?.lms_session_token === 'string'
      ? req.cookies.lms_session_token
      : '';

  return {
    accessToken: cookieAccess || bearerToken,
    sessionToken: cookieSession || headerSession,
  };
}

function csrfProtection(req: Request, res: Response, next: NextFunction) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    return next();
  }
  const xrw = req.get('X-Requested-With');
  if (xrw === 'XMLHttpRequest') {
    return next();
  }
  const origin = req.get('Origin');
  const host = req.get('X-Forwarded-Host') || req.get('Host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) return next();
    } catch {
      // fall through
    }
  }
  return res.status(403).json({ error: 'Invalid request origin.' });
}

function formatSupabaseError(
  context: string,
  err: { code?: string; message?: string; details?: string; hint?: string }
): string {
  const codePart = err.code ? ` [${err.code}]` : '';
  const detailPart = err.details ? ` (${err.details})` : '';
  const hintPart = err.hint ? ` — ${err.hint}` : '';
  return `${context}${codePart}: ${err.message || 'Unknown database error'}${detailPart}${hintPart}`;
}

function extractErrorMessage(err: unknown, context: string): string {
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (err && typeof err === 'object') {
    const supaErr = err as {
      code?: string;
      message?: string;
      details?: string;
      hint?: string;
    };
    if (supaErr.message || supaErr.code || supaErr.details) {
      return formatSupabaseError(context, supaErr);
    }
  }
  return `${context}.`;
}

function isMissingColumnError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  return (
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    /column .* does not exist|could not find the .* column/i.test(err.message || '')
  );
}

function extractMissingColumnName(err: { message?: string } | null | undefined): string | null {
  const match = err?.message?.match(/'([a-zA-Z0-9_]+)' column|column "([a-zA-Z0-9_]+)"/i);
  return match?.[1] || match?.[2] || null;
}

type AdminClient = ReturnType<typeof requireSupabaseAdmin>;

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function formatMonthToYearMonth(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  const ymd = s.match(/^(\d{4})[-/](\d{1,2})$/);
  if (ymd) {
    const mm = String(Math.min(12, Math.max(1, Number(ymd[2])))).padStart(2, '0');
    return `${ymd[1]}-${mm}`;
  }
  const mdy = s.match(/^(\d{1,2})[-/](\d{4})$/);
  if (mdy) {
    const mm = String(Math.min(12, Math.max(1, Number(mdy[1])))).padStart(2, '0');
    return `${mdy[2]}-${mm}`;
  }
  const yearMatch = s.match(/\b(20\d{2})\b/);
  const lower = s.toLowerCase();
  const monthIdx = MONTH_NAMES.findIndex(
    (name) => lower.includes(name.toLowerCase()) || lower.includes(name.slice(0, 3).toLowerCase())
  );
  if (yearMatch && monthIdx >= 0) {
    return `${yearMatch[1]}-${String(monthIdx + 1).padStart(2, '0')}`;
  }
  return s.slice(0, 7);
}

function formatYearMonthToDisplay(raw: string): string {
  const s = raw.trim();
  const match = s.match(/^(\d{4})-(\d{2})$/);
  if (match) {
    const idx = Number(match[2]) - 1;
    if (idx >= 0 && idx < 12) {
      return `${MONTH_NAMES[idx]} ${match[1]}`;
    }
  }
  return s;
}

function monthsMatch(a: string, b: string): boolean {
  const left = a.trim().toLowerCase();
  const right = b.trim().toLowerCase();
  if (!left || !right) return false;
  if (left === right) return true;
  return formatMonthToYearMonth(a) === formatMonthToYearMonth(b);
}

function extractNotNullColumnName(err: { code?: string; message?: string } | null | undefined): string | null {
  if (!err || err.code !== '23502') return null;
  const match = err.message?.match(/null value in column "([a-zA-Z0-9_]+)"/i);
  return match?.[1] || null;
}

function extractVarcharLimit(err: { code?: string; message?: string } | null | undefined): number | null {
  if (!err || err.code !== '22001') return null;
  const match = err.message?.match(/character varying\((\d+)\)/i);
  return match ? Number(match[1]) : null;
}

function adaptPayloadForVarcharLimit(payload: Record<string, unknown>, maxLen: number): boolean {
  let changed = false;
  // First, check month-related columns (commonly VARCHAR(7) for YYYY-MM)
  for (const key of ['month_year', 'month', 'month_label']) {
    if (typeof payload[key] === 'string' && (payload[key] as string).length > maxLen) {
      const converted = formatMonthToYearMonth(payload[key] as string).slice(0, maxLen);
      if (converted !== payload[key]) {
        payload[key] = converted;
        changed = true;
      }
    }
  }
  if (changed) return true;

  // Otherwise shorten any non-UUID string field exceeding maxLen
  for (const [key, val] of Object.entries(payload)) {
    if (key === 'id' || key.endsWith('_id')) continue;
    if (typeof val === 'string' && val.length > maxLen) {
      payload[key] = val.slice(0, maxLen);
      changed = true;
    }
  }
  return changed;
}

async function insertSchemaAdaptive(
  admin: AdminClient,
  table: string,
  initialPayload: Record<string, unknown>,
  options?: {
    requiredKeys?: string[];
    aliases?: Record<string, string[]>;
  }
): Promise<{
  data: Record<string, unknown> | null;
  error: { code?: string; message?: string; details?: string; hint?: string } | null;
}> {
  const payload: Record<string, unknown> = { ...initialPayload };
  const required = new Set(options?.requiredKeys || []);
  const aliases = options?.aliases || {};
  const triedAliases = new Map<string, number>();

  // Reverse alias lookup so a 23502 NOT NULL error on an aliased column (e.g. month_year) can be auto-filled
  const reverseAlias = new Map<string, string>();
  for (const [canonical, alts] of Object.entries(aliases)) {
    for (const alt of alts) {
      reverseAlias.set(alt, canonical);
    }
  }

  let lastError: { code?: string; message?: string; details?: string; hint?: string } | null = null;

  for (let attempt = 0; attempt < 20; attempt++) {
    const { data, error } = await admin
      .schema('public')
      .from(table)
      .insert(payload)
      .select('*')
      .single();

    if (!error && data) {
      return { data: data as Record<string, unknown>, error: null };
    }

    lastError = error;

    // Handle VARCHAR(N) length limit (e.g. month_year VARCHAR(7) -> YYYY-MM)
    const varcharLimit = extractVarcharLimit(error);
    if (varcharLimit && adaptPayloadForVarcharLimit(payload, varcharLimit)) {
      continue;
    }

    // Handle NOT NULL violation on an aliased column (e.g., month_year)
    const notNullCol = extractNotNullColumnName(error);
    if (notNullCol && !(notNullCol in payload)) {
      const canonical = reverseAlias.get(notNullCol);
      if (canonical && canonical in initialPayload) {
        payload[notNullCol] = initialPayload[canonical];
        continue;
      }
    }

    const missingCol = extractMissingColumnName(error);
    if (!error || !isMissingColumnError(error) || !missingCol || !(missingCol in payload)) {
      break;
    }

    const value = payload[missingCol];
    delete payload[missingCol];

    const candidates = aliases[missingCol] || [];
    const nextIdx = triedAliases.get(missingCol) || 0;
    if (nextIdx < candidates.length) {
      const aliasCol = candidates[nextIdx];
      triedAliases.set(missingCol, nextIdx + 1);
      if (!(aliasCol in payload)) {
        payload[aliasCol] = value;
      }
      continue;
    }

    if (required.has(missingCol)) {
      break;
    }
  }

  return { data: null, error: lastError };
}

async function updateSchemaAdaptive(
  admin: AdminClient,
  table: string,
  id: string,
  initialUpdates: Record<string, unknown>,
  options?: {
    aliases?: Record<string, string[]>;
  }
): Promise<{
  data: Record<string, unknown> | null;
  error: { code?: string; message?: string; details?: string; hint?: string } | null;
}> {
  const updates: Record<string, unknown> = { ...initialUpdates };
  const aliases = options?.aliases || {};
  const triedAliases = new Map<string, number>();

  let lastError: { code?: string; message?: string; details?: string; hint?: string } | null = null;

  for (let attempt = 0; attempt < 15; attempt++) {
    if (Object.keys(updates).length === 0) {
      const { data: existing, error: fetchErr } = await admin
        .schema('public')
        .from(table)
        .select('*')
        .eq('id', id)
        .single();
      return { data: (existing as Record<string, unknown>) || null, error: fetchErr };
    }

    const { data, error } = await admin
      .schema('public')
      .from(table)
      .update(updates)
      .eq('id', id)
      .select('*')
      .single();

    if (!error && data) {
      return { data: data as Record<string, unknown>, error: null };
    }

    lastError = error;
    const varcharLimit = extractVarcharLimit(error);
    if (varcharLimit && adaptPayloadForVarcharLimit(updates, varcharLimit)) {
      continue;
    }
    const missingCol = extractMissingColumnName(error);
    if (!error || !isMissingColumnError(error) || !missingCol || !(missingCol in updates)) {
      break;
    }

    const value = updates[missingCol];
    delete updates[missingCol];

    const candidates = aliases[missingCol] || [];
    const nextIdx = triedAliases.get(missingCol) || 0;
    if (nextIdx < candidates.length) {
      const aliasCol = candidates[nextIdx];
      triedAliases.set(missingCol, nextIdx + 1);
      if (!(aliasCol in updates)) {
        updates[aliasCol] = value;
      }
    }
  }

  return { data: null, error: lastError };
}

function normalizeLiveClassRow(row: Record<string, unknown>, batchName?: string) {
  return {
    ...row,
    id: String(row.id || ''),
    batch_id: String(row.batch_id || ''),
    batch_name: batchName || (typeof row.batch_name === 'string' ? row.batch_name : 'Batch'),
    title: String(row.title || ''),
    topic: String(row.topic || ''),
    platform: row.platform === 'YouTube Live' ? 'YouTube Live' : 'Zoom',
    meeting_url: String(row.meeting_url || row.zoom_link || row.join_url || row.url || ''),
    scheduled_at: String(row.scheduled_at || row.start_time || row.created_at || new Date().toISOString()),
    duration_minutes: Number(row.duration_minutes) || 120,
    instructor: String(row.instructor || ''),
    session_type:
      typeof row.session_type === 'string' &&
      ['regular', 'extra', 'revision', 'paper_discussion'].includes(row.session_type)
        ? row.session_type
        : 'regular',
    status:
      typeof row.status === 'string' &&
      ['scheduled', 'rescheduled', 'cancelled', 'completed'].includes(row.status)
        ? row.status
        : 'scheduled',
    original_scheduled_at:
      typeof row.original_scheduled_at === 'string' ? row.original_scheduled_at : null,
    change_note: typeof row.change_note === 'string' ? row.change_note : null,
    is_live_now: Boolean(row.is_live_now),
  };
}

function normalizeLessonRow(row: Record<string, unknown>, batchName?: string) {
  return {
    ...row,
    id: String(row.id || ''),
    batch_id: String(row.batch_id || ''),
    batch_name: batchName || (typeof row.batch_name === 'string' ? row.batch_name : 'Batch'),
    month: formatYearMonthToDisplay(String(row.month || row.month_year || row.month_label || '')),
    lesson_number: String(row.lesson_number || 'L-01'),
    title: String(row.title || ''),
    description: String(row.description || ''),
    duration_minutes: Number(row.duration_minutes) || 90,
    youtube_video_id: extractYouTubeId(
      String(row.youtube_video_id || row.video_id || row.youtube_id || row.video_url || '')
    ),
    tute_title: String(row.tute_title || ''),
    drive_tute_url: String(row.drive_tute_url || row.tute_url || row.pdf_url || row.notes_url || ''),
    tute_pages: Number(row.tute_pages) || 0,
  };
}

function normalizePaymentRow(
  row: Record<string, unknown>,
  extras?: { batch_name?: string; student_name?: string; student_code?: string; student_phone?: string }
) {
  const slipKey = String(row.slip_key || row.slip_url || row.receipt_url || '');
  return {
    ...row,
    id: String(row.id || ''),
    user_id: String(row.user_id || ''),
    batch_id: String(row.batch_id || ''),
    month: formatYearMonthToDisplay(String(row.month || row.month_year || row.month_label || '')),
    amount: Number(row.amount) || 0,
    reference_no: String(row.reference_no || 'BANK-TRANSFER'),
    slip_key: slipKey,
    slip_file_name: String(row.slip_file_name || (slipKey ? slipKey.split('/').pop() || 'Receipt' : '')),
    status:
      typeof row.status === 'string' && ['pending', 'approved', 'rejected'].includes(row.status)
        ? row.status
        : 'pending',
    rejection_reason: typeof row.rejection_reason === 'string' ? row.rejection_reason : null,
    reviewed_at: typeof row.reviewed_at === 'string' ? row.reviewed_at : null,
    created_at: String(row.created_at || new Date().toISOString()),
    ...(extras || {}),
  };
}

const TUTE_PACKS_PREFIX = 'tutes_json:';

function sanitizeTutePacks(rawInput: unknown): TutePack[] {
  if (!Array.isArray(rawInput)) return [];
  const packs: TutePack[] = [];
  for (const item of rawInput) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const title = String(obj.title || '').trim();
    if (!title) continue;
    const rawUrl = typeof obj.tracking_url === 'string' ? obj.tracking_url.trim() : '';
    const safeUrl = rawUrl ? sanitizeExternalUrl(rawUrl) || '' : '';
    const status = obj.status === 'dispatched' ? 'dispatched' : 'not_dispatched';
    packs.push({
      id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : crypto.randomUUID(),
      title: title.slice(0, 140),
      month: String(obj.month || '').trim().slice(0, 40),
      batch_name: typeof obj.batch_name === 'string' ? obj.batch_name.trim().slice(0, 120) : '',
      status,
      tracking_url: safeUrl,
      dispatched_at:
        status === 'dispatched'
          ? typeof obj.dispatched_at === 'string' && obj.dispatched_at.trim()
            ? obj.dispatched_at
            : new Date().toISOString()
          : null,
    });
  }
  return packs.slice(0, 100);
}

function parseTutePacksFromUserRow(row: Record<string, unknown>): TutePack[] {
  const rawTracking = typeof row.tute_tracking_url === 'string' ? row.tute_tracking_url.trim() : '';
  if (rawTracking.startsWith(TUTE_PACKS_PREFIX)) {
    try {
      const parsed = JSON.parse(rawTracking.slice(TUTE_PACKS_PREFIX.length));
      return sanitizeTutePacks(parsed);
    } catch {
      return [];
    }
  }
  if (Array.isArray(row.tute_packs)) {
    return sanitizeTutePacks(row.tute_packs);
  }
  const legacyUrl = rawTracking ? sanitizeExternalUrl(rawTracking) || '' : '';
  const legacyDispatched = row.tute_dispatch_status === 'dispatched';
  if (legacyDispatched || legacyUrl) {
    return [
      {
        id: 'legacy-pack',
        title: 'Printed Tute Pack',
        month: '',
        batch_name: '',
        status: legacyDispatched ? 'dispatched' : 'not_dispatched',
        tracking_url: legacyUrl,
        dispatched_at: null,
      },
    ];
  }
  return [];
}

function serializeTutePacksToTrackingField(packs: TutePack[]): string | null {
  if (packs.length === 0) return null;
  return `${TUTE_PACKS_PREFIX}${JSON.stringify(packs)}`;
}

function deriveUserStatus(row: Record<string, unknown>): 'active' | 'pending' | 'blocked' {
  if (typeof row.status === 'string' && ['active', 'pending', 'blocked'].includes(row.status)) {
    return row.status as 'active' | 'pending' | 'blocked';
  }
  if (row.is_active === false) return 'blocked';
  if (row.is_approved === false) return 'pending';
  return 'active';
}

function normalizeUserRow(row: Record<string, unknown>, extraPacks?: TutePack[]): UserProfile {
  const id = String(row.id || '');
  const status = deriveUserStatus(row);
  const parsedPacks =
    extraPacks && extraPacks.length > 0 ? extraPacks : parseTutePacksFromUserRow(row);
  const anyDispatched = parsedPacks.some((p) => p.status === 'dispatched');
  const firstTrackUrl =
    parsedPacks.find((p) => p.tracking_url)?.tracking_url ||
    (typeof row.tute_tracking_url === 'string' &&
    !row.tute_tracking_url.startsWith(TUTE_PACKS_PREFIX)
      ? row.tute_tracking_url
      : null);

  return {
    id,
    student_code: String(
      row.student_code || (id ? `STU-${id.slice(0, 6).toUpperCase()}` : '')
    ),
    full_name: String(row.full_name || row.name || row.email || 'User'),
    email: String(row.email || ''),
    phone: String(row.phone || row.phone_number || row.whatsapp || ''),
    school: String(row.school || ''),
    district: String(row.district || ''),
    role: row.role === 'admin' ? 'admin' : 'student',
    status,
    active_session_id:
      typeof row.active_session_id === 'string' ? row.active_session_id : null,
    tute_dispatch_status:
      parsedPacks.length > 0
        ? anyDispatched
          ? 'dispatched'
          : 'not_dispatched'
        : row.tute_dispatch_status === 'dispatched'
          ? 'dispatched'
          : 'not_dispatched',
    tute_tracking_url: firstTrackUrl,
    tute_packs: parsedPacks,
    last_paper_score:
      typeof row.last_paper_score === 'number' ? row.last_paper_score : null,
    last_paper_rank:
      typeof row.last_paper_rank === 'number' ? row.last_paper_rank : null,
    created_at: typeof row.created_at === 'string' ? row.created_at : undefined,
  };
}

async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    if (!checkSupabaseAdminConfigured()) {
      return res.status(503).json({
        error: 'Supabase environment variables are not configured on the server.',
        code: 'NOT_CONFIGURED',
      });
    }

    const { accessToken, sessionToken } = extractTokens(req);
    if (!accessToken) {
      return res.status(401).json({ error: 'Authentication required.', code: 'UNAUTHENTICATED' });
    }

    const admin = requireSupabaseAdmin();
    const { data: authData, error: authError } = await admin.auth.getUser(accessToken);
    if (authError || !authData?.user) {
      clearAuthCookies(req, res);
      return res.status(401).json({ error: 'Session expired. Please sign in again.', code: 'UNAUTHENTICATED' });
    }

    const { data: rawUserRow, error: userError } = await admin
      .schema('public')
      .from('users')
      .select('*')
      .eq('id', authData.user.id)
      .maybeSingle();

    if (userError) {
      console.error('[AUTH] Error querying public.users:', {
        authUserId: authData.user.id,
        code: userError.code,
        message: userError.message,
        details: userError.details,
        hint: userError.hint,
      });
      clearAuthCookies(req, res);
      return res.status(500).json({
        error: formatSupabaseError('Database error reading public.users', userError),
      });
    }

    if (!rawUserRow) {
      clearAuthCookies(req, res);
      return res.status(403).json({
        error: `User profile not found in public.users for Auth ID ${authData.user.id}.`,
      });
    }

    const userProfile = normalizeUserRow(rawUserRow as Record<string, unknown>);

    if (userProfile.status === 'blocked') {
      clearAuthCookies(req, res);
      return res.status(403).json({ error: 'Your account has been suspended. Contact support.' });
    }

    if (userProfile.status === 'pending') {
      clearAuthCookies(req, res);
      return res.status(403).json({ error: 'Your account is pending administrator approval.' });
    }

    // Single Device / Session Lock verification for students
    if (userProfile.role === 'student') {
      if (
        !sessionToken ||
        !userProfile.active_session_id ||
        userProfile.active_session_id !== sessionToken
      ) {
        clearAuthCookies(req, res);
        return res.status(401).json({
          error: 'Your account was signed in on another device.',
          code: 'LOGGED_IN_ELSEWHERE',
        });
      }
    }

    req.authUser = userProfile;
    req.accessToken = accessToken;
    req.sessionToken = sessionToken;
    return next();
  } catch (err) {
    console.error('Auth verification error:', err);
    return res.status(500).json({ error: 'Unable to verify session.' });
  }
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  return requireAuth(req, res, () => {
    if (req.authUser?.role !== 'admin') {
      return res.status(403).json({ error: 'Administrator privileges required.' });
    }
    return next();
  });
}

function requireStudent(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  return requireAuth(req, res, () => {
    if (req.authUser?.role !== 'student') {
      return res.status(403).json({ error: 'Student account required.' });
    }
    return next();
  });
}

function extractBrandingKeyFromUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const match = url.match(/^\/api\/public\/branding\/asset\?key=(branding(?:%2F|\/)[a-zA-Z0-9._-]+)$/);
  if (!match) return null;
  return decodeURIComponent(match[1]);
}

function normalizeSiteSettingsRow(raw: Record<string, unknown> | null | undefined): SiteSettings {
  if (!raw) return DEFAULT_SETTINGS;

  let parsedBank: Record<string, unknown> = {};
  if (typeof raw.bank_details === 'object' && raw.bank_details !== null) {
    parsedBank = raw.bank_details as Record<string, unknown>;
  } else if (typeof raw.bank_details === 'string' && raw.bank_details.trim()) {
    try {
      const obj = JSON.parse(raw.bank_details);
      if (obj && typeof obj === 'object') parsedBank = obj as Record<string, unknown>;
    } catch {
      parsedBank = { instructions: raw.bank_details };
    }
  }

  const pickStr = (...vals: unknown[]): string => {
    for (const v of vals) {
      if (typeof v === 'string' && v.trim()) return v.trim();
    }
    return '';
  };

  return {
    id: typeof raw.id === 'number' ? raw.id : 1,
    site_name:
      pickStr(raw.site_name, raw.academy_name, raw.title, raw.name) ||
      DEFAULT_SETTINGS.site_name,
    logo_url: pickStr(raw.logo_url, raw.logo),
    favicon_url: pickStr(raw.favicon_url, raw.favicon),
    support_whatsapp:
      pickStr(
        raw.support_whatsapp,
        raw.whatsapp_url,
        raw.whatsapp_link,
        raw.whatsapp_number
      ) || DEFAULT_SETTINGS.support_whatsapp,
    instructor_name:
      pickStr(raw.instructor_name, raw.teacher_name) ||
      DEFAULT_SETTINGS.instructor_name,
    current_month:
      pickStr(raw.current_month, raw.active_month) ||
      DEFAULT_SETTINGS.current_month,
    bank_details: {
      bankName:
        pickStr(parsedBank.bankName, parsedBank.bank_name, raw.bank_name) ||
        DEFAULT_SETTINGS.bank_details.bankName,
      branchName:
        pickStr(parsedBank.branchName, parsedBank.branch_name, raw.branch_name) ||
        DEFAULT_SETTINGS.bank_details.branchName,
      accountName:
        pickStr(parsedBank.accountName, parsedBank.account_name, raw.account_name) ||
        DEFAULT_SETTINGS.bank_details.accountName,
      accountNumber:
        pickStr(parsedBank.accountNumber, parsedBank.account_number, raw.account_number) ||
        DEFAULT_SETTINGS.bank_details.accountNumber,
      instructions:
        pickStr(
          parsedBank.instructions,
          parsedBank.payment_instructions,
          raw.payment_instructions
        ) || DEFAULT_SETTINGS.bank_details.instructions,
    },
  };
}

async function fetchSiteSettings(): Promise<SiteSettings> {
  if (!checkSupabaseAdminConfigured()) {
    return DEFAULT_SETTINGS;
  }
  const admin = requireSupabaseAdmin();
  const { data, error } = await admin
    .schema('public')
    .from('site_settings')
    .select('*')
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('[SETTINGS] Error reading public.site_settings:', error.message);
    return DEFAULT_SETTINGS;
  }
  if (!data) {
    return DEFAULT_SETTINGS;
  }
  return normalizeSiteSettingsRow(data as Record<string, unknown>);
}

async function saveSiteSettingsRecord(input: {
  site_name?: string;
  logo_url?: string;
  favicon_url?: string;
  support_whatsapp?: string;
  instructor_name?: string;
  current_month?: string;
  bank_details?: SiteSettings['bank_details'];
}): Promise<SiteSettings> {
  const admin = requireSupabaseAdmin();
  const { data: existingRow, error: readErr } = await admin
    .schema('public')
    .from('site_settings')
    .select('*')
    .limit(1)
    .maybeSingle();

  if (readErr) {
    throw new Error(formatSupabaseError('Unable to read public.site_settings', readErr));
  }

  const currentNormalized = normalizeSiteSettingsRow(
    existingRow as Record<string, unknown> | null
  );

  const merged: SiteSettings = {
    ...currentNormalized,
    site_name:
      input.site_name !== undefined
        ? input.site_name.trim() || currentNormalized.site_name
        : currentNormalized.site_name,
    logo_url: input.logo_url !== undefined ? input.logo_url : currentNormalized.logo_url,
    favicon_url:
      input.favicon_url !== undefined ? input.favicon_url : currentNormalized.favicon_url,
    support_whatsapp:
      input.support_whatsapp !== undefined
        ? input.support_whatsapp
        : currentNormalized.support_whatsapp,
    instructor_name:
      input.instructor_name !== undefined
        ? input.instructor_name.trim()
        : currentNormalized.instructor_name,
    current_month:
      input.current_month !== undefined
        ? input.current_month.trim() || currentNormalized.current_month
        : currentNormalized.current_month,
    bank_details: input.bank_details
      ? {
          bankName: String(input.bank_details.bankName || '').trim(),
          branchName: String(input.bank_details.branchName || '').trim(),
          accountName: String(input.bank_details.accountName || '').trim(),
          accountNumber: String(input.bank_details.accountNumber || '').trim(),
          instructions: String(input.bank_details.instructions || '').trim(),
        }
      : currentNormalized.bank_details,
  };

  if (existingRow) {
    const keys = new Set(Object.keys(existingRow as Record<string, unknown>));
    const updatePayload: Record<string, unknown> = {};

    if (keys.has('site_name')) updatePayload.site_name = merged.site_name;
    else if (keys.has('academy_name')) updatePayload.academy_name = merged.site_name;
    else if (keys.has('title')) updatePayload.title = merged.site_name;
    else if (keys.has('name')) updatePayload.name = merged.site_name;

    if (keys.has('logo_url')) updatePayload.logo_url = merged.logo_url;
    else if (keys.has('logo')) updatePayload.logo = merged.logo_url;

    if (keys.has('favicon_url')) updatePayload.favicon_url = merged.favicon_url;
    else if (keys.has('favicon')) updatePayload.favicon = merged.favicon_url;

    if (keys.has('support_whatsapp')) updatePayload.support_whatsapp = merged.support_whatsapp;
    else if (keys.has('whatsapp_url')) updatePayload.whatsapp_url = merged.support_whatsapp;
    else if (keys.has('whatsapp_link')) updatePayload.whatsapp_link = merged.support_whatsapp;
    else if (keys.has('whatsapp_number')) updatePayload.whatsapp_number = merged.support_whatsapp;

    if (keys.has('instructor_name')) updatePayload.instructor_name = merged.instructor_name;
    else if (keys.has('teacher_name')) updatePayload.teacher_name = merged.instructor_name;

    if (keys.has('current_month')) updatePayload.current_month = merged.current_month;
    else if (keys.has('active_month')) updatePayload.active_month = merged.current_month;

    if (keys.has('bank_details')) {
      updatePayload.bank_details =
        typeof (existingRow as Record<string, unknown>).bank_details === 'string'
          ? JSON.stringify(merged.bank_details)
          : merged.bank_details;
    } else {
      if (keys.has('bank_name')) updatePayload.bank_name = merged.bank_details.bankName;
      if (keys.has('branch_name')) updatePayload.branch_name = merged.bank_details.branchName;
      if (keys.has('account_name')) updatePayload.account_name = merged.bank_details.accountName;
      if (keys.has('account_number')) updatePayload.account_number = merged.bank_details.accountNumber;
      if (keys.has('payment_instructions')) updatePayload.payment_instructions = merged.bank_details.instructions;
    }

    if (keys.has('updated_at')) updatePayload.updated_at = new Date().toISOString();

    const rowId = (existingRow as Record<string, unknown>).id;
    const { data: updated, error: updErr } = await admin
      .schema('public')
      .from('site_settings')
      .update(updatePayload)
      .eq('id', rowId)
      .select('*')
      .single();

    if (updErr) {
      throw new Error(formatSupabaseError('Unable to update public.site_settings', updErr));
    }
    return normalizeSiteSettingsRow(updated as Record<string, unknown>);
  }

  // Table is empty: insert canonical row, stripping any optional column not present in user's table
  const insertPayload: Record<string, unknown> = {
    site_name: merged.site_name,
    logo_url: merged.logo_url,
    favicon_url: merged.favicon_url,
    support_whatsapp: merged.support_whatsapp,
    instructor_name: merged.instructor_name,
    current_month: merged.current_month,
    bank_details: merged.bank_details,
    updated_at: new Date().toISOString(),
  };

  for (let attempt = 0; attempt < 6; attempt++) {
    const { data: inserted, error: insErr } = await admin
      .schema('public')
      .from('site_settings')
      .insert(insertPayload)
      .select('*')
      .single();

    if (!insErr && inserted) {
      return normalizeSiteSettingsRow(inserted as Record<string, unknown>);
    }

    const colMatch = insErr?.message?.match(/'([a-zA-Z0-9_]+)' column|column "([a-zA-Z0-9_]+)"/i);
    const missingCol = colMatch?.[1] || colMatch?.[2];
    if (insErr && isMissingColumnError(insErr) && missingCol && missingCol in insertPayload) {
      delete insertPayload[missingCol];
      continue;
    }
    throw new Error(formatSupabaseError('Unable to save public.site_settings', insErr || {}));
  }

  return merged;
}

export function createApiApp(): express.Express {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));
  app.use(cookieParser());
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    next();
  });
  app.use('/api', csrfProtection);

  // =========================================================================
  // PUBLIC ROUTES
  // =========================================================================
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      supabaseConfigured: checkSupabaseConfigured() && checkSupabaseAdminConfigured(),
      r2Configured: checkR2Configured(),
    });
  });

  app.get('/api/public/settings', async (_req, res) => {
    const supabaseReady = checkSupabaseConfigured() && checkSupabaseAdminConfigured();
    const r2Ready = checkR2Configured();
    try {
      const settings = await fetchSiteSettings();
      res.json({
        settings,
        configStatus: {
          supabaseConfigured: supabaseReady,
          r2Configured: r2Ready,
        },
      });
    } catch (err) {
      console.error('Failed to load site settings:', err);
      res.json({
        settings: DEFAULT_SETTINGS,
        configStatus: {
          supabaseConfigured: supabaseReady,
          r2Configured: r2Ready,
        },
      });
    }
  });

  // Public branding asset proxy (serves uploaded logo & favicon from R2 without exposing credentials)
  app.get('/api/public/branding/asset', async (req, res) => {
    try {
      const key = typeof req.query.key === 'string' ? req.query.key.trim() : '';
      if (!/^branding\/[a-zA-Z0-9._-]+$/.test(key)) {
        return res.status(400).json({ error: 'Invalid asset key.' });
      }
      const asset = await getBrandingAssetFromR2(key);
      const safeType = ALLOWED_BRANDING_MIME_TYPES.has(asset.contentType)
        ? asset.contentType
        : 'application/octet-stream';
      res.setHeader('Content-Type', safeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      return res.send(asset.buffer);
    } catch (err) {
      console.error('Branding asset fetch error:', err);
      return res.status(404).end();
    }
  });

  // =========================================================================
  // AUTH ROUTES (Supabase Auth + Single Device Session Lock)
  // =========================================================================
  app.post('/api/auth/login', async (req, res) => {
    try {
      if (!checkSupabaseConfigured() || !checkSupabaseAdminConfigured()) {
        return res.status(503).json({
          error:
            'Supabase credentials are not configured yet. Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SECRET_KEY in your environment.',
        });
      }

      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
      }

      const client = requireSupabaseClient();
      const admin = requireSupabaseAdmin();

      const { data: signInData, error: signInError } = await client.auth.signInWithPassword({
        email,
        password,
      });

      if (signInError || !signInData.session || !signInData.user) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const authUserId = signInData.user.id;

      const { data: rawUserRow, error: profileErr } = await admin
        .schema('public')
        .from('users')
        .select('*')
        .eq('id', authUserId)
        .maybeSingle();

      if (profileErr) {
        console.error('[LOGIN] Supabase error querying public.users:', {
          authUserId,
          email,
          code: profileErr.code,
          message: profileErr.message,
          details: profileErr.details,
          hint: profileErr.hint,
        });
        return res.status(500).json({
          error: formatSupabaseError('Supabase error querying public.users', profileErr),
        });
      }

      if (!rawUserRow) {
        // Check if a row exists with the same email but a mismatched UUID so we can report the exact cause
        const { data: emailMatch, error: emailLookupErr } = await admin
          .schema('public')
          .from('users')
          .select('id, email')
          .ilike('email', email)
          .maybeSingle();

        console.error('[LOGIN] No public.users row matched authUser.id:', {
          authUserId,
          email,
          emailMatchId: emailMatch?.id || null,
          emailLookupErr: emailLookupErr?.message || null,
        });

        if (emailMatch && emailMatch.id !== authUserId) {
          return res.status(403).json({
            error: `Row found in public.users for ${email}, but its id (${emailMatch.id}) does not match Supabase Auth user id (${authUserId}). Update public.users.id to match auth.users.id.`,
          });
        }

        return res.status(403).json({
          error: `No row found in public.users for Auth user id ${authUserId} (${email}). Confirm the row exists in public.users and that SUPABASE_SECRET_KEY is your project's secret/service_role key (not the publishable key).`,
        });
      }

      const userProfile = normalizeUserRow(rawUserRow as Record<string, unknown>);

      if (userProfile.status === 'blocked') {
        return res.status(403).json({
          error: 'Your account is currently inactive or blocked. Contact academy support.',
        });
      }

      if (userProfile.status === 'pending') {
        return res.status(403).json({
          error: 'Your registration is awaiting administrator approval.',
        });
      }

      // Single Device / Session Lock: generate fresh UUID and overwrite active_session_id
      const sessionToken = crypto.randomUUID();
      const { error: sessionUpdateErr } = await admin
        .schema('public')
        .from('users')
        .update({ active_session_id: sessionToken })
        .eq('id', userProfile.id);

      if (sessionUpdateErr) {
        console.error('[LOGIN] Failed to persist active_session_id:', {
          userId: userProfile.id,
          code: sessionUpdateErr.code,
          message: sessionUpdateErr.message,
          details: sessionUpdateErr.details,
          hint: sessionUpdateErr.hint,
        });

        // Allow admins to proceed if active_session_id column hasn't been added yet; enforce for students
        if (!(userProfile.role === 'admin' && isMissingColumnError(sessionUpdateErr))) {
          return res.status(500).json({
            error: formatSupabaseError(
              'Unable to save active_session_id on public.users (run ALTER TABLE public.users ADD COLUMN IF NOT EXISTS active_session_id TEXT;)',
              sessionUpdateErr
            ),
          });
        }
      }

      const accessToken = signInData.session.access_token;
      setAuthCookies(req, res, accessToken, sessionToken);

      return res.json({
        user: { ...userProfile, active_session_id: sessionToken },
        accessToken,
        sessionToken,
      });
    } catch (err) {
      console.error('Login error:', err);
      const message = err instanceof Error ? err.message : 'Sign-in failed due to a server error.';
      return res.status(500).json({ error: message });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      if (!checkSupabaseAdminConfigured()) {
        return res.status(503).json({ error: 'Supabase is not configured.' });
      }

      const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';
      const school = typeof req.body?.school === 'string' ? req.body.school.trim() : '';
      const district = typeof req.body?.district === 'string' ? req.body.district.trim() : '';

      if (!fullName || !email || password.length < 6 || !phone) {
        return res.status(400).json({
          error: 'Full name, valid email, phone number, and a password (min 6 characters) are required.',
        });
      }

      const admin = requireSupabaseAdmin();
      const { data: createdAuth, error: authErr } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { full_name: fullName },
      });

      if (authErr || !createdAuth?.user) {
        return res.status(400).json({
          error: authErr?.message || 'Unable to register account.',
        });
      }

      const year = new Date().getFullYear();
      const randomNum = Math.floor(1000 + Math.random() * 9000);
      const studentCode = `STU-${year}-${randomNum}`;

      let { error: insertErr } = await admin.schema('public').from('users').insert({
        id: createdAuth.user.id,
        student_code: studentCode,
        full_name: fullName,
        email,
        phone,
        school,
        district,
        role: 'student',
        status: 'pending',
        tute_dispatch_status: 'not_dispatched',
      });

      // Fallback for existing public.users tables using is_approved / is_active instead of status
      if (insertErr && isMissingColumnError(insertErr)) {
        const retry = await admin.schema('public').from('users').insert({
          id: createdAuth.user.id,
          full_name: fullName,
          email,
          phone,
          role: 'student',
          is_approved: false,
          is_active: true,
        });
        insertErr = retry.error;
      }

      if (insertErr) {
        await admin.auth.admin.deleteUser(createdAuth.user.id).catch(() => {});
        return res.status(400).json({
          error: formatSupabaseError('Failed to create public.users record', insertErr),
        });
      }

      return res.status(201).json({
        message: 'Registration received. Your account will be active once approved by the academy.',
        studentCode,
      });
    } catch (err) {
      console.error('Register error:', err);
      return res.status(500).json({ error: 'Registration failed.' });
    }
  });

  app.post('/api/auth/logout', async (req: AuthenticatedRequest, res) => {
    try {
      const { accessToken, sessionToken } = extractTokens(req);
      if (checkSupabaseAdminConfigured() && accessToken && sessionToken) {
        const admin = requireSupabaseAdmin();
        const { data } = await admin.auth.getUser(accessToken);
        if (data?.user) {
          await admin
            .from('users')
            .update({ active_session_id: null })
            .eq('id', data.user.id)
            .eq('active_session_id', sessionToken);
        }
      }
    } catch {
      // Proceed with clearing cookies even if token expired
    }
    clearAuthCookies(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, async (req: AuthenticatedRequest, res) => {
    res.json({ user: req.authUser });
  });

  // =========================================================================
  // STUDENT ROUTES (Strictly Batch-Filtered via enrollments)
  // =========================================================================
  app.get('/api/student/dashboard', requireStudent, async (req: AuthenticatedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const userId = req.authUser!.id;

      const { data: enrollments, error: enrollErr } = await admin
        .from('enrollments')
        .select('batch_id')
        .eq('user_id', userId);

      if (enrollErr) throw enrollErr;

      const batchIds = (enrollments || []).map((e) => e.batch_id as string);

      const [batchesRes, liveRes, noticesRes, lessonsRes, paymentsRes] = await Promise.all([
        batchIds.length > 0
          ? admin.from('batches').select('*').in('id', batchIds).order('name')
          : Promise.resolve({ data: [], error: null }),
        batchIds.length > 0
          ? admin
              .from('live_classes')
              .select('*')
              .in('batch_id', batchIds)
              .order('scheduled_at', { ascending: true })
          : Promise.resolve({ data: [], error: null }),
        batchIds.length > 0
          ? admin
              .from('notices')
              .select('*')
              .in('batch_id', batchIds)
              .order('created_at', { ascending: false })
              .limit(10)
          : Promise.resolve({ data: [], error: null }),
        batchIds.length > 0
          ? admin
              .from('lessons')
              .select('*')
              .in('batch_id', batchIds)
              .order('created_at', { ascending: false })
          : Promise.resolve({ data: [], error: null }),
        admin
          .from('payments')
          .select('*')
          .eq('user_id', userId)
          .order('created_at', { ascending: false }),
      ]);

      const batchMap = new Map<string, string>();
      (batchesRes.data || []).forEach((b) => batchMap.set(b.id, b.name));

      res.json({
        profile: req.authUser,
        enrolledBatches: batchesRes.data || [],
        liveClasses: (liveRes.data || []).map((lc) =>
          normalizeLiveClassRow(
            lc as Record<string, unknown>,
            batchMap.get(lc.batch_id) || 'Enrolled Batch'
          )
        ),
        notices: (noticesRes.data || []).map((n) => ({
          ...n,
          batch_name: batchMap.get(n.batch_id) || 'Enrolled Batch',
        })),
        lessons: (lessonsRes.data || []).map((l) =>
          normalizeLessonRow(
            l as Record<string, unknown>,
            batchMap.get(l.batch_id) || 'Enrolled Batch'
          )
        ),
        payments: (paymentsRes.data || []).map((p) =>
          normalizePaymentRow(p as Record<string, unknown>, {
            batch_name: batchMap.get(p.batch_id) || 'Batch',
          })
        ),
      });
    } catch (err) {
      console.error('Student dashboard fetch error:', err);
      res.status(500).json({ error: 'Failed to load student dashboard data.' });
    }
  });

  app.get('/api/student/lessons/:id', requireStudent, async (req: AuthenticatedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const userId = req.authUser!.id;
      const lessonId = req.params.id;

      const { data: lesson, error: lessonErr } = await admin
        .from('lessons')
        .select('*')
        .eq('id', lessonId)
        .single();

      if (lessonErr || !lesson) {
        return res.status(404).json({ error: 'Lesson not found.' });
      }

      // Enforce strict enrollment check
      const { data: enrollment } = await admin
        .from('enrollments')
        .select('id')
        .eq('user_id', userId)
        .eq('batch_id', lesson.batch_id)
        .maybeSingle();

      if (!enrollment) {
        return res.status(403).json({ error: 'You are not enrolled in this batch.' });
      }

      const { data: batch } = await admin
        .from('batches')
        .select('*')
        .eq('id', lesson.batch_id)
        .single();

      return res.json({
        lesson: normalizeLessonRow(lesson as Record<string, unknown>, batch?.name || 'Batch'),
        batch,
      });
    } catch (err) {
      console.error('Lesson detail error:', err);
      return res.status(500).json({ error: 'Failed to load lesson.' });
    }
  });

  app.post(
    '/api/student/payments/upload',
    requireStudent,
    upload.single('slip'),
    async (req: AuthenticatedRequest, res) => {
      try {
        const admin = requireSupabaseAdmin();
        const userId = req.authUser!.id;
        const batchId = typeof req.body?.batchId === 'string' ? req.body.batchId.trim() : '';
        const month = typeof req.body?.month === 'string' ? req.body.month.trim() : '';
        const referenceNo =
          typeof req.body?.referenceNo === 'string' ? req.body.referenceNo.trim() : '';

        if (!batchId || !month) {
          return res.status(400).json({ error: 'Batch and month are required.' });
        }
        if (!req.file) {
          return res.status(400).json({ error: 'Please attach a bank transfer slip image or PDF.' });
        }

        // Verify enrollment & authoritative batch fee
        const { data: enrollment } = await admin
          .from('enrollments')
          .select('id')
          .eq('user_id', userId)
          .eq('batch_id', batchId)
          .maybeSingle();

        if (!enrollment) {
          return res.status(403).json({ error: 'You can only upload payments for enrolled batches.' });
        }

        const { data: batch, error: batchErr } = await admin
          .from('batches')
          .select('id, name, monthly_fee')
          .eq('id', batchId)
          .single();

        if (batchErr || !batch) {
          return res.status(404).json({ error: 'Selected batch not found.' });
        }

        // Upload slip to Cloudflare R2
        const uploaded = await uploadSlipToR2({
          buffer: req.file.buffer,
          originalName: req.file.originalname,
          contentType: req.file.mimetype,
        });

        const { data: paymentRow, error: insertErr } = await insertSchemaAdaptive(
          admin,
          'payments',
          {
            user_id: userId,
            batch_id: batch.id,
            month,
            amount: batch.monthly_fee,
            reference_no: referenceNo || 'BANK-TRANSFER',
            slip_key: uploaded.key,
            slip_file_name: uploaded.fileName,
            status: 'pending',
          },
          {
            requiredKeys: ['user_id', 'batch_id', 'month'],
            aliases: {
              month: ['month_year', 'month_label'],
              slip_key: ['slip_url', 'receipt_url'],
            },
          }
        );

        if (insertErr || !paymentRow) {
          await deleteSlipFromR2(uploaded.key).catch(() => {});
          throw insertErr || new Error('Unable to record payment submission.');
        }

        return res.status(201).json({
          payment: normalizePaymentRow(paymentRow, { batch_name: batch.name }),
        });
      } catch (err) {
        const message = extractErrorMessage(err, 'Failed to upload bank slip');
        console.error('Slip upload error:', err);
        return res.status(400).json({ error: message });
      }
    }
  );

  // Presigned R2 Slip URL (Admin can view any; Student can only view their own)
  app.get('/api/payments/:id/slip-url', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { data: payment, error } = await admin
        .schema('public')
        .from('payments')
        .select('*')
        .eq('id', req.params.id)
        .single();

      if (error || !payment) {
        return res.status(404).json({ error: 'Payment record not found.' });
      }

      const normalized = normalizePaymentRow(payment as Record<string, unknown>);
      if (req.authUser!.role !== 'admin' && normalized.user_id !== req.authUser!.id) {
        return res.status(403).json({ error: 'Unauthorized slip access.' });
      }

      const url = await getSlipSignedUrl(normalized.slip_key, 300);
      return res.json({ url });
    } catch (err) {
      const message = extractErrorMessage(err, 'Unable to load payment receipt');
      return res.status(400).json({ error: message });
    }
  });

  // =========================================================================
  // ADMIN ROUTES (requireAdmin enforced on every endpoint)
  // =========================================================================
  app.get('/api/admin/bootstrap', requireAdmin, async (_req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const [
        settings,
        batchesRes,
        enrollmentsRes,
        liveRes,
        noticesRes,
        lessonsRes,
        usersRes,
        paymentsRes,
      ] = await Promise.all([
        fetchSiteSettings(),
        admin.from('batches').select('*').order('created_at', { ascending: false }),
        admin.from('enrollments').select('user_id, batch_id'),
        admin.from('live_classes').select('*').order('scheduled_at', { ascending: true }),
        admin.from('notices').select('*').order('created_at', { ascending: false }),
        admin.from('lessons').select('*').order('created_at', { ascending: false }),
        admin
          .from('users')
          .select('*')
          .eq('role', 'student')
          .order('created_at', { ascending: false }),
        admin.from('payments').select('*').order('created_at', { ascending: false }),
      ]);

      const batchMap = new Map<string, string>();
      const batchEnrollCounts = new Map<string, number>();
      const studentBatchesMap = new Map<string, string[]>();

      (batchesRes.data || []).forEach((b) => batchMap.set(b.id, b.name));
      (enrollmentsRes.data || []).forEach((e) => {
        batchEnrollCounts.set(e.batch_id, (batchEnrollCounts.get(e.batch_id) || 0) + 1);
        const list = studentBatchesMap.get(e.user_id) || [];
        list.push(e.batch_id);
        studentBatchesMap.set(e.user_id, list);
      });

      const normalizedUsers = (usersRes.data || []).map((u) =>
        normalizeUserRow(u as Record<string, unknown>)
      );
      const userMap = new Map<string, UserProfile>();
      normalizedUsers.forEach((u) => userMap.set(u.id, u));

      // Compute current month card status per student per batch
      const currentMonth = settings.current_month;
      const cardStatusByUser = new Map<string, Record<string, 'paid' | 'pending' | 'unpaid'>>();

      (paymentsRes.data || []).forEach((p) => {
        const pMonth = String(p.month || p.month_year || p.month_label || '');
        if (!monthsMatch(pMonth, currentMonth)) return;
        const map = cardStatusByUser.get(p.user_id) || {};
        if (p.status === 'approved') {
          map[p.batch_id] = 'paid';
        } else if (p.status === 'pending' && map[p.batch_id] !== 'paid') {
          map[p.batch_id] = 'pending';
        }
        cardStatusByUser.set(p.user_id, map);
      });

      res.json({
        siteSettings: settings,
        batches: (batchesRes.data || []).map((b) => ({
          ...b,
          enrolled_count: batchEnrollCounts.get(b.id) || 0,
        })),
        liveClasses: (liveRes.data || []).map((lc) =>
          normalizeLiveClassRow(
            lc as Record<string, unknown>,
            batchMap.get(lc.batch_id) || 'Batch'
          )
        ),
        notices: (noticesRes.data || []).map((n) => ({
          ...n,
          batch_name: batchMap.get(n.batch_id) || 'Batch',
        })),
        lessons: (lessonsRes.data || []).map((l) =>
          normalizeLessonRow(
            l as Record<string, unknown>,
            batchMap.get(l.batch_id) || 'Batch'
          )
        ),
        students: normalizedUsers.map((u) => ({
          ...u,
          enrolled_batch_ids: studentBatchesMap.get(u.id) || [],
          monthly_card_status: cardStatusByUser.get(u.id) || {},
        })),
        payments: (paymentsRes.data || []).map((p) => {
          const u = userMap.get(p.user_id);
          return normalizePaymentRow(p as Record<string, unknown>, {
            batch_name: batchMap.get(p.batch_id) || 'Batch',
            student_name: u?.full_name || 'Student',
            student_code: u?.student_code || p.user_id.slice(0, 8),
            student_phone: u?.phone || '',
          });
        }),
      });
    } catch (err) {
      console.error('Admin bootstrap error:', err);
      res.status(500).json({ error: 'Failed to load academy operations data.' });
    }
  });

  // --- Batches CRUD ---
  app.post('/api/admin/batches', requireAdmin, async (req, res) => {
    try {
      const supabaseAdmin = requireSupabaseAdmin();
      const { name, exam_type, subject, instructor, monthly_fee, medium, schedule_summary } =
        req.body || {};

      const trimmedName = String(name || '').trim();
      const trimmedSubject = String(subject || '').trim();
      const trimmedCategory = String(exam_type || '').trim();

      if (!trimmedName || !trimmedSubject) {
        return res.status(400).json({ error: 'Batch name and subject/course are required.' });
      }

      const payload: Record<string, unknown> = {
        name: trimmedName,
        exam_type: trimmedCategory,
        subject: trimmedSubject,
        instructor: String(instructor || '').trim(),
        monthly_fee: Math.max(0, Number(monthly_fee) || 0),
        medium: String(medium || 'English').trim(),
        schedule_summary: String(schedule_summary || '').trim(),
        active: true,
      };

      let lastError: { code?: string; message?: string; details?: string; hint?: string } | null = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        const { data, error } = await supabaseAdmin
          .schema('public')
          .from('batches')
          .insert(payload)
          .select('*')
          .single();

        if (!error && data) {
          return res.status(201).json({ batch: data });
        }

        lastError = error;
        const colMatch = error?.message?.match(/'([a-zA-Z0-9_]+)' column|column "([a-zA-Z0-9_]+)"/i);
        const missingCol = colMatch?.[1] || colMatch?.[2];
        if (
          error &&
          isMissingColumnError(error) &&
          missingCol &&
          missingCol !== 'name' &&
          missingCol in payload
        ) {
          delete payload[missingCol];
          continue;
        }
        break;
      }

      console.error('[ADMIN_BATCH_CREATE] Supabase error:', lastError);
      return res.status(400).json({
        error: formatSupabaseError('Failed to create batch', lastError || {}),
        code: lastError?.code || undefined,
        details: lastError?.details || undefined,
        hint: lastError?.hint || undefined,
      });
    } catch (err) {
      console.error('[ADMIN_BATCH_CREATE] Unexpected error:', err);
      const msg = extractErrorMessage(err, 'Failed to create batch');
      return res.status(400).json({ error: msg });
    }
  });

  app.patch('/api/admin/batches/:id', requireAdmin, async (req, res) => {
    try {
      const supabaseAdmin = requireSupabaseAdmin();
      const updates: Record<string, unknown> = {};
      const allowed = ['name', 'exam_type', 'subject', 'instructor', 'monthly_fee', 'medium', 'schedule_summary', 'active'];
      for (const field of allowed) {
        if (req.body && field in req.body) {
          const val = req.body[field];
          if (field === 'monthly_fee') {
            updates[field] = Math.max(0, Number(val) || 0);
          } else if (typeof val === 'string') {
            updates[field] = val.trim();
          } else {
            updates[field] = val;
          }
        }
      }

      let lastError: { code?: string; message?: string; details?: string; hint?: string } | null = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        const { data, error } = await supabaseAdmin
          .schema('public')
          .from('batches')
          .update(updates)
          .eq('id', req.params.id)
          .select('*')
          .single();

        if (!error && data) {
          return res.json({ batch: data });
        }

        lastError = error;
        const colMatch = error?.message?.match(/'([a-zA-Z0-9_]+)' column|column "([a-zA-Z0-9_]+)"/i);
        const missingCol = colMatch?.[1] || colMatch?.[2];
        if (
          error &&
          isMissingColumnError(error) &&
          missingCol &&
          missingCol !== 'name' &&
          missingCol in updates
        ) {
          delete updates[missingCol];
          continue;
        }
        break;
      }

      console.error('[ADMIN_BATCH_UPDATE] Supabase error:', lastError);
      return res.status(400).json({
        error: formatSupabaseError('Failed to update batch', lastError || {}),
        code: lastError?.code || undefined,
        details: lastError?.details || undefined,
        hint: lastError?.hint || undefined,
      });
    } catch (err) {
      console.error('[ADMIN_BATCH_UPDATE] Unexpected error:', err);
      const msg = extractErrorMessage(err, 'Failed to update batch');
      return res.status(400).json({ error: msg });
    }
  });

  app.delete('/api/admin/batches/:id', requireAdmin, async (req, res) => {
    try {
      const supabaseAdmin = requireSupabaseAdmin();
      const { error } = await supabaseAdmin
        .schema('public')
        .from('batches')
        .delete()
        .eq('id', req.params.id);
      if (error) {
        return res.status(400).json({
          error: formatSupabaseError('Failed to delete batch', error),
          code: error.code,
        });
      }
      return res.json({ ok: true });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to delete batch');
      return res.status(400).json({ error: msg });
    }
  });

  // --- Flexible Live Classes (Regular, Extra, Revision, Paper Discussion + 1-Click Reschedule & Cancel) ---
  app.post('/api/admin/live-classes', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const {
        batch_id,
        title,
        topic,
        platform,
        meeting_url,
        scheduled_at,
        duration_minutes,
        instructor,
        session_type,
        is_live_now,
      } = req.body || {};

      const safeUrl = sanitizeExternalUrl(meeting_url);
      if (!batch_id || !title || !scheduled_at || !safeUrl) {
        return res.status(400).json({
          error: 'Batch, title, scheduled date/time, and a valid http(s) meeting URL are required.',
        });
      }

      const validTypes = ['regular', 'extra', 'revision', 'paper_discussion'];
      const cleanType = validTypes.includes(session_type) ? session_type : 'regular';

      const { data, error } = await insertSchemaAdaptive(
        admin,
        'live_classes',
        {
          batch_id,
          title: String(title).trim(),
          topic: String(topic || '').trim(),
          platform: platform === 'YouTube Live' ? 'YouTube Live' : 'Zoom',
          meeting_url: safeUrl,
          scheduled_at,
          duration_minutes: Math.max(15, Number(duration_minutes) || 120),
          instructor: String(instructor || '').trim(),
          session_type: cleanType,
          status: 'scheduled',
          is_live_now: Boolean(is_live_now),
        },
        {
          requiredKeys: ['batch_id', 'title'],
          aliases: {
            meeting_url: ['zoom_link', 'join_url', 'url'],
            scheduled_at: ['start_time', 'date_time'],
          },
        }
      );

      if (error || !data) throw error || new Error('Unable to schedule live class.');
      return res.status(201).json({ liveClass: normalizeLiveClassRow(data) });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to schedule live class');
      return res.status(400).json({ error: msg });
    }
  });

  app.patch('/api/admin/live-classes/:id', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const updates: Record<string, unknown> = {};
      if (typeof req.body?.title === 'string') updates.title = req.body.title.trim();
      if (typeof req.body?.topic === 'string') updates.topic = req.body.topic.trim();
      if (typeof req.body?.instructor === 'string') updates.instructor = req.body.instructor.trim();
      if (typeof req.body?.platform === 'string') {
        updates.platform = req.body.platform === 'YouTube Live' ? 'YouTube Live' : 'Zoom';
      }
      if (typeof req.body?.meeting_url === 'string') {
        const safeUrl = sanitizeExternalUrl(req.body.meeting_url);
        if (!safeUrl) return res.status(400).json({ error: 'Invalid meeting URL.' });
        updates.meeting_url = safeUrl;
      }
      if (typeof req.body?.scheduled_at === 'string' && req.body.scheduled_at.trim()) {
        updates.scheduled_at = req.body.scheduled_at;
      }
      if (typeof req.body?.duration_minutes === 'number') {
        updates.duration_minutes = Math.max(15, req.body.duration_minutes);
      }
      if (
        typeof req.body?.session_type === 'string' &&
        ['regular', 'extra', 'revision', 'paper_discussion'].includes(req.body.session_type)
      ) {
        updates.session_type = req.body.session_type;
      }
      if (typeof req.body?.is_live_now === 'boolean') {
        updates.is_live_now = req.body.is_live_now;
      }
      if (
        typeof req.body?.status === 'string' &&
        ['scheduled', 'rescheduled', 'cancelled', 'completed'].includes(req.body.status)
      ) {
        updates.status = req.body.status;
      }

      const { data, error } = await updateSchemaAdaptive(admin, 'live_classes', req.params.id, updates, {
        aliases: {
          meeting_url: ['zoom_link', 'join_url', 'url'],
          scheduled_at: ['start_time', 'date_time'],
        },
      });

      if (error || !data) throw error || new Error('Unable to update live class.');
      return res.json({ liveClass: normalizeLiveClassRow(data) });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to update live class');
      return res.status(400).json({ error: msg });
    }
  });

  // 1-Click Reschedule / Time Change
  app.post('/api/admin/live-classes/:id/reschedule', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { new_scheduled_at, change_note } = req.body || {};
      if (!new_scheduled_at) {
        return res.status(400).json({ error: 'New date and time are required.' });
      }

      const { data: existing, error: fetchErr } = await admin
        .schema('public')
        .from('live_classes')
        .select('*')
        .eq('id', req.params.id)
        .single();

      if (fetchErr || !existing) {
        return res.status(404).json({ error: 'Live class not found.' });
      }

      const existingNorm = normalizeLiveClassRow(existing as Record<string, unknown>);
      const { data, error } = await updateSchemaAdaptive(
        admin,
        'live_classes',
        req.params.id,
        {
          original_scheduled_at: existingNorm.original_scheduled_at || existingNorm.scheduled_at,
          scheduled_at: new_scheduled_at,
          status: 'rescheduled',
          change_note: typeof change_note === 'string' ? change_note.trim() || null : null,
        },
        {
          aliases: {
            scheduled_at: ['start_time', 'date_time'],
          },
        }
      );

      if (error || !data) throw error || new Error('Unable to reschedule class.');
      return res.json({ liveClass: normalizeLiveClassRow(data) });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to reschedule class');
      return res.status(400).json({ error: msg });
    }
  });

  // Cancel Class (keeps row visible to students with reason instead of deleting)
  app.post('/api/admin/live-classes/:id/cancel', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const changeNote =
        typeof req.body?.change_note === 'string' ? req.body.change_note.trim() : '';

      const { data, error } = await updateSchemaAdaptive(admin, 'live_classes', req.params.id, {
        status: 'cancelled',
        is_live_now: false,
        change_note: changeNote || 'Session cancelled by instructor.',
      });

      if (error || !data) throw error || new Error('Unable to cancel class.');
      return res.json({ liveClass: normalizeLiveClassRow(data) });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to cancel class');
      return res.status(400).json({ error: msg });
    }
  });

  app.delete('/api/admin/live-classes/:id', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { error } = await admin.from('live_classes').delete().eq('id', req.params.id);
      if (error) throw error;
      return res.json({ ok: true });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to delete live class');
      return res.status(400).json({ error: msg });
    }
  });

  // --- Batch Notice Board CRUD ---
  app.post('/api/admin/notices', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { batch_id, title, message } = req.body || {};
      if (!batch_id || !title?.trim() || !message?.trim()) {
        return res.status(400).json({ error: 'Target batch, title, and message are required.' });
      }
      const { data, error } = await admin
        .from('notices')
        .insert({
          batch_id,
          title: String(title).trim(),
          message: String(message).trim(),
        })
        .select('*')
        .single();

      if (error) throw error;
      return res.status(201).json({ notice: data });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to post notice');
      return res.status(400).json({ error: msg });
    }
  });

  app.patch('/api/admin/notices/:id', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const updates: Record<string, unknown> = {};
      if (req.body?.batch_id) updates.batch_id = req.body.batch_id;
      if (typeof req.body?.title === 'string') updates.title = req.body.title.trim();
      if (typeof req.body?.message === 'string') updates.message = req.body.message.trim();

      const { data, error } = await admin
        .from('notices')
        .update(updates)
        .eq('id', req.params.id)
        .select('*')
        .single();

      if (error) throw error;
      return res.json({ notice: data });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to update notice');
      return res.status(400).json({ error: msg });
    }
  });

  app.delete('/api/admin/notices/:id', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { error } = await admin.from('notices').delete().eq('id', req.params.id);
      if (error) throw error;
      return res.json({ ok: true });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to delete notice');
      return res.status(400).json({ error: msg });
    }
  });

  // --- Lessons & Tutes CRUD ---
  app.post('/api/admin/lessons', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const {
        batch_id,
        month,
        lesson_number,
        title,
        description,
        duration_minutes,
        youtube_video_id,
        tute_title,
        drive_tute_url,
        tute_pages,
      } = req.body || {};

      const cleanYtId = extractYouTubeId(String(youtube_video_id || ''));
      const cleanDriveUrl = drive_tute_url ? sanitizeExternalUrl(drive_tute_url) : '';
      if (drive_tute_url && !cleanDriveUrl) {
        return res.status(400).json({ error: 'Invalid Google Drive URL scheme.' });
      }
      if (!batch_id || !month || !title || !cleanYtId) {
        return res.status(400).json({
          error: 'Batch, month, title, and YouTube Unlisted URL/ID are required.',
        });
      }

      const { data, error } = await insertSchemaAdaptive(
        admin,
        'lessons',
        {
          batch_id,
          month: String(month).trim(),
          lesson_number: String(lesson_number || 'L-01').trim(),
          title: String(title).trim(),
          description: String(description || '').trim(),
          duration_minutes: Math.max(5, Number(duration_minutes) || 90),
          youtube_video_id: cleanYtId,
          tute_title: String(tute_title || '').trim(),
          drive_tute_url: cleanDriveUrl || '',
          tute_pages: Math.max(0, Number(tute_pages) || 0),
        },
        {
          requiredKeys: ['batch_id', 'title'],
          aliases: {
            month: ['month_year', 'month_label'],
            youtube_video_id: ['video_id', 'youtube_id', 'video_url'],
            drive_tute_url: ['tute_url', 'pdf_url', 'notes_url'],
          },
        }
      );

      if (error || !data) throw error || new Error('Unable to publish lesson.');
      return res.status(201).json({ lesson: normalizeLessonRow(data) });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to publish lesson');
      return res.status(400).json({ error: msg });
    }
  });

  app.patch('/api/admin/lessons/:id', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const updates: Record<string, unknown> = {};
      if (req.body?.batch_id) updates.batch_id = req.body.batch_id;
      if (typeof req.body?.month === 'string') updates.month = req.body.month.trim();
      if (typeof req.body?.lesson_number === 'string') updates.lesson_number = req.body.lesson_number.trim();
      if (typeof req.body?.title === 'string') updates.title = req.body.title.trim();
      if (typeof req.body?.description === 'string') updates.description = req.body.description.trim();
      if (typeof req.body?.duration_minutes === 'number') updates.duration_minutes = Math.max(5, req.body.duration_minutes);
      if (typeof req.body?.youtube_video_id === 'string') {
        updates.youtube_video_id = extractYouTubeId(req.body.youtube_video_id);
      }
      if (typeof req.body?.tute_title === 'string') updates.tute_title = req.body.tute_title.trim();
      if (typeof req.body?.drive_tute_url === 'string') {
        const cleanDrive = req.body.drive_tute_url.trim()
          ? sanitizeExternalUrl(req.body.drive_tute_url)
          : '';
        if (req.body.drive_tute_url.trim() && !cleanDrive) {
          return res.status(400).json({ error: 'Invalid Google Drive URL.' });
        }
        updates.drive_tute_url = cleanDrive || '';
      }
      if (typeof req.body?.tute_pages === 'number') updates.tute_pages = Math.max(0, req.body.tute_pages);

      const { data, error } = await updateSchemaAdaptive(admin, 'lessons', req.params.id, updates, {
        aliases: {
          month: ['month_year', 'month_label'],
          youtube_video_id: ['video_id', 'youtube_id', 'video_url'],
          drive_tute_url: ['tute_url', 'pdf_url', 'notes_url'],
        },
      });

      if (error || !data) throw error || new Error('Unable to update lesson.');
      return res.json({ lesson: normalizeLessonRow(data) });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to update lesson');
      return res.status(400).json({ error: msg });
    }
  });

  app.delete('/api/admin/lessons/:id', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { error } = await admin.from('lessons').delete().eq('id', req.params.id);
      if (error) throw error;
      return res.json({ ok: true });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to delete lesson');
      return res.status(400).json({ error: msg });
    }
  });

  // --- Students Management ---
  async function createAdminStudentAccount(input: {
    full_name: string;
    email: string;
    password: string;
    phone: string;
    school?: string;
    district?: string;
    status?: 'active' | 'pending';
    batch_ids?: string[];
  }): Promise<{ student: UserProfile; enrolled_batch_ids: string[] }> {
    const admin = requireSupabaseAdmin();
    const fullName = input.full_name.trim();
    const email = input.email.trim().toLowerCase();
    const password = input.password;
    const phone = input.phone.trim();
    const school = (input.school || '').trim();
    const district = (input.district || '').trim();
    const targetStatus: 'active' | 'pending' =
      input.status === 'pending' ? 'pending' : 'active';

    if (!fullName) throw new Error('Full name is required.');
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error('A valid email address is required.');
    }
    if (!password || password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }
    if (!phone) throw new Error('WhatsApp phone number is required.');

    const { data: createdAuth, error: authErr } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    });

    if (authErr || !createdAuth?.user) {
      throw new Error(authErr?.message || 'Unable to create student login.');
    }

    const userId = createdAuth.user.id;
    const year = new Date().getFullYear();
    const randomNum = Math.floor(1000 + Math.random() * 9000);
    const studentCode = `STU-${year}-${randomNum}`;

    const candidatePayload: Record<string, unknown> = {
      id: userId,
      student_code: studentCode,
      full_name: fullName,
      email,
      phone,
      school,
      district,
      role: 'student',
      status: targetStatus,
      is_approved: targetStatus === 'active',
      is_active: true,
      tute_dispatch_status: 'not_dispatched',
    };

    let insertedRow: Record<string, unknown> | null = null;
    let lastInsertErr: { code?: string; message?: string; details?: string; hint?: string } | null = null;

    for (let attempt = 0; attempt < 8; attempt++) {
      const { data, error } = await admin
        .schema('public')
        .from('users')
        .insert(candidatePayload)
        .select('*')
        .single();

      if (!error && data) {
        insertedRow = data as Record<string, unknown>;
        lastInsertErr = null;
        break;
      }

      lastInsertErr = error;
      const colMatch = error?.message?.match(/'([a-zA-Z0-9_]+)' column|column "([a-zA-Z0-9_]+)"/i);
      const missingCol = colMatch?.[1] || colMatch?.[2];
      if (error && isMissingColumnError(error) && missingCol && missingCol in candidatePayload) {
        delete candidatePayload[missingCol];
        continue;
      }
      break;
    }

    if (lastInsertErr || !insertedRow) {
      await admin.auth.admin.deleteUser(userId).catch(() => {});
      throw new Error(lastInsertErr?.message || 'Failed to save student record.');
    }

    const cleanBatchIds = Array.from(
      new Set((input.batch_ids || []).filter((id) => typeof id === 'string' && id.trim()))
    );
    if (cleanBatchIds.length > 0) {
      const enrollRows = cleanBatchIds.map((batch_id) => ({ user_id: userId, batch_id }));
      const { error: enrollErr } = await admin.from('enrollments').insert(enrollRows);
      if (enrollErr) {
        console.error('Enrollment insert warning for new student:', enrollErr.message);
      }
    }

    return {
      student: normalizeUserRow(insertedRow),
      enrolled_batch_ids: cleanBatchIds,
    };
  }

  app.post('/api/admin/students', requireAdmin, async (req, res) => {
    try {
      const body = req.body || {};
      const result = await createAdminStudentAccount({
        full_name: String(body.full_name || ''),
        email: String(body.email || ''),
        password: String(body.password || ''),
        phone: String(body.phone || ''),
        school: typeof body.school === 'string' ? body.school : '',
        district: typeof body.district === 'string' ? body.district : '',
        status: body.status === 'pending' ? 'pending' : 'active',
        batch_ids: Array.isArray(body.batch_ids)
          ? (body.batch_ids as unknown[]).filter((x): x is string => typeof x === 'string')
          : [],
      });

      return res.status(201).json(result);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to create student');
      return res.status(400).json({ error: msg });
    }
  });

  app.post('/api/admin/students/bulk', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const rows = Array.isArray(req.body?.students) ? req.body.students : [];
      const defaultBatchIds = Array.isArray(req.body?.default_batch_ids)
        ? (req.body.default_batch_ids as unknown[]).filter((x): x is string => typeof x === 'string')
        : [];

      if (rows.length === 0) {
        return res.status(400).json({ error: 'No student rows provided for import.' });
      }
      if (rows.length > 200) {
        return res.status(400).json({ error: 'A maximum of 200 students can be imported at once.' });
      }

      const { data: allBatches } = await admin.from('batches').select('id, name');
      const batchIdByName = new Map<string, string>();
      const validBatchIds = new Set<string>();
      (allBatches || []).forEach((b) => {
        validBatchIds.add(String(b.id));
        batchIdByName.set(String(b.name).trim().toLowerCase(), String(b.id));
      });

      const safeDefaultBatchIds = defaultBatchIds.filter((id) => validBatchIds.has(id));

      let createdCount = 0;
      const errors: Array<{ row: number; email: string; reason: string }> = [];

      for (let i = 0; i < rows.length; i++) {
        const raw = rows[i] && typeof rows[i] === 'object' ? (rows[i] as Record<string, unknown>) : {};
        const rowNumber = typeof raw.row === 'number' ? raw.row : i + 2;
        const email = String(raw.email || '').trim().toLowerCase();
        const csvBatchNames = Array.isArray(raw.batch_names)
          ? (raw.batch_names as unknown[]).map((b) => String(b).trim().toLowerCase()).filter(Boolean)
          : [];
        const matchedCsvBatchIds = csvBatchNames
          .map((name) => batchIdByName.get(name))
          .filter((id): id is string => Boolean(id));

        const combinedBatchIds = Array.from(new Set([...safeDefaultBatchIds, ...matchedCsvBatchIds]));

        try {
          await createAdminStudentAccount({
            full_name: String(raw.full_name || ''),
            email,
            password: String(raw.password || ''),
            phone: String(raw.phone || ''),
            school: String(raw.school || ''),
            district: String(raw.district || ''),
            status: String(raw.status || '').trim().toLowerCase() === 'pending' ? 'pending' : 'active',
            batch_ids: combinedBatchIds,
          });
          createdCount += 1;
        } catch (err) {
          errors.push({
            row: rowNumber,
            email: email || '—',
            reason: extractErrorMessage(err, 'Unable to add student'),
          });
        }
      }

      return res.json({
        createdCount,
        failedCount: errors.length,
        errors,
      });
    } catch (err) {
      const msg = extractErrorMessage(err, 'CSV import failed');
      return res.status(400).json({ error: msg });
    }
  });

  app.put('/api/admin/students/:id/batches', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const studentId = req.params.id;
      const batchIds = Array.isArray(req.body?.batch_ids)
        ? (req.body.batch_ids as unknown[]).filter((x): x is string => typeof x === 'string')
        : [];

      const { error: delErr } = await admin
        .from('enrollments')
        .delete()
        .eq('user_id', studentId);
      if (delErr) throw delErr;

      if (batchIds.length > 0) {
        const rows = batchIds.map((batch_id) => ({ user_id: studentId, batch_id }));
        const { error: insErr } = await admin.from('enrollments').insert(rows);
        if (insErr) throw insErr;
      }

      return res.json({ ok: true, enrolled_batch_ids: batchIds });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to update batch enrollment');
      return res.status(400).json({ error: msg });
    }
  });

  app.patch('/api/admin/students/:id', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { data: existingRow, error: fetchErr } = await admin
        .schema('public')
        .from('users')
        .select('*')
        .eq('id', req.params.id)
        .eq('role', 'student')
        .maybeSingle();

      if (fetchErr) {
        return res.status(400).json({
          error: formatSupabaseError('Unable to read student record', fetchErr),
        });
      }
      if (!existingRow) {
        return res.status(404).json({ error: 'Student not found.' });
      }

      const rowKeys = new Set(Object.keys(existingRow as Record<string, unknown>));
      const updates: Record<string, unknown> = {};

      if (
        typeof req.body?.status === 'string' &&
        ['active', 'blocked', 'pending'].includes(req.body.status)
      ) {
        if (rowKeys.has('status')) {
          updates.status = req.body.status;
        }
        if (rowKeys.has('is_approved') || rowKeys.has('is_active')) {
          if (req.body.status === 'active') {
            if (rowKeys.has('is_approved')) updates.is_approved = true;
            if (rowKeys.has('is_active')) updates.is_active = true;
          } else if (req.body.status === 'pending') {
            if (rowKeys.has('is_approved')) updates.is_approved = false;
            if (rowKeys.has('is_active')) updates.is_active = true;
          } else if (req.body.status === 'blocked') {
            if (rowKeys.has('is_active')) updates.is_active = false;
          }
        }
        if (req.body.status === 'blocked' && rowKeys.has('active_session_id')) {
          updates.active_session_id = null;
        }
      }

      if (
        rowKeys.has('tute_dispatch_status') &&
        typeof req.body?.tute_dispatch_status === 'string' &&
        ['dispatched', 'not_dispatched'].includes(req.body.tute_dispatch_status)
      ) {
        updates.tute_dispatch_status = req.body.tute_dispatch_status;
      }

      if (rowKeys.has('tute_tracking_url') && 'tute_tracking_url' in (req.body || {})) {
        const raw = req.body.tute_tracking_url;
        if (!raw || !String(raw).trim()) {
          updates.tute_tracking_url = null;
        } else {
          const safe = sanitizeExternalUrl(String(raw));
          if (!safe) return res.status(400).json({ error: 'Invalid tracking link URL.' });
          updates.tute_tracking_url = safe;
        }
      }

      const { data, error } = await admin
        .schema('public')
        .from('users')
        .update(updates)
        .eq('id', req.params.id)
        .eq('role', 'student')
        .select('*')
        .single();

      if (error) throw error;
      return res.json({ student: normalizeUserRow(data as Record<string, unknown>) });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to update student');
      return res.status(400).json({ error: msg });
    }
  });

  // --- Student Multiple Tute Packs ---
  app.put('/api/admin/students/:id/tute-packs', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const studentId = req.params.id;
      const rawPacks = req.body?.tute_packs;
      if (!Array.isArray(rawPacks)) {
        return res.status(400).json({ error: 'Invalid tute packs list.' });
      }

      // Validate any provided tracking URLs strictly before saving
      for (const raw of rawPacks) {
        if (raw && typeof raw === 'object') {
          const rawUrl = typeof (raw as Record<string, unknown>).tracking_url === 'string'
            ? String((raw as Record<string, unknown>).tracking_url).trim()
            : '';
          if (rawUrl && !sanitizeExternalUrl(rawUrl)) {
            return res.status(400).json({ error: 'Each tracking link must be a valid http(s) URL.' });
          }
        }
      }

      const packs = sanitizeTutePacks(rawPacks);
      const anyDispatched = packs.some((p) => p.status === 'dispatched');

      const { data: existingRow, error: fetchErr } = await admin
        .schema('public')
        .from('users')
        .select('*')
        .eq('id', studentId)
        .eq('role', 'student')
        .maybeSingle();

      if (fetchErr) {
        return res.status(400).json({
          error: formatSupabaseError('Unable to load student record', fetchErr),
        });
      }
      if (!existingRow) {
        return res.status(404).json({ error: 'Student not found.' });
      }

      const rowKeys = new Set(Object.keys(existingRow as Record<string, unknown>));
      const updates: Record<string, unknown> = {};
      if (rowKeys.has('tute_tracking_url')) {
        updates.tute_tracking_url = serializeTutePacksToTrackingField(packs);
      }
      if (rowKeys.has('tute_dispatch_status')) {
        updates.tute_dispatch_status = anyDispatched ? 'dispatched' : 'not_dispatched';
      }

      let updatedRow: Record<string, unknown> = existingRow as Record<string, unknown>;
      if (Object.keys(updates).length > 0) {
        const { data, error: updErr } = await admin
          .schema('public')
          .from('users')
          .update(updates)
          .eq('id', studentId)
          .eq('role', 'student')
          .select('*')
          .single();

        if (updErr) throw updErr;
        if (data) updatedRow = data as Record<string, unknown>;
      } else {
        // Fallback if users table lacks tute_tracking_url column: try public.tute_dispatches table
        const { error: delErr } = await admin
          .schema('public')
          .from('tute_dispatches')
          .delete()
          .eq('user_id', studentId);
        if (delErr) {
          throw new Error(
            'Unable to save tute packs. Ensure your users table has tute_tracking_url or run migration.sql.'
          );
        }
        if (packs.length > 0) {
          const { error: insErr } = await admin
            .schema('public')
            .from('tute_dispatches')
            .insert(
              packs.map((p) => ({
                user_id: studentId,
                title: p.title,
                month: p.month,
                batch_name: p.batch_name || '',
                status: p.status,
                tracking_url: p.tracking_url || '',
                dispatched_at: p.dispatched_at,
              }))
            );
          if (insErr) throw insErr;
        }
      }

      return res.json({ student: normalizeUserRow(updatedRow, packs) });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to update tute packs');
      return res.status(400).json({ error: msg });
    }
  });

  // --- Admin Reset Student Password ---
  app.post('/api/admin/students/:id/reset-password', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const studentId = req.params.id;
      const newPassword = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!newPassword || newPassword.length < 6) {
        return res.status(400).json({
          error: 'New password must be at least 6 characters long.',
        });
      }

      const { data: existing, error: fetchErr } = await admin
        .schema('public')
        .from('users')
        .select('id, role')
        .eq('id', studentId)
        .eq('role', 'student')
        .maybeSingle();

      if (fetchErr) {
        return res.status(400).json({
          error: formatSupabaseError('Unable to verify student account', fetchErr),
        });
      }
      if (!existing) {
        return res.status(404).json({ error: 'Student account not found.' });
      }

      const { error: authErr } = await admin.auth.admin.updateUserById(studentId, {
        password: newPassword,
      });

      if (authErr) {
        return res.status(400).json({
          error: authErr.message || 'Failed to reset student password.',
        });
      }

      return res.json({ ok: true });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to reset student password');
      return res.status(400).json({ error: msg });
    }
  });

  // --- Admin Delete Student ---
  app.delete('/api/admin/students/:id', requireAdmin, async (req: AuthenticatedRequest, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const studentId = req.params.id;

      if (req.authUser?.id === studentId) {
        return res.status(400).json({ error: 'Cannot delete your own administrator account.' });
      }

      const { data: existing, error: fetchErr } = await admin
        .schema('public')
        .from('users')
        .select('id, role')
        .eq('id', studentId)
        .eq('role', 'student')
        .maybeSingle();

      if (fetchErr) {
        return res.status(400).json({
          error: formatSupabaseError('Unable to verify student account', fetchErr),
        });
      }
      if (!existing) {
        return res.status(404).json({ error: 'Student account not found.' });
      }

      // Best-effort cleanup of R2 slips belonging to this student
      const { data: studentPayments } = await admin
        .schema('public')
        .from('payments')
        .select('*')
        .eq('user_id', studentId);

      for (const row of studentPayments || []) {
        const norm = normalizePaymentRow(row as Record<string, unknown>);
        if (norm.slip_key) {
          await deleteSlipFromR2(norm.slip_key).catch(() => {});
        }
      }

      // Remove related records (explicitly in case FK cascade is not set on older schemas)
      await admin.schema('public').from('enrollments').delete().eq('user_id', studentId);
      await admin.schema('public').from('payments').delete().eq('user_id', studentId);
      await admin.schema('public').from('tute_dispatches').delete().eq('user_id', studentId);

      const { error: delUserErr } = await admin
        .schema('public')
        .from('users')
        .delete()
        .eq('id', studentId)
        .eq('role', 'student');

      if (delUserErr) {
        return res.status(400).json({
          error: formatSupabaseError('Failed to delete student profile', delUserErr),
        });
      }

      // Delete Supabase Auth account (ignore if already removed)
      const { error: authDelErr } = await admin.auth.admin.deleteUser(studentId);
      if (authDelErr && !/not found/i.test(authDelErr.message || '')) {
        console.warn('[ADMIN_DELETE_STUDENT] Auth delete warning:', authDelErr.message);
      }

      return res.json({ ok: true });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to delete student');
      return res.status(400).json({ error: msg });
    }
  });

  // --- Manual / WhatsApp Payment Entry (Marks Paid Immediately) ---
  app.post('/api/admin/payments/manual', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const userId = typeof req.body?.user_id === 'string' ? req.body.user_id.trim() : '';
      const batchId = typeof req.body?.batch_id === 'string' ? req.body.batch_id.trim() : '';
      const month = typeof req.body?.month === 'string' ? req.body.month.trim() : '';
      const referenceNo =
        typeof req.body?.reference_no === 'string' ? req.body.reference_no.trim() : '';
      const rawAmount = req.body?.amount;

      if (!userId || !batchId || !month) {
        return res.status(400).json({
          error: 'Student, batch, and class month are required.',
        });
      }

      const [studentRes, batchRes] = await Promise.all([
        admin
          .schema('public')
          .from('users')
          .select('id, full_name, student_code, phone, role')
          .eq('id', userId)
          .eq('role', 'student')
          .maybeSingle(),
        admin
          .schema('public')
          .from('batches')
          .select('id, name, monthly_fee')
          .eq('id', batchId)
          .maybeSingle(),
      ]);

      if (studentRes.error || !studentRes.data) {
        return res.status(404).json({ error: 'Selected student not found.' });
      }
      if (batchRes.error || !batchRes.data) {
        return res.status(404).json({ error: 'Selected batch not found.' });
      }

      const parsedAmount =
        rawAmount !== undefined && rawAmount !== '' && Number.isFinite(Number(rawAmount))
          ? Math.max(0, Number(rawAmount))
          : Math.max(0, Number(batchRes.data.monthly_fee) || 0);

      const nowIso = new Date().toISOString();

      const { data: paymentRow, error: insertErr } = await insertSchemaAdaptive(
        admin,
        'payments',
        {
          user_id: userId,
          batch_id: batchId,
          month,
          amount: parsedAmount,
          reference_no: referenceNo || 'MANUAL-UPDATE',
          slip_key: '',
          slip_file_name: 'Manual Update',
          status: 'approved',
          rejection_reason: null,
          reviewed_at: nowIso,
        },
        {
          requiredKeys: ['user_id', 'batch_id', 'month'],
          aliases: {
            month: ['month_year', 'month_label'],
            slip_key: ['slip_url', 'receipt_url'],
          },
        }
      );

      if (insertErr || !paymentRow) {
        throw insertErr || new Error('Unable to record manual payment.');
      }

      return res.status(201).json({
        payment: normalizePaymentRow(paymentRow, {
          batch_name: batchRes.data.name,
          student_name: studentRes.data.full_name,
          student_code: studentRes.data.student_code || userId.slice(0, 8),
          student_phone: studentRes.data.phone || '',
        }),
      });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to record manual payment');
      return res.status(400).json({ error: msg });
    }
  });

  // --- Payments Verification ---
  app.post('/api/admin/payments/:id/approve', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { data, error } = await updateSchemaAdaptive(admin, 'payments', req.params.id, {
        status: 'approved',
        rejection_reason: null,
        reviewed_at: new Date().toISOString(),
      });

      if (error || !data) throw error || new Error('Unable to approve payment.');
      return res.json({ payment: normalizePaymentRow(data) });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to approve payment');
      return res.status(400).json({ error: msg });
    }
  });

  app.post('/api/admin/payments/:id/reject', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const reason =
        typeof req.body?.reason === 'string' && req.body.reason.trim()
          ? req.body.reason.trim()
          : 'Transfer slip could not be verified.';

      const { data, error } = await updateSchemaAdaptive(admin, 'payments', req.params.id, {
        status: 'rejected',
        rejection_reason: reason,
        reviewed_at: new Date().toISOString(),
      });

      if (error || !data) throw error || new Error('Unable to reject payment.');
      return res.json({ payment: normalizePaymentRow(data) });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to reject payment');
      return res.status(400).json({ error: msg });
    }
  });

  app.delete('/api/admin/payments/:id/slip', requireAdmin, async (req, res) => {
    try {
      const admin = requireSupabaseAdmin();
      const { data: payment, error: fetchErr } = await admin
        .schema('public')
        .from('payments')
        .select('*')
        .eq('id', req.params.id)
        .single();

      if (fetchErr || !payment) {
        return res.status(404).json({ error: 'Payment not found.' });
      }
      const normalized = normalizePaymentRow(payment as Record<string, unknown>);
      if (normalized.slip_key) {
        await deleteSlipFromR2(normalized.slip_key);
      }
      await updateSchemaAdaptive(
        admin,
        'payments',
        normalized.id,
        { slip_key: '', slip_file_name: 'Slip deleted' },
        { aliases: { slip_key: ['slip_url', 'receipt_url'] } }
      );

      return res.json({ ok: true });
    } catch (err) {
      const msg = extractErrorMessage(err, 'Failed to delete payment slip');
      return res.status(400).json({ error: msg });
    }
  });

  // --- White-Label Site Settings ---
  app.post(
    '/api/admin/site-settings/upload-asset',
    requireAdmin,
    brandingUpload.single('file'),
    async (req, res) => {
      try {
        const kind = req.body?.kind === 'favicon' ? 'favicon' : 'logo';
        if (!req.file) {
          return res.status(400).json({ error: 'Please select an image file to upload.' });
        }

        const currentSettings = await fetchSiteSettings();
        const previousUrl =
          kind === 'favicon' ? currentSettings.favicon_url : currentSettings.logo_url;
        const previousR2Key = extractBrandingKeyFromUrl(previousUrl);

        let assetUrl = '';
        if (checkR2Configured()) {
          const uploaded = await uploadBrandingAssetToR2({
            buffer: req.file.buffer,
            kind,
            originalName: req.file.originalname,
            contentType: req.file.mimetype,
          });
          assetUrl = `/api/public/branding/asset?key=${encodeURIComponent(uploaded.key)}`;
        } else {
          if (req.file.buffer.length > 512 * 1024) {
            return res.status(400).json({
              error: 'Without Cloudflare R2 configured, uploaded branding images must be under 512 KB.',
            });
          }
          assetUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
        }

        const savedSettings = await saveSiteSettingsRecord(
          kind === 'favicon' ? { favicon_url: assetUrl } : { logo_url: assetUrl }
        );

        if (previousR2Key) {
          deleteBrandingAssetFromR2(previousR2Key).catch(() => {});
        }

        return res.status(201).json({ url: assetUrl, settings: savedSettings });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to upload branding asset.';
        return res.status(400).json({ error: msg });
      }
    }
  );

  app.put('/api/admin/site-settings', requireAdmin, async (req, res) => {
    try {
      const {
        site_name,
        logo_url,
        favicon_url,
        support_whatsapp,
        instructor_name,
        current_month,
        bank_details,
      } = req.body || {};

      const cleanLogo = logo_url ? sanitizeAssetUrl(logo_url) : '';
      const cleanFavicon = favicon_url ? sanitizeAssetUrl(favicon_url) : '';
      const cleanWa = support_whatsapp ? sanitizeExternalUrl(support_whatsapp) : '';

      if (logo_url && !cleanLogo) return res.status(400).json({ error: 'Invalid logo image.' });
      if (favicon_url && !cleanFavicon) return res.status(400).json({ error: 'Invalid favicon image.' });
      if (support_whatsapp && !cleanWa) return res.status(400).json({ error: 'Invalid WhatsApp URL.' });

      const currentSettings = await fetchSiteSettings();
      const prevLogoKey = extractBrandingKeyFromUrl(currentSettings.logo_url);
      const prevFavKey = extractBrandingKeyFromUrl(currentSettings.favicon_url);

      const savedSettings = await saveSiteSettingsRecord({
        site_name: String(site_name || DEFAULT_SETTINGS.site_name).trim(),
        logo_url: cleanLogo || '',
        favicon_url: cleanFavicon || '',
        support_whatsapp: cleanWa || '',
        instructor_name: String(instructor_name || '').trim(),
        current_month: String(current_month || 'May 2026').trim(),
        bank_details: {
          bankName: String(bank_details?.bankName || '').trim(),
          branchName: String(bank_details?.branchName || '').trim(),
          accountName: String(bank_details?.accountName || '').trim(),
          accountNumber: String(bank_details?.accountNumber || '').trim(),
          instructions: String(bank_details?.instructions || '').trim(),
        },
      });

      if (prevLogoKey && !cleanLogo) {
        deleteBrandingAssetFromR2(prevLogoKey).catch(() => {});
      }
      if (prevFavKey && !cleanFavicon) {
        deleteBrandingAssetFromR2(prevFavKey).catch(() => {});
      }

      return res.json({ settings: savedSettings });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to save site settings.';
      return res.status(400).json({ error: msg });
    }
  });

  // Clean JSON 404 for unmatched /api/* endpoints
  app.use('/api', (_req, res) => {
    return res.status(404).json({ error: 'API route not found.' });
  });

  // Catch multer and middleware errors cleanly
  app.use((err: Error, _req: Request, res: Response, next: NextFunction) => {
    if (err && res.headersSent === false) {
      return res.status(400).json({ error: err.message || 'Bad request.' });
    }
    return next(err);
  });

  return app;
}
