import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { MonthlyReviewDrawer } from '../components/MonthlyReviewDrawer';
import { MonthlyReviewDailyCalendar } from '../components/MonthlyReviewDailyCalendar';
import { MonthlyReviewHistoryTimeline } from '../components/MonthlyReviewHistoryTimeline';
import {
  buildCompositionSegments,
  buildMonthCalendarSlots,
  canAdjustOrRegularizeDay,
  computeCalendarLegendCounts,
  computePayableAndLopDays,
  doesCalendarCellMatchLegend,
  getDrawerReviewStatusBadge,
  groupHistoryEventsByDate,
  matchesHistoryFilter,
  normalizeHistoryEvent,
} from '../utils/monthlyReviewDrawerUtils';
import type {
  MonthlySummaryDailyRecord,
  MonthlySummaryReviewHistoryItem,
  MonthlySummaryRow,
} from '../types/attendance.types';

function createSummary(overrides: Partial<MonthlySummaryRow> = {}): MonthlySummaryRow {
  return {
    id: 'sum_nov_01',
    tenantId: 'tenant_1',
    companyId: 'comp_1',
    employeeId: 'emp_1155',
    employeeName: 'Grace Hopper',
    employeeCode: 'EMP-1155',
    departmentName: 'Analytics Engineering',
    departmentId: 'dept_1',
    month: '2026-11',
    timezone: 'Asia/Kolkata',
    scheduledDays: 21,
    scheduledMinutes: 10080,
    presentDays: 12,
    absentDays: 4,
    leaveDays: 1,
    onDutyDays: 0,
    weeklyOffDays: 4,
    holidayDays: 0,
    actualWorkedMinutes: 5760,
    policyCreditedMinutes: 5760,
    actualWorkedHours: 96,
    policyCreditedHours: 96,
    lateOccurrences: 1,
    lateMinutes: 15,
    earlyExitOccurrences: 0,
    earlyExitMinutes: 0,
    unresolvedExceptions: 1,
    pendingCorrections: 0,
    processingIssues: 0,
    calculationState: 'calculated',
    reviewState: 'not_reviewed',
    payrollReadiness: 'needs_review',
    isLocked: false,
    version: 1,
    sourceFingerprint: 'fp_1',
    lastCalculatedAt: '2026-11-10T10:00:00Z',
    createdAt: '2026-11-01T10:00:00Z',
    updatedAt: '2026-11-10T10:00:00Z',
    ...overrides,
  };
}

function createDailyRecord(
  date: string,
  overrides: Partial<MonthlySummaryDailyRecord> = {},
): MonthlySummaryDailyRecord {
  return {
    date,
    dayOfWeek: 'monday',
    scheduledMinutes: 480,
    classification: 'present',
    actualWorkedMinutes: 480,
    policyCreditedMinutes: 480,
    onDutyMinutes: 0,
    isLate: false,
    lateMinutes: 0,
    isEarlyExit: false,
    earlyExitMinutes: 0,
    hasException: false,
    hasPendingRegularization: false,
    isLocked: false,
    isFuture: false,
    checkInTime: '09:00:00',
    checkOutTime: '18:00:00',
    source: 'Biometric',
    ...overrides,
  };
}

const noopAsync = async () => {};

