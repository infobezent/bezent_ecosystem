import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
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
import { essApi, type EssLeaveRequest } from '../api/essApi';
import { ApplyLeaveDrawer } from '../components/leave/ApplyLeaveDrawer';
import { LeaveDetailsModal } from '../components/leave/LeaveDetailsModal';
import { todayIsoDate, type LeaveWorkspace } from '../components/leave/leaveUtils';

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

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await essApi.getLeave();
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
      (workspace?.requests ?? []).filter((r) => r.status === 'approved' || r.status === 'pending'),
    [workspace?.requests],
  );

  const handlePrevMonth = () => {
    setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1));
  };

  const handleNextMonth = () => {
    setCursor((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1));
  };

  const handleToday = () => {
    const now = new Date();
    setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
  };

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
            <nav className="ess-leave-view-switch" aria-label="Leave views">
              <Link to="/ess/leave" className="ess-leave-view-link">
                My Leave
              </Link>
              <Link
                to="/ess/leave/calendar"
                className="ess-leave-view-link ess-leave-view-link--active"
                aria-current="page"
              >
                Leave Calendar
              </Link>
            </nav>

            <Button
              variant="primary"
              onClick={() => setApplyOpen(true)}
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

            <div className="ess-leave-cal-legend" aria-label="Calendar legend">
              <span className="ess-leave-cal-legend-item">
                <span className="ess-leave-cal-dot ess-leave-cal-dot--approved" />
                Approved Leave
              </span>
              <span className="ess-leave-cal-legend-item">
                <span className="ess-leave-cal-dot ess-leave-cal-dot--pending" />
                Pending Request
              </span>
              <span className="ess-leave-cal-legend-item">
                <span className="ess-leave-cal-dot ess-leave-cal-dot--holiday" />
                Company Holiday
              </span>
            </div>
          </div>

          <div className="ess-leave-cal-grid" role="grid" aria-label={monthLabel}>
            {WEEKDAYS.map((day) => (
              <div key={day} className="ess-leave-cal-weekday" role="columnheader">
                {day}
              </div>
            ))}

            {calendarDays.map((cell) => {
              const dayHolidays = holidayMap.get(cell.iso) ?? [];
              const dayLeaves = activeRequests.filter(
                (r) => r.startDate <= cell.iso && r.endDate >= cell.iso,
              );
              const isToday = cell.iso === today;

              return (
                <div
                  key={cell.iso}
                  role="gridcell"
                  className={`ess-leave-cal-cell${
                    !cell.inMonth ? ' ess-leave-cal-cell--outside' : ''
                  }${isToday ? ' ess-leave-cal-cell--today' : ''}`}
                >
                  <span className="ess-leave-cal-day-num">{cell.date.getDate()}</span>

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
                          req.status === 'approved'
                            ? 'ess-leave-cal-pill--approved'
                            : 'ess-leave-cal-pill--pending'
                        }`}
                        title={`${req.leaveTypeName} (${req.status})`}
                        onClick={() => setSelectedRequest(req)}
                      >
                        {req.leaveTypeName}
                      </button>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <LeaveDetailsModal request={selectedRequest} onClose={() => setSelectedRequest(null)} />

      <ApplyLeaveDrawer
        isOpen={applyOpen}
        onClose={() => setApplyOpen(false)}
        balances={workspace.balances}
        existingRequests={workspace.requests}
        holidays={workspace.holidays}
        onSuccess={load}
      />
    </Page>
  );
}
