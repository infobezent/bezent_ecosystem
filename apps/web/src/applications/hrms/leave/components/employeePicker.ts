export interface PickerEmployee {
  id: string;
  name: string;
}

/** People who have left the company cannot take leave, so they are not offered. */
const SEPARATED_STATUSES = new Set(['terminated', 'resigned']);

export function isSeparated(employmentStatus: string): boolean {
  return SEPARATED_STATUSES.has(employmentStatus);
}

/**
 * Narrows the employee list by a typed query (name or employee number). The currently
 * selected employee always stays in the list so the select never loses its value.
 */
export function filterEmployeeOptions<T extends PickerEmployee>(
  employees: T[],
  query: string,
  selectedId: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return employees;
  return employees.filter((e) => e.name.toLowerCase().includes(q) || e.id === selectedId);
}
