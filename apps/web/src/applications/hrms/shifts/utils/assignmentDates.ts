import type { FrontendShiftAssignment } from '../api/shiftApi';

/** Today's date (YYYY-MM-DD) in the browser's time zone. */
export function localTodayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/** Adds whole days (negative to go back) to a YYYY-MM-DD date. */
export function addDaysIso(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export type AssignmentStatus = 'upcoming' | 'active' | 'ended' | 'inactive';

/** Where an assignment stands on `today`, from its effective dates. */
export function assignmentStatus(
  assignment: Pick<FrontendShiftAssignment, 'isActive' | 'effectiveStartDate' | 'effectiveEndDate'>,
  today: string,
): AssignmentStatus {
  if (!assignment.isActive) return 'inactive';
  if (assignment.effectiveEndDate && assignment.effectiveEndDate < today) return 'ended';
  if (assignment.effectiveStartDate > today) return 'upcoming';
  return 'active';
}

export const ASSIGNMENT_STATUS_LABELS: Record<AssignmentStatus, string> = {
  upcoming: 'Upcoming',
  active: 'Active',
  ended: 'Ended',
  inactive: 'Inactive',
};
