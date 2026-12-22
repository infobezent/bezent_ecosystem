/** Parsing and checking for the bulk balance-adjustment CSV. */

export const BALANCE_CSV_HEADER = 'employee_number,leave_type_code,days,reason';
export const MAX_CSV_ROWS = 500;

export interface BalanceCsvLookup {
  employees: Array<{ id: string; employeeNumber: string; name: string }>;
  leaveTypes: Array<{ id: string; name: string; code: string }>;
  /** Largest single adjustment the server accepts. */
  maxDays: number;
}

export interface BalanceCsvRow {
  line: number;
  employeeNumber: string;
  employeeName: string;
  leaveTypeCode: string;
  /** Positive credits, negative debits. */
  days: number;
  reason: string;
  employeeId: string | null;
  leaveTypeId: string | null;
  error: string | null;
}

/** Splits CSV text into cells, honouring quoted fields and doubled quotes. */
export function splitCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (source[i + 1] === '"') {
        cell += '"';
        i++;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

/** Turns file text into checked rows; throws when the file itself is unusable. */
export function parseBalanceCsv(text: string, lookup: BalanceCsvLookup): BalanceCsvRow[] {
  const [header, ...body] = splitCsv(text);
  const found = (header ?? []).map((h) => h.trim().toLowerCase()).join(',');
  if (found !== BALANCE_CSV_HEADER) {
    throw new Error(`The first line must be: ${BALANCE_CSV_HEADER}`);
  }
  const lines = body
    .map((cells, index) => ({ cells: cells.map((c) => c.trim()), line: index + 2 }))
    .filter((r) => r.cells.some((c) => c !== ''));
  if (lines.length === 0) throw new Error('The file has no rows to apply.');
  if (lines.length > MAX_CSV_ROWS) {
    throw new Error(`A file can hold at most ${MAX_CSV_ROWS} rows.`);
  }

  const people = new Map(lookup.employees.map((e) => [e.employeeNumber.toUpperCase(), e]));
  const types = new Map(lookup.leaveTypes.map((t) => [t.code.toUpperCase(), t]));
  const seen = new Set<string>();

  return lines.map(({ cells, line }) => {
    const [employeeNumber = '', leaveTypeCode = '', rawDays = '', reason = ''] = cells;
    const person = people.get(employeeNumber.toUpperCase());
    const type = types.get(leaveTypeCode.toUpperCase());
    const days = Number(rawDays);
    const key = `${employeeNumber.toUpperCase()}|${leaveTypeCode.toUpperCase()}`;

    let error: string | null = null;
    if (!person) error = 'Unknown employee number';
    else if (!type) error = 'Unknown leave type code';
    else if (rawDays === '' || !Number.isFinite(days) || days === 0)
      error = 'Days must be a number';
    else if (Math.abs(days) > lookup.maxDays) error = `At most ${lookup.maxDays} days per row`;
    else if (!Number.isInteger(days * 2)) error = 'Days must be in steps of 0.5';
    else if (reason.length < 3) error = 'A reason is required';
    else if (seen.has(key)) error = 'Repeats an earlier row';
    if (!error) seen.add(key);

    return {
      line,
      employeeNumber,
      employeeName: person?.name ?? '—',
      leaveTypeCode,
      days,
      reason,
      employeeId: person?.id ?? null,
      leaveTypeId: type?.id ?? null,
      error,
    };
  });
}
