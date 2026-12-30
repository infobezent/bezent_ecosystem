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

  // 2026-12-18 is a Friday.
  it.each([
    ['leave on monday', '2026-12-21', '2026-12-21'],
    ['leave on friday', '2026-12-25', '2026-12-25'],
    ['leave next friday', '2026-12-25', '2026-12-25'],
    ['leave next week', '2026-12-21', '2026-12-25'],
    ['leave monday to wednesday', '2026-12-21', '2026-12-23'],
    ['leave friday to monday', '2026-12-25', '2026-12-28'],
    ['leave monday and tuesday', '2026-12-21', '2026-12-22'],
    ['leave today and tomorrow', '2026-12-18', '2026-12-19'],
    ['leave from today to tomorrow', '2026-12-18', '2026-12-19'],
    ['3 days leave from tomorrow', '2026-12-19', '2026-12-21'],
    ['today I need leave on 5 Jan', '2027-01-05', '2027-01-05'],
  ])('reads "%s"', (message, from, to) => {
    expect(parseLeaveDraft(message, today)).toEqual({ from, to });
  });

  it('gives no dates for separate or repeating days', () => {
    expect(parseLeaveDraft('leave monday and thursday', today)).toBeNull();
    expect(parseLeaveDraft('leave every monday', today)).toBeNull();
    expect(parseLeaveDraft('leave in 3 days', today)).toBeNull();
  });

  it('reads a half day for one date only', () => {
    expect(parseLeaveDraft('half day leave tomorrow', today)?.session).toBe('first_half');
    expect(parseLeaveDraft('half day tomorrow afternoon', today)?.session).toBe('second_half');
    expect(parseLeaveDraft('half day monday to tuesday', today)?.session).toBeUndefined();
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
