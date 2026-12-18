import { describe, it, expect } from 'vitest';
import { departmentTrend } from '../rules/leaveDepartmentTrend.js';

const dept = (id: string) => (id.startsWith('e') ? 'Engineering' : 'Sales');

describe('department leave trend', () => {
  const rows = departmentTrend(
    [
      { employeeId: 'e1', date: '2026-11-03', days: 1 },
      { employeeId: 'e1', date: '2026-11-04', days: 1 },
      { employeeId: 'e2', date: '2026-11-04', days: 0.5 },
      { employeeId: 'e1', date: '2026-12-01', days: 1 },
      { employeeId: 's1', date: '2026-12-02', days: 1 },
    ],
    dept,
  );

  it('totals days and distinct people per department and month', () => {
    expect(rows[0]).toEqual({
      department: 'Engineering',
      month: '2026-11',
      leaveDays: 2.5,
      employees: 2,
      daysPerEmployee: 1.3,
    });
  });

  it('lists the busiest department first, months in order', () => {
    expect(rows.map((r) => `${r.department} ${r.month}`)).toEqual([
      'Engineering 2026-11',
      'Engineering 2026-12',
      'Sales 2026-12',
    ]);
  });
});
