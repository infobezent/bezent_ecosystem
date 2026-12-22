export interface LeaveDayEntry {
  employeeId: string;
  /** YYYY-MM-DD */
  date: string;
  days: number;
}

export interface DepartmentMonthRow {
  department: string;
  month: string;
  leaveDays: number;
  employees: number;
  daysPerEmployee: number;
}

const round = (n: number, places = 2) => Math.round(n * 10 ** places) / 10 ** places;

/** Leave days per department and month, busiest departments first. */
export function departmentTrend(
  entries: LeaveDayEntry[],
  departmentOf: (employeeId: string) => string,
): DepartmentMonthRow[] {
  const cells = new Map<
    string,
    { department: string; month: string; days: number; people: Set<string> }
  >();
  for (const e of entries) {
    const department = departmentOf(e.employeeId);
    const month = e.date.slice(0, 7);
    const key = `${department}|${month}`;
    const cell = cells.get(key) ?? { department, month, days: 0, people: new Set<string>() };
    cell.days += e.days;
    cell.people.add(e.employeeId);
    cells.set(key, cell);
  }
  const totals = new Map<string, number>();
  for (const c of cells.values()) {
    totals.set(c.department, (totals.get(c.department) ?? 0) + c.days);
  }
  return [...cells.values()]
    .sort(
      (a, b) =>
        (totals.get(b.department) ?? 0) - (totals.get(a.department) ?? 0) ||
        a.department.localeCompare(b.department) ||
        a.month.localeCompare(b.month),
    )
    .map((c) => ({
      department: c.department,
      month: c.month,
      leaveDays: round(c.days),
      employees: c.people.size,
      daysPerEmployee: round(c.days / c.people.size, 1),
    }));
}
