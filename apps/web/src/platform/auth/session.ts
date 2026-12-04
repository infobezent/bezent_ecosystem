/**
 * BEZENT platform session (ADR-018).
 *
 * The session itself lives in an HttpOnly cookie set by the API (ADR-018 /
 * security hardening) — never readable by JavaScript and never stored here.
 * The only thing this module keeps client-side is the user's currently
 * selected company, which is non-sensitive UI state, not a credential.
 *
 * Storage keys are shared with the Super Admin, Company Admin and ESS API
 * clients so every workspace uses the same session without signing in again.
 */

export const ACTIVE_COMPANY_KEY = 'bezent_active_company_id';

/** Fired when the API rejects the session (expired, revoked, account suspended). */
export const SESSION_ENDED_EVENT = 'bezent:session-ended';

let inMemoryCompanyId: string | null = null;

function read(key: string): string | null {
  try {
    const val = typeof localStorage === 'undefined' ? null : localStorage.getItem(key);
    if (val !== null) return val;
    return inMemoryCompanyId;
  } catch {
    return inMemoryCompanyId;
  }
}

function write(key: string, value: string | null): void {
  inMemoryCompanyId = value;
  try {
    if (typeof localStorage === 'undefined') return;
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage unavailable (private mode, blocked): the selection lives in memory only.
  }
}

export function getActiveCompanyId(): string | null {
  return read(ACTIVE_COMPANY_KEY);
}

export function setActiveCompanyId(companyId: string | null): void {
  write(ACTIVE_COMPANY_KEY, companyId);
}

function toRecord(headers: HeadersInit | undefined): Record<string, string> {
  if (!headers) return {};
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  if (Array.isArray(headers)) return Object.fromEntries(headers);
  return { ...headers };
}

function hasHeader(headers: Record<string, string>, name: string): boolean {
  const lower = name.toLowerCase();
  return Object.keys(headers).some((key) => key.toLowerCase() === lower);
}

/**
 * `fetch` for BEZENT APIs: sends the HttpOnly session cookie, adds the
 * selected company (unless the caller supplies it), and reports a rejected
 * session so the app can return to sign-in. Never swallows errors and never
 * fabricates responses.
 */
export async function authorizedFetch(
  input: RequestInfo | URL,
  init: RequestInit = {},
): Promise<Response> {
  const headers = toRecord(init.headers);
  const companyId = getActiveCompanyId();
  if (companyId && !hasHeader(headers, 'X-Company-Id')) {
    headers['X-Company-Id'] = companyId;
  }

  const response = await fetch(input, {
    ...init,
    headers,
    credentials: init.credentials ?? 'include',
  });
  if (response.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT));
  }
  return response;
}
