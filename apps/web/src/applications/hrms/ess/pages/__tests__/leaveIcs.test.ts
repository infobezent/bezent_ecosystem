import { describe, it, expect } from 'vitest';
import { buildIcs } from '../../components/leave/leaveIcs';

describe('leave calendar file', () => {
  const ics = buildIcs(
    [{ uid: 'r1', title: 'Leave; Annual, paid', startDate: '2026-12-31', endDate: '2026-12-31' }],
    new Date('2026-12-16T10:00:00.123Z'),
  );

  it('writes all-day events that end the next day', () => {
    expect(ics).toContain('DTSTART;VALUE=DATE:20261231\r\n');
    expect(ics).toContain('DTEND;VALUE=DATE:20270101\r\n');
    expect(ics).toContain('DTSTAMP:20261216T100000Z\r\n');
  });

  it('escapes separators in titles', () => {
    expect(ics).toContain('SUMMARY:Leave\\; Annual\\, paid');
  });
});
