import React, { useMemo, useRef, useState } from 'react';
import { Badge, Button, LoadingState } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { getAttendanceStatusConfig } from '../utils/attendanceStatusConfig';
import {
  buildMonthCalendarSlots,
  canAdjustOrRegularizeDay,
  computeCalendarLegendCounts,
  doesCalendarCellMatchLegend,
  formatMinutesToHours,
  formatMonthTitle,
  formatSummaryDays,
  shiftYearMonth,
  type DailyCalendarLegendKey,
} from '../utils/monthlyReviewDrawerUtils';
import type { MonthlySummaryDailyRecord, MonthlySummaryRow } from '../types/attendance.types';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface MonthlyReviewDailyCalendarProps {
  month: string;
  onChangeMonth: (nextMonth: string) => void;
  days: MonthlySummaryDailyRecord[];
  loading: boolean;
  summary: MonthlySummaryRow;
  isLocked: boolean;
  selectedDate: string | null;
  onSelectDate: (dateStr: string, record: MonthlySummaryDailyRecord) => void;
  onOpenAdjust: (record: MonthlySummaryDailyRecord) => void;
  onOpenRegularize: (record: MonthlySummaryDailyRecord) => void;
}

export const MonthlyReviewDailyCalendar: React.FC<MonthlyReviewDailyCalendarProps> = ({
  month,
  onChangeMonth,
  days,
  loading,
  summary,
  isLocked,
  selectedDate,
  onSelectDate,
  onOpenAdjust,
  onOpenRegularize,
}) => {
  const [activeLegend, setActiveLegend] = useState<DailyCalendarLegendKey | null>(null);
  const cellRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const slots = useMemo(() => buildMonthCalendarSlots(month, days), [month, days]);

  const daySlots = useMemo(
    () =>
      slots.filter((s): s is typeof s & { dateStr: string; record: MonthlySummaryDailyRecord } =>
        Boolean(s.type === 'day' && s.dateStr && s.record),
      ),
    [slots],
  );

  const legendItems = useMemo(
    () => computeCalendarLegendCounts(month, slots, summary),
    [month, slots, summary],
  );

  const selectedSlot = useMemo(() => {
    if (selectedDate) {
      const found = daySlots.find((s) => s.dateStr === selectedDate);
      if (found) return found;
    }
    return daySlots.find((s) => s.isToday) ?? daySlots[0] ?? null;
  }, [daySlots, selectedDate]);

  const handleCellKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, currentDate: string) => {
    const idx = daySlots.findIndex((s) => s.dateStr === currentDate);
    if (idx === -1) return;

    let nextIdx = -1;
    if (e.key === 'ArrowRight') nextIdx = Math.min(daySlots.length - 1, idx + 1);
    else if (e.key === 'ArrowLeft') nextIdx = Math.max(0, idx - 1);
    else if (e.key === 'ArrowDown') nextIdx = Math.min(daySlots.length - 1, idx + 7);
    else if (e.key === 'ArrowUp') nextIdx = Math.max(0, idx - 7);
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = daySlots.length - 1;

    if (nextIdx >= 0 && nextIdx !== idx) {
      e.preventDefault();
      const target = daySlots[nextIdx];
      if (target) {
        onSelectDate(target.dateStr, target.record);
        cellRefs.current[target.dateStr]?.focus();
      }
    }
  };

  const selectedRecord = selectedSlot?.record ?? null;
  const selectedStatusMeta = selectedRecord
    ? getAttendanceStatusConfig(
        selectedRecord.isMissingPunch && selectedRecord.classification === 'absent'
          ? 'missing_punch'
          : selectedRecord.isWfh && selectedRecord.classification === 'present'
            ? 'work_from_home'
            : selectedRecord.classification,
      )
    : null;
  const showActionButtons = !isLocked && canAdjustOrRegularizeDay(selectedRecord);

  return (
    <div className="bezent-mr-cal-wrap" data-testid="monthly-review-calendar">
      {/* 1. Month Header with Prev/Next Arrows */}
      <div className="bezent-mr-cal-header">
        <button
          type="button"
          className="bezent-mr-cal-nav-btn"
          aria-label="Previous month"
          onClick={() => onChangeMonth(shiftYearMonth(month, -1))}
        >
          <BezentIcon name="chevronLeft" size={16} />
        </button>
        <span className="bezent-mr-cal-month-title">{formatMonthTitle(month)}</span>
        <button
          type="button"
          className="bezent-mr-cal-nav-btn"
          aria-label="Next month"
          onClick={() => onChangeMonth(shiftYearMonth(month, 1))}
        >
          <BezentIcon name="chevronRight" size={16} />
        </button>
      </div>

      {/* 2. Legend Chips with Counts matching Summary tab */}
      <div className="bezent-mr-cal-legend" role="group" aria-label="Calendar status legend">
        {legendItems.map((item) => {
          const isActive = activeLegend === item.key;
          return (
            <button
              key={item.key}
              type="button"
              aria-pressed={isActive}
              className={`bezent-mr-cal-legend-chip ${item.toneClass} ${isActive ? 'is-active' : ''}`}
              onClick={() => setActiveLegend((prev) => (prev === item.key ? null : item.key))}
            >
              <span className={`bezent-mr-cal-legend-dot ${item.toneClass}`} aria-hidden="true" />
              <span>{item.label}</span>
              <span className="bezent-mr-cal-legend-count">{formatSummaryDays(item.count)}</span>
            </button>
          );
        })}
      </div>

      {/* 3. 7-Column Calendar Grid (Sun-Sat, 54px height, 8px radius, 4px gap) */}
      {loading ? (
        <LoadingState label="Loading calendar breakdown..." />
      ) : (
        <div className="bezent-mr-cal-grid-wrap">
          <div className="bezent-mr-cal-weekdays" role="row">
            {WEEKDAYS.map((wd, idx) => (
              <div
                key={wd}
                role="columnheader"
                className={`bezent-mr-cal-weekday ${idx === 0 || idx === 6 ? 'is-weekend' : ''}`}
              >
                {wd}
              </div>
            ))}
          </div>

          <div
            className="bezent-mr-cal-grid"
            role="grid"
            aria-label={`${formatMonthTitle(month)} attendance calendar`}
          >
            {slots.map((slot, index) => {
              if (slot.type === 'empty' || !slot.dateStr || !slot.record) {
                return (
                  <div
                    key={`empty-${index}`}
                    aria-hidden="true"
                    className={`bezent-mr-cal-cell is-empty ${slot.isWeekend ? 'is-weekend' : ''}`}
                  />
                );
              }

              const rec = slot.record;
              const isSelected = selectedSlot?.dateStr === slot.dateStr;
              const isFuture = Boolean(slot.isFuture);
              const isScheduledLeaveOrHoliday =
                rec.classification === 'on_leave' || rec.classification === 'holiday';
              const showAsPendingFuture = isFuture && !isScheduledLeaveOrHoliday;
              const isLate = Boolean(rec.isLate && !isFuture);
              const isWfh = Boolean(rec.isWfh && !isFuture);
              const isMissed = Boolean(
                !isFuture &&
                (rec.isMissingPunch ||
                  rec.classification === 'missing_punch' ||
                  rec.classification === 'incomplete'),
              );

              const statusMeta = getAttendanceStatusConfig(
                isMissed && rec.classification === 'absent' ? 'missing_punch' : rec.classification,
              );

              const isLegendMatched = activeLegend
                ? doesCalendarCellMatchLegend(slot, activeLegend)
                : true;
              const isDimmed = Boolean(activeLegend && !isLegendMatched);

              const inDisplay = rec.checkInTime ? rec.checkInTime.slice(0, 5) : '—';
              const outDisplay = rec.checkOutTime ? rec.checkOutTime.slice(0, 5) : '—';
              const hrsDisplay =
                rec.actualWorkedMinutes > 0
                  ? formatMinutesToHours(rec.actualWorkedMinutes)
                  : '0h 0m';
              const tooltipText = showAsPendingFuture
                ? `${slot.dateStr} · Upcoming`
                : isFuture && isScheduledLeaveOrHoliday
                  ? `${slot.dateStr} · ${statusMeta.label}`
                  : `${slot.dateStr} · ${statusMeta.label} | In: ${inDisplay} · Out: ${outDisplay} · Hours: ${hrsDisplay}`;

              return (
                <button
                  key={slot.dateStr}
                  ref={(el) => {
                    cellRefs.current[slot.dateStr!] = el;
                  }}
                  type="button"
                  role="gridcell"
                  aria-selected={isSelected}
                  aria-label={tooltipText}
                  title={tooltipText}
                  tabIndex={isSelected ? 0 : -1}
                  className={[
                    'bezent-mr-cal-cell',
                    slot.isWeekend ? 'is-weekend' : '',
                    slot.isToday ? 'is-today' : '',
                    showAsPendingFuture ? 'is-future' : statusMeta.calendarClass,
                    isMissed ? 'has-missed-punch' : '',
                    isSelected ? 'is-selected' : '',
                    isDimmed ? 'is-dimmed' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  onClick={() => onSelectDate(slot.dateStr!, rec)}
                  onKeyDown={(e) => handleCellKeyDown(e, slot.dateStr!)}
                >
                  <span className="bezent-mr-cal-cell__num">{slot.dayNumber}</span>
                  {isLate && (
                    <span
                      className="bezent-mr-cal-late-dot"
                      aria-label={`Late by ${rec.lateMinutes} minutes`}
                    />
                  )}
                  {!showAsPendingFuture && (
                    <span className="bezent-mr-cal-cell__code-row">
                      <span className="bezent-mr-cal-cell__code">{statusMeta.code}</span>
                      {isWfh && (
                        <BezentIcon
                          name="home"
                          size={12}
                          className="bezent-mr-cal-cell__wfh-icon"
                          aria-label="Work From Home"
                        />
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Selected Date Detail Card */}
      {selectedSlot && selectedRecord && selectedStatusMeta && (
        <div className="bezent-mr-cal-detail" data-testid="calendar-selected-detail">
          <div className="bezent-mr-cal-detail__top">
            <div className="bezent-mr-cal-detail__date-wrap">
              <strong>
                {new Date(`${selectedSlot.dateStr}T00:00:00`).toLocaleDateString('en-US', {
                  weekday: 'short',
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </strong>
              <Badge variant={selectedStatusMeta.variant}>{selectedStatusMeta.label}</Badge>
              {selectedRecord.isWfh && <Badge variant="info">WFH</Badge>}
              {selectedRecord.isLate && (
                <Badge variant="warning">Late ({selectedRecord.lateMinutes}m)</Badge>
              )}
              {selectedRecord.isMissingPunch && <Badge variant="danger">Missed punch</Badge>}
            </div>

            {showActionButtons && (
              <div className="bezent-mr-cal-detail__actions">
                <Button variant="outline" size="sm" onClick={() => onOpenAdjust(selectedRecord)}>
                  Adjust
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => onOpenRegularize(selectedRecord)}
                >
                  Regularize
                </Button>
              </div>
            )}
          </div>

          <div className="bezent-mr-cal-detail__metrics">
            <div className="bezent-mr-cal-metric">
              <span className="bezent-mr-cal-metric__label">In</span>
              <strong className="bezent-mr-cal-metric__val">
                {selectedRecord.checkInTime ? selectedRecord.checkInTime.slice(0, 5) : '—'}
              </strong>
            </div>
            <div className="bezent-mr-cal-metric">
              <span className="bezent-mr-cal-metric__label">Out</span>
              <strong className="bezent-mr-cal-metric__val">
                {selectedRecord.checkOutTime ? selectedRecord.checkOutTime.slice(0, 5) : '—'}
              </strong>
            </div>
            <div className="bezent-mr-cal-metric">
              <span className="bezent-mr-cal-metric__label">Hours</span>
              <strong className="bezent-mr-cal-metric__val">
                {selectedRecord.actualWorkedMinutes > 0
                  ? formatMinutesToHours(selectedRecord.actualWorkedMinutes)
                  : '—'}
              </strong>
            </div>
            <div className="bezent-mr-cal-metric">
              <span className="bezent-mr-cal-metric__label">Source</span>
              <strong className="bezent-mr-cal-metric__val">
                {selectedRecord.source || 'System'}
              </strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default MonthlyReviewDailyCalendar;
