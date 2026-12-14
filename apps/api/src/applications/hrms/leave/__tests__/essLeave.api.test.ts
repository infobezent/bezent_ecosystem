import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured } from '../../../../db/connection.js';
import { addDays, leaveCycleFor } from '../rules/leaveCalendar.js';
import { signInForTest } from '../../../../platform/__tests__/support/testSession.js';
import { essFixture, seedEssApiFixture } from '../../ess/__tests__/support/essApiFixture.js';

const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/**
 * A start/end pair at least 11 calendar days apart, anchored 4 days after
 * `anchor`, that stays inside a single calendar-year leave cycle no matter
 * where in the year `anchor` falls. A naive `anchor + N days` offset can
 * silently cross a calendar-year boundary once a year, flipping a request
 * meant to test an over-the-yearly-ceiling rejection into one that instead
 * (correctly, but unintentionally) trips the separate "crosses leave year"
 * check first. Pure and DB-free so the boundary case itself can be
 * regression-tested in isolation, without needing the suite to actually run
 * near 31 December.
 */
function ceilingWindowFrom(anchor: Date): { start: string; end: string } {
  let start = isoDay(new Date(anchor.getTime() + 4 * 86_400_000));
  let end = isoDay(new Date(anchor.getTime() + 15 * 86_400_000));
  const cycle = leaveCycleFor(start, 'calendar_year', null);
  if (end > cycle.end) {
    // Would spill into the next leave-year cycle: anchor the same span to
    // the start of that next cycle instead, which always has a full year of
    // runway and is still unambiguously in the future relative to `anchor`.
    start = addDays(cycle.end, 1);
    end = addDays(start, 11);
  }
  return { start, end };
}

/**
 * The clock the Leave Management block runs on and the Thursday whose Thu..Sat window
 * (exactly two working days) it books.
 *
 * The window must lie inside the leave year (calendar year) that contains the clock's
 * "today": a request crossing years is rejected with LEAVE_CROSSES_YEAR, and the ESS
 * workspace only shows balances for today's cycle. It must also lie in the future:
 * the default leave go-live date is the company's creation date (the CI seed date)
 * and backdating is limited. So: prefer a Thursday at least two weeks out; late in the
 * year fall back to the nearest upcoming Thursday; and in the last days of December,
 * when no upcoming Thu..Sat is left in the year, move the clock forward to 1 January
 * of the next year. Pure and DB-free so the year-end case can be regression-tested
 * without running the suite in late December.
 */
function leaveScenarioFrom(realNow: Date): { now: Date; shifted: boolean; thursday: Date } {
  const thursdayInYearOf = (now: Date): Date | null => {
    const year = now.getUTCFullYear();
    const firstThursdayFrom = (offsetDays: number) => {
      const d = new Date(now.getTime() + offsetDays * 86_400_000);
      while (d.getUTCDay() !== 4) d.setUTCDate(d.getUTCDate() + 1);
      return d;
    };
    const fitsYear = (thu: Date) =>
      new Date(thu.getTime() + 2 * 86_400_000).getUTCFullYear() === year;
    const preferred = firstThursdayFrom(14);
    if (fitsYear(preferred)) return preferred;
    const nearest = firstThursdayFrom(1);
    return fitsYear(nearest) ? nearest : null;
  };

  const thursday = thursdayInYearOf(realNow);
  if (thursday) return { now: realNow, shifted: false, thursday };

  // 06:00 UTC: the same calendar date in UTC and in the company's local time zone.
  const now = new Date(Date.UTC(realNow.getUTCFullYear() + 1, 0, 1, 6));
  const nextYearThursday = thursdayInYearOf(now);
  if (!nextYearThursday) throw new Error('No Thu..Sat leave window from 1 January');
  return { now, shifted: true, thursday: nextYearThursday };
}

