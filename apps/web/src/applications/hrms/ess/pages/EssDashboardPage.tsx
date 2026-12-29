import { formatBalance } from '../../leave/components/leaveDisplay';
import { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Page,
  Alert,
  Badge,
  LoadingState,
  EmptyState,
  Modal,
} from '../../../../design-system/components';
import {
  AttendanceMonthlyCalendar,
  EssAttendanceHero,
  EssWelcomeModal,
  getLocalCalendarDateKey,
  hasSeenWelcomeToday,
  markWelcomeSeenToday,
  type AttendanceSummaryMetrics,
} from '../components';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import { essApi, type EssDashboardData, type EssFeedPost } from '../api/essApi';
import {
  essAttendanceApi,
  type EssAttendanceMonthCalendar,
  type EssAttendanceRecord,
} from '../api/essAttendanceApi';
import { essLeaveApi } from '../api/essLeaveApi';
import { useEssAttendance } from '../hooks';

function getFeedInitials(item: EssFeedPost): string {
  const rawName = (
    item.posterData?.employeeName ||
    item.title.replace(/^(happy\s+birthday,?|welcome(\s+our\s+new\s+teammate,?)?)\s*/i, '')
  )
    .replace(/[^\p{L}\s]/gu, '')
    .trim();
  const words = rawName.split(/\s+/).filter(Boolean);
  const first = words[0];
  const second = words[1];
  if (first && second) {
    return `${first.charAt(0)}${second.charAt(0)}`.toUpperCase();
  }
  if (first && first.length >= 2) {
    return first.slice(0, 2).toUpperCase();
  }
  return (first?.charAt(0) || item.badge?.charAt(0) || 'F').toUpperCase();
}

const EMPTY_MONTH_SUMMARY: AttendanceSummaryMetrics = {
  presentDays: 0,
  lateDays: 0,
  absentDays: 0,
  attendancePercent: 0,
  totalWorkingDays: 0,
};

