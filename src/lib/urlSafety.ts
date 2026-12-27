/**
 * Validates external URLs strictly to http: or https: schemes,
 * blocking javascript:, data:, vbscript:, and malformed links.
 */
export function sanitizeExternalUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Validates branding image URLs (logo / favicon):
 * - Allows safe relative server-served branding asset routes (/api/public/branding/asset?key=branding/...)
 * - Allows validated raster/icon base64 data URIs (PNG, JPEG, WebP, ICO — never SVG)
 * - Allows http(s) URLs
 */
export function sanitizeAssetUrl(url: string | null | undefined): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  if (/^\/api\/public\/branding\/asset\?key=branding(?:%2F|\/)[a-zA-Z0-9._-]+$/.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/(?:png|jpeg|webp|x-icon|vnd\.microsoft\.icon);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  return sanitizeExternalUrl(trimmed);
}

/**
 * Normalizes Sri Lankan or international phone numbers into wa.me digits (e.g. 077 482 1930 -> 94774821930).
 */
export function formatSriLankaWhatsAppPhone(rawPhone: string): string {
  const digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length === 10) {
    return `94${digits.slice(1)}`;
  }
  if (digits.startsWith('94')) {
    return digits;
  }
  if (digits.length === 9 && digits.startsWith('7')) {
    return `94${digits}`;
  }
  return digits;
}

/**
 * Builds a pre-filled WhatsApp notification URL for bank slip approval or rejection.
 */
export function buildSlipWhatsAppUrl(params: {
  phone: string;
  studentName: string;
  batchName: string;
  month: string;
  status: 'approved' | 'rejected';
  rejectionReason?: string | null;
  siteName: string;
}): string | null {
  const normalized = formatSriLankaWhatsAppPhone(params.phone);
  if (!normalized) return null;

  const message =
    params.status === 'approved'
      ? `Hello ${params.studentName},\n\nYour bank payment slip for *${params.batchName}* (${params.month}) has been *APPROVED*. Your monthly class card is now active on ${params.siteName}.\n\nThank you.`
      : `Hello ${params.studentName},\n\nYour bank payment slip for *${params.batchName}* (${params.month}) was *REJECTED*.\nReason: ${params.rejectionReason || 'Verification details could not be confirmed.'}\n\nPlease re-upload a clear transfer receipt on ${params.siteName}.`;

  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

/**
 * Extracts a clean 11-character YouTube video ID from either a full URL or raw ID.
 */
export function extractYouTubeId(input: string): string {
  const trimmed = (input || '').trim();
  if (!trimmed) return '';
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed;
  const match = trimmed.match(
    /(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|live\/|shorts\/))([a-zA-Z0-9_-]{11})/
  );
  return match ? match[1] : trimmed.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 11);
}

export function formatLKR(amount: number): string {
  return `LKR ${Number(amount || 0).toLocaleString('en-LK')}`;
}

export function formatDateTimeIST(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-GB', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}