describe('ceilingWindowFrom (leave-year boundary safety)', () => {
  it('leaves a mid-year window unchanged', () => {
    const { start, end } = ceilingWindowFrom(new Date('2026-06-04T00:00:00.000Z'));
    expect(start).toBe('2026-06-08');
    expect(end).toBe('2026-06-19');
    expect(leaveCycleFor(start, 'calendar_year', null).start).toBe(
      leaveCycleFor(end, 'calendar_year', null).start,
    );
  });

  it('keeps the window in one cycle when the naive offset would cross into next year', () => {
    // anchor + 4 = 2026-12-24, anchor + 15 = 2027-01-04 -- crosses the
    // boundary under the old, unfixed computation.
    const { start, end } = ceilingWindowFrom(new Date('2026-12-20T00:00:00.000Z'));
    expect(leaveCycleFor(start, 'calendar_year', null).start).toBe(
      leaveCycleFor(end, 'calendar_year', null).start,
    );
    expect(start).toBe('2027-01-01');
    expect(end).toBe('2027-01-12');
  });

  it('keeps the window in one cycle for an anchor on the last day of the year', () => {
    // anchor + 4 and anchor + 15 both already land in the next calendar
    // year here, so no adjustment is even needed -- the invariant (same
    // cycle) still holds, which is the property under test.
    const { start, end } = ceilingWindowFrom(new Date('2026-12-31T00:00:00.000Z'));
    expect(leaveCycleFor(start, 'calendar_year', null).start).toBe(
      leaveCycleFor(end, 'calendar_year', null).start,
    );
    expect(start).toBe('2027-01-04');
    expect(end).toBe('2027-01-15');
  });
});

describe('leaveScenarioFrom (leave-year boundary safety)', () => {
  const at = (day: string) => leaveScenarioFrom(new Date(`${day}T09:00:00.000Z`));

  it('keeps the real clock and books two weeks out mid-year', () => {
    const { now, shifted, thursday } = at('2026-06-04');
    expect(shifted).toBe(false);
    expect(isoDay(now)).toBe('2026-06-04');
    expect(isoDay(thursday)).toBe('2026-06-18');
  });

  it('falls back to the nearest Thursday when two weeks out would cross the year', () => {
    const { shifted, thursday } = at('2026-12-11');
    expect(shifted).toBe(false);
    expect(isoDay(thursday)).toBe('2026-12-17');
  });

  it('moves the clock to 1 January when no Thu..Sat is left in the year', () => {
    const { now, shifted, thursday } = at('2026-12-28');
    expect(shifted).toBe(true);
    expect(isoDay(now)).toBe('2027-01-01');
    expect(isoDay(thursday)).toBe('2027-01-21');
  });

  it('books a future Thu..Sat inside the clock year on every day of 2026-2028', () => {
    for (let t = Date.UTC(2026, 0, 1, 9); t < Date.UTC(2029, 0, 1); t += 86_400_000) {
      const realNow = new Date(t);
      const { now, shifted, thursday } = leaveScenarioFrom(realNow);
      const saturday = new Date(thursday.getTime() + 2 * 86_400_000);
      expect(thursday.getUTCDay()).toBe(4);
      expect(isoDay(thursday) > isoDay(now)).toBe(true);
      expect(saturday.getUTCFullYear()).toBe(now.getUTCFullYear());
      if (shifted) {
        // Only ever forward (never before the go-live / seed date), by at most 9 days.
        expect(now.getTime()).toBeGreaterThan(realNow.getTime());
        expect(now.getTime() - realNow.getTime()).toBeLessThanOrEqual(9 * 86_400_000);
      } else {
        expect(now).toBe(realNow);
      }
    }
  });
});

