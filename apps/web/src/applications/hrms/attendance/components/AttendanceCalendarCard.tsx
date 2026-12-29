import React, { useEffect, useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardHeader, CardTitle, Button } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { fetchShiftRosterSettings } from '../api/attendanceApi';
import type { AttendanceOverviewKpis } from '../types/attendance.types';

function buildWorkingDayOffMap(workingDays?: string[] | null): Map<number, string[]> | null {
  if (!workingDays || workingDays.length === 0) return null;
  const dayMap: Record<string, number> = {
    sunday: 0,
    sun: 0,
    monday: 1,
    mon: 1,
    tuesday: 2,
    tue: 2,
    wednesday: 3,
    wed: 3,
    thursday: 4,
    thu: 4,
    friday: 5,
    fri: 5,
    saturday: 6,
    sat: 6,
  };
  const legacyOff: Record<string, string[]> = {
    '2nd_4th_off': ['2', '4'],
    '1st_3rd_off': ['1', '3'],
    '1st_last_off': ['1', 'last'],
    '2nd_last_off': ['2', 'last'],
    last_off: ['last'],
  };
  const map = new Map<number, string[]>();
  for (const token of workingDays) {
    const parts = token.trim().toLowerCase().split(':');
    const idx = dayMap[parts[0] ?? ''];
    if (idx === undefined) continue;
    let offWeeks: string[] = [];
    if (parts.length >= 2) {
      const rule = parts[1]!;
      if (legacyOff[rule]) offWeeks = legacyOff[rule]!;
      else if (rule === 'off' && parts[2]) {
        offWeeks = parts[2]
          .split(',')
          .map((p) => p.trim())
          .filter(Boolean);
      } else if (rule.startsWith('custom_off_')) {
        offWeeks = rule
          .slice('custom_off_'.length)
          .split('_')
          .map((p) => p.trim())
          .filter(Boolean);
      }
    }
    map.set(idx, offWeeks);
  }
  return map.size > 0 ? map : null;
}

function isDateWeekOff(
  dayNum: number,
  dayOfWeek: number,
  daysInMonth: number,
  offMap: Map<number, string[]> | null,
): boolean {
  if (!offMap) return dayOfWeek === 0 || dayOfWeek === 6;
  const offWeeks = offMap.get(dayOfWeek);
  if (offWeeks === undefined) return true;
  if (offWeeks.length === 0) return false;
  const nth = Math.floor((dayNum - 1) / 7) + 1;
  const isLast = dayNum + 7 > daysInMonth;
  return offWeeks.includes(String(nth)) || (isLast && offWeeks.includes('last'));
}

export interface AttendanceCalendarCardProps {
  overviewData?: AttendanceOverviewKpis | null;
  loading?: boolean;
}

