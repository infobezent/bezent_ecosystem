import type { EssHalfDaySession, EssLeaveRequest, essLeaveApi } from '../../api/essLeaveApi';

export type LeaveWorkspace = Awaited<ReturnType<typeof essLeaveApi.getLeave>>;
export type BadgeTone = 'success' | 'warning' | 'info' | 'danger' | 'neutral';

const BADGE_TONES: BadgeTone[] = ['success', 'warning', 'info', 'danger', 'neutral'];

export function toneOf(token: string): BadgeTone {
  return (BADGE_TONES as string[]).includes(token) ? (token as BadgeTone) : 'neutral';
}

export function statusBadgeVariant(status: EssLeaveRequest['status']): BadgeTone {
  if (status === 'cancellation_pending') return 'warning';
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
  const words = s.replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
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

export const WEEKDAY_NAMES = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

/**
 * Estimates working days between startDate and endDate inclusive,
 * excluding weekly offs (Sat/Sun unless a work schedule is given) and mandatory holidays.
 */
export function estimateWorkingDays(
  startDate: string,
  endDate: string,
  session: EssHalfDaySession | null,
  holidays: Array<{ date: string; type: string }> = [],
  workingDays?: string[],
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
    const offDay = workingDays?.length
      ? !workingDays.includes(WEEKDAY_NAMES[day]!)
      : day === 0 || day === 6;
    const y = cursor.getFullYear();
    const m = String(cursor.getMonth() + 1).padStart(2, '0');
    const d = String(cursor.getDate()).padStart(2, '0');
    const iso = `${y}-${m}-${d}`;
    if (!offDay && !holidaySet.has(iso)) {
      count += 1;
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return count;
}

/**
 * Days already taken: the used balance less approved leave that has not happened yet, so
 * future bookings are not counted as taken.
 */
export function countLeaveTaken(
  balances: Array<{ usedDays?: number | null }>,
  approved: Array<{ startDate: string; endDate: string; totalDays?: number | null }>,
  today: string,
  holidays: Array<{ date: string; type: string }> = [],
  workingDays?: string[],
): number {
  const used = balances.reduce((sum, b) => sum + (b.usedDays ?? 0), 0);
  const upcoming = approved.reduce((sum, r) => {
    const total = r.totalDays ?? 0;
    if (r.startDate > today) return sum + total;
    if (r.endDate <= today) return sum;
    const elapsed = estimateWorkingDays(r.startDate, today, null, holidays, workingDays);
    return sum + Math.max(0, total - elapsed);
  }, 0);
  return Number(Math.max(0, used - upcoming).toFixed(1));
}

/**
 * Checks whether [startDate, endDate] overlaps any existing pending or approved request.
 */
export function findOverlappingRequest(
  startDate: string,
  endDate: string,
  requests: EssLeaveRequest[],
  session: EssHalfDaySession | null = null,
): EssLeaveRequest | null {
  // A first half and a second half on the same date do not clash.
  const otherHalf = (r: EssLeaveRequest) =>
    Boolean(session && r.session) &&
    r.session !== session &&
    startDate === endDate &&
    r.startDate === startDate &&
    r.endDate === endDate;
  if (!startDate || !endDate || endDate < startDate) return null;
  return (
    requests.find(
      (r) =>
        (r.status === 'pending' ||
          r.status === 'approved' ||
          r.status === 'cancellation_pending') &&
        r.startDate <= endDate &&
        r.endDate >= startDate &&
        !otherHalf(r),
    ) ?? null
  );
}