describe('Monthly Review Drawer — Summary, Daily Calendar & Audit History', () => {
  describe('Pure Helpers & Calculations', () => {
    it('computes payable days, LOP days, and percentage segments cleanly', () => {
      const summary = createSummary({
        presentDays: 12,
        absentDays: 4,
        leaveDays: 1,
        weeklyOffDays: 4,
        holidayDays: 1,
      });

      const totals = computePayableAndLopDays(summary);
      expect(totals.payableDays).toBe(18);
      expect(totals.lopDays).toBe(4);

      const segments = buildCompositionSegments(summary);
      expect(segments.map((s) => s.key)).toEqual([
        'present',
        'leave',
        'weekly_off',
        'holiday',
        'absent',
      ]);
      const sumPct = segments.reduce((acc, s) => acc + s.widthPct, 0);
      expect(Math.round(sumPct)).toBe(100);
    });

    it('reconciles calendar legend counts with summary tab values and supports legend filtering', () => {
      const summary = createSummary({
        month: '2026-11',
        presentDays: 12,
        absentDays: 4,
        leaveDays: 1,
        weeklyOffDays: 4,
      });

      const days: MonthlySummaryDailyRecord[] = [
        createDailyRecord('2026-11-02', {
          classification: 'present',
          isLate: true,
          lateMinutes: 15,
          isWfh: true,
        }),
        createDailyRecord('2026-11-03', {
          classification: 'absent',
          isMissingPunch: true,
          checkInTime: '09:10:00',
          checkOutTime: null,
          actualWorkedMinutes: 0,
        }),
        createDailyRecord('2026-11-04', { classification: 'half_day' }),
        createDailyRecord('2026-11-05', { classification: 'pending', isFuture: true }),
      ];

      const slots = buildMonthCalendarSlots('2026-11', days, '2026-11-04');
      // Nov 1, 2026 is Sunday -> 0 leading empty slots, 30 days -> padded to 35 slots (5 weeks)
      expect(slots.length).toBe(35);

      const legend = computeCalendarLegendCounts('2026-11', slots, summary);
      expect(legend.find((l) => l.key === 'present')?.count).toBe(12);
      expect(legend.find((l) => l.key === 'absent')?.count).toBe(4);
      expect(legend.find((l) => l.key === 'weekly_off')?.count).toBe(4);
      expect(legend.find((l) => l.key === 'late')?.count).toBe(1);
      expect(legend.find((l) => l.key === 'half_day')?.count).toBe(1);

      const lateSlot = slots.find((s) => s.dateStr === '2026-11-02')!;
      const absentSlot = slots.find((s) => s.dateStr === '2026-11-03')!;
      const futureSlot = slots.find((s) => s.dateStr === '2026-11-05')!;
      expect(doesCalendarCellMatchLegend(lateSlot, 'late')).toBe(true);
      expect(doesCalendarCellMatchLegend(absentSlot, 'late')).toBe(false);
      expect(doesCalendarCellMatchLegend(futureSlot, 'pending')).toBe(true);
    });

    it('allows Adjust and Regularize only for Absent, Pending, or Missed punch days', () => {
      expect(
        canAdjustOrRegularizeDay(createDailyRecord('2026-11-02', { classification: 'absent' })),
      ).toBe(true);
      expect(
        canAdjustOrRegularizeDay(createDailyRecord('2026-11-03', { classification: 'pending' })),
      ).toBe(true);
      expect(
        canAdjustOrRegularizeDay(
          createDailyRecord('2026-11-04', { classification: 'present', isMissingPunch: true }),
        ),
      ).toBe(true);
      expect(
        canAdjustOrRegularizeDay(
          createDailyRecord('2026-11-05', { classification: 'present', isMissingPunch: false }),
        ),
      ).toBe(false);
      expect(
        canAdjustOrRegularizeDay(createDailyRecord('2026-11-06', { classification: 'on_leave' })),
      ).toBe(false);
      expect(
        canAdjustOrRegularizeDay(
          createDailyRecord('2026-11-07', { classification: 'weekly_off', isFuture: true }),
        ),
      ).toBe(false);
    });

    it('groups history events newest-first with UTC tooltip and matches filters', () => {
      const items: MonthlySummaryReviewHistoryItem[] = [
        {
          id: 'h1',
          reviewerUserId: 'usr_1',
          reviewerName: 'Priya HR',
          actorName: 'Priya HR',
          reviewStatus: 'reviewed',
          reviewedSummaryVersion: 1,
          createdAt: '2026-11-12T10:30:00.000Z',
          timezone: 'Asia/Kolkata',
          category: 'review',
          eventType: 'approved',
          title: 'Monthly attendance approved',
          source: 'Web',
          beforeValue: 'Pending',
          afterValue: 'Approved',
          note: 'Verified with manager',
        },
        {
          id: 'h2',
          reviewerUserId: 'emp_1',
          actorName: 'Grace Hopper',
          reviewStatus: 'not_reviewed',
          reviewedSummaryVersion: 1,
          createdAt: '2026-11-11T09:15:00.000Z',
          timezone: 'Asia/Kolkata',
          category: 'adjust',
          eventType: 'manual_adjustment',
          title: 'Manual adjustment',
          source: 'Manual',
          beforeValue: 'Absent',
          afterValue: 'Present',
          note: 'Missing punches verified',
        },
        {
          id: 'h3',
          reviewerUserId: 'system',
          actorName: 'Calculation Engine',
          reviewStatus: 'not_reviewed',
          reviewedSummaryVersion: 1,
          createdAt: '2026-11-11T08:00:00.000Z',
          timezone: 'Asia/Kolkata',
          category: 'system',
          eventType: 'recalculation',
          title: 'Monthly summary recalculated',
          source: 'System',
        },
      ];

      const normalized = items.map((i) => normalizeHistoryEvent(i, 'Asia/Kolkata'));
      expect(normalized[0]!.fullTooltipDateTime).toContain('UTC: 2026-11-12T10:30:00.000Z');
      expect(normalized[0]!.fullTooltipDateTime).toContain('TZ: Asia/Kolkata');

      expect(matchesHistoryFilter(normalized[0]!, 'reviews')).toBe(true);
      expect(matchesHistoryFilter(normalized[0]!, 'adjustments')).toBe(false);
      expect(matchesHistoryFilter(normalized[1]!, 'adjustments')).toBe(true);
      expect(matchesHistoryFilter(normalized[2]!, 'system')).toBe(true);

      const groups = groupHistoryEventsByDate(normalized);
      expect(groups.length).toBe(2);
      expect(groups[0]!.dateKey).toBe('2026-11-12');
      expect(groups[1]!.items.length).toBe(2);
    });

    it('derives accurate status badge metadata for Pending, Approved, Sent back, and Frozen', () => {
      expect(getDrawerReviewStatusBadge(createSummary({ reviewState: 'not_reviewed' })).label).toBe(
        'Pending review',
      );
      expect(getDrawerReviewStatusBadge(createSummary({ reviewState: 'reviewed' })).label).toBe(
        'Approved',
      );
      expect(
        getDrawerReviewStatusBadge(createSummary({ reviewState: 'needs_correction' })).label,
      ).toBe('Sent back');
      expect(getDrawerReviewStatusBadge(createSummary({ isLocked: true })).label).toBe('Frozen');
    });
  });

  describe('SSR Component Rendering (Summary, Calendar, History)', () => {
    it('renders Summary tab without duplicate name and with Hero card, LOP alert, 3 tiles, chips, and sticky footer', () => {
      const summary = createSummary();
      const html = renderToStaticMarkup(
        <MemoryRouter>
          <MonthlyReviewDrawer
            isOpen={true}
            onClose={() => {}}
            loading={false}
            summary={summary}
            activeTab="summary"
            onTabChange={() => {}}
            calendarMonth="2026-11"
            onChangeCalendarMonth={() => {}}
            days={[]}
            history={[
              {
                id: 'h1',
                reviewerUserId: 'sys',
                reviewStatus: 'not_reviewed',
                reviewedSummaryVersion: 1,
                createdAt: '2026-11-10T10:00:00Z',
                category: 'system',
                title: 'Monthly summary generated',
                source: 'System',
              },
            ]}
            hasPrevEmployee={true}
            hasNextEmployee={true}
            onPrevEmployee={() => {}}
            onNextEmployee={() => {}}
            onApprove={noopAsync}
            onSendBack={noopAsync}
            onAdjustDay={noopAsync}
            onRegularizeDay={noopAsync}
            onExportHistory={noopAsync}
          />
        </MemoryRouter>,
      );

      // Single visible occurrence of employee name in header (no duplicate)
      const visibleText = html.replace(/<[^>]+>/g, ' ');
      const nameOccurrences = visibleText.match(/Grace Hopper/g) ?? [];
      expect(nameOccurrences.length).toBe(1);

      expect(html).toContain('EMP-1155 · Analytics Engineering');
      expect(html).toContain('Pending review');
      expect(html).toContain('Monthly review · November 2026');
      expect(html).toContain('Previous employee');
      expect(html).toContain('Next employee');

      // Hero card + LOP alert + composition bar + 3 stat tiles
      expect(html).toContain('data-testid="payable-days-value">17<');
      expect(html).toContain('4 absent days will be marked as loss of pay.');
      expect(html).toContain('<svg');
      expect(html).toContain('Scheduled');
      expect(html).toContain('168h scheduled');
      expect(html).toContain('96h worked');
      expect(html).toContain('Verified with manager');
      expect(html).toContain('Missing punches');
      expect(html).toContain('Leave to be applied');

      // Tabs & sticky footer buttons
      expect(html).toContain('Daily breakdown');
      expect(html).toContain('History');
      expect(html).toContain('Close');
      expect(html).toContain('Send back');
      expect(html).toContain('Approve');
    });

    it('renders approved badge and approver metadata after approval', () => {
      const approvedSummary = createSummary({
        reviewState: 'reviewed',
        reviewedByUserId: 'usr_hr_01',
        reviewedByUserName: 'Priya HR',
        reviewedAt: '2026-11-26T10:15:00Z',
        reviewNotes: 'All verified',
      });

      const html = renderToStaticMarkup(
        <MemoryRouter>
          <MonthlyReviewDrawer
            isOpen={true}
            onClose={() => {}}
            loading={false}
            summary={approvedSummary}
            activeTab="summary"
            onTabChange={() => {}}
            calendarMonth="2026-11"
            onChangeCalendarMonth={() => {}}
            days={[]}
            history={[]}
            hasPrevEmployee={false}
            hasNextEmployee={false}
            onPrevEmployee={() => {}}
            onNextEmployee={() => {}}
            onApprove={noopAsync}
            onSendBack={noopAsync}
            onAdjustDay={noopAsync}
            onRegularizeDay={noopAsync}
            onExportHistory={noopAsync}
          />
        </MemoryRouter>,
      );

      expect(html).toContain('Approved by Priya HR');
      expect(html).toContain('Approved');
    });

    it('renders Daily breakdown calendar view with indicators and conditional Adjust/Regularize actions', () => {
      const summary = createSummary();
      const days: MonthlySummaryDailyRecord[] = [
        createDailyRecord('2026-11-02', {
          classification: 'present',
          isLate: true,
          lateMinutes: 20,
          isWfh: true,
          source: 'Web',
        }),
        createDailyRecord('2026-11-03', {
          classification: 'absent',
          isMissingPunch: true,
          checkInTime: '09:05:00',
          checkOutTime: null,
          actualWorkedMinutes: 0,
          source: 'Biometric',
        }),
      ];

      // Case A: Selected date is Absent + Missed punch -> Adjust and Regularize buttons rendered
      const absentSelectedHtml = renderToStaticMarkup(
        <MonthlyReviewDailyCalendar
          month="2026-11"
          onChangeMonth={() => {}}
          days={days}
          loading={false}
          summary={summary}
          isLocked={false}
          selectedDate="2026-11-03"
          onSelectDate={() => {}}
          onOpenAdjust={() => {}}
          onOpenRegularize={() => {}}
        />,
      );

      expect(absentSelectedHtml).toContain('November 2026');
      expect(absentSelectedHtml).toContain('Previous month');
      expect(absentSelectedHtml).toContain('Next month');
      expect(absentSelectedHtml).toContain('bezent-mr-cal-late-dot');
      expect(absentSelectedHtml).toContain('Work From Home');
      expect(absentSelectedHtml).toContain('has-missed-punch');
      expect(absentSelectedHtml).toContain('Adjust');
      expect(absentSelectedHtml).toContain('Regularize');

      // Case B: Selected date is Present without missed punch -> Adjust and Regularize omitted
      const presentSelectedHtml = renderToStaticMarkup(
        <MonthlyReviewDailyCalendar
          month="2026-11"
          onChangeMonth={() => {}}
          days={days}
          loading={false}
          summary={summary}
          isLocked={false}
          selectedDate="2026-11-02"
          onSelectDate={() => {}}
          onOpenAdjust={() => {}}
          onOpenRegularize={() => {}}
        />,
      );

      expect(presentSelectedHtml).toContain('data-testid="calendar-selected-detail"');
      expect(presentSelectedHtml).not.toContain('>Adjust<');
      expect(presentSelectedHtml).not.toContain('>Regularize<');
    });

    it('renders History audit timeline with pinned approval, diff chips, quote block, source pills, exports, and empty state', () => {
      const approvedSummary = createSummary({
        reviewState: 'reviewed',
        reviewedByUserName: 'Priya HR',
        reviewedAt: '2026-11-26T10:15:00Z',
        reviewNotes: 'Payroll verified',
      });

      const history: MonthlySummaryReviewHistoryItem[] = [
        {
          id: 'ev_1',
          reviewerUserId: 'usr_hr_01',
          actorName: 'Priya HR',
          reviewStatus: 'reviewed',
          reviewedSummaryVersion: 1,
          createdAt: '2026-11-26T10:15:00.000Z',
          timezone: 'Asia/Kolkata',
          category: 'review',
          eventType: 'approved',
          title: 'Monthly attendance approved',
          source: 'Web',
          beforeValue: 'Pending review',
          afterValue: 'Approved',
          note: 'Payroll verified',
        },
        {
          id: 'ev_2',
          reviewerUserId: 'system',
          actorName: 'Biometric Device #3',
          reviewStatus: 'not_reviewed',
          reviewedSummaryVersion: 1,
          createdAt: '2026-11-25T09:00:00.000Z',
          timezone: 'Asia/Kolkata',
          category: 'punch',
          eventType: 'punch',
          title: 'Punch IN recorded',
          source: 'Biometric',
        },
      ];

      const html = renderToStaticMarkup(
        <MonthlyReviewHistoryTimeline
          summary={approvedSummary}
          history={history}
          onExport={() => {}}
        />,
      );

      expect(html).toContain('data-testid="pinned-approval-entry"');
      expect(html).toContain('Approved by Priya HR');
      expect(html).toContain('All');
      expect(html).toContain('Reviews');
      expect(html).toContain('Adjustments');
      expect(html).toContain('System');
      expect(html).toContain('CSV');
      expect(html).toContain('PDF');
      expect(html).toContain('bezent-mr-source-pill--biometric');
      expect(html).toContain('Pending review');
      expect(html).toContain('<del class="bezent-mr-hist-diff-old">Pending review</del>');
      expect(html).toContain('<strong class="bezent-mr-hist-diff-new">Approved</strong>');
      expect(html).toContain(
        '<blockquote class="bezent-mr-hist-note">Payroll verified</blockquote>',
      );

      // Empty history shows expected empty message
      const emptyHtml = renderToStaticMarkup(
        <MonthlyReviewHistoryTimeline summary={createSummary()} history={[]} onExport={() => {}} />,
      );
      expect(emptyHtml).toContain('No history for this filter');
    });
  });
});