interface CalendarDayAttendance {
  dayNum: number;
  dateIso: string;
  isWeekend: boolean;
  isToday: boolean;
  isFuture: boolean;
  presentPct: number;
  absentPct: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  totalCount: number;
  status: 'high' | 'mid' | 'low' | 'today' | 'future' | 'weekend';
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const AttendanceCalendarCard: React.FC<AttendanceCalendarCardProps> = ({
  overviewData,
  loading = false,
}) => {
  const navigate = useNavigate();

  // Active month state
  const [viewDate, setViewDate] = useState<Date>(() => new Date());
  const [selectedDay, setSelectedDay] = useState<number>(() => new Date().getDate());
  const [companyWorkingDays, setCompanyWorkingDays] = useState<string[] | null>(null);

  useEffect(() => {
    let active = true;
    fetchShiftRosterSettings()
      .then((res) => {
        if (!active) return;
        const days = res?.shifts?.[0]?.workingDays;
        if (Array.isArray(days) && days.length > 0) {
          setCompanyWorkingDays(days);
        }
      })
      .catch(() => {
        // Fallback to Sat/Sun when settings unavailable
      });
    return () => {
      active = false;
    };
  }, []);

  const workingDayOffMap = useMemo(
    () => buildWorkingDayOffMap(companyWorkingDays),
    [companyWorkingDays],
  );

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  const monthLabel = useMemo(() => {
    return viewDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  }, [viewDate]);

  // Calendar math
  const daysInMonth = useMemo(() => new Date(year, month + 1, 0).getDate(), [year, month]);
  const firstDayIndex = useMemo(() => new Date(year, month, 1).getDay(), [year, month]);

  const handlePrevMonth = () => {
    setViewDate((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
    setSelectedDay(1);
  };

  const handleNextMonth = () => {
    setViewDate((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
    setSelectedDay(1);
  };

  const handleToday = () => {
    const now = new Date();
    setViewDate(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedDay(now.getDate());
  };

  const today = useMemo(() => new Date(), []);
  const isCurrentMonth = today.getFullYear() === year && today.getMonth() === month;
  const todayDateNum = today.getDate();

  // Count working days vs weekends
  const { workingDays, weekendDays } = useMemo(() => {
    let work = 0;
    let weekend = 0;
    for (let d = 1; d <= daysInMonth; d++) {
      const dayOfWeek = (firstDayIndex + d - 1) % 7;
      if (isDateWeekOff(d, dayOfWeek, daysInMonth, workingDayOffMap)) {
        weekend++;
      } else {
        work++;
      }
    }
    return { workingDays: work, weekendDays: weekend };
  }, [daysInMonth, firstDayIndex, workingDayOffMap]);

  // Selected date details
  const selectedDayOfWeek = (firstDayIndex + selectedDay - 1) % 7;
  const isSelectedWeekend = isDateWeekOff(
    selectedDay,
    selectedDayOfWeek,
    daysInMonth,
    workingDayOffMap,
  );

  // Precompute attendance metrics for each calendar date box
  const daysData = useMemo<CalendarDayAttendance[]>(() => {
    const list: CalendarDayAttendance[] = [];
    const totalEligible = overviewData?.expectedCount ?? 0;
    const now = new Date();
    const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    for (let i = 1; i <= daysInMonth; i++) {
      const dayOfWeek = (firstDayIndex + i - 1) % 7;
      const isWeekend = isDateWeekOff(i, dayOfWeek, daysInMonth, workingDayOffMap);
      const dateObj = new Date(year, month, i);
      const isToday = isCurrentMonth && i === todayDateNum;
      const isFuture = dateObj.getTime() > todayZero;
      const dateIso = `${year}-${String(month + 1).padStart(2, '0')}-${String(i).padStart(2, '0')}`;

      if (isWeekend) {
        list.push({
          dayNum: i,
          dateIso,
          isWeekend: true,
          isToday,
          isFuture,
          presentPct: 0,
          absentPct: 0,
          presentCount: 0,
          absentCount: 0,
          lateCount: 0,
          totalCount: 0,
          status: 'weekend',
        });
        continue;
      }

      if (isFuture) {
        list.push({
          dayNum: i,
          dateIso,
          isWeekend: false,
          isToday,
          isFuture: true,
          presentPct: 0,
          absentPct: 0,
          presentCount: 0,
          absentCount: 0,
          lateCount: 0,
          totalCount: totalEligible,
          status: 'future',
        });
        continue;
      }

      // Check if day has data in trends.items or recentTrends
      const trendItem = overviewData?.trends?.items?.find((t) => t.date === dateIso);
      const recentItem = overviewData?.recentTrends?.find((t) => t.date === dateIso);
      let pres = 0;
      let presentCount = 0;
      let absentCount = 0;
      let lateCount = 0;
      const dayTotal = totalEligible;

      if (isToday) {
        presentCount = overviewData?.presentCount ?? 0;
        absentCount = overviewData?.absentCount ?? Math.max(0, dayTotal - presentCount);
        lateCount = overviewData?.lateCount ?? 0;
        pres = dayTotal > 0 ? Math.round((presentCount / dayTotal) * 100) : 0;
      } else if (trendItem) {
        const scheduled =
          trendItem.scheduledHeadcount ?? trendItem.scheduledDayEquivalents ?? dayTotal;
        presentCount = Math.round(
          trendItem.presentHeadcount ?? trendItem.presentEquivalentDays ?? 0,
        );
        absentCount = Math.round(
          trendItem.absentEquivalentDays ?? Math.max(0, scheduled - presentCount),
        );
        lateCount = Math.round(trendItem.lateOccurrences ?? 0);
        pres =
          trendItem.attendanceRate !== null && trendItem.attendanceRate !== undefined
            ? Math.round(trendItem.attendanceRate)
            : scheduled > 0
              ? Math.round((presentCount / scheduled) * 100)
              : 0;
      } else if (recentItem && recentItem.present + recentItem.absent > 0) {
        const total = recentItem.present + recentItem.absent;
        pres = Math.min(100, Math.max(0, Math.round((recentItem.present / total) * 100)));
        presentCount = recentItem.present;
        absentCount = recentItem.absent;
        lateCount = recentItem.late ?? 0;
      } else {
        // Truthful: No records logged for this past workday
        presentCount = 0;
        absentCount = 0;
        lateCount = 0;
        pres = 0;
      }

      const status: CalendarDayAttendance['status'] = isToday
        ? 'today'
        : pres >= 90
          ? 'high'
          : pres >= 75
            ? 'mid'
            : 'low';

      list.push({
        dayNum: i,
        dateIso,
        isWeekend: false,
        isToday,
        isFuture: false,
        presentPct: pres,
        absentPct: Math.max(0, 100 - pres),
        presentCount,
        absentCount,
        lateCount,
        totalCount: dayTotal,
        status,
      });
    }

    return list;
  }, [
    daysInMonth,
    firstDayIndex,
    year,
    month,
    isCurrentMonth,
    todayDateNum,
    overviewData,
    workingDayOffMap,
  ]);

  // Selected date presence and absence rates
  const selectedDayData = useMemo<CalendarDayAttendance>(() => {
    return (
      daysData[selectedDay - 1] ?? {
        dayNum: selectedDay,
        dateIso: `${year}-${String(month + 1).padStart(2, '0')}-${String(selectedDay).padStart(2, '0')}`,
        isWeekend: isSelectedWeekend,
        isToday: isCurrentMonth && selectedDay === todayDateNum,
        isFuture: false,
        presentPct: Math.round(overviewData?.attendanceRate ?? 0),
        absentPct: Math.max(0, 100 - Math.round(overviewData?.attendanceRate ?? 0)),
        presentCount: overviewData?.presentCount ?? 0,
        absentCount: overviewData?.absentCount ?? 0,
        lateCount: overviewData?.lateCount ?? 0,
        totalCount: overviewData?.expectedCount ?? 0,
        status: isSelectedWeekend
          ? 'weekend'
          : isCurrentMonth && selectedDay === todayDateNum
            ? 'today'
            : (overviewData?.attendanceRate ?? 0) >= 90
              ? 'high'
              : 'low',
      }
    );
  }, [
    daysData,
    selectedDay,
    year,
    month,
    isSelectedWeekend,
    isCurrentMonth,
    todayDateNum,
    overviewData,
  ]);

  const presentPercent = selectedDayData.presentPct;
  const absentPercent = selectedDayData.absentPct;

  return (
    <Card className="bezent-att-cal-card">
      <CardHeader className="bezent-att-cal-header">
        <div className="bezent-att-cal-title-group">
          <div className="bezent-att-cal-icon">
            <BezentIcon name="calendar" size={16} />
          </div>
          <div>
            <CardTitle className="bezent-att-cal-title">Attendance Calendar</CardTitle>
          </div>
        </div>

        {/* Month Navigation Controls */}
        <div className="bezent-att-cal-nav">
          <div className="bezent-att-cal-nav-pill">
            <button
              type="button"
              className="bezent-att-cal-nav-btn"
              onClick={handlePrevMonth}
              title="Previous Month"
              aria-label="Previous Month"
            >
              <BezentIcon name="chevronLeft" size={13} />
            </button>
            <span className="bezent-att-cal-month-label">{monthLabel}</span>
            <button
              type="button"
              className="bezent-att-cal-nav-btn"
              onClick={handleNextMonth}
              title="Next Month"
              aria-label="Next Month"
            >
              <BezentIcon name="chevronRight" size={13} />
            </button>
          </div>
          {!isCurrentMonth && (
            <Button
              variant="secondary"
              size="sm"
              className="bezent-att-cal-today-btn"
              onClick={handleToday}
            >
              Today
            </Button>
          )}
        </div>
      </CardHeader>

      <div className="bezent-att-cal-body">
        {loading ? (
          <div className="bezent-att-cal-skeleton">
            <div className="bezent-att-cal-skeleton-grid" />
          </div>
        ) : (
          <>
            {/* 7-Column Calendar Grid */}
            <div className="bezent-att-cal-grid" role="grid" aria-label="Attendance Calendar">
              {/* Weekday headers */}
              {WEEKDAY_NAMES.map((name, i) => {
                const isWeekendCol = i === 0 || i === 6;
                return (
                  <div
                    key={name}
                    className={`bezent-att-cal-weekday ${isWeekendCol ? 'is-weekend-col' : ''}`}
                    role="columnheader"
                  >
                    {name}
                  </div>
                );
              })}

              {/* Blank leading days */}
              {Array.from({ length: firstDayIndex }).map((_, i) => (
                <div key={`blank-${i}`} className="bezent-att-cal-day is-empty" role="gridcell" />
              ))}

              {/* Days in Month */}
              {daysData.map((day) => {
                const isSelected = day.dayNum === selectedDay;

                return (
                  <button
                    key={day.dayNum}
                    type="button"
                    role="gridcell"
                    aria-selected={isSelected}
                    className={`bezent-att-cal-day is-status-${day.status} ${
                      day.isWeekend ? 'is-weekend' : ''
                    } ${day.isToday ? 'is-today' : ''} ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => setSelectedDay(day.dayNum)}
                    title={`Day ${day.dayNum}: ${
                      day.isWeekend
                        ? 'Weekend / Off'
                        : day.isFuture
                          ? 'Scheduled Shift'
                          : `${day.presentPct}% Present · ${day.absentPct}% Absent`
                    }`}
                  >
                    {/* Hover Tooltip: Detailed Breakdown on hover */}
                    <div
                      className="bezent-att-cal-day-hover-tooltip"
                      role="tooltip"
                      aria-hidden="true"
                    >
                      <div className="bezent-att-cal-tooltip-header">
                        {new Date(year, month, day.dayNum).toLocaleDateString('en-US', {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </div>
                      {day.isWeekend ? (
                        <div className="bezent-att-cal-tooltip-off">
                          Weekly Off / Non-Working Day
                        </div>
                      ) : day.isFuture ? (
                        <div className="bezent-att-cal-tooltip-plan">
                          <span>{day.totalCount} Employees Scheduled</span>
                          <span>Shift Plan Rostered</span>
                        </div>
                      ) : (
                        <div className="bezent-att-cal-tooltip-stats">
                          {day.presentCount === 0 && day.absentCount === 0 ? (
                            <div className="bezent-att-cal-tooltip-plan">
                              <span>No attendance activity recorded</span>
                              <span>0 check-ins logged</span>
                            </div>
                          ) : (
                            <>
                              <div className="bezent-att-cal-tooltip-row">
                                <span className="bezent-att-cal-tooltip-dot is-present" />
                                <span className="bezent-att-cal-tooltip-key">Present:</span>
                                <strong className="bezent-att-cal-tooltip-val is-present">
                                  {day.presentCount} ({day.presentPct}%)
                                </strong>
                              </div>
                              <div className="bezent-att-cal-tooltip-row">
                                <span className="bezent-att-cal-tooltip-dot is-absent" />
                                <span className="bezent-att-cal-tooltip-key">Absent:</span>
                                <strong className="bezent-att-cal-tooltip-val is-absent">
                                  {day.absentCount} ({day.absentPct}%)
                                </strong>
                              </div>
                              {day.lateCount > 0 && (
                                <div className="bezent-att-cal-tooltip-row">
                                  <span className="bezent-att-cal-tooltip-dot is-late" />
                                  <span className="bezent-att-cal-tooltip-key">Late:</span>
                                  <strong className="bezent-att-cal-tooltip-val is-late">
                                    {day.lateCount}
                                  </strong>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Top row: Date Number and Today Tag */}
                    <div className="bezent-att-cal-day-top">
                      <span className="bezent-att-cal-day-num">{day.dayNum}</span>
                      {day.isToday && <span className="bezent-att-cal-day-today-tag">Today</span>}
                    </div>

                    {/* Radial Donut Progress Ring */}
                    <div className="bezent-att-cal-ring-wrap" aria-hidden="true">
                      <svg viewBox="0 0 36 36" className="bezent-att-cal-ring-svg">
                        {/* Background track circle */}
                        <circle
                          cx="18"
                          cy="18"
                          r="15.9155"
                          fill="none"
                          className="bezent-att-cal-ring-track"
                          strokeWidth="3.2"
                        />
                        {/* Progress ring or dashed future ring */}
                        {day.isWeekend ? null : day.isFuture ? (
                          <circle
                            cx="18"
                            cy="18"
                            r="15.9155"
                            fill="none"
                            className="bezent-att-cal-ring-future"
                            strokeWidth="2.5"
                            strokeDasharray="4, 4"
                            transform="rotate(-90 18 18)"
                          />
                        ) : (
                          <circle
                            cx="18"
                            cy="18"
                            r="15.9155"
                            fill="none"
                            className={`bezent-att-cal-ring-fill is-${day.status}`}
                            strokeWidth="3.4"
                            strokeDasharray={`${Math.min(100, Math.max(0, day.presentPct))}, 100`}
                            strokeDashoffset="0"
                            strokeLinecap="round"
                            transform="rotate(-90 18 18)"
                          />
                        )}
                      </svg>
                      <span className={`bezent-att-cal-ring-label is-${day.status}`}>
                        {day.isWeekend
                          ? 'Off'
                          : day.isFuture
                            ? 'Plan'
                            : day.isToday
                              ? 'Live'
                              : `${day.presentPct}%`}
                      </span>
                    </div>

                    {/* Micro Subtitle Label */}
                    <span className={`bezent-att-cal-sublabel is-${day.status}`}>
                      {day.isWeekend
                        ? 'Weekend'
                        : day.isFuture
                          ? 'Scheduled'
                          : day.isToday
                            ? `${day.presentCount} In Now`
                            : day.presentCount === 0 && day.absentCount === 0
                              ? 'No Data'
                              : `${day.presentCount} Present`}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* Selected Date Summary Banner */}
            <div className="bezent-att-cal-selected-strip">
              <div className="bezent-att-cal-selected-left">
                <div className="bezent-att-cal-selected-date-wrap">
                  <span className="bezent-att-cal-selected-date">
                    {viewDate.toLocaleDateString('en-US', { month: 'short' })} {selectedDay}, {year}
                  </span>
                  {selectedDayData.isToday && (
                    <span className="bezent-att-cal-selected-today-badge">Today</span>
                  )}
                </div>
                <span className="bezent-att-cal-selected-tag">
                  {isSelectedWeekend
                    ? 'Weekend / Weekly Off'
                    : selectedDayData.isFuture
                      ? 'Scheduled Workday · Shift Plan'
                      : 'Scheduled Workday · Shift Active'}
                </span>
              </div>

              <div className="bezent-att-cal-selected-right">
                {isSelectedWeekend ? (
                  <span className="bezent-att-cal-rate-pill is-weekend">Off-Duty / Weekend</span>
                ) : selectedDayData.isFuture ? (
                  <span className="bezent-att-cal-rate-pill is-future">
                    {selectedDayData.totalCount} Rostered
                  </span>
                ) : (
                  <div
                    className="bezent-att-cal-selected-metrics"
                    role="group"
                    aria-label={`Attendance rates: ${presentPercent}% Present, ${absentPercent}% Absent`}
                  >
                    {/* Micro Radial Ring for Selected Date */}
                    <div className="bezent-att-cal-selected-ring" aria-hidden="true">
                      <svg viewBox="0 0 36 36" className="bezent-att-cal-ring-svg">
                        <circle
                          cx="18"
                          cy="18"
                          r="15.9155"
                          fill="none"
                          className="bezent-att-cal-ring-track"
                          strokeWidth="3.5"
                        />
                        <circle
                          cx="18"
                          cy="18"
                          r="15.9155"
                          fill="none"
                          className={`bezent-att-cal-ring-fill is-${selectedDayData.status}`}
                          strokeWidth="3.8"
                          strokeDasharray={`${Math.min(100, Math.max(0, presentPercent))}, 100`}
                          strokeDashoffset="0"
                          strokeLinecap="round"
                          transform="rotate(-90 18 18)"
                        />
                      </svg>
                      <span
                        className={`bezent-att-cal-selected-ring-pct is-${selectedDayData.status}`}
                      >
                        {presentPercent}%
                      </span>
                    </div>

                    {/* Metrics Badges: Present (Green), Absent (Red), Late (Blue) */}
                    <div className="bezent-att-cal-selected-badges">
                      <span
                        className="bezent-att-cal-graph-badge is-present"
                        title={`${selectedDayData.presentCount} Present workforce`}
                      >
                        <span className="bezent-att-cal-graph-dot is-present" />
                        <strong>{selectedDayData.presentCount}</strong> Present ({presentPercent}%)
                      </span>
                      <span
                        className="bezent-att-cal-graph-badge is-absent"
                        title={`${selectedDayData.absentCount} Absent workforce`}
                      >
                        <span className="bezent-att-cal-graph-dot is-absent" />
                        <strong>{selectedDayData.absentCount}</strong> Absent ({absentPercent}%)
                      </span>
                      {selectedDayData.lateCount > 0 && (
                        <span
                          className="bezent-att-cal-graph-badge is-late"
                          title={`${selectedDayData.lateCount} Late arrivals`}
                        >
                          <span className="bezent-att-cal-graph-dot is-late" />
                          <strong>{selectedDayData.lateCount}</strong> Late
                        </span>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Legend */}
            <div className="bezent-att-cal-legend">
              <div className="bezent-att-cal-legend-item">
                <span className="bezent-att-cal-legend-ring is-high" />
                <span>≥90% High</span>
              </div>
              <div className="bezent-att-cal-legend-item">
                <span className="bezent-att-cal-legend-ring is-mid" />
                <span>75–89% Moderate</span>
              </div>
              <div className="bezent-att-cal-legend-item">
                <span className="bezent-att-cal-legend-ring is-low" />
                <span>&lt;75% Low</span>
              </div>
              <div className="bezent-att-cal-legend-item">
                <span className="bezent-att-cal-legend-ring is-today" />
                <span>Live Today</span>
              </div>
              <div className="bezent-att-cal-legend-item">
                <span className="bezent-att-cal-legend-ring is-future" />
                <span>Scheduled Shift</span>
              </div>
              <div className="bezent-att-cal-legend-item">
                <span className="bezent-att-cal-legend-ring is-weekend" />
                <span>Weekend Off</span>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="bezent-att-cal-footer">
        <div className="bezent-att-cal-footer-stat">
          <BezentIcon name="calendar" size={13} />
          <span className="bezent-att-cal-footer-note">
            {workingDays} Scheduled Workdays · {weekendDays} Weekend Days
          </span>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="bezent-att-cal-footer-link"
          onClick={() => navigate('/hrms/attendance/daily-log')}
        >
          <span>View Daily Log</span>
          <BezentIcon name="chevronRight" size={13} />
        </Button>
      </div>
    </Card>
  );
};