describe('ESS Leave API (Phase 3)', () => {
  const app = createApp();

  const { companyId } = essFixture;

  let employeeToken: string;

  beforeAll(async () => {
    if (!isDatabaseConfigured) return;
    ({ employeeToken } = await seedEssApiFixture());
  });

  describe('Leave Management', () => {
    let createdLeaveId: string;
    let casualLeaveTypeId: string;

    // A future Thu..Sat window (exactly two working days) inside the current leave year;
    // in the last days of December the block runs on a clock moved to 1 January (see
    // leaveScenarioFrom).
    const scenario = leaveScenarioFrom(new Date());
    const thursday = scenario.thursday;

    beforeAll(async () => {
      if (!scenario.shifted) return;
      vi.useFakeTimers({ toFake: ['Date'], shouldAdvanceTime: true });
      vi.setSystemTime(scenario.now);
      // Sessions last 24 hours, so sign in again on the moved clock.
      employeeToken = (await signInForTest('ess_emp@test.example')).token;
    });

    afterAll(() => {
      if (scenario.shifted) vi.useRealTimers();
    });
    const thu = isoDay(thursday);
    const fri = isoDay(new Date(thursday.getTime() + 86_400_000));
    const sat = isoDay(new Date(thursday.getTime() + 2 * 86_400_000));

    const getWorkspace = () =>
      request(app)
        .get('/api/v1/ess/leave')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);
    const apply = (body: Record<string, unknown>) =>
      request(app)
        .post('/api/v1/ess/leave/apply')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send(body);

    it('fetches policy balances (default leave setup is provisioned on first access)', async () => {
      const res = await getWorkspace();

      expect(res.status).toBe(200);
      expect(res.body.data.policy?.name).toBe('Standard Leave Policy');
      const codes = res.body.data.balances.map((b: { leaveTypeCode: string }) => b.leaveTypeCode);
      expect(codes).toEqual(expect.arrayContaining(['AL', 'CL', 'SL', 'LOP']));
      expect(Array.isArray(res.body.data.holidays)).toBe(true);

      const casual = res.body.data.balances.find(
        (b: { leaveTypeCode: string }) => b.leaveTypeCode === 'CL',
      );
      expect(casual.totalDays).toBe(6);
      casualLeaveTypeId = casual.leaveTypeId;
    });

    it('rejects leave when end date precedes start date', async () => {
      const res = await apply({
        leaveTypeId: casualLeaveTypeId,
        startDate: fri,
        endDate: thu,
        reason: 'Vacation',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('precede');
    });

    it('rejects an unknown leave type', async () => {
      const res = await apply({
        leaveTypeId: 'lvt_does_not_exist',
        startDate: thu,
        endDate: thu,
        reason: 'Vacation',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('LEAVE_TYPE_INACTIVE');
    });

    it('submits a valid leave application and reserves the working days', async () => {
      // Thu..Sat: Saturday is a weekly off under the default Mon–Fri schedule.
      const res = await apply({
        leaveTypeId: casualLeaveTypeId,
        startDate: thu,
        endDate: sat,
        reason: 'Personal family occasion',
      });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBeDefined();
      expect(Number(res.body.data.totalDays)).toBe(2);
      expect(res.body.data.status).toBe('pending');
      expect(res.body.data.calculationSnapshot.scheduleSource).toBe('company_default');
      createdLeaveId = res.body.data.id;

      const ws = await getWorkspace();
      const casual = ws.body.data.balances.find(
        (b: { leaveTypeId: string }) => b.leaveTypeId === casualLeaveTypeId,
      );
      expect(casual.pendingDays).toBe(2);
      expect(casual.availableDays).toBe(4);
    });

    it('rejects overlapping leave requests with 409', async () => {
      const res = await apply({
        leaveTypeId: casualLeaveTypeId,
        startDate: fri,
        endDate: fri,
        reason: 'Conflict test',
      });

      expect(res.status).toBe(409);
      expect(res.body.error.message).toContain('overlaps');
    });

    it('enforces the yearly ceiling of the leave type', async () => {
      // A naive thursday+15-day offset can silently cross a calendar-year
      // boundary when the suite runs in December, flipping the expected
      // error from LEAVE_MAX_PER_YEAR to LEAVE_CROSSES_YEAR (a real,
      // separate check that correctly fires first for a genuinely
      // year-crossing request -- see leave.service.ts). ceilingWindowFrom
      // keeps this request inside a single leave-year cycle regardless of
      // what day the suite runs on.
      const { start: ceilingStart, end: ceilingEnd } = ceilingWindowFrom(thursday);
      const res = await apply({
        leaveTypeId: casualLeaveTypeId,
        startDate: ceilingStart,
        endDate: ceilingEnd,
        reason: 'Exceeds casual leave ceiling',
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('LEAVE_MAX_PER_YEAR');
    });

    it('cancels a pending leave request and releases its days', async () => {
      const res = await request(app)
        .post(`/api/v1/ess/leave/${createdLeaveId}/cancel`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe('cancelled');

      const ws = await getWorkspace();
      const casual = ws.body.data.balances.find(
        (b: { leaveTypeId: string }) => b.leaveTypeId === casualLeaveTypeId,
      );
      expect(casual.pendingDays).toBe(0);
      expect(casual.availableDays).toBe(6);
    });

    it('accepts a single-date half day', async () => {
      const res = await apply({
        leaveTypeId: casualLeaveTypeId,
        startDate: thu,
        endDate: thu,
        session: 'second_half',
        reason: 'Afternoon appointment',
      });

      expect(res.status).toBe(201);
      expect(Number(res.body.data.totalDays)).toBe(0.5);
      expect(res.body.data.session).toBe('second_half');
    });
  });

  describe('Unknown record ids', () => {
    it.each([['post', '/api/v1/ess/leave/missing-id/cancel']] as const)(
      '%s %s answers 404 instead of 500',
      async (method, url) => {
        const res = await request(app)
          [method](url)
          .set('Authorization', `Bearer ${employeeToken}`)
          .set('X-Company-Id', companyId)
          .send({});

        expect(res.status).toBe(404);
      },
    );
  });
});
