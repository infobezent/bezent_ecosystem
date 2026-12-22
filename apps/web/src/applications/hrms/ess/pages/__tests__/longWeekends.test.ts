import { describe, it, expect } from 'vitest';
import { findLongWeekends } from '../../components/leave/longWeekends';

const WEEK = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday'];
const holiday = (date: string, type = 'mandatory') => ({ name: 'Holiday', date, type });
const find = (date: string, type?: string) =>
  findLongWeekends([holiday(date, type)], WEEK, '2026-03-01', '2026-03-31');

describe('long weekends', () => {
  it('finds a free three-day break next to a weekend', () => {
    // 2026-03-06 is a Friday.
    expect(find('2026-03-06')).toEqual([
      {
        start: '2026-03-06',
        end: '2026-03-08',
        totalDays: 3,
        leaveDate: null,
        holidayNames: ['Holiday'],
      },
    ]);
  });

  it('suggests the bridge day for a Thursday holiday', () => {
    expect(find('2026-03-05')).toMatchObject([
      { start: '2026-03-05', end: '2026-03-08', totalDays: 4, leaveDate: '2026-03-06' },
    ]);
  });

  it('ignores optional holidays, mid-week holidays and missing work patterns', () => {
    expect(find('2026-03-06', 'optional')).toEqual([]);
    expect(find('2026-03-11')).toEqual([]);
    expect(findLongWeekends([holiday('2026-03-06')], [], '2026-03-01', '2026-03-31')).toEqual([]);
  });
});
