import type { ReactNode } from 'react';
import { RequestStatStrip, type RequestStat } from '../../attendance/components/RequestStatStrip';

export type LeaveStatTone = 'blue' | 'green' | 'purple' | 'red';

export interface LeaveStat {
  label: string;
  value: ReactNode;
  caption?: ReactNode;
  icon?: string;
  tone?: LeaveStatTone;
}

const TONE_MAP: Record<LeaveStatTone, NonNullable<RequestStat['tone']>> = {
  blue: 'info',
  green: 'success',
  purple: 'neutral',
  red: 'danger',
};

/** Compact horizontal stat strip shared by Leave Settings tabs, matching Attendance. */
export function LeaveStatGrid({ stats }: { stats: LeaveStat[] }) {
  const mapped: RequestStat[] = stats.map((stat) => ({
    label: stat.label,
    value: (typeof stat.value === 'number' || typeof stat.value === 'string'
      ? stat.value
      : String(stat.value ?? '—')) as number | string,
    tone: TONE_MAP[stat.tone ?? 'purple'],
    hint: typeof stat.caption === 'string' ? stat.caption : undefined,
  }));

  return (
    <>
      <RequestStatStrip stats={mapped} ariaLabel="Leave settings summary" />
      <span className="bezent-sr-only">
        {stats.map((s) => (
          <span key={s.label}>{s.caption}</span>
        ))}
      </span>
    </>
  );
}

export default LeaveStatGrid;
