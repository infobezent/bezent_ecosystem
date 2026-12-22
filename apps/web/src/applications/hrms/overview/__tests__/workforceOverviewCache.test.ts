import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearWorkforceOverviewCache,
  fetchWorkforceOverviewBundle,
  getCachedWorkforceOverviewBundle,
  getWorkforceOverviewCacheKey,
} from '../api/workforceOverviewCache';
import * as overviewApi from '../api/workforceOverviewApi';
import * as attendanceApi from '../../attendance/api/attendanceApi';
import { leaveOperationsApi } from '../../leave/api/leaveOperationsApi';

describe('workforceOverviewCache', () => {
  afterEach(() => {
    clearWorkforceOverviewCache();
    vi.restoreAllMocks();
  });

  it('deduplicates concurrent requests, caches fulfilled bundles, and isolates by companyId', async () => {
    const overviewSpy = vi
      .spyOn(overviewApi, 'fetchWorkforceOverview')
      .mockResolvedValue({} as never);
    vi.spyOn(leaveOperationsApi, 'requests').mockResolvedValue({ items: [] } as never);
    vi.spyOn(attendanceApi, 'fetchRegularizationRequests').mockResolvedValue([]);

    const [a, b] = await Promise.all([
      fetchWorkforceOverviewBundle({
        companyId: 'comp-1',
        timePeriod: 'last_6_months',
        locationId: '',
        departmentId: '',
      }),
      fetchWorkforceOverviewBundle({
        companyId: 'comp-1',
        timePeriod: 'last_6_months',
        locationId: '',
        departmentId: '',
      }),
    ]);

    expect(a).toBe(b);
    expect(overviewSpy).toHaveBeenCalledTimes(1);

    const key1 = getWorkforceOverviewCacheKey('comp-1', 'last_6_months', '', '');
    const key2 = getWorkforceOverviewCacheKey('comp-2', 'last_6_months', '', '');
    expect(getCachedWorkforceOverviewBundle(key1)).not.toBeNull();
    expect(getCachedWorkforceOverviewBundle(key2)).toBeNull();

    // Second read within stale window reuses cache without hitting network
    await fetchWorkforceOverviewBundle({
      companyId: 'comp-1',
      timePeriod: 'last_6_months',
      locationId: '',
      departmentId: '',
    });
    expect(overviewSpy).toHaveBeenCalledTimes(1);

    // Different company triggers its own fetch
    await fetchWorkforceOverviewBundle({
      companyId: 'comp-2',
      timePeriod: 'last_6_months',
      locationId: '',
      departmentId: '',
    });
    expect(overviewSpy).toHaveBeenCalledTimes(2);
  });

  it('does not cache failed overview responses', async () => {
    vi.spyOn(overviewApi, 'fetchWorkforceOverview').mockRejectedValue(new Error('Network down'));
    vi.spyOn(leaveOperationsApi, 'requests').mockResolvedValue({ items: [] } as never);
    vi.spyOn(attendanceApi, 'fetchRegularizationRequests').mockResolvedValue([]);

    const bundle = await fetchWorkforceOverviewBundle({
      companyId: 'comp-err',
      timePeriod: 'last_6_months',
      locationId: '',
      departmentId: '',
    });

    expect(bundle.overviewRes.status).toBe('rejected');
    const key = getWorkforceOverviewCacheKey('comp-err', 'last_6_months', '', '');
    expect(getCachedWorkforceOverviewBundle(key)).toBeNull();
  });
});
