import { fetchRegularizationRequests } from '../../attendance/api/attendanceApi';
import type { RegularizationItem } from '../../attendance/types/attendance.types';
import {
  fetchOrganizationMasters,
  type OrganizationMasters,
} from '../../api/organizationMastersApi';
import { leaveOperationsApi } from '../../leave/api/leaveOperationsApi';
import { fetchWorkforceOverview, type SettledSections } from './workforceOverviewApi';

export type TimePeriodKey =
  | 'last_30_days'
  | 'last_1_month'
  | 'last_3_months'
  | 'last_6_months'
  | 'last_12_months'
  | 'this_year'
  | 'all_time';

export interface WorkforceOverviewBundle {
  overviewRes: PromiseSettledResult<SettledSections>;
  leaveRes: PromiseSettledResult<Awaited<ReturnType<typeof leaveOperationsApi.requests>>>;
  attendanceRes: PromiseSettledResult<RegularizationItem[]>;
}

interface CachedBundleEntry {
  bundle: WorkforceOverviewBundle;
  fetchedAt: number;
}

interface CachedMastersEntry {
  data: OrganizationMasters;
  fetchedAt: number;
}

export const WORKFORCE_OVERVIEW_STALE_MS = 30_000;
export const ORG_MASTERS_STALE_MS = 5 * 60_000;

const bundleCache = new Map<string, CachedBundleEntry>();
const bundleInflight = new Map<string, Promise<WorkforceOverviewBundle>>();
const mastersCache = new Map<string, CachedMastersEntry>();
const mastersInflight = new Map<string, Promise<OrganizationMasters>>();
let chunkPreloaded = false;

export function toIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/**
 * Converts a time-period selection into an inclusive ISO date range for
 * event-dated ("flow") queries — e.g. action effectiveDate or onboarding
 * joiningDate. Returns null for 'all_time' (no range filter).
 */
export function getDateRangeForPeriod(period: TimePeriodKey): { from: string; to: string } | null {
  if (period === 'all_time') return null;
  const to = new Date();
  const from = new Date(to);
  switch (period) {
    case 'last_30_days':
      from.setDate(from.getDate() - 30);
      break;
    case 'last_1_month':
      from.setMonth(from.getMonth() - 1);
      break;
    case 'last_3_months':
      from.setMonth(from.getMonth() - 3);
      break;
    case 'last_6_months':
      from.setMonth(from.getMonth() - 6);
      break;
    case 'last_12_months':
      from.setFullYear(from.getFullYear() - 1);
      break;
    case 'this_year':
      from.setMonth(0, 1);
      break;
  }
  return { from: toIsoDate(from), to: toIsoDate(to) };
}

export function getWorkforceOverviewCacheKey(
  companyId: string,
  timePeriod: TimePeriodKey,
  locationId: string,
  departmentId: string,
): string {
  return `${companyId}::${timePeriod}::${locationId}::${departmentId}`;
}

export function getCachedWorkforceOverviewBundle(key: string): CachedBundleEntry | null {
  return bundleCache.get(key) ?? null;
}

export function isWorkforceBundleFresh(entry: CachedBundleEntry): boolean {
  return Date.now() - entry.fetchedAt < WORKFORCE_OVERVIEW_STALE_MS;
}

export function getCachedOrganizationMasters(companyId: string): OrganizationMasters | null {
  const entry = mastersCache.get(companyId);
  return entry ? entry.data : null;
}

export async function fetchCachedOrganizationMasters(
  companyId: string,
): Promise<OrganizationMasters> {
  const cached = mastersCache.get(companyId);
  if (cached && Date.now() - cached.fetchedAt < ORG_MASTERS_STALE_MS) {
    return cached.data;
  }
  const existing = mastersInflight.get(companyId);
  if (existing) return existing;

  const promise = fetchOrganizationMasters()
    .then((data) => {
      mastersCache.set(companyId, { data, fetchedAt: Date.now() });
      return data;
    })
    .finally(() => {
      mastersInflight.delete(companyId);
    });

  mastersInflight.set(companyId, promise);
  return promise;
}

export async function fetchWorkforceOverviewBundle(
  params: {
    companyId: string;
    timePeriod: TimePeriodKey;
    locationId: string;
    departmentId: string;
  },
  options?: { forceRefresh?: boolean },
): Promise<WorkforceOverviewBundle> {
  const key = getWorkforceOverviewCacheKey(
    params.companyId,
    params.timePeriod,
    params.locationId,
    params.departmentId,
  );

  if (!options?.forceRefresh) {
    const cached = bundleCache.get(key);
    if (cached && isWorkforceBundleFresh(cached)) {
      return cached.bundle;
    }
  }

  const existing = bundleInflight.get(key);
  if (existing) return existing;

  const scope = {
    departmentId: params.departmentId || undefined,
    locationId: params.locationId || undefined,
  };
  const dateRange = getDateRangeForPeriod(params.timePeriod);
  const eventScope = {
    ...scope,
    effectiveDateFrom: dateRange?.from,
    effectiveDateTo: dateRange?.to,
  };

  const promise = Promise.allSettled([
    fetchWorkforceOverview({
      departmentId: scope.departmentId,
      locationId: scope.locationId,
      effectiveDateFrom: eventScope.effectiveDateFrom,
      effectiveDateTo: eventScope.effectiveDateTo,
    }),
    leaveOperationsApi.requests({ status: 'pending', pageSize: 10, ...scope }),
    fetchRegularizationRequests({ status: 'pending' }),
  ])
    .then(([overviewRes, leaveRes, attendanceRes]): WorkforceOverviewBundle => {
      const bundle: WorkforceOverviewBundle = { overviewRes, leaveRes, attendanceRes };
      if (overviewRes.status === 'fulfilled') {
        bundleCache.set(key, { bundle, fetchedAt: Date.now() });
      }
      return bundle;
    })
    .finally(() => {
      bundleInflight.delete(key);
    });

  bundleInflight.set(key, promise);
  return promise;
}

/**
 * Prefetches the Workforce Overview JS chunk and default overview data so
 * navigating to Workforce renders immediately without a skeleton screen.
 */
export function prefetchWorkforceOverview(companyId: string): void {
  if (!companyId) return;
  if (!chunkPreloaded) {
    chunkPreloaded = true;
    void import('../index').catch(() => {
      chunkPreloaded = false;
    });
  }
  void fetchCachedOrganizationMasters(companyId).catch(() => undefined);
  void fetchWorkforceOverviewBundle({
    companyId,
    timePeriod: 'last_6_months',
    locationId: '',
    departmentId: '',
  }).catch(() => undefined);
}

export function clearWorkforceOverviewCache(companyId?: string): void {
  if (!companyId) {
    bundleCache.clear();
    mastersCache.clear();
    return;
  }
  const prefix = `${companyId}::`;
  for (const key of bundleCache.keys()) {
    if (key.startsWith(prefix)) bundleCache.delete(key);
  }
  mastersCache.delete(companyId);
}
