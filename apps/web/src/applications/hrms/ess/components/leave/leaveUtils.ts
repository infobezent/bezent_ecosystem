import type { EssHalfDaySession, EssLeaveRequest, essLeaveApi } from '../../api/essLeaveApi';

export type LeaveWorkspace = Awaited<ReturnType<typeof essLeaveApi.getLeave>>;
export type BadgeTone = 'success' | 'warning' | 'info' | 'danger' | 'neutral';

const BADGE_TONES: BadgeTone[] = ['success', 'warning', 'info', 'danger', 'neutral'];

export function toneOf(token: string): BadgeTone {
  return (BADGE_TONES as string[]).includes(token) ? (token as BadgeTone) : 'neutral';
}

export function statusBadgeVariant(status: EssLeaveRequest['status']): BadgeTone {
  switch (status) {
    case 'approved':
      return 'success';
    case 'rejected':
      return 'danger';
    case 'cancelled':
      return 'neutral';
    default:
      return 'warning';
  }
}

export function capitalise(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function formatShortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatRangeLabel(startDate: string, endDate: string): string {
  if (startDate === endDate) return formatShortDate(startDate);
  return `${formatShortDate(startDate)} – ${formatShortDate(endDate)}`;
}

export function formatDaysLabel(totalDays: number, session: EssHalfDaySession | null): string {
  const base = `${totalDays} ${totalDays === 1 ? 'day' : 'days'}`;
  if (session === 'first_half') return `${base} (First Half)`;
  if (session === 'second_half') return `${base} (Second Half)`;
  return base;
}

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Estimates working days between startDate and endDate inclusive,
 * excluding weekends (Sat/Sun) and mandatory company holidays.
 */
export function estimateWorkingDays(
  startDate: string,
  endDate: string,
  session: EssHalfDaySession | null,
  holidays: Array<{ date: string; type: string }> = [],
): number {
  if (!startDate || !endDate) return 0;
  const start = new Date(`${startDate}T00:00:00`);
  const end = new Date(`${endDate}T00:00:00`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) return 0;

  if (session && startDate === endDate) {
    return 0.5;
  }

  const holidaySet = new Set(holidays.filter((h) => h.type !== 'optional').map((h) => h.date));

  let count = 0;
  const cursor = new Date(start);
  while (cursor <= end) {
    const day = cursor.getDay();
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;
    if (day !== 0 && day !== 6 && !holidaySet.has(iso)) {
      count += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

/**
 * Checks whether [startDate, endDate] overlaps any existing pending or approved request.
 */
export function findOverlappingRequest(
  startDate: string,
  endDate: string,
  requests: EssLeaveRequest[],
): EssLeaveRequest | null {
  if (!startDate || !endDate || endDate < startDate) return null;
  return (
    requests.find(
      (r) =>
        (r.status === 'pending' || r.status === 'approved') &&
        r.startDate <= endDate &&
        r.endDate >= startDate,
    ) ?? null
  );
}
