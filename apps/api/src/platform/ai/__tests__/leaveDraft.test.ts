import { describe, it, expect } from 'vitest';
import { leaveDraftPath, parseLeaveDraft } from '../rules/leaveDraft.js';

const today = '2026-12-18';

describe('leave draft parsing', () => {
  it('reads a day-month range and orders it', () => {
    expect(parseLeaveDraft('I want leave from 24 Dec to 22 December', today)).toEqual({
      from: '2026-12-22',
      to: '2026-12-24',
    });
  });

  it('reads ISO dates, a single day and tomorrow', () => {
    expect(parseLeaveDraft('take 2026-12-30 off', today)).toEqual({
      from: '2026-12-30',
      to: '2026-12-30',
    });
    expect(parseLeaveDraft('apply leave tomorrow', today)).toEqual({
      from: '2026-12-19',
      to: '2026-12-19',
    });
  });

  it('rolls a past day-month into next year and ignores impossible dates', () => {
    expect(parseLeaveDraft('off on 5 Jan', today)).toEqual({
      from: '2027-01-05',
      to: '2027-01-05',
    });
    expect(parseLeaveDraft('off on 31 Feb 2027', today)).toBeNull();
    expect(parseLeaveDraft('how do I apply for leave', today)).toBeNull();
  });

  it('picks up a named leave type', () => {
    expect(parseLeaveDraft('sick leave tomorrow', today)).toEqual({
      from: '2026-12-19',
      to: '2026-12-19',
      type: 'sick',
    });
    expect(leaveDraftPath({ from: '2026-12-19', to: '2026-12-19', type: 'sick' })).toBe(
      '/ess/leave?apply=1&from=2026-12-19&to=2026-12-19&type=sick',
    );
  });

  it('builds the form link', () => {
    expect(leaveDraftPath({ from: '2026-12-22', to: '2026-12-24' })).toBe(
      '/ess/leave?apply=1&from=2026-12-22&to=2026-12-24',
    );
  });
});
