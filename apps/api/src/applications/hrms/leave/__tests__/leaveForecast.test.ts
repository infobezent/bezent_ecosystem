import { describe, it, expect, vi } from 'vitest';
import { buildForecast } from '../rules/leaveForecast.js';
import { LeaveForecastService } from '../service/leaveForecast.service.js';

const balance = (availableDays: number | null) => ({
  leaveTypeId: 't1',
  leaveTypeName: 'Annual Leave',
  leaveTypeCode: 'AL',
  availableDays,
});

describe('leave forecast', () => {
  it('adds what accrues between today and the date', () => {
    expect(buildForecast([balance(4)], new Map([['t1', 6]]), new Map([['t1', 9]]))).toMatchObject([
      { availableToday: 4, accruing: 3, projected: 7 },
    ]);
  });

  it('skips untracked types and never subtracts', () => {
    expect(buildForecast([balance(null)], new Map(), new Map())).toEqual([]);
    expect(buildForecast([balance(4)], new Map([['t1', 6]]), new Map())[0]?.projected).toBe(4);
  });

  it('accepts only dates from today to the end of the leave year', async () => {
    const service = new LeaveForecastService(
      {
        getWorkspace: vi.fn().mockResolvedValue({
          cycle: { start: '2026-01-01', end: '2026-12-31', label: '2026' },
          balances: [],
        }),
      },
      { accruedAsOf: vi.fn().mockResolvedValue(new Map()) },
    );
    const ctx = { id: 'e', tenantId: 't', companyId: 'c' } as never;
    const today = new Date('2026-06-15T00:00:00Z');
    await expect(service.forecast(ctx, '2026-06-14', today)).rejects.toThrow('between today');
    await expect(service.forecast(ctx, '2027-01-01', today)).rejects.toThrow('between today');
    await expect(service.forecast(ctx, 'soon', today)).rejects.toThrow('valid');
    await expect(service.forecast(ctx, '2026-12-31', today)).resolves.toMatchObject({ lines: [] });
  });
});
