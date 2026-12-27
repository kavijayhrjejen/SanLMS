import { createClient, SupabaseClient } from '@supabase/supabase-js';

function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return '';
  return raw.trim().replace(/^["']|["']$/g, '').trim();
}

function readSupabaseEnv(): {
  url: string;
  publishableKey: string;
  secretKey: string;
} {
  const isServer = typeof window === 'undefined';
  const nodeEnv =
    typeof process !== 'undefined' && process.env ? process.env : undefined;

  // Literal import.meta.env accesses allow Vite to statically replace them in browser builds
  const viteUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.NEXT_PUBLIC_SUPABASE_URL as string | undefined)
      : undefined;
  const vitePublishableKey =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY as string | undefined)
      : undefined;

  const url = cleanEnvValue(
    nodeEnv?.NEXT_PUBLIC_SUPABASE_URL || nodeEnv?.SUPABASE_URL || viteUrl
  );
  const publishableKey = cleanEnvValue(
    nodeEnv?.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
      nodeEnv?.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
      vitePublishableKey
  );
  const secretKey = isServer
    ? cleanEnvValue(
        nodeEnv?.SUPABASE_SECRET_KEY || nodeEnv?.SUPABASE_SERVICE_ROLE_KEY
      )
    : '';

  return { url, publishableKey, secretKey };
}

let cachedClientKey = '';
let cachedClient: SupabaseClient | null = null;

let cachedAdminKey = '';
let cachedAdmin: SupabaseClient | null = null;

export function checkSupabaseConfigured(): boolean {
  const { url, publishableKey } = readSupabaseEnv();
  return Boolean(url && publishableKey);
}

export function checkSupabaseAdminConfigured(): boolean {
  if (typeof window !== 'undefined') return false;
  const { url, secretKey } = readSupabaseEnv();
  return Boolean(url && secretKey);
}

export function getSupabaseClient(): SupabaseClient | null {
  const { url, publishableKey } = readSupabaseEnv();
  if (!url || !publishableKey) return null;
  const key = `${url}|${publishableKey}`;
  if (cachedClient && cachedClientKey === key) return cachedClient;
  cachedClient = createClient(url, publishableKey, {
    db: { schema: 'public' },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedClientKey = key;
  return cachedClient;
}

export function getSupabaseAdmin(): SupabaseClient | null {
  if (typeof window !== 'undefined') return null;
  const { url, secretKey } = readSupabaseEnv();
  if (!url || !secretKey) return null;
  const key = `${url}|${secretKey}`;
  if (cachedAdmin && cachedAdminKey === key) return cachedAdmin;
  cachedAdmin = createClient(url, secretKey, {
    db: { schema: 'public' },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
  cachedAdminKey = key;
  return cachedAdmin;
}

export const isSupabaseConfigured = checkSupabaseConfigured();
export const isSupabaseAdminConfigured = checkSupabaseAdminConfigured();

/**
 * Browser / publishable Supabase client.
 * Uses NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.
 */
export const supabase: SupabaseClient | null = getSupabaseClient();

/**
 * Server-only privileged Supabase client (service / secret role).
 * NEVER imported or initialized in browser bundles; reads SUPABASE_SECRET_KEY strictly on the server.
 */
export const supabaseAdmin: SupabaseClient | null = getSupabaseAdmin();

export function requireSupabaseAdmin(): SupabaseClient {
  const admin = getSupabaseAdmin();
  if (!admin) {
    throw new Error(
      'Supabase server credentials are not configured. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY.'
    );
  }
  return admin;
}

export function requireSupabaseClient(): SupabaseClient {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      'Supabase publishable credentials are not configured. Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY.'
    );
  }
  return client;
}
