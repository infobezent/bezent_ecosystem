import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  IconButton,
  LoadingState,
  Page,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { essLeaveApi, type EssLeaveRequest } from '../api/essLeaveApi';
import { ApplyLeaveDrawer } from '../components/leave/ApplyLeaveDrawer';
import { EssLeaveViewSwitch } from '../components/leave/EssLeaveViewSwitch';
import { LeaveDetailsModal } from '../components/leave/LeaveDetailsModal';
import { todayIsoDate, WEEKDAY_NAMES, type LeaveWorkspace } from '../components/leave/leaveUtils';

export interface EssLeaveCalendarPageProps {
  initialWorkspace?: LeaveWorkspace | null;
  initialLoading?: boolean;
  initialMonthDate?: Date;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

function toIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Separate full-page monthly Leave Calendar view showing approved leaves,
 * pending requests, company holidays, and today's indicator.
 */
export function EssLeaveCalendarPage({
  initialWorkspace,
  initialLoading,
  initialMonthDate,
}: EssLeaveCalendarPageProps = {}) {
  const [workspace, setWorkspace] = useState<LeaveWorkspace | null>(initialWorkspace ?? null);
  const [loading, setLoading] = useState(
    initialLoading !== undefined ? initialLoading : initialWorkspace === undefined,
  );
  const [error, setError] = useState<string | null>(null);
  const [cursor, setCursor] = useState<Date>(() => {
    const base = initialMonthDate ?? new Date();
    return new Date(base.getFullYear(), base.getMonth(), 1);
  });
  const [selectedRequest, setSelectedRequest] = useState<EssLeaveRequest | null>(null);
  const [applyOpen, setApplyOpen] = useState(false);
  const [prefillDate, setPrefillDate] = useState<string | null>(null);
  const [selectedIso, setSelectedIso] = useState<string>(() => todayIsoDate());
  const [showApproved, setShowApproved] = useState(true);
  const [showPending, setShowPending] = useState(true);
  const [showHoliday, setShowHoliday] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await essLeaveApi.getLeave();
      setWorkspace(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load leave calendar');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (initialWorkspace === undefined) {
      void load();
    }
  }, [load, initialWorkspace]);

  const today = todayIsoDate();

  const monthLabel = cursor.toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const calendarDays = useMemo(() => {
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay();
    const gridStart = new Date(year, month, 1 - startOffset);

    const cells: Array<{ date: Date; iso: string; inMonth: boolean }> = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(gridStart);
      d.setDate(gridStart.getDate() + i);
      cells.push({
        date: d,
        iso: toIsoDate(d),
        inMonth: d.getMonth() === month,
      });
    }
    return cells;
  }, [cursor]);

  const holidayMap = useMemo(() => {
    const map = new Map<string, Array<{ name: string; type: string }>>();
    for (const h of workspace?.holidays ?? []) {
      const list = map.get(h.date) ?? [];
      list.push({ name: h.name, type: h.type });
      map.set(h.date, list);
    }
    return map;
  }, [workspace?.holidays]);

  const activeRequests = useMemo(
    () =>
      (workspace?.requests ?? []).filter(
        (r) =>
          r.status === 'approved' || r.status === 'cancellation_pending' || r.status === 'pending',
      ),
    [workspace?.requests],
  );

  const monthStats = useMemo(() => {
    const year = cursor.getFullYear();
    const monthPrefix = `${year}-${String(cursor.getMonth() + 1).padStart(2, '0')}`;
    const monthStart = `${monthPrefix}-01`;
    const monthEnd = `${monthPrefix}-31`;

    let approved = 0;
    let pending = 0;
    for (const req of activeRequests) {
      if (req.endDate >= monthStart && req.startDate <= monthEnd) {
        if (req.status === 'approved' || req.status === 'cancellation_pending') approved += 1;
        else if (req.status === 'pending') pending += 1;
      }
    }

    let holidays = 0;
    for (const h of workspace?.holidays ?? []) {
      if (h.date.startsWith(monthPrefix)) holidays += 1;
    }

    return { approved, pending, holidays };
  }, [cursor, activeRequests, workspace?.holidays]);

  const handlePrevMonth = () => {
    setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const handleToday = () => {
    const now = new Date();
    setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
    setSelectedIso(today);
  };

  const openApplyForDate = (iso?: string) => {
    setPrefillDate(iso ?? null);
    setApplyOpen(true);
  };

  const selectedDayHolidays = useMemo(
    () => (showHoliday ? (holidayMap.get(selectedIso) ?? []) : []),
    [holidayMap, selectedIso, showHoliday],
  );

  const selectedDayLeaves = useMemo(
    () =>
      activeRequests.filter((r) => {
        if ((r.status === 'approved' || r.status === 'cancellation_pending') && !showApproved)
          return false;
        if (r.status === 'pending' && !showPending) return false;
        return r.startDate <= selectedIso && r.endDate >= selectedIso;
      }),
    [activeRequests, selectedIso, showApproved, showPending],
  );

  const selectedDayLabel = useMemo(() => {
    const [y, m, d] = selectedIso.split('-').map(Number);
    if (!y || !m || !d) return selectedIso;
    return new Date(y, m - 1, d).toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  }, [selectedIso]);

  if (loading) {
    return <LoadingState label="Loading leave calendar..." />;
  }

  if (error) {
    return (
      <Page>
        <Alert variant="error" title="Error loading leave calendar">
          {error}
        </Alert>
      </Page>
    );
  }

  if (!workspace) {
    return (
      <Page>
        <EmptyState
          title="Leave calendar unavailable"
          description="Unable to load leave calendar data right now."
        />
      </Page>
    );
  }

  return (
    <Page>
      <div className="ess-leave-page">
        <header className="ess-leave-header">
          <div className="ess-leave-header-text">
            <h1 className="ess-leave-title">Leave Calendar</h1>
          </div>

          <div className="ess-leave-header-actions">
            <EssLeaveViewSwitch active="calendar" />

            <Button
              variant="primary"
              onClick={() => openApplyForDate()}
              disabled={workspace.balances.length === 0}
            >
              <BezentIcon name="plus" size={16} />
              Apply Leave
            </Button>
          </div>
        </header>

        <Card padding="lg" className="ess-leave-section-card">
          <div className="ess-leave-cal-toolbar">
            <div className="ess-leave-cal-nav">
              <IconButton label="Previous month" variant="ghost" onClick={handlePrevMonth}>
                <BezentIcon name="chevron-left" size={16} />
              </IconButton>
              <h2 className="ess-leave-cal-month-label">{monthLabel}</h2>
              <IconButton label="Next month" variant="ghost" onClick={handleNextMonth}>
                <BezentIcon name="chevron-right" size={16} />
              </IconButton>
              <Button variant="secondary" size="sm" onClick={handleToday}>
                Today
              </Button>
            </div>

            <div className="ess-leave-cal-toolbar-right">
              <div className="ess-leave-cal-summary" aria-label="Monthly leave summary">
                <span className="ess-leave-cal-summary-chip">
                  {monthStats.approved + monthStats.pending}{' '}
                  {monthStats.approved + monthStats.pending === 1 ? 'Leave' : 'Leaves'}
                </span>
                {monthStats.pending > 0 && (
                  <span className="ess-leave-cal-summary-chip ess-leave-cal-summary-chip--pending">
                    {monthStats.pending} Pending
                  </span>
                )}
                <span className="ess-leave-cal-summary-chip ess-leave-cal-summary-chip--holiday">
                  {monthStats.holidays} {monthStats.holidays === 1 ? 'Holiday' : 'Holidays'}
                </span>
              </div>

              <div className="ess-leave-cal-legend" aria-label="Calendar legend">
                <button
                  type="button"
                  className={`ess-leave-cal-legend-btn${!showApproved ? ' is-inactive' : ''}`}
                  aria-pressed={showApproved}
                  onClick={() => setShowApproved((v) => !v)}
                >
                  <span className="ess-leave-cal-dot ess-leave-cal-dot--approved" />
                  Approved Leave
                </button>
                <button
                  type="button"
                  className={`ess-leave-cal-legend-btn${!showPending ? ' is-inactive' : ''}`}
                  aria-pressed={showPending}
                  onClick={() => setShowPending((v) => !v)}
                >
                  <span className="ess-leave-cal-dot ess-leave-cal-dot--pending" />
                  Pending Request
                </button>
                <button
                  type="button"
                  className={`ess-leave-cal-legend-btn${!showHoliday ? ' is-inactive' : ''}`}
                  aria-pressed={showHoliday}
                  onClick={() => setShowHoliday((v) => !v)}
                >
                  <span className="ess-leave-cal-dot ess-leave-cal-dot--holiday" />
                  Company Holiday
                </button>
              </div>
            </div>
          </div>

          <div className="ess-leave-cal-grid" role="grid" aria-label={monthLabel}>
            {WEEKDAYS.map((day, idx) => (
              <div
                key={day}
                className={`ess-leave-cal-weekday${
                  (
                    workspace.workingDays?.length
                      ? !workspace.workingDays.includes(WEEKDAY_NAMES[idx]!)
                      : idx === 0 || idx === 6
                  )
                    ? ' ess-leave-cal-weekday--weekend'
                    : ''
                }`}
                role="columnheader"
              >
                {day}
              </div>
            ))}

            {calendarDays.map((cell) => {
              const dayOfWeek = cell.date.getDay();
              const isWeekend = workspace.workingDays?.length
                ? !workspace.workingDays.includes(WEEKDAY_NAMES[dayOfWeek]!)
                : dayOfWeek === 0 || dayOfWeek === 6;
              const dayHolidays = showHoliday ? (holidayMap.get(cell.iso) ?? []) : [];
              const dayLeaves = activeRequests.filter((r) => {
                if (
                  (r.status === 'approved' || r.status === 'cancellation_pending') &&
                  !showApproved
                )
                  return false;
                if (r.status === 'pending' && !showPending) return false;
                return r.startDate <= cell.iso && r.endDate >= cell.iso;
              });
              const isToday = cell.iso === today;
              const isSelected = cell.iso === selectedIso;

              return (
                <div
                  key={cell.iso}
                  role="gridcell"
                  onClick={() => setSelectedIso(cell.iso)}
                  className={`ess-leave-cal-cell${
                    !cell.inMonth ? ' ess-leave-cal-cell--outside' : ''
                  }${isWeekend ? ' ess-leave-cal-cell--weekend' : ''}${
                    isToday ? ' ess-leave-cal-cell--today' : ''
                  }${isSelected ? ' ess-leave-cal-cell--selected' : ''}`}
                >
                  <div className="ess-leave-cal-cell-head">
                    <span className="ess-leave-cal-day-num">{cell.date.getDate()}</span>
                    {cell.inMonth && workspace.balances.length > 0 && (
                      <button
                        type="button"
                        className="ess-leave-cal-add-btn"
                        aria-label={`Apply leave on ${cell.iso}`}
                        title="Apply leave on this date"
                        onClick={(e) => {
                          e.stopPropagation();
                          openApplyForDate(cell.iso);
                        }}
                      >
                        <BezentIcon name="plus" size={12} color="currentColor" />
                      </button>
                    )}
                  </div>

                  <div className="ess-leave-cal-entries">
                    {dayHolidays.map((h) => (
                      <span
                        key={`${cell.iso}-${h.name}`}
                        className="ess-leave-cal-pill ess-leave-cal-pill--holiday"
                        title={`${h.name} (${h.type})`}
                      >
                        {h.name}
                      </span>
                    ))}

                    {dayLeaves.map((req) => (
                      <button
                        key={`${cell.iso}-${req.id}`}
                        type="button"
                        className={`ess-leave-cal-pill ${
                          req.status === 'approved' || req.status === 'cancellation_pending'
                            ? 'ess-leave-cal-pill--approved'
                            : 'ess-leave-cal-pill--pending'
                        }`}
                        title={`${req.leaveTypeName} (${req.status})`}
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelectedRequest(req);
                        }}
                      >
                        {req.leaveTypeName}
                      </button>
                    ))}
                  </div>

                  {(dayHolidays.length > 0 || dayLeaves.length > 0) && (
                    <div className="ess-leave-cal-dots" aria-hidden="true">
                      {dayHolidays.map((h) => (
                        <span
                          key={`dot-${cell.iso}-${h.name}`}
                          className="ess-leave-cal-dot ess-leave-cal-dot--holiday"
                        />
                      ))}
                      {dayLeaves.map((req) => (
                        <span
                          key={`dot-${cell.iso}-${req.id}`}
                          className={`ess-leave-cal-dot ${
                            req.status === 'approved' || req.status === 'cancellation_pending'
                              ? 'ess-leave-cal-dot--approved'
                              : 'ess-leave-cal-dot--pending'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="ess-leave-cal-mobile-agenda" aria-label="Selected day details">
            <div className="ess-leave-cal-mobile-agenda-head">
              <span className="ess-leave-cal-mobile-agenda-date">{selectedDayLabel}</span>
              {workspace.balances.length > 0 && (
                <Button variant="secondary" size="sm" onClick={() => openApplyForDate(selectedIso)}>
                  <BezentIcon name="plus" size={14} />
                  Apply for {selectedDayLabel}
                </Button>
              )}
            </div>
            {selectedDayHolidays.length === 0 && selectedDayLeaves.length === 0 ? (
              <p className="ess-leave-cal-mobile-agenda-empty">
                No leaves or holidays on this date.
              </p>
            ) : (
              <div className="ess-leave-cal-mobile-agenda-list">
                {selectedDayHolidays.map((h) => (
                  <div
                    key={`agenda-${selectedIso}-${h.name}`}
                    className="ess-leave-cal-pill ess-leave-cal-pill--holiday"
                  >
                    {h.name} ({h.type})
                  </div>
                ))}
                {selectedDayLeaves.map((req) => (
                  <button
                    key={`agenda-${selectedIso}-${req.id}`}
                    type="button"
                    className={`ess-leave-cal-pill ${
                      req.status === 'approved' || req.status === 'cancellation_pending'
                        ? 'ess-leave-cal-pill--approved'
                        : 'ess-leave-cal-pill--pending'
                    }`}
                    onClick={() => setSelectedRequest(req)}
                  >
                    {req.leaveTypeName} · {req.status}
                  </button>
                ))}
              </div>
            )}
          </div>
        </Card>
      </div>

      <LeaveDetailsModal request={selectedRequest} onClose={() => setSelectedRequest(null)} />

      <ApplyLeaveDrawer
        isOpen={applyOpen}
        onClose={() => {
          setApplyOpen(false);
          setPrefillDate(null);
        }}
        cycle={workspace.cycle}
        balances={workspace.balances}
        precision={workspace.balancePrecision}
        existingRequests={workspace.requests}
        holidays={workspace.holidays}
        onSuccess={load}
        initialDate={prefillDate}
      />
    </Page>
  );
}
