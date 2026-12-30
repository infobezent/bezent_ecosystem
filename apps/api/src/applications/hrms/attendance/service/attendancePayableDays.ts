/** Day counts for a period, by daily status. */
export interface PayableDayCounts {
  /** Days with status present. */
  presentDays: number;
  /** Days with status half day. */
  halfDays: number;
  /** Approved leave days. */
  leaveDays: number;
  /** Public holidays. */
  holidayDays: number;
}

/**
 * Days earned from attendance, as ESS shows them (audit ATT-27): present days,
 * half days counted as half, approved leave and public holidays. Absent days
 * and weekly offs are not counted. The payroll handover's day counts, which add
 * paid weekly offs, come from AttendancePayrollDaysService.
 */
export function payableDays(counts: PayableDayCounts): number {
  const total = counts.presentDays + counts.halfDays * 0.5 + counts.leaveDays + counts.holidayDays;
  return Math.round(total * 10) / 10;
}
