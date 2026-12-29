import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Page,
  Card,
  Stack,
  Inline,
  Grid,
  Badge,
  Button,
  Alert,
  LoadingState,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TableSkeleton,
  Modal,
  FormSection,
  FormGrid,
  Select,
  Input,
  LocaleDatePicker,
  TimePicker,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import {
  essAttendanceApi,
  type EssAttendanceMonthCalendar,
  type EssAttendanceRecord,
  type EssAttendanceView,
  type EssMonthlyAttendanceSummary,
  type EssTodayAttendance,
  type EssAttendanceSummaryCounters,
  type EssAttendanceRegularizationDto,
} from '../api/essAttendanceApi';
import { useEssAttendance, formatDisplayTime, formatMinutes } from '../hooks';
import {
  AttendanceMonthlyCalendar,
  createWeeklyOffCheck,
} from '../components/AttendanceMonthlyCalendar';

type AttendanceWorkspace = {
  today: EssTodayAttendance & { notes?: string | null };
  summary?: EssAttendanceSummaryCounters & {
    attendancePercent?: number;
    totalWorkingDays?: number;
  };
  calendar?: EssAttendanceMonthCalendar;
  history: EssAttendanceRecord[];
  monthlySummary?: EssMonthlyAttendanceSummary[];
  view?: EssAttendanceView;
};

const WORK_LOCATION_OPTIONS = [
  { value: 'office', label: 'Office' },
  { value: 'wfh', label: 'Work From Home' },
  { value: 'on_duty', label: 'On Duty' },
  { value: 'field', label: 'Field' },
];

const BREAK_OPTIONS: Array<{ value: 'tea' | 'lunch' | 'personal'; label: string; desc: string }> = [
  { value: 'tea', label: 'Tea Break', desc: '15 mins allowance' },
  { value: 'lunch', label: 'Lunch Break', desc: '45 mins allowance' },
  { value: 'personal', label: 'Personal Break', desc: 'As needed' },
];

