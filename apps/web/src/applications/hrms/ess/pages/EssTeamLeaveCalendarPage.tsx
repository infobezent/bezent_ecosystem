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
import type { CalendarEntry, TeamCalendar } from '../../leave/types/leaveOperations.types';
import { essLeaveApi } from '../api/essLeaveApi';
import { EssLeaveViewSwitch } from '../components/leave/EssLeaveViewSwitch';
import { todayIsoDate } from '../components/leave/leaveUtils';

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_PILLS_PER_DAY = 3;

const pad = (n: number) => String(n).padStart(2, '0');
const toIsoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export const isApproved = (e: CalendarEntry) => e.status !== 'pending';

/** Leave entries that charge time on the given day. */
export function leavesOnDate(entries: CalendarEntry[], iso: string): CalendarEntry[] {
  return entries.filter((e) => e.days.some((d) => d.date === iso && d.charged > 0));
}

/** "Name · Leave type": the type shown is whatever the privacy setting let through. */
export function entryLabel(entry: CalendarEntry, names: Map<string, { name: string }>): string {
  return `${names.get(entry.employeeId)?.name ?? 'Team member'} · ${entry.leaveTypeName}`;
}

/**
 * Monthly calendar of the people who report to the signed-in manager (directly or through
 * others): who is out each day. What a colleague's leave shows as (its type, a plain "Leave",
 * or nothing) follows each leave type's Team Calendar setting.
 */