export function EssDashboardPage() {
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState<EssDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showWelcomeModal, setShowWelcomeModal] = useState(false);
  const [isMoreQuickActionsOpen, setIsMoreQuickActionsOpen] = useState(false);
  const [isAllFeedsModalOpen, setIsAllFeedsModalOpen] = useState(false);
  const [wishedFeedIds, setWishedFeedIds] = useState<Record<string, boolean>>({});

  // Payslip privacy toggle
  const [showSalary, setShowSalary] = useState(false);

  // Next upcoming real holiday & approved leave from /ess/leave
  const [nextHoliday, setNextHoliday] = useState<{ dateLabel: string; name: string } | null>(null);
  const [nextPlannedLeave, setNextPlannedLeave] = useState<string | null>(null);

  // Monthly Attendance Snapshot Month state
  const [selectedMonthDate, setSelectedMonthDate] = useState<Date>(new Date());
  const [monthSummary, setMonthSummary] = useState<AttendanceSummaryMetrics>(EMPTY_MONTH_SUMMARY);
  const [monthHistory, setMonthHistory] = useState<EssAttendanceRecord[]>([]);
  const [monthCalendar, setMonthCalendar] = useState<EssAttendanceMonthCalendar>();
  /** Only the latest month asked for may fill the calendar. */
  const monthRequestRef = useRef(0);
  const [monthLoading, setMonthLoading] = useState(false);

  const fetchDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await essApi.getDashboard();
      setData(result);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  useEffect(() => {
    let active = true;
    const todayKey = getLocalCalendarDateKey();
    essLeaveApi
      .getLeave()
      .then((res) => {
        if (!active || !res) return;

        // 1. Next upcoming holiday
        const upcoming = res.holidays
          ?.filter((h) => h.date && h.date >= todayKey)
          .sort((a, b) => a.date.localeCompare(b.date))[0];
        if (!upcoming) {
          setNextHoliday(null);
        } else {
          const [y, m, d] = upcoming.date.split('-').map(Number);
          if (y && m && d) {
            const dateObj = new Date(y, m - 1, d);
            const dayStr = String(d).padStart(2, '0');
            const monStr = dateObj.toLocaleDateString([], { month: 'short' });
            setNextHoliday({ dateLabel: `${dayStr} ${monStr}`, name: upcoming.name });
          }
        }

        // 2. Next approved upcoming leave (reconciles calendar leave count with Leave Balance)
        const upcomingLeave = res.requests
          ?.filter(
            (r) => r.status?.toLowerCase() === 'approved' && (r.endDate || r.startDate) >= todayKey,
          )
          .sort((a, b) => a.startDate.localeCompare(b.startDate))[0];
        if (upcomingLeave) {
          const [ly, lm, ld] = upcomingLeave.startDate.split('-').map(Number);
          if (ly && lm && ld) {
            const lDate = new Date(ly, lm - 1, ld);
            const dayStr = String(ld).padStart(2, '0');
            const monStr = lDate.toLocaleDateString([], { month: 'short' });
            setNextPlannedLeave(`${dayStr} ${monStr} · ${upcomingLeave.leaveTypeName}`);
          }
        } else {
          setNextPlannedLeave(null);
        }
      })
      .catch(() => {
        // Non-critical strip; ignore errors silently
      });
    return () => {
      active = false;
    };
  }, []);

  const employeeId = data?.employee?.id;
  const welcomeTimezone =
    data?.todayAttendance?.timezone || data?.todayAttendance?.shift?.effectiveTimezone;

  useEffect(() => {
    if (loading || error || !employeeId) return;
    const todayKey = getLocalCalendarDateKey(new Date(), welcomeTimezone);
    if (!hasSeenWelcomeToday(employeeId, todayKey)) {
      markWelcomeSeenToday(employeeId, todayKey);
      setShowWelcomeModal(true);
    }
  }, [loading, error, employeeId, welcomeTimezone]);

  const handleCloseWelcomeModal = useCallback(() => {
    if (employeeId) {
      const todayKey = getLocalCalendarDateKey(new Date(), welcomeTimezone);
      markWelcomeSeenToday(employeeId, todayKey);
    }
    setShowWelcomeModal(false);
  }, [employeeId, welcomeTimezone]);

  // The dashboard payload always carries the current month, so the calendar returns to it
  useEffect(() => {
    if (data?.monthlyAttendance) {
      monthRequestRef.current += 1;
      setMonthLoading(false);
      setSelectedMonthDate(new Date());
      setMonthCalendar(data.monthlyAttendance.calendar);
      setMonthSummary({
        presentDays: data.monthlyAttendance.presentDays,
        lateDays: data.monthlyAttendance.lateDays,
        absentDays: data.monthlyAttendance.absentDays,
        attendancePercent: data.monthlyAttendance.attendancePercent,
        totalWorkingDays: data.monthlyAttendance.totalWorkingDays,
      });
      if (data.monthlyAttendance.history) {
        setMonthHistory(data.monthlyAttendance.history);
      }
    }
  }, [data]);

  const handleMonthChange = async (newDate: Date) => {
    const requestId = ++monthRequestRef.current;
    setSelectedMonthDate(newDate);
    setMonthSummary(EMPTY_MONTH_SUMMARY);
    setMonthHistory([]);
    setMonthCalendar(undefined);
    setMonthLoading(true);
    try {
      const monthStr = `${newDate.getFullYear()}-${String(newDate.getMonth() + 1).padStart(2, '0')}`;
      const att = await essAttendanceApi.getAttendance({ month: monthStr });
      if (requestId !== monthRequestRef.current) return;
      if (att.summary) {
        setMonthSummary({
          presentDays: att.summary.presentDays,
          lateDays: att.summary.lateMarksCount ?? 0,
          absentDays: att.summary.absentDays,
          attendancePercent: att.summary.attendancePercent ?? 0,
          totalWorkingDays: att.summary.totalWorkingDays,
        });
      }
      setMonthHistory(att.history || []);
      setMonthCalendar(att.calendar);
    } catch (err: unknown) {
      if (requestId !== monthRequestRef.current) return;
      toast.danger(
        err instanceof Error ? err.message : 'Failed to load monthly attendance',
        'Attendance Calendar',
      );
    } finally {
      if (requestId === monthRequestRef.current) setMonthLoading(false);
    }
  };

  const {
    today: attendanceToday,
    canCheckIn,
    canCheckOut,
    checkInDisabledReason,
    checkOutDisabledReason,
    punchLoading,
    punchError,
    punchSuccess,
    handleCheckIn,
    handleCheckOut,
    handleStartBreak,
    handleEndBreak,
  } = useEssAttendance({
    todayAttendance: data?.todayAttendance,
    onRefresh: fetchDashboard,
  });

  useEffect(() => {
    if (punchSuccess) toast.success(punchSuccess);
  }, [punchSuccess, toast]);

  useEffect(() => {
    if (punchError) toast.danger(punchError, 'Action Error');
  }, [punchError, toast]);

  if (loading) return <LoadingState label="Loading your workspace..." />;
  if (error)
    return (
      <Alert variant="error" title="Failed to Load Dashboard">
        {error}
      </Alert>
    );
  if (!data)
    return (
      <EmptyState
        title="Workspace Unavailable"
        description="Unable to load employee data. Please try again."
      />
    );

  const emp = data.employee;
  const today = attendanceToday;
  const briefing = data.dailyBriefing;
  const payslip = data.latestPayslip;

  return (
    <Page>
      <EssWelcomeModal
        isOpen={showWelcomeModal}
        firstName={emp.firstName}
        timezone={welcomeTimezone}
        shift={today.shift}
        pendingActionsCount={briefing.pendingActionsCount}
        onClose={handleCloseWelcomeModal}
      />
      <Modal
        isOpen={isMoreQuickActionsOpen}
        onClose={() => setIsMoreQuickActionsOpen(false)}
        title="More Quick Actions"
        size="sm"
      >
        <div className="ess-quick-actions-modal-grid">
          <button
            type="button"
            className="ess-quick-action-tile ess-quick-action-tile--blue"
            onClick={() => {
              setIsMoreQuickActionsOpen(false);
              navigate('/ess/leave');
            }}
          >
            <div className="ess-quick-action-icon-wrap">
              <BezentIcon name="leave" size={20} color="currentColor" />
            </div>
            <span className="ess-quick-action-label">Apply Leave</span>
          </button>

          <button
            type="button"
            className="ess-quick-action-tile ess-quick-action-tile--mint"
            onClick={() => {
              setIsMoreQuickActionsOpen(false);
              navigate('/ess/attendance');
            }}
          >
            <div className="ess-quick-action-icon-wrap">
              <BezentIcon name="attendance" size={20} color="currentColor" />
            </div>
            <span className="ess-quick-action-label">Regularize</span>
          </button>

          <button
            type="button"
            className="ess-quick-action-tile ess-quick-action-tile--lavender"
            onClick={() => {
              setIsMoreQuickActionsOpen(false);
              navigate('/ess/payslips');
            }}
          >
            <div className="ess-quick-action-icon-wrap">
              <BezentIcon name="payroll" size={20} color="currentColor" />
            </div>
            <span className="ess-quick-action-label">Payslip</span>
          </button>

          <button
            type="button"
            className="ess-quick-action-tile ess-quick-action-tile--rose"
            onClick={() => {
              setIsMoreQuickActionsOpen(false);
              navigate('/ess/profile');
            }}
          >
            <div className="ess-quick-action-icon-wrap">
              <BezentIcon name="employees" size={20} color="currentColor" />
            </div>
            <span className="ess-quick-action-label">My Job</span>
          </button>

          <button
            type="button"
            className="ess-quick-action-tile ess-quick-action-tile--indigo"
            onClick={() => {
              setIsMoreQuickActionsOpen(false);
              navigate('/ess/tasks');
            }}
          >
            <div className="ess-quick-action-icon-wrap">
              <BezentIcon name="tasks" size={20} color="currentColor" />
            </div>
            <span className="ess-quick-action-label">Learning</span>
          </button>
        </div>
      </Modal>
      <div className="ess-dashboard-content">
        {/* ── 1. Unified Employee Welcome + Attendance Hero Card (Approved Design) ─── */}
        <EssAttendanceHero
          employee={{
            firstName: emp.firstName,
            lastName: emp.lastName,
            gender: emp.gender,
            designationTitle: emp.designationTitle,
            departmentName: emp.departmentName,
            employeeNumber: emp.employeeNumber,
            locationName: emp.locationName,
            employmentStatus: emp.employmentStatus,
          }}
          attendance={{
            date: today.date,
            checkInTime: today.checkInTime,
            checkOutTime: today.checkOutTime,
            workedMinutes: today.workedMinutes,
            breakMinutes: today.breakMinutes,
            isOnBreak: today.isOnBreak,
            currentBreakType: today.currentBreakType,
            currentBreakStartTime: today.currentBreakStartTime,
            breakAllowanceMinutes: today.breakAllowanceMinutes,
            scheduledBreakLabel: today.scheduledBreakLabel,
            nextScheduledBreak: today.nextScheduledBreak,
            status: today.status,
            shift: today.shift,
            workLocation: today.workLocation,
          }}
          briefing={{
            pendingActionsCount: briefing.pendingActionsCount,
            actionsSummary: briefing.actionsSummary,
          }}
          timezone={
            attendanceToday?.timezone ||
            data?.todayAttendance?.timezone ||
            attendanceToday?.shift?.effectiveTimezone ||
            data?.todayAttendance?.shift?.effectiveTimezone ||
            'IST'
          }
          punchLoading={punchLoading}
          canCheckIn={canCheckIn}
          canCheckOut={canCheckOut}
          checkInDisabledReason={checkInDisabledReason}
          checkOutDisabledReason={checkOutDisabledReason}
          onCheckIn={() => handleCheckIn('office')}
          onCheckOut={handleCheckOut}
          onStartBreak={() => handleStartBreak('tea')}
          onEndBreak={handleEndBreak}
          onViewProfileClick={() => navigate('/ess/profile')}
          onViewActionsClick={() => navigate('/ess/requests')}
          onBriefingChipClick={(chip) => {
            const lower = chip.toLowerCase();
            if (lower.includes('attendance')) {
              navigate('/ess/attendance');
            } else if (lower.includes('leave')) {
              navigate('/ess/leave');
            } else if (lower.includes('policy') || lower.includes('document')) {
              navigate('/ess/documents');
            } else if (
              lower.includes('training') ||
              lower.includes('learning') ||
              lower.includes('task')
            ) {
              navigate('/ess/tasks');
            } else {
              navigate('/ess/requests');
            }
          }}
        />

        {/* ── 2. Quick Actions ──────────────────────────────────────── */}
        <div className="ess-section-block">
          <div className="ess-section-header">
            <h2 className="ess-section-title ess-section-title--with-icon">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
                className="ess-quick-actions-bolt"
              >
                <path d="M13 2L4.5 13.5H11.5L10.5 22L19.5 10.5H12.5L13 2Z" />
              </svg>
              <span>Quick actions</span>
            </h2>
            <p className="ess-section-subtitle">Frequently used shortcuts</p>
          </div>
          <div className="ess-quick-actions-card">
            <div className="ess-quick-actions-grid">
              <button
                type="button"
                className="ess-quick-action-tile ess-quick-action-tile--plum"
                onClick={() => navigate('/ess/timesheets')}
              >
                <div className="ess-quick-action-icon-wrap">
                  <BezentIcon name="timesheets" size={20} color="currentColor" />
                </div>
                <span className="ess-quick-action-label">Timesheets</span>
              </button>

              <button
                type="button"
                className="ess-quick-action-tile ess-quick-action-tile--peach"
                onClick={() => navigate('/ess/requests')}
              >
                <div className="ess-quick-action-icon-wrap">
                  <BezentIcon name="helpdesk" size={20} color="currentColor" />
                </div>
                <span className="ess-quick-action-label">Helpdesk</span>
              </button>

              <button
                type="button"
                className="ess-quick-action-tile ess-quick-action-tile--teal"
                onClick={() => navigate('/ess/documents')}
              >
                <div className="ess-quick-action-icon-wrap">
                  <BezentIcon name="documents" size={20} color="currentColor" />
                </div>
                <span className="ess-quick-action-label">Documents</span>
              </button>

              <button
                type="button"
                className="ess-quick-action-tile ess-quick-action-tile--more"
                onClick={() => setIsMoreQuickActionsOpen(true)}
              >
                <div className="ess-quick-action-icon-wrap">
                  <BezentIcon name="documents" size={20} color="currentColor" />
                </div>
                <span className="ess-quick-action-label">More ›</span>
              </button>

              <button
                type="button"
                className="ess-quick-action-tile ess-quick-action-tile--blue"
                onClick={() => navigate('/ess/leave')}
              >
                <div className="ess-quick-action-icon-wrap">
                  <BezentIcon name="leave" size={20} color="currentColor" />
                </div>
                <span className="ess-quick-action-label">Apply Leave</span>
              </button>

              <button
                type="button"
                className="ess-quick-action-tile ess-quick-action-tile--mint"
                onClick={() => navigate('/ess/attendance')}
              >
                <div className="ess-quick-action-icon-wrap">
                  <BezentIcon name="attendance" size={20} color="currentColor" />
                </div>
                <span className="ess-quick-action-label">Regularize</span>
              </button>

              <button
                type="button"
                className="ess-quick-action-tile ess-quick-action-tile--lavender"
                onClick={() => navigate('/ess/payslips')}
              >
                <div className="ess-quick-action-icon-wrap">
                  <BezentIcon name="payroll" size={20} color="currentColor" />
                </div>
                <span className="ess-quick-action-label">Payslip</span>
              </button>

              <button
                type="button"
                className="ess-quick-action-tile ess-quick-action-tile--rose"
                onClick={() => navigate('/ess/profile')}
              >
                <div className="ess-quick-action-icon-wrap">
                  <BezentIcon name="employees" size={20} color="currentColor" />
                </div>
                <span className="ess-quick-action-label">My Job</span>
              </button>

              <button
                type="button"
                className="ess-quick-action-tile ess-quick-action-tile--indigo"
                onClick={() => navigate('/ess/tasks')}
              >
                <div className="ess-quick-action-icon-wrap">
                  <BezentIcon name="tasks" size={20} color="currentColor" />
                </div>
                <span className="ess-quick-action-label">Learning</span>
              </button>
            </div>
          </div>
        </div>

        {/* ── Col 2 on Desktop: Calendar + Next Holiday ── */}
        <div className="ess-desktop-right-col">
          {/* ── 3. Monthly Attendance Snapshot (Compact Reference Layout) ─── */}
          <AttendanceMonthlyCalendar
            variant="compact"
            hasScheduledShift={Boolean(today.shift?.isAssigned)}
            workingDays={today.shift?.workingDays}
            weeklyOffs={monthCalendar?.weeklyOffs}
            holidays={monthCalendar?.holidays ?? data.holidays ?? data.upcomingHolidays}
            initialDate={selectedMonthDate}
            summary={monthSummary}
            history={monthHistory}
            loading={monthLoading}
            onMonthChange={handleMonthChange}
            onViewDetailsClick={() => navigate('/ess/attendance')}
          />

          {/* ── 4. Compact 1-Line Next Holiday Strip ───────────────────── */}
          {nextHoliday && (
            <div className="ess-next-holiday-strip">
              <div className="ess-next-holiday-info">
                <span className="ess-next-holiday-icon" aria-hidden="true">
                  <BezentIcon name="calendar" size={15} color="currentColor" />
                </span>
                <span className="ess-next-holiday-text">
                  Next Holiday:{' '}
                  <strong>
                    {nextHoliday.dateLabel} · {nextHoliday.name}
                  </strong>
                </span>
              </div>
              <button
                type="button"
                className="ess-next-holiday-link"
                onClick={() => navigate('/ess/leave')}
              >
                <span>Calendar →</span>
              </button>
            </div>
          )}
        </div>

        {/* ── 5. Leave Balance Card ──────────────────────────────────── */}
        <div className="ess-panel-card ess-leave-balance-card">
          <div className="ess-leave-balance-header">
            <div className="ess-leave-balance-title-wrap">
              <span className="ess-leave-balance-icon" aria-hidden="true">
                <BezentIcon name="leave" size={16} color="currentColor" />
              </span>
              <h2 className="ess-leave-balance-title">Leave Balance</h2>
            </div>
            <button
              type="button"
              className="ess-leave-balance-link"
              onClick={() => navigate('/ess/leave')}
            >
              <span>Details →</span>
            </button>
          </div>

          <div className="ess-leave-rings-grid">
            {data.leaveBalances.slice(0, 3).map((bal, idx) => {
              const variant = idx === 0 ? 'lavender' : idx === 1 ? 'teal' : 'amber';
              const avail = bal.availableDays ?? 0;
              const total = bal.totalDays ?? 0;
              const pct =
                bal.totalDays !== null && total > 0
                  ? Math.min(100, Math.max(0, Math.round((avail / total) * 100)))
                  : 100;
              const r = 30;
              const circ = 2 * Math.PI * r;
              const dashOffset = circ * (1 - pct / 100);

              return (
                <div
                  key={bal.leaveTypeId}
                  className={`ess-leave-ring-item ess-leave-ring-item--${variant}`}
                >
                  <div className="ess-leave-ring-wrap">
                    <svg width="74" height="74" viewBox="0 0 74 74" aria-hidden="true">
                      <circle
                        cx="37"
                        cy="37"
                        r={r}
                        fill="none"
                        stroke="currentColor"
                        strokeOpacity="0.18"
                        strokeWidth="6"
                      />
                      <circle
                        cx="37"
                        cy="37"
                        r={r}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="6"
                        strokeLinecap="round"
                        strokeDasharray={circ}
                        strokeDashoffset={dashOffset}
                        transform="rotate(-90 37 37)"
                      />
                    </svg>
                    <div className="ess-leave-ring-center">
                      <span className="ess-leave-ring-avail">
                        {bal.availableDays !== null
                          ? formatBalance(bal.availableDays, data.leaveBalancePrecision).padStart(
                              2,
                              '0',
                            )
                          : '∞'}
                      </span>
                      <span className="ess-leave-ring-total">
                        {bal.totalDays !== null
                          ? `of ${formatBalance(bal.totalDays, data.leaveBalancePrecision)}`
                          : 'Unlimited'}
                      </span>
                    </div>
                  </div>
                  <div className="ess-leave-ring-name">{bal.leaveTypeName}</div>
                  <div className="ess-leave-ring-sub">
                    {bal.totalDays !== null
                      ? `${formatBalance(bal.availableDays ?? 0, data.leaveBalancePrecision)} / ${formatBalance(bal.totalDays, data.leaveBalancePrecision)} Days remaining`
                      : 'Unlimited'}
                  </div>
                </div>
              );
            })}
          </div>

          <div className="ess-leave-balance-footer">
            <div className="ess-leave-balance-next">
              <span className="ess-leave-balance-next-dot" aria-hidden="true" />
              <span>
                Next planned:{' '}
                <strong>
                  {(() => {
                    if (data.nextApprovedLeave && data.nextApprovedLeave !== 'No upcoming leave') {
                      return data.nextApprovedLeave;
                    }
                    if (nextPlannedLeave) return nextPlannedLeave;
                    const todayKey = getLocalCalendarDateKey();
                    const futureLeave = monthHistory
                      .filter((r) => r.status === 'on_leave' && r.date >= todayKey)
                      .sort((a, b) => a.date.localeCompare(b.date))[0];
                    if (futureLeave) {
                      const [fy, fm, fd] = futureLeave.date.split('-').map(Number);
                      if (fy && fm && fd) {
                        const fDate = new Date(fy, fm - 1, fd);
                        const mon = fDate.toLocaleDateString([], { month: 'short' });
                        return `${String(fd).padStart(2, '0')} ${mon} · Approved Leave`;
                      }
                    }
                    return 'No upcoming leave';
                  })()}
                </strong>
              </span>
            </div>
            <button
              type="button"
              className="ess-leave-balance-cta"
              onClick={() => navigate('/ess/leave')}
            >
              <BezentIcon name="leave" size={14} color="currentColor" />
              <span>Apply Leave</span>
            </button>
          </div>
        </div>

        {/* ── 6. Latest Payslip & Pay Information ────────────────────── */}
        <div className="ess-panel-card ess-payslip-panel">
          {payslip && payslip.released ? (
            <div className="ess-payslip-card-inner">
              <div className="ess-payslip-top">
                <div className="ess-payslip-title-group">
                  <div className="ess-payslip-icon-wrap">
                    <BezentIcon name="payroll" size={22} color="currentColor" />
                  </div>
                  <h2 className="ess-payslip-title">Payslip · {payslip.month}</h2>
                </div>
                <span className="ess-payslip-status-badge">
                  <span className="ess-payslip-status-dot" aria-hidden="true" />
                  <span>Available</span>
                </span>
              </div>

              <div className="ess-payslip-amount-row">
                <span className="ess-payslip-amount">
                  {showSalary ? `₹ ${payslip.actualAmount.toLocaleString('en-IN')}` : '₹ ××××××'}
                </span>
                <button
                  type="button"
                  className="ess-payslip-toggle-pill"
                  onClick={() => setShowSalary(!showSalary)}
                  aria-label={showSalary ? 'Hide salary amount' : 'Show salary amount'}
                  title={showSalary ? 'Hide amount' : 'Show amount'}
                >
                  {showSalary ? (
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M3 3L21 21M10.58 10.58A2 2 0 0 0 13.42 13.42M9.88 5.09A9.77 9.77 0 0 1 12 4.86C16.5 4.86 20.27 8.11 21.5 12C20.99 13.61 20.06 15.05 18.82 16.2M6.61 6.61C4.62 7.96 3.17 9.83 2.5 12C3.73 15.89 7.5 19.14 12 19.14C13.76 19.14 15.42 18.64 16.84 17.78"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  ) : (
                    <BezentIcon name="eye" size={15} color="currentColor" />
                  )}
                </button>
              </div>

              <div className="ess-payslip-actions">
                <button
                  type="button"
                  className="ess-btn-secondary ess-payslip-action-btn"
                  onClick={() => navigate('/ess/payslips')}
                >
                  <BezentIcon name="documents" size={15} color="currentColor" />
                  <span>View Details</span>
                </button>
                <button
                  type="button"
                  className="ess-btn-primary ess-payslip-action-btn"
                  onClick={() => navigate('/ess/payslips')}
                >
                  <BezentIcon name="download" size={15} color="currentColor" />
                  <span>Download PDF</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="ess-payslip-card-inner">
              <div className="ess-payslip-top">
                <div className="ess-payslip-title-group">
                  <div className="ess-payslip-icon-wrap">
                    <BezentIcon name="payroll" size={22} color="currentColor" />
                  </div>
                  <h2 className="ess-payslip-title">Payslips</h2>
                </div>
                <Badge variant="neutral">Not Configured</Badge>
              </div>
              <p className="ess-section-subtitle">
                Payroll integration is not configured for your organization yet.
              </p>
              <div className="ess-payslip-actions">
                <button
                  type="button"
                  className="ess-btn-secondary ess-payslip-action-btn"
                  onClick={() => navigate('/ess/payslips')}
                >
                  <BezentIcon name="documents" size={15} color="currentColor" />
                  <span>View Payslips</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── 6. Desktop Company Feeds (Row 3, Col 1) ─────────────── */}
        <section className="ess-desktop-feeds-card" aria-label="Company Feeds">
          <div className="ess-desktop-feeds-header">
            <div className="ess-desktop-feeds-title-group">
              <span className="ess-desktop-feeds-icon" aria-hidden="true">
                <BezentIcon name="bell" size={14} color="currentColor" />
              </span>
              <h3 className="ess-desktop-feeds-title">Company Feeds</h3>
            </div>
            <div className="ess-desktop-feeds-header-right">
              {(data.companyFeed?.length ?? 0) > 0 && (
                <span className="ess-desktop-feeds-count">
                  {data.companyFeed.length} {data.companyFeed.length === 1 ? 'update' : 'updates'}
                </span>
              )}
              {(data.companyFeed?.length ?? 0) > 2 && (
                <button
                  type="button"
                  className="ess-desktop-feeds-view-all"
                  onClick={() => setIsAllFeedsModalOpen(true)}
                >
                  View all →
                </button>
              )}
            </div>
          </div>

          {!data.companyFeed || data.companyFeed.length === 0 ? (
            <div className="ess-desktop-feeds-empty">No recent company updates</div>
          ) : (
            <div className="ess-desktop-feeds-list">
              {data.companyFeed.slice(0, 2).map((item) => {
                const isWished = Boolean(wishedFeedIds[item.id]);
                const actionLabel =
                  item.type === 'birthday'
                    ? isWished
                      ? 'Wished'
                      : 'Wish'
                    : item.type === 'new_joiner'
                      ? isWished
                        ? 'Welcomed'
                        : 'Say Hi'
                      : isWished
                        ? 'Liked'
                        : 'Like';

                return (
                  <div key={item.id} className="ess-desktop-feed-item">
                    <div
                      className={`ess-desktop-feed-avatar ess-desktop-feed-avatar--${item.type}`}
                    >
                      {item.posterData?.avatarUrl ? (
                        <img
                          src={item.posterData.avatarUrl}
                          alt={item.posterData.employeeName || item.title}
                          className="ess-desktop-feed-avatar-img"
                        />
                      ) : (
                        <span className="ess-desktop-feed-avatar-initials">
                          {getFeedInitials(item)}
                        </span>
                      )}
                    </div>

                    <div className="ess-desktop-feed-body">
                      <div className="ess-desktop-feed-top-line">
                        <span
                          className={`ess-desktop-feed-badge ess-desktop-feed-badge--${item.type}`}
                        >
                          {item.badge}
                        </span>
                        <span className="ess-desktop-feed-item-title">{item.title}</span>
                      </div>
                      {item.subtitle && (
                        <div className="ess-desktop-feed-item-sub">{item.subtitle}</div>
                      )}
                    </div>

                    <div className="ess-desktop-feed-right">
                      <button
                        type="button"
                        className={`ess-desktop-feed-action-btn ess-desktop-feed-action-btn--${item.type} ${
                          isWished ? 'is-done' : ''
                        }`.trim()}
                        onClick={() => {
                          if (isWished) return;
                          setWishedFeedIds((prev) => ({ ...prev, [item.id]: true }));
                          toast.success(
                            item.type === 'birthday'
                              ? 'Birthday wish sent!'
                              : item.type === 'new_joiner'
                                ? 'Welcome note sent!'
                                : 'Reacted to update!',
                          );
                        }}
                      >
                        {actionLabel}
                      </button>
                      {item.date && <span className="ess-desktop-feed-date">{item.date}</span>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <Modal
        isOpen={isAllFeedsModalOpen}
        onClose={() => setIsAllFeedsModalOpen(false)}
        title="Company Feeds"
        size="md"
      >
        <div className="ess-desktop-feeds-modal-list">
          {(data.companyFeed ?? []).map((item) => (
            <div key={item.id} className="ess-desktop-feed-item">
              <div className={`ess-desktop-feed-avatar ess-desktop-feed-avatar--${item.type}`}>
                {item.posterData?.avatarUrl ? (
                  <img
                    src={item.posterData.avatarUrl}
                    alt={item.posterData.employeeName || item.title}
                    className="ess-desktop-feed-avatar-img"
                  />
                ) : (
                  <span className="ess-desktop-feed-avatar-initials">{getFeedInitials(item)}</span>
                )}
              </div>
              <div className="ess-desktop-feed-body">
                <div className="ess-desktop-feed-top-line">
                  <span className={`ess-desktop-feed-badge ess-desktop-feed-badge--${item.type}`}>
                    {item.badge}
                  </span>
                  <span className="ess-desktop-feed-item-title">{item.title}</span>
                </div>
                {item.subtitle && <div className="ess-desktop-feed-item-sub">{item.subtitle}</div>}
              </div>
              {item.date && <span className="ess-desktop-feed-date">{item.date}</span>}
            </div>
          ))}
        </div>
      </Modal>
    </Page>
  );
}
