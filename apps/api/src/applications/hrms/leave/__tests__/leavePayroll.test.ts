import { describe, it, expect } from 'vitest';
import { payrollRows } from '../rules/leavePayroll.js';

const people = new Map([
  ['e1', { name: 'Asha Rao', employeeNumber: 'EMP-1', department: 'Sales' }],
  ['e2', { name: 'Ben Shah', employeeNumber: 'EMP-2', department: 'Ops' }],
]);

describe('payroll hand-off rows', () => {
  it('combines LOP and encashed days per employee and month', () => {
    const rows = payrollRows(
      [
        { employeeId: 'e1', date: '2026-12-03', days: 1 },
        { employeeId: 'e1', date: '2026-12-04', days: 0.5 },
        { employeeId: 'e2', date: '2026-11-10', days: 2 },
      ],
      [{ employeeId: 'e1', date: '2026-12-31', days: -3 }],
      people,
    );
    expect(rows).toEqual([
      {
        employee: 'Ben Shah',
        employeeNumber: 'EMP-2',
        department: 'Ops',
        month: '2026-11',
        lopDays: 2,
        encashedDays: 0,
      },
      {
        employee: 'Asha Rao',
        employeeNumber: 'EMP-1',
        department: 'Sales',
        month: '2026-12',
        lopDays: 1.5,
        encashedDays: 3,
      },
    ]);
  });

  it('keeps encashment-only months and unknown employees', () => {
    const rows = payrollRows([], [{ employeeId: 'gone', date: '2026-12-31', days: 1 }], people);
    expect(rows).toEqual([
      {
        employee: 'Unknown employee',
        employeeNumber: '',
        department: '',
        month: '2026-12',
        lopDays: 0,
        encashedDays: 1,
      },
    ]);
  });
});