export function EssTeamLeaveCalendarPage() {
  const [cursor, setCursor] = useState<Date>(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [calendar, setCalendar] = useState<TeamCalendar | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedIso, setSelectedIso] = useState(() => todayIsoDate());
  const today = todayIsoDate();

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
      const prefix = `${cursor.getFullYear()}-${pad(cursor.getMonth() + 1)}`;
      setCalendar(await essLeaveApi.getTeamCalendar(`${prefix}-01`, `${prefix}-${pad(last)}`));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load the team calendar');
    } finally {
      setLoading(false);
    }
  }, [cursor]);

  useEffect(() => {
    void load();
  }, [load]);

  const people = useMemo(
    () => new Map((calendar?.employees ?? []).map((e) => [e.id, e])),
    [calendar?.employees],
  );
  const dayInfo = useMemo(
    () => new Map((calendar?.days ?? []).map((d) => [d.date, d])),
    [calendar?.days],
  );

  const leavesOn = useCallback(
    (iso: string) => leavesOnDate(calendar?.entries ?? [], iso),
    [calendar?.entries],
  );

  const cells = useMemo(() => {
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    const gridStart = new Date(y, m, 1 - new Date(y, m, 1).getDay());
    return Array.from({ length: 42 }, (_, i) => {
      const date = new Date(gridStart);
      date.setDate(gridStart.getDate() + i);
      return { date, iso: toIsoDate(date), inMonth: date.getMonth() === m };
    });
  }, [cursor]);

  const monthLabel = cursor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
  const label = (e: CalendarEntry) => entryLabel(e, people);
  const selectedEntries = leavesOn(selectedIso);
  const selectedHoliday = dayInfo.get(selectedIso)?.holiday ?? null;
  const selectedLabel = (() => {
    const [y, m, d] = selectedIso.split('-').map(Number);
    return new Date(y!, m! - 1, d).toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'short',
      day: 'numeric',
    });
  })();

  return (
    <Page>
      <div className="ess-leave-page">
        <header className="ess-leave-header">
          <div className="ess-leave-header-text">
            <h1 className="ess-leave-title">Team Calendar</h1>
          </div>
          <div className="ess-leave-header-actions">
            <EssLeaveViewSwitch active="team" />
          </div>
        </header>

        {error ? (
          <Alert variant="error" title="Error loading the team calendar">
            {error}
          </Alert>
        ) : !loading && calendar && calendar.workforce === 0 ? (
          <EmptyState
            title="No team members"
            description="Nobody reports to you, so there is no team calendar to show."
          />
        ) : (
          <Card padding="lg" className="ess-leave-section-card">
            <div className="ess-leave-cal-toolbar">
              <div className="ess-leave-cal-nav">
                <IconButton
                  label="Previous month"
                  variant="ghost"
                  onClick={() => setCursor((c) => new Date(c.getFullYear(), c.getMonth() - 1, 1))}
                >
                  <BezentIcon name="chevron-left" size={16} />
                </IconButton>
                <h2 className="ess-leave-cal-month-label">{monthLabel}</h2>
                <IconButton
                  label="Next month"
                  variant="ghost"
                  onClick={() => setCursor((c) => new Date(c.getFullYear(), c.getMonth() + 1, 1))}
                >
                  <BezentIcon name="chevron-right" size={16} />
                </IconButton>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const now = new Date();
                    setCursor(new Date(now.getFullYear(), now.getMonth(), 1));
                    setSelectedIso(today);
                  }}
                >
                  Today
                </Button>
              </div>
              <div className="ess-leave-cal-summary" aria-label="Team summary">
                <span className="ess-leave-cal-summary-chip">
                  {calendar?.workforce ?? 0} team {calendar?.workforce === 1 ? 'member' : 'members'}
                </span>
              </div>
            </div>

            {loading && !calendar ? (
              <LoadingState label="Loading team calendar..." />
            ) : (
              <div className="ess-leave-cal-grid" role="grid" aria-label={monthLabel}>
                {WEEKDAYS.map((d) => (
                  <div key={d} className="ess-leave-cal-weekday" role="columnheader">
                    {d}
                  </div>
                ))}
                {cells.map((cell) => {
                  const info = dayInfo.get(cell.iso);
                  const entries = cell.inMonth ? leavesOn(cell.iso) : [];
                  return (
                    <div
                      key={cell.iso}
                      role="gridcell"
                      onClick={() => setSelectedIso(cell.iso)}
                      className={`ess-leave-cal-cell${!cell.inMonth ? ' ess-leave-cal-cell--outside' : ''}${
                        info?.isWeekend ? ' ess-leave-cal-cell--weekend' : ''
                      }${cell.iso === today ? ' ess-leave-cal-cell--today' : ''}${
                        cell.iso === selectedIso ? ' ess-leave-cal-cell--selected' : ''
                      }`}
                    >
                      <div className="ess-leave-cal-cell-head">
                        <span className="ess-leave-cal-day-num">{cell.date.getDate()}</span>
                      </div>
                      <div className="ess-leave-cal-entries">
                        {cell.inMonth && info?.holiday && (
                          <span className="ess-leave-cal-pill ess-leave-cal-pill--holiday">
                            {info.holiday.name}
                          </span>
                        )}
                        {entries.slice(0, MAX_PILLS_PER_DAY).map((e) => (
                          <span
                            key={`${cell.iso}-${e.requestId}`}
                            className={`ess-leave-cal-pill ${
                              isApproved(e)
                                ? 'ess-leave-cal-pill--approved'
                                : 'ess-leave-cal-pill--pending'
                            }`}
                            title={`${label(e)} (${e.status})`}
                          >
                            {label(e)}
                          </span>
                        ))}
                        {entries.length > MAX_PILLS_PER_DAY && (
                          <span className="ess-team-cal-more">
                            +{entries.length - MAX_PILLS_PER_DAY} more
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <section className="ess-team-cal-day" aria-label="Selected day">
              <h3 className="ess-team-cal-day-title">{selectedLabel}</h3>
              {selectedHoliday && (
                <p className="ess-team-cal-day-row">
                  Holiday: {selectedHoliday.name} ({selectedHoliday.type})
                </p>
              )}
              {selectedEntries.length === 0 && !selectedHoliday ? (
                <p className="ess-team-cal-day-row">Nobody on your team is on leave.</p>
              ) : (
                selectedEntries.map((e) => (
                  <p key={e.requestId} className="ess-team-cal-day-row">
                    {label(e)}
                    {e.session
                      ? ` (${e.session === 'first_half' ? 'first half' : 'second half'})`
                      : ''}
                    {' — '}
                    {isApproved(e) ? 'approved' : 'pending approval'}
                  </p>
                ))
              )}
            </section>
          </Card>
        )}
      </div>
    </Page>
  );
}
