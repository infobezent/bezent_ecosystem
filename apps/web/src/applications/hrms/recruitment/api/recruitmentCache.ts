import { getActiveCompanyId } from '../../../../platform/auth/session';

export const RECRUITMENT_CACHE_TTL_MS = 30_000;
const MAX_CACHE_ENTRIES = 120;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const responseCache = new Map<string, CacheEntry<unknown>>();
const inFlightRequests = new Map<string, Promise<unknown>>();

function isCacheBypassed(): boolean {
  if (typeof window === 'undefined') {
    return true;
  }
  const mode = (import.meta as { env?: { MODE?: string } }).env?.MODE;
  return mode === 'test';
}

function getScopedPrefix(companyId?: string | null): string {
  const active = companyId ?? getActiveCompanyId() ?? 'default';
  return `${active}::`;
}

export function getRecruitmentCacheKey(resource: string, queryString = ''): string {
  return queryString ? `${resource}?${queryString}` : resource;
}

export function peekRecruitmentCache<T>(key: string): T | null {
  if (isCacheBypassed()) {
    return null;
  }
  const scopedKey = `${getScopedPrefix()}${key}`;
  const entry = responseCache.get(scopedKey);
  if (!entry) {
    return null;
  }
  if (entry.expiresAt <= Date.now()) {
    responseCache.delete(scopedKey);
    return null;
  }
  return entry.value as T;
}

export async function cachedRecruitmentFetch<T>(
  key: string,
  fetcher: () => Promise<T>,
  options: number | { ttlMs?: number; force?: boolean } = RECRUITMENT_CACHE_TTL_MS,
): Promise<T> {
  if (isCacheBypassed()) {
    return fetcher();
  }

  const ttlMs = typeof options === 'number' ? options : (options.ttlMs ?? RECRUITMENT_CACHE_TTL_MS);
  const force = typeof options === 'object' && Boolean(options.force);
  const scopedKey = `${getScopedPrefix()}${key}`;
  const now = Date.now();

  if (!force) {
    const cached = responseCache.get(scopedKey);
    if (cached && cached.expiresAt > now) {
      return cached.value as T;
    }
    if (cached) {
      responseCache.delete(scopedKey);
    }

    const existingInFlight = inFlightRequests.get(scopedKey);
    if (existingInFlight) {
      return existingInFlight as Promise<T>;
    }
  } else {
    responseCache.delete(scopedKey);
  }

  const requestPromise = fetcher()
    .then((result) => {
      if (responseCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = responseCache.keys().next().value;
        if (oldestKey !== undefined) {
          responseCache.delete(oldestKey);
        }
      }
      responseCache.set(scopedKey, {
        value: result,
        expiresAt: Date.now() + ttlMs,
      });
      return result;
    })
    .finally(() => {
      inFlightRequests.delete(scopedKey);
    });

  inFlightRequests.set(scopedKey, requestPromise);
  return requestPromise;
}

export function invalidateRecruitmentCache(prefix?: string): void {
  const companyPrefix = getScopedPrefix();
  const targetPrefix = prefix ? `${companyPrefix}${prefix}` : companyPrefix;

  for (const key of responseCache.keys()) {
    if (key.startsWith(targetPrefix)) {
      responseCache.delete(key);
    }
  }
  for (const key of inFlightRequests.keys()) {
    if (key.startsWith(targetPrefix)) {
      inFlightRequests.delete(key);
    }
  }
}
