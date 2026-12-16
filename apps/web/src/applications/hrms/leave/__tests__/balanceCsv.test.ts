import { describe, it, expect } from 'vitest';
import { parseBalanceCsv, splitCsv, BALANCE_CSV_HEADER } from '../components/balanceCsv';

const lookup = {
  employees: [{ id: 'e1', employeeNumber: 'EMP-0001', name: 'Asha Rao' }],
  leaveTypes: [{ id: 't1', name: 'Annual Leave', code: 'AL' }],
  maxDays: 100,
};
const parse = (...rows: string[]) =>
  parseBalanceCsv([BALANCE_CSV_HEADER, ...rows].join('\n'), lookup);

describe('balance CSV', () => {
  it('reads quoted cells, doubled quotes, CRLF and a byte-order mark', () => {
    expect(splitCsv('\uFEFFa,"b,c","say ""hi"""\r\nd,e,f\r\n')).toEqual([
      ['a', 'b,c', 'say "hi"'],
      ['d', 'e', 'f'],
    ]);
  });

  it('resolves employee and leave type without regard to case', () => {
    const [row] = parse('emp-0001,al,-1.5,"Correction, 2025"');
    expect(row).toMatchObject({
      employeeId: 'e1',
      leaveTypeId: 't1',
      days: -1.5,
      reason: 'Correction, 2025',
      error: null,
    });
  });

  it.each([
    ['EMP-9999,AL,1,Opening', 'Unknown employee number'],
    ['EMP-0001,XX,1,Opening', 'Unknown leave type code'],
    ['EMP-0001,AL,,Opening', 'Days must be a number'],
    ['EMP-0001,AL,0,Opening', 'Days must be a number'],
    ['EMP-0001,AL,101,Opening', 'At most 100 days per row'],
    ['EMP-0001,AL,1.25,Opening', 'Days must be in steps of 0.5'],
    ['EMP-0001,AL,1,no', 'A reason is required'],
  ])('flags %s', (line, error) => {
    expect(parse(line)[0]?.error).toBe(error);
  });

  it('flags a second row for the same person and type, and keeps file line numbers', () => {
    const rows = parse('EMP-0001,AL,1,Opening', '', 'EMP-0001,AL,2,Opening');
    expect(rows.map((r) => [r.line, r.error])).toEqual([
      [2, null],
      [4, 'Repeats an earlier row'],
    ]);
  });

  it('rejects a wrong header or an empty file', () => {
    expect(() => parseBalanceCsv('a,b\n1,2', lookup)).toThrow('first line');
    expect(() => parse()).toThrow('no rows');
  });
});
