import { describe, expect, it } from 'vitest';
import { findLeaveSplit, type CountLeaveDays } from '../splitLeave';

/** Monday to Friday, as the server would count it; a range with none is refused. */
const weekdays: CountLeaveDays = async (_type, from, to) => {
  let days = 0;
  for (
    const d = new Date(`${from}T00:00:00Z`);
    d.toISOString().slice(0, 10) <= to;
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) days += 1;
  }
  if (days === 0) throw new Error('no working days');
  return days;
};

const base = { leaveTypeId: 'cl', unpaidTypeId: 'lop', countDays: weekdays };

describe('findLeaveSplit', () => {
  const week = { ...base, startDate: '2027-01-04', endDate: '2027-01-08' };
  const summary = (parts: Awaited<ReturnType<typeof findLeaveSplit>>) =>
    parts?.map((p) => [p.leaveTypeId, p.startDate, p.endDate, p.session, p.days]) ?? null;

  it('keeps the leading days that fit and puts the rest on Loss of Pay', async () => {
    // Mon 4 Jan to Fri 8 Jan 2027 with two days left.
    expect(summary(await findLeaveSplit({ ...week, usableDays: 2 }))).toEqual([
      ['cl', '2027-01-04', '2027-01-05', null, 2],
      ['lop', '2027-01-06', '2027-01-08', null, 3],
    ]);
  });

  it('counts only chargeable days across a weekend', async () => {
    const parts = await findLeaveSplit({
      ...base,
      startDate: '2027-01-08',
      endDate: '2027-01-12',
      usableDays: 1,
    });
    expect(parts?.[0]?.days).toBe(1);
    expect(parts?.[1]).toMatchObject({ startDate: '2027-01-11', days: 2 });
  });

  it('uses a spare half day when the type allows it', async () => {
    const halves: CountLeaveDays = (type, from, to, session) =>
      session ? Promise.resolve(0.5) : weekdays(type, from, to);
    expect(
      summary(
        await findLeaveSplit({ ...week, countDays: halves, usableDays: 1.5, allowHalfDay: true }),
      ),
    ).toEqual([
      ['cl', '2027-01-04', '2027-01-04', null, 1],
      ['cl', '2027-01-05', '2027-01-05', 'first_half', 0.5],
      ['lop', '2027-01-05', '2027-01-05', 'second_half', 0.5],
      ['lop', '2027-01-06', '2027-01-08', null, 3],
    ]);
  });

  it('splits when the server refuses long ranges for going over a yearly limit', async () => {
    const capped: CountLeaveDays = async (type, from, to) => {
      const days = await weekdays(type, from, to);
      if (type === 'cl' && days > 2) throw new Error('yearly limit exceeded');
      return days;
    };
    // Five days are within a six day balance, so there is no shortfall to split.
    await expect(findLeaveSplit({ ...week, countDays: capped, usableDays: 6 })).resolves.toBeNull();
    expect(
      summary(await findLeaveSplit({ ...week, countDays: capped, usableDays: 2 })),
    ).toHaveLength(2);
  });

  it('offers nothing when nothing fits the chosen type', async () => {
    await expect(findLeaveSplit({ ...week, usableDays: 0.5 })).resolves.toBeNull();
    await expect(
      findLeaveSplit({ ...week, endDate: '2027-01-04', usableDays: 3 }),
    ).resolves.toBeNull();
  });
});
