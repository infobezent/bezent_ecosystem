import { describe, it, expect } from 'vitest';
import { filterEmployeeOptions, isSeparated } from '../components/employeePicker';

const people = [
  { id: 'e1', name: 'Kavya Iyer (EMP-0003)' },
  { id: 'e2', name: 'Arjun Mehta (EMP-0002)' },
  { id: 'e3', name: 'Grace Hopper (EMP-1194)' },
];

describe('Apply on Behalf employee picker', () => {
  it('hides people who have left the company', () => {
    expect(isSeparated('resigned')).toBe(true);
    expect(isSeparated('terminated')).toBe(true);
    for (const status of ['active', 'probation', 'notice']) {
      expect(isSeparated(status)).toBe(false);
    }
  });

  it('returns everyone when the search box is empty or blank', () => {
    expect(filterEmployeeOptions(people, '', '')).toHaveLength(3);
    expect(filterEmployeeOptions(people, '   ', '')).toHaveLength(3);
  });

  it('matches by name, case-insensitively', () => {
    expect(filterEmployeeOptions(people, 'kAvYa', '').map((p) => p.id)).toEqual(['e1']);
  });

  it('matches by employee number', () => {
    expect(filterEmployeeOptions(people, 'emp-0002', '').map((p) => p.id)).toEqual(['e2']);
  });

  it('returns nothing for a query that matches no one', () => {
    expect(filterEmployeeOptions(people, 'zzzz', '')).toEqual([]);
  });

  it('keeps the selected employee in the list while searching for someone else', () => {
    const ids = filterEmployeeOptions(people, 'arjun', 'e1').map((p) => p.id);
    expect(ids).toEqual(['e1', 'e2']);
  });
});
