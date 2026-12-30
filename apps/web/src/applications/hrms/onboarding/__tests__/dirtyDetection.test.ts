import { describe, expect, it } from 'vitest';
import { cloneSnapshot, deepEqual } from '../utils/dirtyDetection';

describe('Employee Registration dirty detection (deepEqual)', () => {
  it('treats identical objects with different key order as equal', () => {
    const a = { firstName: 'Priya', lastName: 'Sharma', department: 'ENG' };
    const b = { department: 'ENG', lastName: 'Sharma', firstName: 'Priya' };
    expect(deepEqual(a, b)).toBe(true);
  });

  it('treats omitted keys and undefined properties as equal', () => {
    const a = { firstName: 'Priya', middleName: undefined };
    const b = { firstName: 'Priya' };
    expect(deepEqual(a, b)).toBe(true);
  });

  it('detects actual modifications and returns true once restored to original value', () => {
    const baseline = cloneSnapshot({
      general: { employeeId: 'EMP001', gradeLevel: 'L2 - Mid Level', department: '' },
      workingHours: { workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] },
    });

    const modified = cloneSnapshot(baseline);
    modified.general.department = 'Engineering';
    expect(deepEqual(modified, baseline)).toBe(false);

    modified.general.department = '';
    expect(deepEqual(modified, baseline)).toBe(true);
  });
});
