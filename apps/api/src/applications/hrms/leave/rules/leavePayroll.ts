export interface PayrollEntry {
  employeeId: string;
  /** YYYY-MM-DD */
  date: string;
  days: number;
}

export interface PayrollPerson {
  name: string;
  employeeNumber: string;
  department: string;
}

export interface PayrollRow {
  employee: string;
  employeeNumber: string;
  department: string;
  month: string;
  lopDays: number;
  encashedDays: number;
}

const round = (n: number) => Math.round(n * 100) / 100;

/** One row per employee and month holding the unpaid-leave and encashed days payroll must act on. */
export function payrollRows(
  lop: PayrollEntry[],
  encashed: PayrollEntry[],
  people: Map<string, PayrollPerson>,
): PayrollRow[] {
  const cells = new Map<string, PayrollRow>();
  const add = (e: PayrollEntry, field: 'lopDays' | 'encashedDays') => {
    const person = people.get(e.employeeId);
    const month = e.date.slice(0, 7);
    const key = `${e.employeeId}|${month}`;
    const row = cells.get(key) ?? {
      employee: person?.name ?? 'Unknown employee',
      employeeNumber: person?.employeeNumber ?? '',
      department: person?.department ?? '',
      month,
      lopDays: 0,
      encashedDays: 0,
    };
    row[field] = round(row[field] + Math.abs(e.days));
    cells.set(key, row);
  };
  for (const e of lop) add(e, 'lopDays');
  for (const e of encashed) add(e, 'encashedDays');
  return [...cells.values()].sort(
    (a, b) => a.month.localeCompare(b.month) || a.employee.localeCompare(b.employee),
  );
}
