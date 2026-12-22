import { describe, it, expect, vi } from 'vitest';
import { buildFeed, createFeedToken, readFeedToken } from '../rules/leaveCalendarFeed.js';
import { LeaveCalendarFeedService } from '../service/leaveCalendarFeed.service.js';

const subject = { tenantId: 't1', companyId: 'c1', employeeId: 'e1' };
const secret = 'x'.repeat(40);

describe('leave calendar feed', () => {
  it('round-trips a token and rejects tampering or another secret', () => {
    const token = createFeedToken(secret, subject);
    expect(readFeedToken(secret, token)).toEqual(subject);
    expect(readFeedToken('y'.repeat(40), token)).toBeNull();
    const [body, sig] = token.split('.');
    const other = Buffer.from(JSON.stringify(['t1', 'c1', 'e2'])).toString('base64url');
    expect(readFeedToken(secret, `${other}.${sig}`)).toBeNull();
    expect(readFeedToken(secret, `${body}.${sig}.extra`)).toBeNull();
    expect(readFeedToken(secret, 'garbage')).toBeNull();
  });

  it('writes all-day events that end the next day', () => {
    const feed = buildFeed(
      [{ uid: 'r1', title: 'Leave', startDate: '2026-12-31', endDate: '2026-12-31' }],
      new Date('2026-12-18T10:00:00Z'),
    );
    expect(feed).toContain('DTSTART;VALUE=DATE:20261231\r\n');
    expect(feed).toContain('DTEND;VALUE=DATE:20270101\r\n');
    expect(feed).toContain('SUMMARY:Leave\r\n');
  });

  it('serves approved leave as generic "Leave" and refuses a bad token', async () => {
    const getWorkspace = vi.fn().mockResolvedValue({
      requests: [
        {
          id: 'a',
          status: 'approved',
          startDate: '2026-12-22',
          endDate: '2026-12-23',
          leaveTypeName: 'Sick',
        },
        {
          id: 'b',
          status: 'pending',
          startDate: '2026-12-28',
          endDate: '2026-12-28',
          leaveTypeName: 'Casual',
        },
      ],
      holidays: [{ name: 'Christmas', date: '2026-12-25' }],
    });
    const service = new LeaveCalendarFeedService({ getWorkspace }, () => secret);
    const feed = await service.feed(createFeedToken(secret, subject));
    expect(feed).toContain('UID:a@bezent');
    expect(feed).not.toContain('UID:b@bezent');
    expect(feed).toContain('SUMMARY:Christmas');
    expect(feed).not.toContain('Sick');
    expect(getWorkspace).toHaveBeenCalledWith('t1', 'c1', 'e1');
    await expect(service.feed('bad.token')).rejects.toThrow('not found');
  });
});
