import { describe, it, expect } from 'vitest';
import { toNotificationItem } from '../useShellNotifications';

const now = new Date('2026-12-15T12:00:00').getTime();
const base = {
  id: 'n1',
  title: 'Leave request has no approver',
  message: 'A request needs an approver.',
  type: 'action_required' as const,
  isRead: false,
  link: null,
  createdAt: new Date('2026-12-15T11:30:00').toISOString(),
};

describe('toNotificationItem', () => {
  it('turns an action-required alert into an unread item on the Action tab', () => {
    const item = toNotificationItem(base, now);
    expect(item).toMatchObject({
      id: 'n1',
      read: false,
      group: 'today',
      tabs: ['action'],
      timeLabel: '30 min ago',
      actionLabel: 'Review',
    });
  });

  it('files older, already-read information under Earlier without an action tab', () => {
    const item = toNotificationItem(
      {
        ...base,
        type: 'info',
        isRead: true,
        createdAt: new Date('2026-12-12T09:00:00').toISOString(),
      },
      now,
    );
    expect(item).toMatchObject({ read: true, group: 'earlier', tabs: [], timeLabel: '3 days ago' });
  });
});
