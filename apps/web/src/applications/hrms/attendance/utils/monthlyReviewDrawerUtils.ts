import type {
  MonthlyHistoryEventCategory,
  MonthlyHistorySource,
  MonthlySummaryDailyRecord,
  MonthlySummaryReviewHistoryItem,
  MonthlySummaryRow,
} from '../types/attendance.types';

export type ReviewNoteQuickChip =
  'Verified with manager' | 'Missing punches' | 'Leave to be applied';

export const REVIEW_NOTE_QUICK_CHIPS: readonly ReviewNoteQuickChip[] = [
  'Verified with manager',
  'Missing punches',
  'Leave to be applied',
];

export type DailyCalendarLegendKey =
  'present' | 'absent' | 'half_day' | 'on_leave' | 'weekly_off' | 'pending' | 'late';

export type HistoryFilterKey = 'all' | 'reviews' | 'adjustments' | 'system';

export interface CompositionSegment {
  key: 'present' | 'leave' | 'weekly_off' | 'holiday' | 'absent';
  label: string;
  count: number;
  widthPct: number;
  colorClass: string;
}

export interface DrawerReviewStatusBadge {
  key: 'pending' | 'needs_correction' | 'approved' | 'frozen';
  label: string;
  variant: 'warning' | 'danger' | 'success' | 'neutral';
  tooltip: string;
}

export function getDrawerReviewStatusBadge(row: MonthlySummaryRow): DrawerReviewStatusBadge {
  if (row.isLocked || (row.reviewState as string) === 'frozen') {
    return {
      key: 'frozen',
      label: 'Frozen',
      variant: 'neutral',
      tooltip: 'Locked for payroll. No further edits.',
    };
  }
  if (row.reviewState === 'reviewed' || (row.reviewState as string) === 'approved') {
    return {
      key: 'approved',
      label: 'Approved',
      variant: 'success',
      tooltip: 'Approved and ready for payroll.',
    };
  }
  if (row.reviewState === 'needs_correction' || row.reviewState === 'reopened') {
    return {
      key: 'needs_correction',
      label: 'Sent back',
      variant: 'warning',
      tooltip: 'Returned for attendance correction.',
    };
  }
  return {
    key: 'pending',
    label: 'Pending review',
    variant: 'warning',
    tooltip: 'Awaiting monthly review sign-off.',
  };
}

export function computePayableAndLopDays(summary: MonthlySummaryRow): {
  payableDays: number;
  lopDays: number;
  presentDays: number;
  leaveDays: number;
  weeklyOffDays: number;
  holidayDays: number;
} {
  const presentDays = Number(summary.presentDays || 0);
  const lopDays = Number(summary.absentDays || 0);
  const leaveDays = Number(summary.leaveDays || 0);
  const weeklyOffDays = Number(summary.weeklyOffDays || 0);
  const holidayDays = Number(summary.holidayDays || 0);
  const payableDays = Math.max(0, presentDays + leaveDays + weeklyOffDays + holidayDays);

  return {
    payableDays,
    lopDays,
    presentDays,
    leaveDays,
    weeklyOffDays,
    holidayDays,
  };
}

export function buildCompositionSegments(summary: MonthlySummaryRow): CompositionSegment[] {
  const { presentDays, lopDays, leaveDays, weeklyOffDays, holidayDays } =
    computePayableAndLopDays(summary);

  const items: Array<Omit<CompositionSegment, 'widthPct'>> = [
    { key: 'present', label: 'Present', count: presentDays, colorClass: 'is-present' },
    { key: 'leave', label: 'Leave', count: leaveDays, colorClass: 'is-leave' },
    { key: 'weekly_off', label: 'Weekly off', count: weeklyOffDays, colorClass: 'is-weekly-off' },
    { key: 'holiday', label: 'Holiday', count: holidayDays, colorClass: 'is-holiday' },
    { key: 'absent', label: 'Absent', count: lopDays, colorClass: 'is-absent' },
  ];

  const total = items.reduce((acc, it) => acc + Math.max(0, it.count), 0);
  return items.map((it) => ({
    ...it,
    widthPct: total > 0 ? Math.round((Math.max(0, it.count) / total) * 1000) / 10 : 0,
  }));
}

