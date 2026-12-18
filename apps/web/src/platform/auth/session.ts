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
  const prev = read(ACTIVE_COMPANY_KEY);
  write(ACTIVE_COMPANY_KEY, companyId);
  if (prev !== companyId) {
    clearAuthorizedFetchCache();
  }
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

const MASTER_CACHE_TTL_MS = 60_000;
const SHORT_CACHE_TTL_MS = 1_500;
const MASTER_PATH_PREFIXES = [
  '/platform/access',
  '/ess/notifications',
  '/ess/dashboard',
  '/hrms/organization/',
  '/hrms/shifts',
  '/hrms/employees',
  '/hrms/settings/',
  '/hrms/attendance/settings',
  '/hrms/attendance/reports/catalog',
  '/hrms/attendance/on-duty/types',
];

const inFlightGets = new Map<string, Promise<Response>>();
const getResponseCache = new Map<string, { response: Response; expiresAt: number }>();

export function clearAuthorizedFetchCache(): void {
  inFlightGets.clear();
  getResponseCache.clear();
}

function getCacheTtlMs(url: string): number {
  for (const prefix of MASTER_PATH_PREFIXES) {
    if (url.includes(prefix)) return MASTER_CACHE_TTL_MS;
  }
  return SHORT_CACHE_TTL_MS;
}

function isTestEnvironment(): boolean {
  try {
    return (
      (typeof import.meta !== 'undefined' &&
        (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE === 'test') ||
      (typeof process !== 'undefined' && process.env?.NODE_ENV === 'test')
    );
  } catch {
    return false;
  }
}

function raceWithAbort<T>(promise: Promise<T>, signal?: AbortSignal | null): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => {
      reject(new DOMException('The operation was aborted.', 'AbortError'));
    };
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort);
        resolve(val);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      },
    );
  });
}

/**
 * `fetch` for BEZENT APIs: sends the HttpOnly session cookie, adds the
 * selected company (unless the caller supplies it), deduplicates concurrent
 * GETs, caches GET responses briefly (longer for master/shell data), and
 * reports a rejected session so the app can return to sign-in.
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

  const method = (init.method ?? 'GET').toUpperCase();
  const url =
    typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  const cacheEnabled =
    method === 'GET' &&
    !isTestEnvironment() &&
    init.cache !== 'no-store' &&
    typeof window !== 'undefined';

  if (method !== 'GET') {
    clearAuthorizedFetchCache();
  }

  if (cacheEnabled) {
    const cacheKey = `${companyId ?? ''}:${url}`;
    const cached = getResponseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return raceWithAbort(Promise.resolve(cached.response.clone()), init.signal);
    }
    if (cached) {
      getResponseCache.delete(cacheKey);
    }

    const existingInFlight = inFlightGets.get(cacheKey);
    if (existingInFlight) {
      const res = await raceWithAbort(existingInFlight, init.signal);
      return res.clone();
    }

    const fetchInit: RequestInit = {
      ...init,
      headers,
      credentials: init.credentials ?? 'include',
    };
    delete fetchInit.signal;

    const promise = fetch(input, fetchInit)
      .then((response) => {
        if (response.status === 401 && typeof window !== 'undefined') {
          clearAuthorizedFetchCache();
          window.dispatchEvent(new CustomEvent(SESSION_ENDED_EVENT));
        } else if (response.ok && typeof response.clone === 'function') {
          getResponseCache.set(cacheKey, {
            response: response.clone(),
            expiresAt: Date.now() + getCacheTtlMs(url),
          });
        }
        return response;
      })
      .finally(() => {
        inFlightGets.delete(cacheKey);
      });

    inFlightGets.set(cacheKey, promise);
    const res = await raceWithAbort(promise, init.signal);
    return res.clone();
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
