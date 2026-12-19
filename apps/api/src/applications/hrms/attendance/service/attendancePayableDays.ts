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
 * Days payable from attendance, the one definition shared by ESS and the
 * payroll handover (audit ATT-27): present days, half days counted as half,
 * approved leave and public holidays. Absent days and weekly offs are not
 * counted; approved on-duty days are reported to payroll separately.
 */
export function payableDays(counts: PayableDayCounts): number {
  const total = counts.presentDays + counts.halfDays * 0.5 + counts.leaveDays + counts.holidayDays;
  return Math.round(total * 10) / 10;
}