export function formatSummaryDays(val: number | string | undefined | null): string {
  if (val === undefined || val === null || val === '') return '0';
  const num = typeof val === 'string' ? parseFloat(val) : val;
  if (Number.isNaN(num) || num === 0) return '0';
  return Number(num.toFixed(2)).toString();
}

export function formatMinutesToHours(minutes?: number | null): string {
  if (!minutes || minutes <= 0) return '0h 0m';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${h}h ${m}m`;
}

export function formatMonthTitle(monthStr: string): string {
  const [yStr, mStr] = monthStr.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return monthStr;
  return new Date(y, m - 1, 1).toLocaleString('en-US', { month: 'long', year: 'numeric' });
}

export function shiftYearMonth(monthStr: string, deltaMonths: number): string {
  const [yStr, mStr] = monthStr.split('-');
  const y = Number(yStr) || new Date().getFullYear();
  const m = Number(mStr) || new Date().getMonth() + 1;
  const d = new Date(y, m - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export interface CalendarSlot {
  type: 'empty' | 'day';
  colIndex: number; // 0 (Sun) .. 6 (Sat)
  isWeekend: boolean;
  dateStr?: string;
  dayNumber?: number;
  isToday?: boolean;
  isFuture?: boolean;
  record?: MonthlySummaryDailyRecord;
}

export function buildMonthCalendarSlots(
  month: string,
  records: MonthlySummaryDailyRecord[],
  todayIso: string = new Date().toISOString().slice(0, 10),
): CalendarSlot[] {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr) || 2026;
  const monthNum = Number(mStr) || 1;
  const daysInMonth = new Date(year, monthNum, 0).getDate();
  const firstWeekday = new Date(year, monthNum - 1, 1).getDay(); // 0=Sun..6=Sat

  const recordByDate = new Map<string, MonthlySummaryDailyRecord>(records.map((r) => [r.date, r]));

  const slots: CalendarSlot[] = [];

  for (let i = 0; i < firstWeekday; i++) {
    slots.push({
      type: 'empty',
      colIndex: i,
      isWeekend: i === 0 || i === 6,
    });
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${month}-${String(day).padStart(2, '0')}`;
    const colIndex = (firstWeekday + day - 1) % 7;
    const isWeekend = colIndex === 0 || colIndex === 6;
    const isToday = dateStr === todayIso;
    const isFuture = dateStr > todayIso;
    const existing = recordByDate.get(dateStr);

    const record: MonthlySummaryDailyRecord = existing ?? {
      date: dateStr,
      dayOfWeek: ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][
        colIndex
      ]!,
      scheduledMinutes: isWeekend ? 0 : 480,
      classification: isWeekend ? 'weekly_off' : isFuture ? 'pending' : 'absent',
      actualWorkedMinutes: 0,
      policyCreditedMinutes: 0,
      onDutyMinutes: 0,
      isLate: false,
      lateMinutes: 0,
      isEarlyExit: false,
      earlyExitMinutes: 0,
      hasException: false,
      hasPendingRegularization: false,
      isLocked: false,
      isFuture,
      source: 'System',
    };

    slots.push({
      type: 'day',
      colIndex,
      isWeekend,
      dateStr,
      dayNumber: day,
      isToday,
      isFuture: Boolean(record.isFuture ?? isFuture),
      record,
    });
  }

  const remainder = slots.length % 7;
  if (remainder > 0) {
    for (let j = remainder; j < 7; j++) {
      slots.push({
        type: 'empty',
        colIndex: j,
        isWeekend: j === 0 || j === 6,
      });
    }
  }

  return slots;
}

export interface CalendarLegendCountItem {
  key: DailyCalendarLegendKey;
  label: string;
  count: number;
  toneClass: string;
}

