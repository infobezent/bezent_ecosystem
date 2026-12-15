import { useCallback, useEffect, useMemo, useState } from 'react';
import { LeaveSectionTabs } from '../components/LeaveSectionTabs';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardDescription,
  EmptyState,
  Inline,
  LoadingState,
  Page,
  PageHeader,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Toolbar,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { fetchOrganizationMasters } from '../../api/organizationMastersApi';
import { RequestStatStrip } from '../../attendance/components/RequestStatStrip';
import { leaveOperationsApi } from '../api/leaveOperationsApi';
import type { CalendarEntry, TeamCalendar } from '../types/leaveOperations.types';
import { formatDate, initialsOf, sessionLabel } from '../components/leaveDisplay';
import { todayIsoDate } from '../../ess/components/leave/leaveUtils';

type Option = { id: string; name: string };

const MONTH_FMT = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' });
const WEEKDAY_FMT = new Intl.DateTimeFormat('en-GB', { weekday: 'narrow' });

function monthRange(month: string): { from: string; to: string } {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, '0')}` };
}

function shiftMonth(month: string, delta: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return d.toISOString().slice(0, 7);
}

export interface LeaveTeamCalendarPageProps {
  initialData?: TeamCalendar;
}

export function LeaveTeamCalendarPage({ initialData }: LeaveTeamCalendarPageProps = {}) {
  const [month, setMonth] = useState((initialData?.from ?? todayIsoDate()).slice(0, 7));
  const [departmentId, setDepartmentId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [departments, setDepartments] = useState<Option[]>([]);
  const [locations, setLocations] = useState<Option[]>([]);
  const [data, setData] = useState<TeamCalendar | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData(
        await leaveOperationsApi.calendar({
          ...monthRange(month),
          departmentId: departmentId || undefined,
          locationId: locationId || undefined,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the team calendar');
    } finally {
      setLoading(false);
    }
  }, [month, departmentId, locationId]);

  useEffect(() => {
    if (!initialData) void load();
  }, [initialData, load]);

  useEffect(() => {
    fetchOrganizationMasters()
      .then((m) => {
        setDepartments(m.departments);
        setLocations(m.locations);
      })
      .catch(() => undefined);
  }, []);

  // employeeId|date -> the leave on that day
  const cellIndex = useMemo(() => {
    const index = new Map<string, { entry: CalendarEntry; charged: number }>();
    for (const entry of data?.entries ?? []) {
      for (const day of entry.days) {
        if (day.charged > 0)
          index.set(`${entry.employeeId}|${day.date}`, { entry, charged: day.charged });
      }
    }
    return index;
  }, [data]);

  const stats = useMemo(() => {
    if (!data) return null;
    const workdays = data.days.filter((d) => !d.isWeekend && !d.holiday);
    const peak = data.days.reduce((best, d) => (d.out > best.out ? d : best), data.days[0]!);
    const avg = workdays.length
      ? Math.round((workdays.reduce((s, d) => s + d.out, 0) / workdays.length) * 10) / 10
      : 0;
    return {
      peak,
      avg,
      pending: new Set(data.entries.filter((e) => e.status === 'pending').map((e) => e.requestId))
        .size,
      overLimit: data.days.filter((d) => d.overLimit).length,
    };
  }, [data]);

  return (
    <Page>
      <PageHeader title="Team Calendar" actions={<LeaveSectionTabs group="calendar" />} />

      <Stack gap="lg">
        {stats && data && (
          <RequestStatStrip
            ariaLabel="Team calendar summary"
            stats={[
              {
                label: 'Peak Day',
                value: stats.peak.out,
                tone: 'info',
                hint: stats.peak.out > 0 ? formatDate(stats.peak.date) : 'No leave this month',
              },
              {
                label: 'Average Out',
                value: stats.avg,
                tone: 'neutral',
                hint: 'Per working day',
              },
              {
                label: 'Pending Requests',
                value: stats.pending,
                tone: stats.pending > 0 ? 'warning' : 'success',
                hint: 'Awaiting approval',
              },
              {
                label: 'Over-Limit Days',
                value: stats.overLimit,
                tone: stats.overLimit > 0 ? 'danger' : 'success',
                hint: stats.overLimit > 0 ? 'Team limit exceeded' : 'Within limits',
              },
            ]}
          />
        )}

        <Toolbar
          left={
            <Inline gap="sm" align="center" wrap={false}>
              <Select
                aria-label="Department"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                options={[
                  { value: '', label: 'All departments' },
                  ...departments.map((d) => ({ value: d.id, label: d.name })),
                ]}
              />
              <Select
                aria-label="Location"
                value={locationId}
                onChange={(e) => setLocationId(e.target.value)}
                options={[
                  { value: '', label: 'All locations' },
                  ...locations.map((l) => ({ value: l.id, label: l.name })),
                ]}
              />
              <Button
                variant="outline"
                size="md"
                shape="rounded"
                aria-label="Previous month"
                onClick={() => setMonth((m) => shiftMonth(m, -1))}
              >
                <BezentIcon name="chevronLeft" size={16} />
              </Button>
              <Button
                variant="outline"
                size="md"
                shape="rounded"
                onClick={() => setMonth(todayIsoDate().slice(0, 7))}
              >
                {MONTH_FMT.format(new Date(`${month}-01T00:00:00`))}
              </Button>
              <Button
                variant="outline"
                size="md"
                shape="rounded"
                aria-label="Next month"
                onClick={() => setMonth((m) => shiftMonth(m, 1))}
              >
                <BezentIcon name="chevronRight" size={16} />
              </Button>
            </Inline>
          }
          right={
            <Inline gap="xs" align="center">
              <Badge variant="success">Approved</Badge>
              <Badge variant="warning">Pending</Badge>
              <Badge variant="info">Holiday</Badge>
              <Badge variant="danger">Over limit</Badge>
            </Inline>
          }
        />

        {error && (
          <Alert variant="error" title="Could not load the team calendar">
            {error}
          </Alert>
        )}

        <Card padding="none">
          {loading && !data ? (
            <LoadingState label="Loading team calendar..." />
          ) : !data || data.employees.length === 0 ? (
            <EmptyState
              title="No employees in view"
              description="Adjust the department or location filter to see the team calendar."
            />
          ) : (
            <Table compact hoverable={false}>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Employee</TableHeaderCell>
                  {data.days.map((d) => (
                    <TableHeaderCell
                      key={d.date}
                      align="center"
                      className={`bezent-attendance-grid-th-day ${d.isWeekend ? 'is-weekend' : ''}`}
                      title={d.holiday?.name}
                    >
                      <span className="bezent-attendance-grid-th-day__num">
                        {Number(d.date.slice(8))}
                      </span>
                      <span className="bezent-attendance-grid-th-day__weekday">
                        {WEEKDAY_FMT.format(new Date(`${d.date}T00:00:00`))}
                      </span>
                    </TableHeaderCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {data.employees.map((emp) => (
                  <TableRow key={emp.id}>
                    <TableCell>
                      <div className="bezent-table-cell--avatar-meta">
                        <Avatar initials={initialsOf(emp.name)} size="sm" />
                        <div className="bezent-table-meta-group">
                          <span className="bezent-table-meta-title">{emp.name}</span>
                          <span className="bezent-table-meta-subtitle">
                            {emp.departmentName ?? emp.employeeNumber}
                          </span>
                        </div>
                      </div>
                    </TableCell>
                    {data.days.map((d) => {
                      const cell = cellIndex.get(`${emp.id}|${d.date}`);
                      if (cell) {
                        const half = cell.charged < 1;
                        return (
                          <TableCell
                            key={d.date}
                            align="center"
                            title={`${cell.entry.leaveTypeName} · ${
                              cell.entry.status === 'pending' ? 'Pending' : 'Approved'
                            } · ${half ? sessionLabel(cell.entry.session) : 'Full day'}`}
                          >
                            <Badge
                              variant={cell.entry.status === 'pending' ? 'warning' : 'success'}
                            >
                              {cell.entry.leaveTypeCode}
                              {half ? '½' : ''}
                            </Badge>
                          </TableCell>
                        );
                      }
                      return (
                        <TableCell key={d.date} align="center" title={d.holiday?.name}>
                          {d.holiday ? (
                            <Badge variant="info">H</Badge>
                          ) : d.isWeekend ? (
                            <CardDescription>WO</CardDescription>
                          ) : (
                            <CardDescription>–</CardDescription>
                          )}
                        </TableCell>
                      );
                    })}
                  </TableRow>
                ))}
                <TableRow>
                  <TableCell>
                    <strong>Total Out</strong>
                  </TableCell>
                  {data.days.map((d) => (
                    <TableCell
                      key={d.date}
                      align="center"
                      title={`${d.out} on leave${d.pending ? `, ${d.pending} pending` : ''}`}
                    >
                      {d.out > 0 ? (
                        <Badge variant={d.overLimit ? 'danger' : 'neutral'}>{d.out}</Badge>
                      ) : (
                        <CardDescription>–</CardDescription>
                      )}
                    </TableCell>
                  ))}
                </TableRow>
              </TableBody>
            </Table>
          )}
        </Card>
      </Stack>
    </Page>
  );
}

export default LeaveTeamCalendarPage;
