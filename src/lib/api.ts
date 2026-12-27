// In-memory auth token pair (never written to localStorage/sessionStorage)
// Supplements HttpOnly cookies inside sandboxed third-party iframes.
let memoryAccessToken: string | null = null;
let memorySessionToken: string | null = null;

type SessionConflictListener = () => void;
const sessionConflictListeners = new Set<SessionConflictListener>();

export function setMemoryTokens(accessToken: string | null, sessionToken: string | null) {
  memoryAccessToken = accessToken;
  memorySessionToken = sessionToken;
}

export function clearMemoryTokens() {
  memoryAccessToken = null;
  memorySessionToken = null;
}

export function onSessionConflict(listener: SessionConflictListener): () => void {
  sessionConflictListeners.add(listener);
  return () => {
    sessionConflictListeners.delete(listener);
  };
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  headers.set('X-Requested-With', 'XMLHttpRequest');

  if (memoryAccessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${memoryAccessToken}`);
  }
  if (memorySessionToken && !headers.has('X-Session-Token')) {
    headers.set('X-Session-Token', memorySessionToken);
  }

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  if (!isFormData && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, {
    cache: 'no-store',
    ...options,
    headers,
    credentials: 'include',
  });

  const text = await res.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text || 'Unexpected server response' };
  }

  if (!res.ok) {
    const errObj = (data && typeof data === 'object' ? data : {}) as {
      error?: string;
      code?: string;
    };

    if (res.status === 401 && errObj.code === 'LOGGED_IN_ELSEWHERE') {
      clearMemoryTokens();
      sessionConflictListeners.forEach((fn) => fn());
    }

    throw new ApiError(
      errObj.error || `Request failed (${res.status})`,
      res.status,
      errObj.code
    );
  }

  return data as T;
}
