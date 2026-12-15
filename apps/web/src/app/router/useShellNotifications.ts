import { useCallback, useEffect, useMemo, useState } from 'react';
import type { NotificationItem } from '../../platform/notifications';
import { essApi, type EssNotification } from '../../applications/hrms/ess/api/essApi';

const REFRESH_MS = 60_000;

function timeLabel(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60_000));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  return `${days} ${days === 1 ? 'day' : 'days'} ago`;
}

export function toNotificationItem(n: EssNotification, now = Date.now()): NotificationItem {
  const needsAction = n.type === 'action_required';
  const created = new Date(n.createdAt);
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  return {
    id: n.id,
    title: n.title,
    description: n.message,
    sourceLabel: 'Leave & HR',
    icon: needsAction ? 'requests' : 'notifications',
    timeLabel: timeLabel(n.createdAt, now),
    read: n.isRead,
    group: created.getTime() >= startOfToday.getTime() ? 'today' : 'earlier',
    tabs: needsAction ? ['action'] : [],
    actionLabel: needsAction ? 'Review' : 'Open',
  };
}

/**
 * The signed-in person's real notifications for the header bell. The shell (app layer) composes
 * them from the employee-portal API and hands them to the presentational platform panel.
 * Users without an employee record simply get an empty list.
 */
export function useShellNotifications() {
  const [raw, setRaw] = useState<EssNotification[]>([]);

  const load = useCallback(async () => {
    try {
      const data = await essApi.getNotifications();
      setRaw(data.notifications);
    } catch {
      setRaw([]);
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const notifications = useMemo(() => raw.map((n) => toNotificationItem(n)), [raw]);

  const markRead = useCallback(
    (id: string): string | null => {
      const target = raw.find((n) => n.id === id);
      setRaw((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
      void essApi.markNotificationRead(id).catch(() => load());
      return target?.link ?? null;
    },
    [raw, load],
  );

  const markAllRead = useCallback(() => {
    setRaw((prev) => prev.map((n) => ({ ...n, isRead: true })));
    void essApi.markAllRead().catch(() => load());
  }, [load]);

  return { notifications, markRead, markAllRead };
}