export function computeCalendarLegendCounts(
  month: string,
  slots: CalendarSlot[],
  summary: MonthlySummaryRow | null,
): CalendarLegendCountItem[] {
  const daySlots = slots.filter((s): s is CalendarSlot & { record: MonthlySummaryDailyRecord } =>
    Boolean(s.type === 'day' && s.record),
  );

  let presentFromDays = 0;
  let absentFromDays = 0;
  let halfDayCount = 0;
  let leaveFromDays = 0;
  let weeklyOffFromDays = 0;
  let pendingCount = 0;
  let lateCount = 0;

  for (const s of daySlots) {
    const rec = s.record;
    const cls = rec.classification;
    if (rec.isLate) lateCount += 1;

    if (cls === 'weekly_off' || cls === 'holiday') {
      if (cls === 'weekly_off') weeklyOffFromDays += 1;
    } else if (cls === 'on_leave') {
      leaveFromDays += 1;
    } else if (rec.isFuture || cls === 'pending') {
      pendingCount += 1;
    } else if (cls === 'present' || cls === 'on_duty' || cls === 'work_from_home') {
      presentFromDays += 1;
    } else if (cls === 'half_day') {
      halfDayCount += 1;
    } else if (cls === 'absent' || cls === 'missing_punch' || cls === 'incomplete') {
      absentFromDays += 1;
    }
  }

  // Reconcile Present / Absent / Weekly Off / Leave counts with the live days breakdown
  const matchesSummaryMonth = summary && summary.month === month;
  const livePresent = presentFromDays + halfDayCount * 0.5;
  const presentCount = matchesSummaryMonth
    ? Math.max(Number(summary.presentDays || 0), livePresent)
    : livePresent;
  const absentCount = matchesSummaryMonth
    ? Number(summary.absentDays || 0)
    : absentFromDays + halfDayCount * 0.5;
  const leaveCount = matchesSummaryMonth
    ? Math.max(Number(summary.leaveDays || 0), leaveFromDays)
    : leaveFromDays;
  const weeklyOffCount = matchesSummaryMonth
    ? Number(summary.weeklyOffDays || 0)
    : weeklyOffFromDays;

  return [
    { key: 'present', label: 'Present', count: presentCount, toneClass: 'is-present' },
    { key: 'absent', label: 'Absent', count: absentCount, toneClass: 'is-absent' },
    { key: 'half_day', label: 'Half day', count: halfDayCount, toneClass: 'is-half-day' },
    { key: 'on_leave', label: 'Leave', count: leaveCount, toneClass: 'is-leave' },
    { key: 'weekly_off', label: 'Weekly off', count: weeklyOffCount, toneClass: 'is-weekly-off' },
    { key: 'pending', label: 'Pending', count: pendingCount, toneClass: 'is-pending' },
    { key: 'late', label: 'Late', count: lateCount, toneClass: 'is-late' },
  ];
}

export function doesCalendarCellMatchLegend(
  slot: CalendarSlot,
  legend: DailyCalendarLegendKey,
): boolean {
  if (slot.type !== 'day' || !slot.record) return false;
  const rec = slot.record;
  const cls = rec.classification;
  switch (legend) {
    case 'present':
      return !slot.isFuture && (cls === 'present' || cls === 'on_duty' || cls === 'work_from_home');
    case 'absent':
      return (
        !slot.isFuture && (cls === 'absent' || cls === 'missing_punch' || cls === 'incomplete')
      );
    case 'half_day':
      return !slot.isFuture && cls === 'half_day';
    case 'on_leave':
      return cls === 'on_leave';
    case 'weekly_off':
      return cls === 'weekly_off';
    case 'pending':
      return Boolean(slot.isFuture || cls === 'pending');
    case 'late':
      return Boolean(rec.isLate);
  }
}

export function canAdjustOrRegularizeDay(record?: MonthlySummaryDailyRecord | null): boolean {
  if (!record) return false;
  return Boolean(
    record.classification === 'absent' ||
    record.classification === 'pending' ||
    record.classification === 'missing_punch' ||
    record.classification === 'incomplete' ||
    record.isMissingPunch,
  );
}

export interface NormalizedHistoryEvent {
  id: string;
  category: MonthlyHistoryEventCategory;
  eventType: string;
  title: string;
  actorName: string;
  source: MonthlyHistorySource;
  beforeValue: string | null;
  afterValue: string | null;
  note: string | null;
  createdAtUtc: string;
  timezone: string;
  dateGroupKey: string;
  dateGroupLabel: string;
  localTimeLabel: string;
  fullTooltipDateTime: string;
}

