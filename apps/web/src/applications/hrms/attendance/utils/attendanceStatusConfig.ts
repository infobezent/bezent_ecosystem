export type AttendanceBadgeVariant = 'success' | 'danger' | 'warning' | 'info' | 'neutral';

export interface AttendanceStatusConfigEntry {
  label: string;
  code: string;
  variant: AttendanceBadgeVariant;
  calendarClass: string;
}

/**
 * Shared attendance status configuration (labels, short codes, semantic badge
 * variants, and calendar color tokens) used across Daily Log and Monthly Review.
 */
export const ATTENDANCE_STATUS_CONFIG: Record<string, AttendanceStatusConfigEntry> = {
  present: {
    label: 'Present',
    code: 'P',
    variant: 'success',
    calendarClass: 'bezent-att-status--present',
  },
  absent: {
    label: 'Absent',
    code: 'A',
    variant: 'danger',
    calendarClass: 'bezent-att-status--absent',
  },
  half_day: {
    label: 'Half Day',
    code: 'HD',
    variant: 'warning',
    calendarClass: 'bezent-att-status--half-day',
  },
  weekly_off: {
    label: 'Weekly Off',
    code: 'WO',
    variant: 'neutral',
    calendarClass: 'bezent-att-status--weekly-off',
  },
  holiday: {
    label: 'Holiday',
    code: 'H',
    variant: 'neutral',
    calendarClass: 'bezent-att-status--holiday',
  },
  on_leave: {
    label: 'On Leave',
    code: 'L',
    variant: 'info',
    calendarClass: 'bezent-att-status--on-leave',
  },
  work_from_home: {
    label: 'Work From Home',
    code: 'WFH',
    variant: 'info',
    calendarClass: 'bezent-att-status--wfh',
  },
  on_duty: {
    label: 'On Duty',
    code: 'OD',
    variant: 'info',
    calendarClass: 'bezent-att-status--on-duty',
  },
  missing_punch: {
    label: 'Missed Punch',
    code: 'MP',
    variant: 'danger',
    calendarClass: 'bezent-att-status--missed-punch',
  },
  incomplete: {
    label: 'Missed Punch',
    code: 'MP',
    variant: 'danger',
    calendarClass: 'bezent-att-status--missed-punch',
  },
  not_checked_in: {
    label: 'Pending',
    code: '—',
    variant: 'neutral',
    calendarClass: 'bezent-att-status--pending',
  },
  pending: {
    label: 'Pending',
    code: 'PND',
    variant: 'warning',
    calendarClass: 'bezent-att-status--pending',
  },
};

export function getAttendanceStatusConfig(status?: string | null): AttendanceStatusConfigEntry {
  const key = (status ?? 'pending').toLowerCase();
  return (
    ATTENDANCE_STATUS_CONFIG[key] ?? {
      label: key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      code: '—',
      variant: 'neutral',
      calendarClass: 'bezent-att-status--pending',
    }
  );
}
