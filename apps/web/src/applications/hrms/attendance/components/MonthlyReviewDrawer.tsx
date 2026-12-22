import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  IconButton,
  Input,
  LoadingState,
  Modal,
  Select,
  Stack,
  Tabs,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { getAvatarColor } from '../../employees/model/employeeModel';
import { MonthlyReviewDailyCalendar } from './MonthlyReviewDailyCalendar';
import { MonthlyReviewHistoryTimeline } from './MonthlyReviewHistoryTimeline';
import {
  REVIEW_NOTE_QUICK_CHIPS,
  buildCompositionSegments,
  computePayableAndLopDays,
  formatApprovalTimestamp,
  formatMonthTitle,
  formatSummaryDays,
  getDrawerReviewStatusBadge,
} from '../utils/monthlyReviewDrawerUtils';
import type {
  ManualCorrectionPayload,
  MonthlySummaryDailyRecord,
  MonthlySummaryReviewHistoryItem,
  MonthlySummaryRow,
  RegularizationSubmissionInput,
} from '../types/attendance.types';

export type MonthlyReviewDrawerTab = 'summary' | 'days' | 'history';

export interface MonthlyReviewDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  loading: boolean;
  summary: MonthlySummaryRow | null;
  activeTab: MonthlyReviewDrawerTab;
  onTabChange: (tab: MonthlyReviewDrawerTab) => void;
  calendarMonth: string;
  onChangeCalendarMonth: (nextMonth: string) => void;
  days: MonthlySummaryDailyRecord[];
  daysLoading?: boolean;
  history: MonthlySummaryReviewHistoryItem[];
  hasPrevEmployee: boolean;
  hasNextEmployee: boolean;
  onPrevEmployee: () => void;
  onNextEmployee: () => void;
  onApprove: (summary: MonthlySummaryRow, note: string) => Promise<void>;
  onSendBack: (summary: MonthlySummaryRow, reason: string) => Promise<void>;
  onAdjustDay: (payload: ManualCorrectionPayload) => Promise<void>;
  onRegularizeDay: (payload: RegularizationSubmissionInput) => Promise<void>;
  onExportHistory: (format: 'csv' | 'pdf') => Promise<void>;
}