export function normalizeHistoryEvent(
  item: MonthlySummaryReviewHistoryItem,
  fallbackTimezone = 'UTC',
): NormalizedHistoryEvent {
  const createdAtUtc = item.createdAt || new Date().toISOString();
  const tz = item.timezone || fallbackTimezone || 'UTC';
  const parsed = new Date(createdAtUtc);
  const validDate = !Number.isNaN(parsed.getTime()) ? parsed : new Date();

  let category: MonthlyHistoryEventCategory = item.category ?? 'review';
  if (!item.category) {
    if (item.reviewStatus === 'needs_correction' || item.reviewStatus === 'reopened') {
      category = 'back';
    } else {
      category = 'review';
    }
  }

  const title =
    item.title ??
    (item.reviewStatus === 'reviewed'
      ? 'Monthly attendance approved'
      : item.reviewStatus === 'needs_correction'
        ? 'Sent back for correction'
        : item.reviewStatus === 'reopened'
          ? 'Review reopened'
          : 'Monthly review updated');

  const source: MonthlyHistorySource = item.source ?? 'Web';
  const actorName = item.actorName || item.reviewerName || item.reviewerUserId || 'System';

  const yyyyMmDd = `${validDate.getFullYear()}-${String(validDate.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(validDate.getDate()).padStart(2, '0')}`;

  const now = new Date();
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(now.getDate()).padStart(2, '0')}`;
  const yestDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const yesterdayIso = `${yestDate.getFullYear()}-${String(yestDate.getMonth() + 1).padStart(
    2,
    '0',
  )}-${String(yestDate.getDate()).padStart(2, '0')}`;

  const dateGroupLabel =
    yyyyMmDd === todayIso
      ? 'Today'
      : yyyyMmDd === yesterdayIso
        ? 'Yesterday'
        : validDate.toLocaleDateString('en-US', {
            month: 'short',
            day: '2-digit',
            year: 'numeric',
          });

  const localTimeLabel = validDate.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const fullLocal = validDate.toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'medium',
  });
  const fullTooltipDateTime = `${fullLocal} · TZ: ${tz} · UTC: ${createdAtUtc}`;

  return {
    id: item.id,
    category,
    eventType: item.eventType ?? item.reviewStatus,
    title,
    actorName,
    source,
    beforeValue: item.beforeValue ?? null,
    afterValue: item.afterValue ?? null,
    note: item.note ?? item.reviewNotes ?? item.reopenReason ?? null,
    createdAtUtc,
    timezone: tz,
    dateGroupKey: yyyyMmDd,
    dateGroupLabel,
    localTimeLabel,
    fullTooltipDateTime,
  };
}

export function matchesHistoryFilter(
  ev: NormalizedHistoryEvent,
  filter: HistoryFilterKey,
): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'reviews':
      return ev.category === 'review' || ev.category === 'back';
    case 'adjustments':
      return ev.category === 'adjust' || ev.category === 'leave';
    case 'system':
      return ev.category === 'system' || ev.category === 'punch';
  }
}

export function groupHistoryEventsByDate(
  events: NormalizedHistoryEvent[],
): Array<{ dateKey: string; dateLabel: string; items: NormalizedHistoryEvent[] }> {
  const sorted = [...events].sort(
    (a, b) => new Date(b.createdAtUtc).getTime() - new Date(a.createdAtUtc).getTime(),
  );

  const map = new Map<
    string,
    { dateKey: string; dateLabel: string; items: NormalizedHistoryEvent[] }
  >();
  for (const ev of sorted) {
    const existing = map.get(ev.dateGroupKey);
    if (existing) {
      existing.items.push(ev);
    } else {
      map.set(ev.dateGroupKey, {
        dateKey: ev.dateGroupKey,
        dateLabel: ev.dateGroupLabel,
        items: [ev],
      });
    }
  }
  return Array.from(map.values());
}

export function formatApprovalTimestamp(isoUtc?: string | null): string {
  if (!isoUtc) return 'just now';
  const d = new Date(isoUtc);
  if (Number.isNaN(d.getTime())) return String(isoUtc);
  return d.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