export function EssAttendancePage() {
  const toast = useToast();
  const [workspace, setWorkspace] = useState<AttendanceWorkspace | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Month and Date Selection State
  const [calendarDate, setCalendarDate] = useState<Date>(new Date());
  const [selectedDateStr, setSelectedDateStr] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });

  // Punch actions
  const [selectedLocation, setSelectedLocation] = useState<string>('office');

  // Break Modal
  const [breakModalOpen, setBreakModalOpen] = useState(false);
  const [selectedBreakType, setSelectedBreakType] = useState<'tea' | 'lunch' | 'personal'>('tea');
  const [breakNotes, setBreakNotes] = useState('');

  // Regularization list and modal
  const [regularizations, setRegularizations] = useState<EssAttendanceRegularizationDto[]>([]);
  const [regularizeOpen, setRegularizeOpen] = useState(false);
  const [regDate, setRegDate] = useState('');
  const [regCheckIn, setRegCheckIn] = useState('09:00');
  const [regCheckOut, setRegCheckOut] = useState('18:00');
  const [regReason, setRegReason] = useState('');
  const [regLoading, setRegLoading] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // Bottom tabs & log filter & mobile Day Inspector accordion
  const [activeBottomTab, setActiveBottomTab] = useState<'log' | 'requests'>('log');
  const [logFilter, setLogFilter] = useState<'all' | 'present' | 'late' | 'absent' | 'regularized'>(
    'all',
  );
  const [mobileDayInspectorOpen, setMobileDayInspectorOpen] = useState(true);

  /** Only the latest load may fill the page, so a slow month never replaces a newer one. */
  const loadRequestRef = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    setLoading(true);
    setError(null);
    try {
      const monthStr = `${calendarDate.getFullYear()}-${String(calendarDate.getMonth() + 1).padStart(2, '0')}`;
      const [data, regData] = await Promise.all([
        essAttendanceApi.getAttendance({ month: monthStr }),
        essAttendanceApi.getAttendanceRegularizations().catch(() => []),
      ]);
      if (requestId !== loadRequestRef.current) return;
      setWorkspace(data);
      setRegularizations(regData);
    } catch (err: unknown) {
      if (requestId !== loadRequestRef.current) return;
      setError(err instanceof Error ? err.message : 'Failed to load attendance');
    } finally {
      if (requestId === loadRequestRef.current) setLoading(false);
    }
  }, [calendarDate]);

  useEffect(() => {
    load();
  }, [load]);

  const {
    now,
    today,
    isShiftAssigned,
    shiftName,
    shiftTimes,
    hasPunchedIn,
    hasPunchedOut,
    isOnBreak,
    statusLabel,
    liveBreakMinutes,
    netWorkedMinutes,
    progressPercent,
    canCheckIn,
    canCheckOut,
    canStartBreak,
    canEndBreak,
    checkInDisabledReason,
    checkOutDisabledReason,
    punchLoading,
    punchError,
    punchSuccess,
    handleCheckIn: performCheckIn,
    handleCheckOut: performCheckOut,
    handleStartBreak: performStartBreak,
    handleEndBreak: performEndBreak,
  } = useEssAttendance({
    todayAttendance: workspace?.today,
    onRefresh: load,
  });

  const handleCheckIn = async () => {
    await performCheckIn(selectedLocation);
  };

  const handleCheckOut = async () => {
    await performCheckOut();
  };

  const handleStartBreak = async () => {
    const success = await performStartBreak(selectedBreakType, breakNotes);
    if (success) {
      setBreakModalOpen(false);
      setBreakNotes('');
    }
  };

  const handleEndBreak = async () => {
    await performEndBreak();
  };

  // Selected date record details
  const selectedRecord = useMemo(() => {
    if (!workspace?.history || !selectedDateStr) return null;
    return workspace.history.find((h) => h.date === selectedDateStr) ?? null;
  }, [workspace?.history, selectedDateStr]);

  const todayStr = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const isSelectedDateToday = selectedDateStr === todayStr;

  const selectedDateFormatted = useMemo(() => {
    if (!selectedDateStr) return '';
    const [y, m, d] = selectedDateStr.split('-').map(Number);
    if (!y || !m || !d) return selectedDateStr;
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString([], {
      weekday: 'short',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  }, [selectedDateStr]);

  const monthPrefix = `${calendarDate.getFullYear()}-${String(calendarDate.getMonth() + 1).padStart(2, '0')}`;
  /** The displayed month's calendar; absent while that month is still loading. */
  const monthCalendar = workspace?.calendar?.month === monthPrefix ? workspace.calendar : undefined;
  const selectedHoliday = monthCalendar?.holidays.find((h) => h.date === selectedDateStr);
  const isSelectedWeekend = createWeeklyOffCheck(
    today?.shift?.workingDays,
    monthCalendar?.weeklyOffs,
  )(selectedDateStr);
  const isSelectedFuture = selectedDateStr > todayStr;

  // Active regularization for selected date
  const activeRegForSelectedDay = useMemo(() => {
    if (!selectedDateStr) return null;
    return (
      regularizations.find(
        (r) =>
          r.workday === selectedDateStr &&
          ['submitted', 'under_review', 'awaiting_info', 'approved'].includes(r.approvalStatus),
      ) ?? null
    );
  }, [selectedDateStr, regularizations]);

  const activeRegForModalDate = useMemo(() => {
    if (!regDate) return null;
    return (
      regularizations.find(
        (r) =>
          r.workday === regDate &&
          ['submitted', 'under_review', 'awaiting_info', 'approved'].includes(r.approvalStatus),
      ) ?? null
    );
  }, [regDate, regularizations]);

  const handleRegularize = async () => {
    if (!regDate || !regReason.trim()) {
      setRegError('Workday date and reason are required.');
      return;
    }
    if (activeRegForModalDate) {
      setRegError(
        `A regularization request (${activeRegForModalDate.requestNumber}) is already active for ${regDate}.`,
      );
      return;
    }
    setRegLoading(true);
    setRegError(null);
    try {
      await essAttendanceApi.regularizeAttendance({
        date: regDate,
        workday: regDate,
        checkInTime: regCheckIn,
        checkOutTime: regCheckOut,
        proposedCheckIn: regCheckIn,
        proposedCheckOut: regCheckOut,
        reason: regReason.trim(),
        requestType: 'punch_correction',
      });
      toast.success(
        'Your attendance regularization request has been submitted for manager review.',
        'Request Submitted',
      );
      setRegularizeOpen(false);
      setRegReason('');
      await load();
    } catch (err: unknown) {
      setRegError(err instanceof Error ? err.message : 'Regularization failed');
    } finally {
      setRegLoading(false);
    }
  };

  useEffect(() => {
    if (punchSuccess) toast.success(punchSuccess);
  }, [punchSuccess, toast]);

  useEffect(() => {
    if (punchError) toast.danger(punchError);
  }, [punchError, toast]);

  if (loading && !workspace) return <LoadingState label="Loading attendance..." />;
  if (error)
    return (
      <Alert variant="error" title="Error">
        {error}
      </Alert>
    );
  if (!workspace) return null;

  const monthHistory = (workspace.history || []).filter((r) => r.date?.startsWith(monthPrefix));

  // Until the displayed month has loaded, the workspace still holds the previous month's counts
  const monthCounts = monthCalendar ? workspace.summary : undefined;
  const baseWorkedMinutes =
    monthCounts?.workedMinutes ??
    (monthHistory.length > 0
      ? monthHistory.reduce((acc, r) => acc + (r.workedMinutes || 0), 0)
      : 0);
  const isViewingCurrentMonth = monthPrefix === today.date.slice(0, 7);
  const calculatedWorkedMinutes =
    baseWorkedMinutes > 0
      ? baseWorkedMinutes
      : isViewingCurrentMonth && hasPunchedIn
        ? netWorkedMinutes
        : 0;

  const summary = {
    presentDays: monthCounts?.presentDays ?? 0,
    absentDays: monthCounts?.absentDays ?? 0,
    halfDays: monthCounts?.halfDays ?? 0,
    leaveDays: monthHistory.filter((r) => r.status === 'on_leave').length,
    lateMarksCount: monthCounts?.lateMarksCount ?? 0,
    regularizationQuotaUsed: monthCounts?.regularizationQuotaUsed ?? 0,
    regularizationQuotaLimit: monthCounts?.regularizationQuotaLimit ?? 3,
    workedMinutes: calculatedWorkedMinutes,
    missingPunchesCount: monthCounts?.missingPunchesCount ?? 0,
    attendancePercent: monthCounts?.attendancePercent ?? 0,
    totalWorkingDays: monthCounts?.totalWorkingDays ?? 0,
  };

  const ringCircumference = 2 * Math.PI * 24;
  const effectivePct =
    progressPercent > 0
      ? progressPercent
      : hasPunchedIn && netWorkedMinutes > 0
        ? Math.round((netWorkedMinutes / 540) * 100)
        : 0;
  const clampedPct = Math.min(100, Math.max(0, effectivePct));
  const ringOffset = ringCircumference - (clampedPct / 100) * ringCircumference;

  const monthLabel = calendarDate.toLocaleDateString([], { month: 'long', year: 'numeric' });
  const formatLogDateLabel = (dateStr: string) => {
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return dateStr;
    const dt = new Date(y, m - 1, d);
    const dayPad = String(d).padStart(2, '0');
    const mon = dt.toLocaleDateString([], { month: 'short' });
    const wk = dt.toLocaleDateString([], { weekday: 'short' });
    return `${dayPad} ${mon}, ${wk}`;
  };
  const pendingRegCount = regularizations.filter((r) =>
    ['submitted', 'under_review', 'awaiting_info'].includes(r.approvalStatus),
  ).length;

  const logCounts = {
    all: monthHistory.length,
    present: monthHistory.filter((r) => r.status === 'present').length,
    late: monthHistory.filter((r) => r.isLate).length,
    absent: monthHistory.filter((r) => r.status === 'absent').length,
    regularized: monthHistory.filter((r) => r.isRegularized).length,
  };

  const filteredLog = monthHistory
    .filter((r) => {
      if (logFilter === 'present') return r.status === 'present';
      if (logFilter === 'late') return Boolean(r.isLate);
      if (logFilter === 'absent') return r.status === 'absent';
      if (logFilter === 'regularized') return Boolean(r.isRegularized);
      return true;
    })
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));

  const dayInspectorSummary = selectedRecord
    ? `${selectedRecord.date} · ${formatDisplayTime(selectedRecord.checkInTime)} – ${formatDisplayTime(selectedRecord.checkOutTime)} · ${
        selectedRecord.isMissingPunch
          ? 'Missing Punch'
          : selectedRecord.isLate
            ? 'Late'
            : selectedRecord.status.replace(/_/g, ' ')
      }`
    : selectedHoliday
      ? `${selectedDateStr} · Holiday (${selectedHoliday.name})`
      : isSelectedWeekend
        ? `${selectedDateStr} · Weekly Off`
        : isSelectedFuture
          ? `${selectedDateStr} · Scheduled`
          : `${selectedDateStr} · No Punch`;

  return (
    <Page>
      <div className="ess-att-page">
        <header className="ess-att-page-header">
          <div className="ess-att-page-header-text">
            <h1 className="ess-att-page-title">My Attendance</h1>
          </div>
        </header>

        {/* ── 1. Today's Live Punch & Shift Card ─────────────────── */}
        <section className="ess-att-hero-card" aria-label="Today's Live Punch & Shift">
          <div className="ess-att-hero-left">
            <span className="ess-att-hero-eyebrow">Today&apos;s Live Punch &amp; Shift</span>
            <div className="ess-att-hero-status-line">
              <div className="ess-att-hero-status-row">
                <span
                  className={`ess-hero-dot ${
                    isOnBreak
                      ? 'ess-hero-dot--break'
                      : hasPunchedOut
                        ? 'ess-hero-dot--out'
                        : hasPunchedIn
                          ? 'ess-hero-dot--working'
                          : 'ess-hero-dot--idle'
                  }`}
                  aria-hidden="true"
                />
                <span className="ess-att-hero-status-label">
                  {statusLabel}
                  {(hasPunchedIn ? today.workLocation : selectedLocation)
                    ? ` · ${WORK_LOCATION_OPTIONS.find((o) => o.value === (hasPunchedIn ? today.workLocation : selectedLocation))?.label || (hasPunchedIn ? today.workLocation : selectedLocation)}`
                    : ''}
                </span>
              </div>
              {hasPunchedIn && (
                <span className="ess-att-hero-loc-pill">
                  <BezentIcon name="location" size={13} color="currentColor" />
                  <span>
                    {today.workLocation === 'office'
                      ? 'Office · In-Premise'
                      : WORK_LOCATION_OPTIONS.find((o) => o.value === today.workLocation)?.label ||
                        'Office'}
                  </span>
                </span>
              )}
            </div>
            {!hasPunchedIn && (
              <div className="ess-att-hero-mode-row">
                <Select
                  aria-label="Work Mode"
                  size="sm"
                  value={selectedLocation}
                  onChange={(e) => setSelectedLocation(e.target.value)}
                  options={WORK_LOCATION_OPTIONS}
                />
              </div>
            )}
            <span className="ess-att-hero-checkin-meta">
              {hasPunchedIn
                ? `Checked in: ${formatDisplayTime(today.checkInTime)}`
                : `Today: ${now.toLocaleDateString([], { weekday: 'short', day: '2-digit', month: 'short' })}`}
            </span>
          </div>

          <div className="ess-att-hero-mid">
            <div className="ess-mobile-shift-ring" aria-hidden="true">
              <svg width="58" height="58" viewBox="0 0 58 58">
                <circle
                  cx="29"
                  cy="29"
                  r="24"
                  fill="none"
                  stroke="currentColor"
                  strokeOpacity="0.14"
                  strokeWidth="5"
                />
                <circle
                  cx="29"
                  cy="29"
                  r="24"
                  fill="none"
                  stroke="var(--primary-accent)"
                  strokeWidth="5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  transform="rotate(-90 29 29)"
                />
              </svg>
              <span className="ess-mobile-shift-ring-pct">{clampedPct}%</span>
            </div>
            <div className="ess-att-hero-mid-copy">
              <span className="ess-att-hero-worked">
                {hasPunchedIn ? `${formatMinutes(netWorkedMinutes)} worked today` : 'Not started'}
              </span>
              <span className="ess-att-hero-break">Break: {formatMinutes(liveBreakMinutes)}</span>
              <span className="ess-att-hero-shift">
                <BezentIcon name="clock" size={13} color="currentColor" />
                <span>
                  {isShiftAssigned
                    ? `${shiftName} · ${shiftTimes}`
                    : 'Unassigned · Open Attendance'}
                </span>
              </span>
            </div>
          </div>

          <div className="ess-att-hero-actions">
            <div className="ess-att-hero-punch-row">
              {!hasPunchedIn && (
                <button
                  type="button"
                  id="att-check-in"
                  className="ess-hero-btn ess-hero-btn-primary ess-hero-btn--checkin"
                  onClick={handleCheckIn}
                  disabled={!canCheckIn || punchLoading}
                  title={checkInDisabledReason}
                >
                  <BezentIcon name="logIn" size={16} color="currentColor" />
                  <span>Check In</span>
                </button>
              )}

              {hasPunchedIn && !hasPunchedOut && (
                <>
                  {!isOnBreak ? (
                    <button
                      type="button"
                      id="att-take-break"
                      className="ess-hero-btn ess-hero-btn-secondary ess-hero-btn--break-start"
                      onClick={() => setBreakModalOpen(true)}
                      disabled={!canStartBreak || punchLoading}
                    >
                      <svg
                        width="16"
                        height="16"
                        viewBox="0 0 24 24"
                        fill="none"
                        aria-hidden="true"
                      >
                        <path
                          d="M5 10H16V15C16 17.7614 13.7614 20 11 20H10C7.23858 20 5 17.7614 5 15V10Z"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinejoin="round"
                        />
                        <path
                          d="M16 11H17.5C18.8807 11 20 12.1193 20 13.5C20 14.8807 18.8807 16 17.5 16H16"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                        <path
                          d="M4 21H17M8.5 5.5V7.5M12.5 5.5V7.5"
                          stroke="currentColor"
                          strokeWidth="1.8"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span>Start Break</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      id="att-end-break"
                      className="ess-hero-btn ess-hero-btn-primary ess-hero-btn--break-end"
                      onClick={handleEndBreak}
                      disabled={!canEndBreak || punchLoading}
                    >
                      <BezentIcon name="endBreak" size={16} color="currentColor" />
                      <span>End Break</span>
                    </button>
                  )}
                  <button
                    type="button"
                    id="att-check-out"
                    className="ess-hero-btn ess-hero-btn-primary ess-hero-btn--checkout"
                    onClick={handleCheckOut}
                    disabled={!canCheckOut || punchLoading}
                    title={checkOutDisabledReason}
                  >
                    <BezentIcon name="logOut" size={16} color="currentColor" />
                    <span>Check Out</span>
                  </button>
                </>
              )}
            </div>

            <button
              type="button"
              id="ess-attendance-regularize-btn"
              className="ess-att-regularize-btn"
              onClick={() => {
                setRegDate(today.date);
                setRegError(null);
                setRegularizeOpen(true);
              }}
            >
              <BezentIcon name="regularizeAttendance" size={15} color="currentColor" />
              <span>Regularize Attendance</span>
            </button>
          </div>
        </section>

        {/* ── 2. Monthly Summary KPI Strip ───────────────────────── */}
        <section className="ess-att-summary-section" aria-label="Monthly Summary">
          <h2 className="ess-att-section-title">Monthly Summary</h2>
          <div className="ess-att-summary-grid">
            <div className="ess-att-kpi-card ess-att-kpi-card--present">
              <div className="ess-att-kpi-top">
                <span className="ess-att-kpi-value">
                  {String(summary.presentDays).padStart(2, '0')}
                </span>
                <span className="ess-att-kpi-icon-wrap" aria-hidden="true">
                  <BezentIcon name="checkCircle" size={15} color="currentColor" />
                </span>
              </div>
              <span className="ess-att-kpi-label">Present</span>
            </div>
            <div className="ess-att-kpi-card ess-att-kpi-card--absent">
              <div className="ess-att-kpi-top">
                <span className="ess-att-kpi-value">
                  {String(summary.absentDays).padStart(2, '0')}
                </span>
                <span className="ess-att-kpi-icon-wrap" aria-hidden="true">
                  <BezentIcon name="close" size={15} color="currentColor" />
                </span>
              </div>
              <span className="ess-att-kpi-label">Absent</span>
            </div>
            <div className="ess-att-kpi-card ess-att-kpi-card--late">
              <div className="ess-att-kpi-top">
                <span className="ess-att-kpi-value">
                  {String(summary.lateMarksCount).padStart(2, '0')}
                </span>
                <span className="ess-att-kpi-icon-wrap" aria-hidden="true">
                  <BezentIcon name="clock" size={15} color="currentColor" />
                </span>
              </div>
              <span className="ess-att-kpi-label">Late</span>
            </div>
            <div className="ess-att-kpi-card ess-att-kpi-card--leave">
              <div className="ess-att-kpi-top">
                <span className="ess-att-kpi-value">
                  {String(summary.leaveDays).padStart(2, '0')}
                </span>
                <span className="ess-att-kpi-icon-wrap" aria-hidden="true">
                  <BezentIcon name="leave" size={15} color="currentColor" />
                </span>
              </div>
              <span className="ess-att-kpi-label">On Leave</span>
            </div>
            <div className="ess-att-kpi-card ess-att-kpi-card--hours">
              <div className="ess-att-kpi-top">
                <span className="ess-att-kpi-value">{formatMinutes(summary.workedMinutes)}</span>
                <span className="ess-att-kpi-icon-wrap" aria-hidden="true">
                  <BezentIcon name="timesheets" size={15} color="currentColor" />
                </span>
              </div>
              <span className="ess-att-kpi-label">Total Worked Hours</span>
            </div>
            <div className="ess-att-kpi-card ess-att-kpi-card--missing">
              <div className="ess-att-kpi-top">
                <span className="ess-att-kpi-value">
                  {String(summary.missingPunchesCount).padStart(2, '0')}
                </span>
                <span className="ess-att-kpi-icon-wrap" aria-hidden="true">
                  <BezentIcon name="alert" size={15} color="currentColor" />
                </span>
              </div>
              <span className="ess-att-kpi-label">Missing Punches</span>
            </div>
          </div>
        </section>

        {/* ── 3. Two-Column Calendar & Day Inspector ─────────────── */}
        <div className="ess-att-workspace-grid">
          <div className="ess-att-workspace-cal">
            <AttendanceMonthlyCalendar
              variant="compact"
              hasScheduledShift={isShiftAssigned}
              workingDays={today?.shift?.workingDays}
              weeklyOffs={monthCalendar?.weeklyOffs}
              holidays={monthCalendar?.holidays}
              initialDate={calendarDate}
              summary={{
                presentDays: summary.presentDays,
                absentDays: summary.absentDays,
                halfDays: summary.halfDays,
                lateDays: summary.lateMarksCount,
                lateMarksCount: summary.lateMarksCount,
                workedMinutes: summary.workedMinutes,
                missingPunchesCount: summary.missingPunchesCount,
                attendancePercent: summary.attendancePercent ?? 0,
                totalWorkingDays: summary.totalWorkingDays,
              }}
              history={workspace.history}
              selectedDateStr={selectedDateStr}
              onSelectDate={(newDateStr) => setSelectedDateStr(newDateStr)}
              onMonthChange={setCalendarDate}
              loading={loading}
            />
          </div>

          <div className="ess-att-day-inspector">
            <button
              type="button"
              className="ess-att-day-inspector-mobile-toggle"
              aria-expanded={mobileDayInspectorOpen}
              onClick={() => setMobileDayInspectorOpen((prev) => !prev)}
            >
              <div className="ess-att-day-inspector-mobile-copy">
                <span className="ess-att-day-inspector-mobile-title">Day Inspector</span>
                <span className="ess-att-day-inspector-mobile-sub">{dayInspectorSummary}</span>
              </div>
              <BezentIcon
                name={mobileDayInspectorOpen ? 'chevronUp' : 'chevronDown'}
                size={18}
                color="currentColor"
              />
            </button>

            <div
              className={`ess-att-day-inspector-body ${mobileDayInspectorOpen ? 'is-open' : ''}`}
            >
              <div className="ess-att-day-header">
                <div className="ess-att-day-title-group">
                  <h3 className="ess-att-day-title">Day Details: {selectedDateFormatted}</h3>
                  <span className="ess-att-day-subtitle">
                    {isSelectedDateToday
                      ? "Today's live attendance details"
                      : 'Daily shift and attendance record'}
                  </span>
                </div>
                {activeRegForSelectedDay ? (
                  <Badge variant="warning" size="sm">
                    REGULARIZATION PENDING
                  </Badge>
                ) : selectedRecord ? (
                  <Badge
                    variant={
                      selectedRecord.isMissingPunch
                        ? 'danger'
                        : selectedRecord.isLate
                          ? 'warning'
                          : selectedRecord.status === 'present'
                            ? 'success'
                            : selectedRecord.status === 'half_day'
                              ? 'warning'
                              : selectedRecord.status === 'on_leave'
                                ? 'info'
                                : selectedRecord.status === 'holiday'
                                  ? 'neutral'
                                  : 'danger'
                    }
                    size="sm"
                  >
                    {selectedRecord.isMissingPunch
                      ? 'Missing Punch'
                      : selectedRecord.isLate
                        ? 'Late Arrival'
                        : selectedRecord.status === 'present'
                          ? isShiftAssigned
                            ? 'Present · On Time'
                            : `Present · ${WORK_LOCATION_OPTIONS.find((o) => o.value === selectedRecord.workLocation)?.label || selectedRecord.workLocation}`
                          : selectedRecord.status
                              .replace(/_/g, ' ')
                              .replace(/\b\w/g, (ch) => ch.toUpperCase())}
                  </Badge>
                ) : selectedHoliday ? (
                  <Badge variant="neutral" size="sm">
                    Holiday
                  </Badge>
                ) : isSelectedWeekend ? (
                  <Badge variant="neutral" size="sm">
                    Rest Day
                  </Badge>
                ) : isSelectedFuture ? (
                  <Badge variant="neutral" size="sm">
                    Upcoming
                  </Badge>
                ) : (
                  <Badge variant="danger" size="sm">
                    No Punch
                  </Badge>
                )}
              </div>

              {activeRegForSelectedDay && (
                <Alert variant="warning" title="Active Regularization Request">
                  Request <strong>{activeRegForSelectedDay.requestNumber}</strong> is currently{' '}
                  <strong>{activeRegForSelectedDay.approvalStatus.toUpperCase()}</strong>.
                </Alert>
              )}

              {selectedRecord ? (
                <>
                  <div className="ess-att-day-kv-list">
                    <div className="ess-att-day-kv-row">
                      <span className="ess-att-day-kv-label">First In</span>
                      <span className="ess-att-day-kv-val">
                        {formatDisplayTime(selectedRecord.checkInTime)}
                      </span>
                    </div>
                    <div className="ess-att-day-kv-row">
                      <span className="ess-att-day-kv-label">Last Out</span>
                      <span className="ess-att-day-kv-val">
                        {formatDisplayTime(selectedRecord.checkOutTime)}
                      </span>
                    </div>
                    <div className="ess-att-day-kv-row">
                      <span className="ess-att-day-kv-label">Net Worked</span>
                      <span className="ess-att-day-kv-val">
                        {isSelectedDateToday && hasPunchedIn
                          ? formatMinutes(netWorkedMinutes)
                          : selectedRecord.workedMinutes !== undefined
                            ? formatMinutes(selectedRecord.workedMinutes)
                            : '0m'}
                      </span>
                    </div>
                    <div className="ess-att-day-kv-row">
                      <span className="ess-att-day-kv-label">Total Break</span>
                      <span className="ess-att-day-kv-val">
                        {isSelectedDateToday && hasPunchedIn
                          ? formatMinutes(liveBreakMinutes)
                          : selectedRecord.breakMinutes !== undefined
                            ? formatMinutes(selectedRecord.breakMinutes)
                            : '0m'}
                      </span>
                    </div>
                    <div className="ess-att-day-kv-row ess-att-day-kv-row--location">
                      <span className="ess-att-day-kv-label">Location</span>
                      <span className="ess-att-day-kv-val">
                        {selectedRecord.workLocation.toUpperCase()}
                      </span>
                    </div>
                  </div>

                  {!isSelectedFuture && (
                    <div className="ess-att-day-footer">
                      <span className="ess-att-day-footer-hint">
                        Missed a punch or timing correction needed?
                      </span>
                      <button
                        type="button"
                        id="daily-detail-regularize-btn"
                        className="ess-att-regularize-btn ess-att-regularize-btn--inline"
                        disabled={Boolean(activeRegForSelectedDay)}
                        onClick={() => {
                          setRegDate(selectedDateStr);
                          setRegCheckIn(selectedRecord.checkInTime || '09:00');
                          setRegCheckOut(selectedRecord.checkOutTime || '18:00');
                          setRegError(null);
                          setRegularizeOpen(true);
                        }}
                      >
                        <BezentIcon name="regularizeAttendance" size={14} color="currentColor" />
                        <span>
                          {activeRegForSelectedDay
                            ? 'Regularization Pending'
                            : 'Regularize This Day'}
                        </span>
                      </button>
                    </div>
                  )}
                </>
              ) : (
                <div className="ess-att-day-empty">
                  <p className="ess-att-day-empty-text">
                    {selectedHoliday
                      ? selectedHoliday.type === 'optional'
                        ? `${selectedHoliday.name} — optional holiday.`
                        : `${selectedHoliday.name} — company holiday, no shift attendance required.`
                      : isSelectedWeekend
                        ? 'Scheduled rest day — no shift attendance required.'
                        : isSelectedFuture
                          ? 'Upcoming workday — punches will become active on this date.'
                          : 'No attendance punch was recorded for this past workday.'}
                  </p>
                  {!isSelectedWeekend && !isSelectedFuture && (
                    <button
                      type="button"
                      id="daily-detail-regularize-btn"
                      className="ess-att-regularize-btn ess-att-regularize-btn--inline"
                      disabled={Boolean(activeRegForSelectedDay)}
                      onClick={() => {
                        if (activeRegForSelectedDay) return;
                        setRegDate(selectedDateStr);
                        setRegCheckIn('09:00');
                        setRegCheckOut('18:00');
                        setRegError(null);
                        setRegularizeOpen(true);
                      }}
                    >
                      <BezentIcon name="regularizeAttendance" size={14} color="currentColor" />
                      <span>
                        {activeRegForSelectedDay ? 'Regularization Pending' : 'Regularize This Day'}
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ── 4. Tabbed Daily Log & Regularization Requests ──────── */}
        <section className="ess-att-tabs-card" aria-label="Attendance Log and Regularizations">
          <div className="ess-att-tabs-header">
            <div className="ess-att-tabs-nav" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={activeBottomTab === 'log'}
                className={`ess-att-tab-btn ${activeBottomTab === 'log' ? 'is-active' : ''}`}
                onClick={() => setActiveBottomTab('log')}
              >
                <span>Daily Log</span>
                <span className="ess-att-tab-count">{logCounts.all}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeBottomTab === 'requests'}
                className={`ess-att-tab-btn ${activeBottomTab === 'requests' ? 'is-active' : ''}`}
                onClick={() => setActiveBottomTab('requests')}
              >
                <span>Requests</span>
                <span className="ess-att-tab-count">{regularizations.length}</span>
                {pendingRegCount > 0 && (
                  <span className="ess-att-tab-badge">Pending: {pendingRegCount}</span>
                )}
              </button>
            </div>

            {activeBottomTab === 'requests' && regularizations.length > 0 && (
              <div className="ess-att-requests-toolbar">
                <button
                  type="button"
                  className="ess-att-regularize-btn ess-att-regularize-btn--inline"
                  onClick={() => {
                    setRegDate(selectedDateStr || today.date);
                    setRegReason('');
                    setRegError(null);
                    setRegularizeOpen(true);
                  }}
                >
                  <BezentIcon name="plus" size={14} color="currentColor" />
                  <span>New Request</span>
                </button>
              </div>
            )}
          </div>

          {activeBottomTab === 'log' ? (
            <>
              <div className="ess-att-log-filters">
                {(
                  [
                    { key: 'all', label: `All (${logCounts.all})` },
                    { key: 'present', label: `Present (${logCounts.present})` },
                    { key: 'late', label: `Late (${logCounts.late})` },
                    { key: 'absent', label: `Absent (${logCounts.absent})` },
                    { key: 'regularized', label: `Regularized (${logCounts.regularized})` },
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.key}
                    type="button"
                    className={`ess-att-filter-chip ${logFilter === pill.key ? 'is-active' : ''}`}
                    onClick={() => setLogFilter(pill.key)}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              <div className="ess-att-table-wrap ess-att-table-wrap--desktop">
                <Table hoverable>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Date</TableHeaderCell>
                      <TableHeaderCell>Shift</TableHeaderCell>
                      <TableHeaderCell>First In</TableHeaderCell>
                      <TableHeaderCell>Last Out</TableHeaderCell>
                      <TableHeaderCell>Break</TableHeaderCell>
                      <TableHeaderCell>Total Hours</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell align="right">Action</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  {loading ? (
                    <TableSkeleton rows={6} columns={8} label="Loading attendance log…" />
                  ) : filteredLog.length === 0 ? (
                    <TableBody>
                      <TableRow>
                        <TableCell colSpan={8}>
                          <div className="ess-att-table-empty">
                            No attendance records found for this filter in {monthLabel}.
                          </div>
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  ) : (
                    <TableBody>
                      {filteredLog.map((rec) => {
                        const isTodayRow = rec.date === todayStr && hasPunchedIn;
                        const rowHasPendingReg = regularizations.some(
                          (r) =>
                            r.workday === rec.date &&
                            ['submitted', 'under_review', 'awaiting_info', 'approved'].includes(
                              r.approvalStatus,
                            ),
                        );
                        return (
                          <TableRow key={rec.id} onClick={() => setSelectedDateStr(rec.date)}>
                            <TableCell>
                              <strong>{rec.date}</strong>
                            </TableCell>
                            <TableCell>
                              {isTodayRow && !isShiftAssigned
                                ? 'Open Shift'
                                : rec.shiftScheduleRef || 'Open Shift'}
                            </TableCell>
                            <TableCell>{formatDisplayTime(rec.checkInTime)}</TableCell>
                            <TableCell>{formatDisplayTime(rec.checkOutTime)}</TableCell>
                            <TableCell>
                              {isTodayRow
                                ? formatMinutes(liveBreakMinutes)
                                : rec.breakMinutes !== undefined
                                  ? formatMinutes(rec.breakMinutes)
                                  : '0m'}
                            </TableCell>
                            <TableCell>
                              {isTodayRow
                                ? formatMinutes(netWorkedMinutes)
                                : rec.workedMinutes !== undefined
                                  ? formatMinutes(rec.workedMinutes)
                                  : '0m'}
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  rec.isMissingPunch || rec.status === 'absent'
                                    ? 'danger'
                                    : rec.isLate || rec.status === 'half_day'
                                      ? 'warning'
                                      : rec.status === 'on_leave'
                                        ? 'info'
                                        : 'success'
                                }
                                size="sm"
                              >
                                {rec.isMissingPunch
                                  ? 'Missing Punch'
                                  : rec.isLate
                                    ? 'Late'
                                    : rec.status
                                        .replace(/_/g, ' ')
                                        .replace(/\b\w/g, (c) => c.toUpperCase())}
                              </Badge>
                            </TableCell>
                            <TableCell align="right">
                              {rec.isMissingPunch || rec.isLate || rec.status === 'absent' ? (
                                <button
                                  type="button"
                                  className="ess-att-row-action-btn"
                                  disabled={rowHasPendingReg}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setRegDate(rec.date);
                                    setRegCheckIn(rec.checkInTime || '09:00');
                                    setRegCheckOut(rec.checkOutTime || '18:00');
                                    setRegError(null);
                                    setRegularizeOpen(true);
                                  }}
                                >
                                  {rowHasPendingReg ? 'Pending' : 'Regularize'}
                                </button>
                              ) : (
                                <span className="ess-att-row-ok">
                                  {isShiftAssigned ? 'On Time' : 'Recorded'}
                                </span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  )}
                </Table>
              </div>

              {/* Mobile-friendly Daily Log Card List (< 1024px) */}
              <div className="ess-att-mobile-log-list">
                {loading ? (
                  <div className="ess-att-table-empty">Loading attendance log…</div>
                ) : filteredLog.length === 0 ? (
                  <div className="ess-att-table-empty">
                    No attendance records found for this filter in {monthLabel}.
                  </div>
                ) : (
                  filteredLog.map((rec) => {
                    const isTodayRow = rec.date === todayStr && hasPunchedIn;
                    const rowShift =
                      isTodayRow && !isShiftAssigned
                        ? 'Open Shift'
                        : rec.shiftScheduleRef || 'Open Shift';
                    const rowBreak = isTodayRow
                      ? formatMinutes(liveBreakMinutes)
                      : rec.breakMinutes !== undefined
                        ? formatMinutes(rec.breakMinutes)
                        : '0m';
                    const rowNet = isTodayRow
                      ? formatMinutes(netWorkedMinutes)
                      : rec.workedMinutes !== undefined
                        ? formatMinutes(rec.workedMinutes)
                        : '0m';
                    const rowHasPendingReg = regularizations.some(
                      (r) =>
                        r.workday === rec.date &&
                        ['submitted', 'under_review', 'awaiting_info', 'approved'].includes(
                          r.approvalStatus,
                        ),
                    );
                    const needsAction =
                      isTodayRow || rec.isMissingPunch || rec.isLate || rec.status === 'absent';
                    const statusVariant =
                      rec.isMissingPunch || rec.status === 'absent'
                        ? 'danger'
                        : rec.isLate || rec.status === 'half_day'
                          ? 'warning'
                          : rec.status === 'on_leave'
                            ? 'info'
                            : 'success';
                    const statusText = rec.isMissingPunch
                      ? 'Missing Punch'
                      : rec.isLate
                        ? 'Late'
                        : isTodayRow && !hasPunchedOut
                          ? 'Present · Active'
                          : rec.status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

                    return (
                      <div
                        key={rec.id}
                        className="ess-att-mobile-log-card"
                        onClick={() => setSelectedDateStr(rec.date)}
                      >
                        <div className="ess-att-mobile-log-top">
                          <span className="ess-att-mobile-log-date">
                            {formatLogDateLabel(rec.date)}
                          </span>
                          <Badge variant={statusVariant} size="sm">
                            {statusText}
                          </Badge>
                        </div>

                        {rec.status === 'absent' && !rec.checkInTime ? (
                          <div className="ess-att-mobile-log-metrics">
                            No punch recorded · {rowShift}
                          </div>
                        ) : (
                          <div className="ess-att-mobile-log-metrics">
                            <span>
                              In: <strong>{formatDisplayTime(rec.checkInTime)}</strong>
                            </span>
                            <span>
                              Out: <strong>{formatDisplayTime(rec.checkOutTime)}</strong>
                            </span>
                            <span>
                              Net: <strong>{rowNet}</strong>
                            </span>
                          </div>
                        )}

                        <div className="ess-att-mobile-log-footer">
                          <span className="ess-att-mobile-log-shift">
                            {rowShift} · Break: {rowBreak}
                          </span>
                          {needsAction ? (
                            <button
                              type="button"
                              className="ess-att-mobile-log-reg-btn"
                              disabled={rowHasPendingReg}
                              onClick={(e) => {
                                e.stopPropagation();
                                setRegDate(rec.date);
                                setRegCheckIn(rec.checkInTime || '09:00');
                                setRegCheckOut(rec.checkOutTime || '18:00');
                                setRegError(null);
                                setRegularizeOpen(true);
                              }}
                            >
                              {rowHasPendingReg ? 'Pending' : 'Regularize →'}
                            </button>
                          ) : (
                            <BezentIcon name="chevronRight" size={16} color="currentColor" />
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </>
          ) : (
            <div className="ess-att-requests-panel">
              <div className="ess-att-quota-banner">
                <div className="ess-att-quota-banner-left">
                  <svg
                    width="18"
                    height="18"
                    viewBox="0 0 20 20"
                    fill="none"
                    aria-hidden="true"
                    className="ess-att-quota-ring"
                  >
                    <circle
                      cx="10"
                      cy="10"
                      r="7.5"
                      stroke="#ddd6fe"
                      strokeWidth="2.5"
                      fill="none"
                    />
                    <circle
                      cx="10"
                      cy="10"
                      r="7.5"
                      stroke="#6d28d9"
                      strokeWidth="2.5"
                      strokeLinecap="round"
                      strokeDasharray={47.12}
                      strokeDashoffset={
                        47.12 -
                        (Math.min(
                          1,
                          summary.regularizationQuotaLimit > 0
                            ? summary.regularizationQuotaUsed / summary.regularizationQuotaLimit
                            : 0,
                        ) || 0.08) *
                          47.12
                      }
                      transform="rotate(-90 10 10)"
                    />
                  </svg>
                  <span className="ess-att-quota-banner-text">
                    Quota: {summary.regularizationQuotaUsed} of {summary.regularizationQuotaLimit}{' '}
                    used this month
                  </span>
                </div>
                <BezentIcon name="checkCircle" size={16} color="currentColor" />
              </div>

              {regularizations.length === 0 ? (
                <div className="ess-att-reg-empty">
                  <svg
                    className="ess-att-reg-empty-svg"
                    width="152"
                    height="110"
                    viewBox="0 0 152 110"
                    fill="none"
                    aria-hidden="true"
                  >
                    <ellipse cx="76" cy="98" rx="54" ry="7" fill="#eef2ff" />
                    <rect
                      x="44"
                      y="20"
                      width="64"
                      height="56"
                      rx="10"
                      fill="#ffffff"
                      stroke="#c7d2fe"
                      strokeWidth="2"
                    />
                    <path
                      d="M44 30C44 24.4772 48.4772 20 54 20H98C103.523 20 108 24.4772 108 30V36H44V30Z"
                      fill="#a78bfa"
                    />
                    <circle cx="58" cy="20" r="3" fill="#ffffff" stroke="#7c3aed" strokeWidth="2" />
                    <circle cx="94" cy="20" r="3" fill="#ffffff" stroke="#7c3aed" strokeWidth="2" />
                    <rect x="54" y="44" width="12" height="10" rx="2" fill="#eef2ff" />
                    <rect x="70" y="44" width="12" height="10" rx="2" fill="#d1fae5" />
                    <rect x="86" y="44" width="12" height="10" rx="2" fill="#e0e7ff" />
                    <rect x="54" y="58" width="12" height="10" rx="2" fill="#f1f5f9" />
                    <rect x="70" y="58" width="12" height="10" rx="2" fill="#fef3c7" />
                    <rect x="86" y="58" width="12" height="10" rx="2" fill="#f1f5f9" />
                    <rect
                      x="18"
                      y="44"
                      width="34"
                      height="40"
                      rx="5"
                      transform="rotate(-8 18 44)"
                      fill="#ffffff"
                      stroke="#cbd5e1"
                      strokeWidth="1.5"
                    />
                    <line
                      x1="25"
                      y1="54"
                      x2="43"
                      y2="52"
                      stroke="#cbd5e1"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <line
                      x1="26"
                      y1="61"
                      x2="40"
                      y2="59"
                      stroke="#e2e8f0"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <rect
                      x="98"
                      y="42"
                      width="34"
                      height="40"
                      rx="5"
                      transform="rotate(8 98 42)"
                      fill="#ffffff"
                      stroke="#cbd5e1"
                      strokeWidth="1.5"
                    />
                    <line
                      x1="106"
                      y1="52"
                      x2="124"
                      y2="54"
                      stroke="#cbd5e1"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <line
                      x1="105"
                      y1="59"
                      x2="119"
                      y2="61"
                      stroke="#e2e8f0"
                      strokeWidth="2"
                      strokeLinecap="round"
                    />
                    <path
                      d="M124 22L138 14L130 28L127 24L124 22Z"
                      fill="#ffffff"
                      stroke="#94a3b8"
                      strokeWidth="1.5"
                      strokeLinejoin="round"
                    />
                    <circle cx="28" cy="24" r="2.5" fill="#fde68a" />
                    <circle cx="134" cy="40" r="2.5" fill="#a7f3d0" />
                  </svg>

                  <h4 className="ess-att-reg-empty-title">No regularization requests yet</h4>
                  <p className="ess-att-reg-empty-desc">
                    Need to fix a missed punch, late entry, or shift correction? Submit a request
                    here.
                  </p>
                  <button
                    type="button"
                    className="ess-att-reg-empty-btn"
                    onClick={() => {
                      setRegDate(selectedDateStr || today.date);
                      setRegReason('');
                      setRegError(null);
                      setRegularizeOpen(true);
                    }}
                  >
                    <BezentIcon name="regularizeAttendance" size={16} color="currentColor" />
                    <span>Submit New Request</span>
                  </button>
                  <span className="ess-att-reg-empty-hint">
                    {Math.max(
                      0,
                      summary.regularizationQuotaLimit - summary.regularizationQuotaUsed,
                    )}{' '}
                    of {summary.regularizationQuotaLimit} monthly quota available · Resets next
                    month
                  </span>
                </div>
              ) : (
                <>
                  <div className="ess-att-table-wrap ess-att-table-wrap--desktop">
                    <Table hoverable>
                      <TableHead>
                        <TableRow>
                          <TableHeaderCell>Request #</TableHeaderCell>
                          <TableHeaderCell>Workday</TableHeaderCell>
                          <TableHeaderCell>Correction</TableHeaderCell>
                          <TableHeaderCell>Reason</TableHeaderCell>
                          <TableHeaderCell>Approval Status</TableHeaderCell>
                          <TableHeaderCell>Application Status</TableHeaderCell>
                          <TableHeaderCell>Submitted</TableHeaderCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {regularizations.map((reg) => (
                          <TableRow key={reg.id}>
                            <TableCell>
                              <strong>{reg.requestNumber}</strong>
                            </TableCell>
                            <TableCell>{reg.workday}</TableCell>
                            <TableCell>
                              {reg.proposedCheckIn || reg.proposedCheckOut
                                ? `${reg.proposedCheckIn || '--:--'} – ${reg.proposedCheckOut || '--:--'}`
                                : reg.proposedCorrection || '—'}
                            </TableCell>
                            <TableCell>{reg.reason}</TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  reg.approvalStatus === 'approved'
                                    ? 'success'
                                    : reg.approvalStatus === 'rejected'
                                      ? 'danger'
                                      : 'warning'
                                }
                                size="sm"
                              >
                                {reg.approvalStatus.toUpperCase()}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  reg.applicationStatus === 'applied'
                                    ? 'success'
                                    : reg.applicationStatus === 'failed'
                                      ? 'danger'
                                      : 'neutral'
                                }
                                size="sm"
                              >
                                {reg.applicationStatus === 'not_applicable'
                                  ? 'Not Applicable'
                                  : reg.applicationStatus
                                      .replace(/_/g, ' ')
                                      .replace(/\b\w/g, (c) => c.toUpperCase())}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              {reg.submittedAt
                                ? new Date(reg.submittedAt).toLocaleDateString('en-US', {
                                    month: 'short',
                                    day: '2-digit',
                                    year: 'numeric',
                                  })
                                : '—'}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>

                  <div className="ess-att-mobile-log-list">
                    {regularizations.map((reg) => (
                      <div key={reg.id} className="ess-att-mobile-log-card">
                        <div className="ess-att-mobile-log-top">
                          <span className="ess-att-mobile-log-date">{reg.requestNumber}</span>
                          <Badge
                            variant={
                              reg.approvalStatus === 'approved'
                                ? 'success'
                                : reg.approvalStatus === 'rejected'
                                  ? 'danger'
                                  : 'warning'
                            }
                            size="sm"
                          >
                            {reg.approvalStatus.toUpperCase()}
                          </Badge>
                        </div>
                        <div className="ess-att-mobile-log-metrics">
                          <span>
                            Date: <strong>{reg.workday}</strong>
                          </span>
                          <span>
                            Time:{' '}
                            <strong>
                              {reg.proposedCheckIn || reg.proposedCheckOut
                                ? `${reg.proposedCheckIn || '--:--'} – ${reg.proposedCheckOut || '--:--'}`
                                : reg.proposedCorrection || '—'}
                            </strong>
                          </span>
                        </div>
                        <div className="ess-att-mobile-log-footer">
                          <span className="ess-att-mobile-log-shift">{reg.reason}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </section>
      </div>

      {/* ── Break Selection Modal ─────────────────────────────────── */}
      <Modal
        isOpen={breakModalOpen}
        title="Select Break Type"
        onClose={() => setBreakModalOpen(false)}
        footer={
          <Inline gap="sm" justify="end">
            <Button
              id="att-break-cancel"
              variant="secondary"
              onClick={() => setBreakModalOpen(false)}
              disabled={punchLoading}
            >
              Cancel
            </Button>
            <Button
              id="att-break-submit"
              variant="primary"
              onClick={handleStartBreak}
              loading={punchLoading}
              leftIcon={<BezentIcon name="coffee" size={16} />}
            >
              Start Break
            </Button>
          </Inline>
        }
      >
        <Stack gap="md">
          <span>Choose your break type below. Your work timer will pause during your break.</span>
          <Grid columns={3} gap="sm">
            {BREAK_OPTIONS.map((opt) => (
              <Card
                key={opt.value}
                variant={selectedBreakType === opt.value ? 'interactive' : 'flat'}
                onClick={() => setSelectedBreakType(opt.value)}
              >
                <Stack gap="xs" align="center">
                  <strong>{opt.label}</strong>
                  <span>{opt.desc}</span>
                </Stack>
              </Card>
            ))}
          </Grid>
          <Input
            label="Notes (Optional)"
            placeholder="e.g. Lunch with team, client coffee..."
            value={breakNotes}
            onChange={(e) => setBreakNotes(e.target.value)}
          />
        </Stack>
      </Modal>

      {/* ── Regularization Modal (Phase 3 Integration) ─────────────── */}
      <Modal
        isOpen={regularizeOpen}
        title="Attendance Regularization Request"
        onClose={() => setRegularizeOpen(false)}
        footer={
          <Inline gap="sm" justify="end">
            <Button id="reg-cancel" variant="secondary" onClick={() => setRegularizeOpen(false)}>
              Cancel
            </Button>
            <Button
              id="reg-submit"
              variant="primary"
              onClick={handleRegularize}
              loading={regLoading}
              disabled={Boolean(activeRegForModalDate) || !regDate || !regReason.trim()}
            >
              Submit Request
            </Button>
          </Inline>
        }
      >
        <Stack gap="md">
          {activeRegForModalDate && (
            <Alert variant="warning" title="Active Request Exists">
              A regularization request ({activeRegForModalDate.requestNumber}) is already{' '}
              <strong>{activeRegForModalDate.approvalStatus.toUpperCase()}</strong> for {regDate}.
              Duplicate submissions are not permitted.
            </Alert>
          )}
          {regError && (
            <Alert variant="error" title="Submission Error">
              {regError}
            </Alert>
          )}
          <span>
            Regularize missing punches, biometric mismatches, or field work. Current monthly quota:{' '}
            <strong>
              {summary.regularizationQuotaUsed} of {summary.regularizationQuotaLimit} used
            </strong>
            .
          </span>
          <FormSection title="Correction Details">
            <FormGrid columns={1}>
              <LocaleDatePicker
                label="Date"
                value={regDate}
                onChange={(next) => setRegDate(next)}
              />
              <TimePicker
                label="Check-In Time"
                value={regCheckIn}
                showSeconds={false}
                use12Hour
                onChange={(next) => setRegCheckIn(next)}
              />
              <TimePicker
                label="Check-Out Time"
                value={regCheckOut}
                showSeconds={false}
                use12Hour
                onChange={(next) => setRegCheckOut(next)}
              />
              <Input
                label="Reason"
                placeholder="Detailed reason for regularization (e.g. Client visit, Biometric device offline)"
                value={regReason}
                onChange={(e) => setRegReason(e.target.value)}
              />
            </FormGrid>
          </FormSection>
        </Stack>
      </Modal>
    </Page>
  );
}
