import { Badge } from '../../../../../design-system/components';
import type { BackgroundJobStatus } from '../../../attendance/types/attendance.types';

export interface JobStatusBadgeProps {
  /** Undefined while loading; null when the status could not be loaded. */
  status: BackgroundJobStatus | null | undefined;
}

/**
 * The real state of a scheduled sweep on the server, in place of a fixed
 * "Active" badge (audit ATT-40).
 */
export function JobStatusBadge({ status }: JobStatusBadgeProps) {
  if (status === undefined) return <Badge variant="neutral">Checking status…</Badge>;
  if (status === null) return <Badge variant="neutral">Status unavailable</Badge>;
  if (status.intervalMinutes === null) {
    return <Badge variant="warning">Not scheduled on this server</Badge>;
  }
  if (!status.lastRunAt) {
    return <Badge variant="neutral">Scheduled, not run yet</Badge>;
  }
  const when = new Date(status.lastRunAt).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  return status.lastRunOk ? (
    <Badge variant="success">Last run {when}</Badge>
  ) : (
    <Badge variant="danger">Last run failed {when}</Badge>
  );
}

/** "every 30 minutes", "every hour", or nothing when not scheduled. */
export function describeJobInterval(status: BackgroundJobStatus | null | undefined): string {
  const minutes = status?.intervalMinutes;
  if (!minutes) return '';
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1 ? 'every hour' : `every ${hours} hours`;
  }
  return `every ${minutes} minutes`;
}