export const MonthlyReviewDrawer: React.FC<MonthlyReviewDrawerProps> = ({
  isOpen,
  onClose,
  loading,
  summary,
  activeTab,
  onTabChange,
  calendarMonth,
  onChangeCalendarMonth,
  days,
  daysLoading = false,
  history,
  hasPrevEmployee,
  hasNextEmployee,
  onPrevEmployee,
  onNextEmployee,
  onApprove,
  onSendBack,
  onAdjustDay,
  onRegularizeDay,
  onExportHistory,
}) => {
  const [reviewNote, setReviewNote] = useState<string>(summary?.reviewNotes ?? '');
  const [noteError, setNoteError] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const [submittingApprove, setSubmittingApprove] = useState(false);
  const [submittingSendBack, setSubmittingSendBack] = useState(false);
  const [showApproveConfirm, setShowApproveConfirm] = useState(false);
  const [exportingHistory, setExportingHistory] = useState(false);

  // Selected day for Calendar view
  const [selectedCalDate, setSelectedCalDate] = useState<string | null>(null);

  // Sync local drawer state whenever user navigates prev/next employee or reopens
  useEffect(() => {
    setReviewNote(summary?.reviewNotes ?? '');
    setNoteError(null);
    setSelectedCalDate(null);
    setShowApproveConfirm(false);
  }, [summary?.id, summary?.reviewNotes]);

  // Adjust modal state
  const [adjustTarget, setAdjustTarget] = useState<MonthlySummaryDailyRecord | null>(null);
  const [adjustStatus, setAdjustStatus] = useState<'present' | 'half_day' | 'absent'>('present');
  const [adjustCheckIn, setAdjustCheckIn] = useState('09:00');
  const [adjustCheckOut, setAdjustCheckOut] = useState('18:00');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustError, setAdjustError] = useState<string | null>(null);
  const [adjustSubmitting, setAdjustSubmitting] = useState(false);

  // Regularize modal state
  const [regTarget, setRegTarget] = useState<MonthlySummaryDailyRecord | null>(null);
  const [regType, setRegType] =
    useState<RegularizationSubmissionInput['requestType']>('missing_in');
  const [regIn, setRegIn] = useState('09:00');
  const [regOut, setRegOut] = useState('18:00');
  const [regReason, setRegReason] = useState('');
  const [regError, setRegError] = useState<string | null>(null);
  const [regSubmitting, setRegSubmitting] = useState(false);

  const metrics = useMemo(() => (summary ? computePayableAndLopDays(summary) : null), [summary]);
  const segments = useMemo(() => (summary ? buildCompositionSegments(summary) : []), [summary]);

  // Compute SVG composition bar segment rectangles without inline styles
  const svgSegments = useMemo(() => {
    let cursor = 0;
    return segments
      .filter((s) => s.widthPct > 0)
      .map((s) => {
        const x = cursor;
        cursor += s.widthPct;
        return { ...s, x };
      });
  }, [segments]);

  if (!isOpen || !summary || !metrics) return null;

  const statusBadge = getDrawerReviewStatusBadge(summary);
  const isApproved = statusBadge.key === 'approved';
  const isFrozen = statusBadge.key === 'frozen';

  const totalAccountedDays =
    metrics.presentDays +
    metrics.leaveDays +
    metrics.weeklyOffDays +
    metrics.holidayDays +
    metrics.lopDays;
  const payableSharePct =
    totalAccountedDays > 0 ? Math.round((metrics.payableDays / totalAccountedDays) * 100) : 0;
  const openExceptionCount =
    Number(summary.unresolvedExceptions || 0) + Number(summary.pendingCorrections || 0);
  const missedPunches = Number(summary.missedPunchCount || 0);
  const lateOccurrences = Number(summary.lateOccurrences || 0);
  const earlyExitOccurrences = Number(summary.earlyExitOccurrences || 0);
  const payrollReadinessLabel =
    summary.payrollReadiness === 'ready'
      ? 'Ready for payroll'
      : summary.payrollReadiness === 'blocked'
        ? 'Blocked'
        : 'In review';

  const handleApplyQuickNoteChip = (chip: string) => {
    setReviewNote((prev) => {
      const trimmed = prev.trim();
      if (!trimmed) return chip;
      if (trimmed.toLowerCase().includes(chip.toLowerCase())) return prev;
      return `${trimmed}. ${chip}`;
    });
    setNoteError(null);
  };

  const handleSendBackAction = async () => {
    if (!reviewNote.trim()) {
      setNoteError('Review note is required when sending back for correction.');
      onTabChange('summary');
      textareaRef.current?.focus();
      return;
    }
    setNoteError(null);
    setSubmittingSendBack(true);
    try {
      await onSendBack(summary, reviewNote.trim());
    } finally {
      setSubmittingSendBack(false);
    }
  };

  const handleConfirmApprove = async () => {
    setSubmittingApprove(true);
    try {
      await onApprove(summary, reviewNote.trim());
      setShowApproveConfirm(false);
    } finally {
      setSubmittingApprove(false);
    }
  };

  const openAdjustModal = (rec: MonthlySummaryDailyRecord) => {
    setAdjustTarget(rec);
    setAdjustStatus('present');
    setAdjustCheckIn(rec.checkInTime ? rec.checkInTime.slice(0, 5) : '09:00');
    setAdjustCheckOut(rec.checkOutTime ? rec.checkOutTime.slice(0, 5) : '18:00');
    setAdjustReason('');
    setAdjustError(null);
  };

  const handleSubmitAdjust = async () => {
    if (!adjustTarget) return;
    if (!adjustReason.trim()) {
      setAdjustError('Reason is required for attendance adjustments.');
      return;
    }
    setAdjustError(null);
    setAdjustSubmitting(true);
    try {
      await onAdjustDay({
        employeeId: summary.employeeId,
        date: adjustTarget.date,
        status: adjustStatus,
        checkInTime: adjustStatus === 'absent' ? undefined : adjustCheckIn || undefined,
        checkOutTime: adjustStatus === 'absent' ? undefined : adjustCheckOut || undefined,
        reason: adjustReason.trim(),
        notes: adjustReason.trim(),
      });
      setAdjustTarget(null);
    } catch (err: unknown) {
      setAdjustError(err instanceof Error ? err.message : 'Failed to save adjustment.');
    } finally {
      setAdjustSubmitting(false);
    }
  };

  const openRegularizeModal = (rec: MonthlySummaryDailyRecord) => {
    setRegTarget(rec);
    setRegType(rec.isMissingPunch ? 'missing_out' : 'status_correction');
    setRegIn(rec.checkInTime ? rec.checkInTime.slice(0, 5) : '09:00');
    setRegOut(rec.checkOutTime ? rec.checkOutTime.slice(0, 5) : '18:00');
    setRegReason('');
    setRegError(null);
  };

  const handleSubmitRegularize = async () => {
    if (!regTarget) return;
    if (!regReason.trim()) {
      setRegError('Reason is required to submit a regularization.');
      return;
    }
    setRegError(null);
    setRegSubmitting(true);
    try {
      await onRegularizeDay({
        employeeId: summary.employeeId,
        workday: regTarget.date,
        requestType: regType,
        proposedCheckIn: regIn || undefined,
        proposedCheckOut: regOut || undefined,
        proposedStatus: 'present',
        reason: regReason.trim(),
      });
      setRegTarget(null);
    } catch (err: unknown) {
      setRegError(err instanceof Error ? err.message : 'Failed to submit regularization.');
    } finally {
      setRegSubmitting(false);
    }
  };

  const handleExport = async (format: 'csv' | 'pdf') => {
    setExportingHistory(true);
    try {
      await onExportHistory(format);
    } finally {
      setExportingHistory(false);
    }
  };

  const headerContent = (
    <div className="bezent-mr-header">
      <Avatar
        initials={summary.employeeName.slice(0, 2).toUpperCase()}
        color={getAvatarColor(summary.employeeId)}
        alt={summary.employeeName}
      />
      <div className="bezent-mr-header__info">
        <div className="bezent-mr-header__top-row">
          <span className="bezent-mr-header__name">{summary.employeeName}</span>
          <span
            title={statusBadge.tooltip}
            className={`bezent-mr-status-pill bezent-mr-status-pill--${statusBadge.key}`}
          >
            <Badge variant={statusBadge.variant}>{statusBadge.label}</Badge>
          </span>
        </div>
        <div className="bezent-mr-header__emp-meta">
          {`${summary.employeeCode} · ${summary.departmentName}`}
        </div>
        <div className="bezent-mr-header__subtitle">
          {`Monthly review · ${formatMonthTitle(summary.month)}`}
        </div>
      </div>
    </div>
  );

  const headerNavActions = (
    <div className="bezent-mr-header-nav" role="group" aria-label="Switch employee">
      <button
        type="button"
        className="bezent-mr-nav-btn"
        onClick={onPrevEmployee}
        disabled={!hasPrevEmployee || loading}
        aria-label="Previous employee"
        title="Previous employee"
      >
        <BezentIcon name="chevronLeft" size={16} />
      </button>
      <button
        type="button"
        className="bezent-mr-nav-btn"
        onClick={onNextEmployee}
        disabled={!hasNextEmployee || loading}
        aria-label="Next employee"
        title="Next employee"
      >
        <BezentIcon name="chevronRight" size={16} />
      </button>
    </div>
  );

  const drawerTabs = (
    <Tabs
      className="bezent-mr-tabs"
      items={[
        { id: 'summary', label: 'Summary' },
        { id: 'days', label: 'Daily breakdown' },
        { id: 'history', label: 'History', count: history.length },
      ]}
      activeId={activeTab}
      onChange={(tabId) => onTabChange(tabId as MonthlyReviewDrawerTab)}
    />
  );

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        variant="drawer"
        size="drawer"
        className="bezent-attendance-monthly-drawer bezent-mr-drawer"
        title={headerContent}
        headerActions={headerNavActions}
        headerBottom={drawerTabs}
        footer={
          !loading ? (
            <div className="bezent-mr-drawer-footer">
              <IconButton variant="ghost" tooltipDirection="up" label="Close" onClick={onClose}>
                <BezentIcon name="close" size={18} />
              </IconButton>
              {!isFrozen && (
                <div className="bezent-mr-drawer-footer__actions">
                  <IconButton
                    variant="ghost"
                    tooltipDirection="up"
                    label={submittingSendBack ? 'Sending back...' : 'Send back'}
                    onClick={handleSendBackAction}
                    disabled={submittingSendBack || submittingApprove}
                  >
                    <BezentIcon name="undo" size={18} />
                  </IconButton>
                  <IconButton
                    variant="solid"
                    tooltipDirection="up"
                    label={isApproved ? 'Approved' : 'Approve'}
                    active={isApproved}
                    onClick={() => setShowApproveConfirm(true)}
                    disabled={isApproved || submittingApprove}
                  >
                    <BezentIcon name="check" size={18} />
                  </IconButton>
                </div>
              )}
            </div>
          ) : undefined
        }
      >
        {loading ? (
          <LoadingState label="Fetching monthly attendance review..." />
        ) : (
          <div className="bezent-mr-body">
            {/* TAB 1: SUMMARY */}
            {activeTab === 'summary' && (
              <Stack gap="md">
                {/* Post-approval metadata strip */}
                {isApproved && (
                  <Alert variant="success" title="Approved" className="bezent-mr-approved-banner">
                    {`Approved by ${
                      summary.reviewedByUserName || summary.reviewedByUserId || 'HR Reviewer'
                    } on ${formatApprovalTimestamp(summary.reviewedAt)}`}
                  </Alert>
                )}

                {/* Hero Card: Payable Days + LOP Callout + Segmented Composition Bar */}
                <section className="bezent-mr-hero-card" aria-label="Payable days overview">
                  <div className="bezent-mr-hero-card__top">
                    <div className="bezent-mr-hero-card__payable">
                      <div className="bezent-mr-hero-card__eyebrow-row">
                        <span className="bezent-mr-hero-card__eyebrow">Payable Days</span>
                        {totalAccountedDays > 0 && (
                          <span className="bezent-mr-hero-card__share-pill">
                            {`${payableSharePct}% of ${formatSummaryDays(totalAccountedDays)}d`}
                          </span>
                        )}
                      </div>
                      <div className="bezent-mr-hero-card__metric-row">
                        <span
                          className="bezent-mr-hero-card__value"
                          data-testid="payable-days-value"
                        >
                          {formatSummaryDays(metrics.payableDays)}
                        </span>
                        <span className="bezent-mr-hero-card__unit">
                          {metrics.payableDays === 1 ? 'day' : 'days'}
                        </span>
                      </div>
                    </div>

                    <div
                      className={`bezent-mr-hero-card__lop ${
                        metrics.lopDays > 0 ? 'has-lop' : 'is-clear'
                      }`}
                    >
                      <span className="bezent-mr-hero-card__lop-label">LOP Days</span>
                      <strong
                        className="bezent-mr-hero-card__lop-value"
                        data-testid="lop-days-value"
                      >
                        {`${formatSummaryDays(metrics.lopDays)} ${metrics.lopDays === 1 ? 'day' : 'days'}`}
                      </strong>
                      <span className="bezent-mr-hero-card__lop-sub">
                        {metrics.lopDays > 0 ? 'Unpaid deduction' : 'No deductions'}
                      </span>
                    </div>
                  </div>

                  {/* Segmented Composition Bar (Weekly off, Absent, Present, Leave, Holiday) */}
                  <div className="bezent-mr-comp-wrap">
                    <div className="bezent-mr-comp-bar-frame">
                      <svg
                        viewBox="0 0 100 8"
                        preserveAspectRatio="none"
                        className="bezent-mr-comp-bar"
                        role="img"
                        aria-label="Attendance day composition bar"
                      >
                        <rect x="0" y="0" width="100" height="8" className="bezent-mr-seg--track" />
                        {svgSegments.map((seg) => (
                          <rect
                            key={seg.key}
                            x={seg.x}
                            y="0"
                            width={seg.widthPct}
                            height="8"
                            className={`bezent-mr-seg ${seg.colorClass}`}
                          >
                            <title>{`${seg.label}: ${formatSummaryDays(seg.count)} days`}</title>
                          </rect>
                        ))}
                      </svg>
                    </div>

                    <div className="bezent-mr-comp-legend">
                      {segments.map((seg) => (
                        <span
                          key={seg.key}
                          className={`bezent-mr-comp-legend__item ${
                            seg.count > 0 ? 'is-nonzero' : 'is-zero'
                          }`}
                        >
                          <span
                            className={`bezent-mr-comp-legend__dot ${seg.colorClass}`}
                            aria-hidden="true"
                          />
                          <span className="bezent-mr-comp-legend__label">{seg.label}</span>
                          <strong className="bezent-mr-comp-legend__count">
                            {formatSummaryDays(seg.count)}
                          </strong>
                        </span>
                      ))}
                    </div>
                  </div>
                </section>

                {/* LOP Red Alert Strip when LOP > 0 */}
                {metrics.lopDays > 0 && (
                  <Alert variant="danger" className="bezent-mr-lop-alert">
                    {`${formatSummaryDays(metrics.lopDays)} absent ${
                      metrics.lopDays === 1 ? 'day' : 'days'
                    } will be marked as loss of pay.`}
                  </Alert>
                )}

                {/* 3 Secondary Stat Tiles */}
                <div className="bezent-mr-stat-tiles">
                  <div className="bezent-mr-stat-tile is-scheduled">
                    <div className="bezent-mr-stat-tile__head">
                      <span className="bezent-mr-stat-tile__icon is-scheduled" aria-hidden="true">
                        <BezentIcon name="calendar" size={14} />
                      </span>
                      <span className="bezent-mr-stat-tile__label">Scheduled</span>
                    </div>
                    <strong className="bezent-mr-stat-tile__value">
                      {`${formatSummaryDays(summary.scheduledDays)} days`}
                    </strong>
                    <span className="bezent-mr-stat-tile__sub">
                      {`${Math.round((summary.scheduledMinutes / 60) * 10) / 10}h scheduled`}
                    </span>
                  </div>

                  <div className="bezent-mr-stat-tile is-present">
                    <div className="bezent-mr-stat-tile__head">
                      <span className="bezent-mr-stat-tile__icon is-present" aria-hidden="true">
                        <BezentIcon name="checkCircle" size={14} />
                      </span>
                      <span className="bezent-mr-stat-tile__label">Present</span>
                    </div>
                    <strong className="bezent-mr-stat-tile__value">
                      {`${formatSummaryDays(summary.presentDays)} days`}
                    </strong>
                    <span className="bezent-mr-stat-tile__sub">
                      {`${summary.actualWorkedHours}h worked`}
                    </span>
                  </div>

                  <div className="bezent-mr-stat-tile is-leave">
                    <div className="bezent-mr-stat-tile__head">
                      <span className="bezent-mr-stat-tile__icon is-leave" aria-hidden="true">
                        <BezentIcon name="leave" size={14} />
                      </span>
                      <span className="bezent-mr-stat-tile__label">Leave</span>
                    </div>
                    <strong className="bezent-mr-stat-tile__value">
                      {`${formatSummaryDays(summary.leaveDays)} days`}
                    </strong>
                    <span className="bezent-mr-stat-tile__sub">Approved</span>
                  </div>
                </div>

                {/* Attendance & Payroll Signals Card */}
                <section
                  className="bezent-mr-signals-card"
                  aria-label="Attendance and payroll signals"
                >
                  <div className="bezent-mr-signals-card__header">
                    <div className="bezent-mr-signals-card__title-wrap">
                      <span className="bezent-mr-signals-card__title-icon" aria-hidden="true">
                        <BezentIcon name="attendance" size={15} />
                      </span>
                      <span className="bezent-mr-signals-card__title">Attendance Signals</span>
                    </div>
                    <button
                      type="button"
                      className="bezent-mr-signals-card__link"
                      onClick={() => onTabChange('days')}
                    >
                      <span>Inspect daily log</span>
                      <BezentIcon name="chevronRight" size={14} />
                    </button>
                  </div>

                  <div className="bezent-mr-signals-grid">
                    <div className="bezent-mr-signal-item">
                      <span className="bezent-mr-signal-item__label">Shift &amp; Schedule</span>
                      <strong className="bezent-mr-signal-item__value">
                        {summary.shiftName || 'Standard Shift'}
                      </strong>
                      <span className="bezent-mr-signal-item__meta">
                        {summary.locationName || summary.timezone}
                      </span>
                    </div>

                    <div className="bezent-mr-signal-item">
                      <span className="bezent-mr-signal-item__label">Punctuality</span>
                      <strong
                        className={`bezent-mr-signal-item__value ${
                          lateOccurrences + earlyExitOccurrences > 0 ? 'is-warn' : 'is-ok'
                        }`}
                      >
                        {lateOccurrences + earlyExitOccurrences > 0
                          ? `${lateOccurrences} late · ${earlyExitOccurrences} early`
                          : 'On time'}
                      </strong>
                      <span className="bezent-mr-signal-item__meta">
                        {summary.lateMinutes > 0
                          ? `${summary.lateMinutes}m total late`
                          : 'No late penalties'}
                      </span>
                    </div>

                    <div className="bezent-mr-signal-item">
                      <span className="bezent-mr-signal-item__label">Missing Punches</span>
                      <strong
                        className={`bezent-mr-signal-item__value ${
                          missedPunches > 0 ? 'is-warn' : 'is-ok'
                        }`}
                      >
                        {missedPunches > 0 ? `${missedPunches} pending` : 'None'}
                      </strong>
                      <span className="bezent-mr-signal-item__meta">
                        {missedPunches > 0 ? 'Requires regularization' : 'All punches paired'}
                      </span>
                    </div>

                    <div className="bezent-mr-signal-item">
                      <span className="bezent-mr-signal-item__label">Payroll &amp; Exceptions</span>
                      <strong
                        className={`bezent-mr-signal-item__value ${
                          openExceptionCount > 0 || summary.payrollReadiness === 'blocked'
                            ? 'is-danger'
                            : 'is-ok'
                        }`}
                      >
                        {openExceptionCount > 0
                          ? `${openExceptionCount} open ${
                              openExceptionCount === 1 ? 'exception' : 'exceptions'
                            }`
                          : payrollReadinessLabel}
                      </strong>
                      <span className="bezent-mr-signal-item__meta">
                        {summary.onDutyDays > 0
                          ? `${formatSummaryDays(summary.onDutyDays)}d on duty`
                          : `Status: ${payrollReadinessLabel}`}
                      </span>
                    </div>
                  </div>
                </section>

                {/* Review Note Card + Quick-Fill Chips */}
                <div className="bezent-mr-note-section bezent-mr-note-card">
                  <div className="bezent-mr-note-header">
                    <div className="bezent-mr-note-label-wrap">
                      <BezentIcon name="notes" size={14} className="bezent-mr-note-icon" />
                      <label htmlFor="monthly-review-note-input" className="bezent-mr-note-label">
                        Review note
                      </label>
                    </div>
                    <span className="bezent-mr-note-hint">Required for Send back</span>
                  </div>

                  <div
                    className="bezent-mr-note-chips"
                    role="group"
                    aria-label="Quick-fill review note phrases"
                  >
                    {REVIEW_NOTE_QUICK_CHIPS.map((chip) => {
                      const isUsed = reviewNote.toLowerCase().includes(chip.toLowerCase());
                      return (
                        <button
                          key={chip}
                          type="button"
                          className={`bezent-mr-note-chip ${isUsed ? 'is-selected' : ''}`}
                          onClick={() => handleApplyQuickNoteChip(chip)}
                        >
                          {isUsed && <BezentIcon name="check" size={12} />}
                          <span>{chip}</span>
                        </button>
                      );
                    })}
                  </div>

                  <textarea
                    id="monthly-review-note-input"
                    ref={textareaRef}
                    rows={3}
                    className={`bezent-mr-textarea ${noteError ? 'has-error' : ''}`}
                    placeholder="Add review note (required when sending back)..."
                    value={reviewNote}
                    onChange={(e) => {
                      setReviewNote(e.target.value);
                      if (e.target.value.trim()) setNoteError(null);
                    }}
                  />
                  {noteError && (
                    <span className="bezent-mr-field-error" role="alert">
                      {noteError}
                    </span>
                  )}
                </div>
              </Stack>
            )}

            {/* TAB 2: DAILY BREAKDOWN CALENDAR */}
            {activeTab === 'days' && (
              <MonthlyReviewDailyCalendar
                month={calendarMonth}
                onChangeMonth={onChangeCalendarMonth}
                days={days}
                loading={daysLoading}
                summary={summary}
                isLocked={isFrozen}
                selectedDate={selectedCalDate}
                onSelectDate={(dateStr) => setSelectedCalDate(dateStr)}
                onOpenAdjust={openAdjustModal}
                onOpenRegularize={openRegularizeModal}
              />
            )}

            {/* TAB 3: AUDIT HISTORY TIMELINE */}
            {activeTab === 'history' && (
              <MonthlyReviewHistoryTimeline
                summary={summary}
                history={history}
                onExport={handleExport}
                exporting={exportingHistory}
              />
            )}
          </div>
        )}
      </Modal>

      {/* Approve Confirmation Dialog showing Payable Days & LOP Days */}
      {showApproveConfirm && (
        <Modal
          isOpen={true}
          onClose={() => !submittingApprove && setShowApproveConfirm(false)}
          title="Confirm Approval"
          size="sm"
        >
          <Stack gap="md">
            <p className="bezent-mr-confirm-desc">
              {`Approve monthly attendance for ${summary.employeeName} (${formatMonthTitle(
                summary.month,
              )})?`}
            </p>

            <div className="bezent-mr-confirm-summary">
              <div className="bezent-mr-confirm-box">
                <span className="bezent-mr-confirm-box__label">Payable Days</span>
                <strong className="bezent-mr-confirm-box__value">
                  {`${formatSummaryDays(metrics.payableDays)} days`}
                </strong>
              </div>
              <div className="bezent-mr-confirm-box is-lop">
                <span className="bezent-mr-confirm-box__label">LOP Days</span>
                <strong className="bezent-mr-confirm-box__value">
                  {`${formatSummaryDays(metrics.lopDays)} days`}
                </strong>
              </div>
            </div>

            {reviewNote.trim() && (
              <blockquote className="bezent-mr-hist-note">{reviewNote.trim()}</blockquote>
            )}

            <div className="bezent-mr-modal-actions">
              <Button
                variant="outline"
                disabled={submittingApprove}
                onClick={() => setShowApproveConfirm(false)}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                leftIcon={<BezentIcon name="check" size={16} />}
                disabled={submittingApprove}
                onClick={handleConfirmApprove}
              >
                {submittingApprove ? 'Approving...' : 'Confirm Approve'}
              </Button>
            </div>
          </Stack>
        </Modal>
      )}

      {/* Adjust Day Attendance Dialog (Mandatory Reason) */}
      {adjustTarget && (
        <Modal
          isOpen={true}
          onClose={() => !adjustSubmitting && setAdjustTarget(null)}
          title={`Adjust Attendance · ${adjustTarget.date}`}
          size="sm"
        >
          <Stack gap="md">
            <Select
              label="Status"
              value={adjustStatus}
              onChange={(e) => setAdjustStatus(e.target.value as 'present' | 'half_day' | 'absent')}
            >
              <option value="present">Present</option>
              <option value="half_day">Half Day</option>
              <option value="absent">Absent</option>
            </Select>

            {adjustStatus !== 'absent' && (
              <div className="bezent-mr-two-col">
                <Input
                  label="In Time"
                  type="time"
                  value={adjustCheckIn}
                  onChange={(e) => setAdjustCheckIn(e.target.value)}
                />
                <Input
                  label="Out Time"
                  type="time"
                  value={adjustCheckOut}
                  onChange={(e) => setAdjustCheckOut(e.target.value)}
                />
              </div>
            )}

            <div className="bezent-mr-note-section">
              <label htmlFor="mr-adjust-reason" className="bezent-mr-note-label">
                Reason (required)
              </label>
              <textarea
                id="mr-adjust-reason"
                rows={2}
                className={`bezent-mr-textarea ${adjustError ? 'has-error' : ''}`}
                placeholder="Enter reason for manual adjustment..."
                value={adjustReason}
                onChange={(e) => {
                  setAdjustReason(e.target.value);
                  if (e.target.value.trim()) setAdjustError(null);
                }}
              />
              {adjustError && (
                <span className="bezent-mr-field-error" role="alert">
                  {adjustError}
                </span>
              )}
            </div>

            <div className="bezent-mr-modal-actions">
              <Button
                variant="outline"
                disabled={adjustSubmitting}
                onClick={() => setAdjustTarget(null)}
              >
                Cancel
              </Button>
              <Button variant="primary" disabled={adjustSubmitting} onClick={handleSubmitAdjust}>
                {adjustSubmitting ? 'Saving...' : 'Save Adjustment'}
              </Button>
            </div>
          </Stack>
        </Modal>
      )}

      {/* Regularize Day Dialog (Mandatory Reason) */}
      {regTarget && (
        <Modal
          isOpen={true}
          onClose={() => !regSubmitting && setRegTarget(null)}
          title={`Regularize Attendance · ${regTarget.date}`}
          size="sm"
        >
          <Stack gap="md">
            <Select
              label="Request Type"
              value={regType}
              onChange={(e) =>
                setRegType(e.target.value as RegularizationSubmissionInput['requestType'])
              }
            >
              <option value="missing_in">Missing Check-In</option>
              <option value="missing_out">Missing Check-Out</option>
              <option value="both_missing">Both Check-In &amp; Check-Out Missing</option>
              <option value="incorrect_time">Incorrect Punch Time</option>
              <option value="status_correction">Status Correction</option>
              <option value="worked_hours">Worked Hours Correction</option>
            </Select>

            <div className="bezent-mr-two-col">
              <Input
                label="Proposed In"
                type="time"
                value={regIn}
                onChange={(e) => setRegIn(e.target.value)}
              />
              <Input
                label="Proposed Out"
                type="time"
                value={regOut}
                onChange={(e) => setRegOut(e.target.value)}
              />
            </div>

            <div className="bezent-mr-note-section">
              <label htmlFor="mr-reg-reason" className="bezent-mr-note-label">
                Reason (required)
              </label>
              <textarea
                id="mr-reg-reason"
                rows={2}
                className={`bezent-mr-textarea ${regError ? 'has-error' : ''}`}
                placeholder="Enter justification for regularization..."
                value={regReason}
                onChange={(e) => {
                  setRegReason(e.target.value);
                  if (e.target.value.trim()) setRegError(null);
                }}
              />
              {regError && (
                <span className="bezent-mr-field-error" role="alert">
                  {regError}
                </span>
              )}
            </div>

            <div className="bezent-mr-modal-actions">
              <Button variant="outline" disabled={regSubmitting} onClick={() => setRegTarget(null)}>
                Cancel
              </Button>
              <Button variant="primary" disabled={regSubmitting} onClick={handleSubmitRegularize}>
                {regSubmitting ? 'Submitting...' : 'Submit Request'}
              </Button>
            </div>
          </Stack>
        </Modal>
      )}
    </>
  );
};

export default MonthlyReviewDrawer;
