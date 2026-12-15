import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  Divider,
  Grid,
  Inline,
  LoadingState,
  LocaleDatePicker,
  Page,
  PageHeader,
  Select,
  Stack,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { fetchOrganizationMasters } from '../../api/organizationMastersApi';
import { AttendanceGenericKpiCard } from '../../attendance/components/AttendanceKpiCards';
import { leaveOperationsApi } from '../api/leaveOperationsApi';
import type { LeaveOverview, LeaveOverviewAttention } from '../types/leaveOperations.types';
import { formatDate, formatRange, initialsOf, sessionLabel } from '../components/leaveDisplay';
import { LeaveRequestDrawer } from '../components/LeaveRequestDrawer';
import { todayIsoDate } from '../../ess/components/leave/leaveUtils';

type Option = { id: string; name: string };

const MIX_PALETTE = ['#6c2bd9', '#10b981', '#f59e0b', '#ef4444', '#0ea5e9', '#8b5cf6'] as const;
const MIX_BADGE_VARIANTS = ['info', 'success', 'warning', 'danger', 'neutral'] as const;

function addDaysIso(baseIso: string, offset: number): string {
  const [y, m, d] = baseIso.split('-').map(Number);
  if (!y || !m || !d) return baseIso;
  return new Date(Date.UTC(y, m - 1, d + offset)).toISOString().slice(0, 10);
}

function shortDayLabel(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso.slice(5);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function leaveCodeBadgeVariant(
  code: string,
): 'info' | 'success' | 'warning' | 'danger' | 'neutral' {
  const upper = code.toUpperCase();
  if (upper === 'AL') return 'info';
  if (upper === 'CL') return 'success';
  if (upper === 'SL') return 'warning';
  if (upper === 'LOP') return 'danger';
  return 'neutral';
}

function daysLeftLabel(currentIso: string, returnsOnIso: string): string {
  const c = new Date(`${currentIso}T00:00:00`).getTime();
  const r = new Date(`${returnsOnIso}T00:00:00`).getTime();
  if (Number.isNaN(c) || Number.isNaN(r)) return 'On leave';
  const diff = Math.round((r - c) / 86400000);
  if (diff <= 0) return 'Today';
  if (diff === 1) return '1 day left';
  return `${diff} days left`;
}

function spanDaysCount(startIso: string, endIso: string, session: string | null): number {
  if (session) return 0.5;
  const s = new Date(`${startIso}T00:00:00`).getTime();
  const e = new Date(`${endIso}T00:00:00`).getTime();
  if (Number.isNaN(s) || Number.isNaN(e)) return 1;
  return Math.max(1, Math.round((e - s) / 86400000) + 1);
}

function startsInLabel(baseIso: string, startIso: string): string {
  const b = new Date(`${baseIso}T00:00:00`).getTime();
  const sDate = new Date(`${startIso}T00:00:00`);
  const s = sDate.getTime();
  if (Number.isNaN(b) || Number.isNaN(s)) return formatDate(startIso);
  const diff = Math.round((s - b) / 86400000);
  const wd = sDate.toLocaleDateString('en-US', { weekday: 'short' });
  if (diff <= 0) return `Starts today (${wd})`;
  if (diff === 1) return `Starts in 1 day (${wd})`;
  return `Starts in ${diff} days (${wd})`;
}

function holidayTileParts(baseIso: string, holidayIso: string) {
  const b = new Date(`${baseIso}T00:00:00`).getTime();
  const hDate = new Date(`${holidayIso}T00:00:00`);
  const h = hDate.getTime();
  const month = Number.isNaN(h)
    ? ''
    : hDate.toLocaleDateString('en-US', { month: 'short' }).toUpperCase();
  const day = holidayIso.slice(8, 10);
  const weekday = Number.isNaN(h) ? '' : hDate.toLocaleDateString('en-US', { weekday: 'long' });
  const diff = Number.isNaN(b) || Number.isNaN(h) ? 0 : Math.round((h - b) / 86400000);
  const leftLabel = diff <= 0 ? 'Today' : diff === 1 ? '1 day left' : `${diff} days left`;
  return { month, day, weekday, leftLabel };
}

function buildSmoothCurvePath(coords: Array<{ x: number; y: number }>): string {
  const first = coords[0];
  if (!first) return '';
  let d = `M ${first.x} ${first.y}`;
  for (let i = 1; i < coords.length; i += 1) {
    const prev = coords[i - 1]!;
    const curr = coords[i]!;
    const cx = (prev.x + curr.x) / 2;
    d += ` C ${cx} ${prev.y}, ${cx} ${curr.y}, ${curr.x} ${curr.y}`;
  }
  return d;
}

function buildRoundedDonutSlice(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number,
): string {
  const span = Math.max(0.04, endAngle - startAngle);
  const cr = Math.min(7, (outerR - innerR) / 2, (span * innerR) / 2.4);
  const dOuter = cr / outerR;
  const dInner = cr / innerR;
  const largeArc = span - 2 * dOuter > Math.PI ? 1 : 0;

  const pt = (radius: number, angle: number) =>
    `${(cx + radius * Math.cos(angle)).toFixed(2)} ${(cy + radius * Math.sin(angle)).toFixed(2)}`;

  const p1 = pt(outerR, startAngle + dOuter);
  const p2 = pt(outerR, endAngle - dOuter);
  const c2 = pt(outerR, endAngle);
  const p3 = pt(outerR - cr, endAngle);
  const p4 = pt(innerR + cr, endAngle);
  const c3 = pt(innerR, endAngle);
  const p5 = pt(innerR, endAngle - dInner);
  const p6 = pt(innerR, startAngle + dInner);
  const c4 = pt(innerR, startAngle);
  const p7 = pt(innerR + cr, startAngle);
  const p8 = pt(outerR - cr, startAngle);
  const c1 = pt(outerR, startAngle);

  return [
    `M ${p1}`,
    `A ${outerR} ${outerR} 0 ${largeArc} 1 ${p2}`,
    `Q ${c2} ${p3}`,
    `L ${p4}`,
    `Q ${c3} ${p5}`,
    `A ${innerR} ${innerR} 0 ${largeArc} 0 ${p6}`,
    `Q ${c4} ${p7}`,
    `L ${p8}`,
    `Q ${c1} ${p1}`,
    'Z',
  ].join(' ');
}

export interface LeaveOverviewPageProps {
  initialData?: LeaveOverview;
}

export function LeaveOverviewPage({ initialData }: LeaveOverviewPageProps = {}) {
  const navigate = useNavigate();
  const [date, setDate] = useState(initialData?.date ?? todayIsoDate());
  const [departmentId, setDepartmentId] = useState('');
  const [locationId, setLocationId] = useState('');
  const [departments, setDepartments] = useState<Option[]>([]);
  const [locations, setLocations] = useState<Option[]>([]);
  const [data, setData] = useState<LeaveOverview | null>(initialData ?? null);
  const [loading, setLoading] = useState(!initialData);
  const [error, setError] = useState<string | null>(null);
  const [openRequest, setOpenRequest] = useState<string | null>(null);
  const [trendMode, setTrendMode] = useState<'bars' | 'line'>('bars');
  const [hoveredMixId, setHoveredMixId] = useState<string | null>(null);
  const [hoveredTrendIdx, setHoveredTrendIdx] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await leaveOperationsApi.overview({
        date,
        departmentId: departmentId || undefined,
        locationId: locationId || undefined,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load leave overview');
    } finally {
      setLoading(false);
    }
  }, [date, departmentId, locationId]);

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

  const openAttention = (item: LeaveOverviewAttention) => {
    if (item.target.page === 'settings') {
      navigate(`/hrms/settings?module=leave&tab=${item.target.tab ?? 'general'}`);
    } else {
      navigate(`/hrms/leave/${item.target.page}`);
    }
  };

  const m = data?.metrics;
  const totalMixDays = useMemo(
    () => (data?.leaveMix ?? []).reduce((sum, x) => sum + x.days, 0),
    [data],
  );
  const mixSegments = useMemo(() => {
    const items = data?.leaveMix ?? [];
    const total = Math.max(1, totalMixDays);
    const halfGap = items.length > 1 ? 0.032 : 0;
    let accAngle = -Math.PI / 2;
    return items.map((x, idx) => {
      const pct = totalMixDays > 0 ? Math.round((x.days / total) * 100) : 0;
      const sweep = (x.days / total) * Math.PI * 2;
      const a0 = accAngle + halfGap;
      const a1 = accAngle + sweep - halfGap;
      accAngle += sweep;
      return {
        ...x,
        pct,
        color: MIX_PALETTE[idx % MIX_PALETTE.length],
        badgeVariant: MIX_BADGE_VARIANTS[idx % MIX_BADGE_VARIANTS.length],
        path: buildRoundedDonutSlice(110, 110, 92, 62, a0, Math.max(a0 + 0.06, a1)),
      };
    });
  }, [data, totalMixDays]);

  const trendPoints = useMemo(() => {
    const base = data?.date ?? date;
    const allEntries = [...(data?.outToday ?? []), ...(data?.upcoming ?? [])];
    const uniqueById = Array.from(new Map(allEntries.map((e) => [e.requestId, e])).values());
    const pts = Array.from({ length: 14 }, (_, i) => {
      const dayIso = addDaysIso(base, i);
      const count = uniqueById.filter((e) => e.startDate <= dayIso && e.endDate >= dayIso).length;
      return { iso: dayIso, label: shortDayLabel(dayIso), count };
    });
    const maxCount = Math.max(1, ...pts.map((p) => p.count));
    const peak = Math.max(0, ...pts.map((p) => p.count));
    return { pts, maxCount, peak };
  }, [data, date]);

  const isFiltered = date !== todayIsoDate() || Boolean(departmentId) || Boolean(locationId);
  const resetFilters = () => {
    setDate(todayIsoDate());
    setDepartmentId('');
    setLocationId('');
  };

  return (
    <Page>
      <div className="bezent-att-overview-wrapper">
        <PageHeader
          title={
            <div className="bezent-att-title-row">
              <h1 className="bezent-page-header__title">Leave Overview</h1>
              {m && (
                <div className="bezent-att-sync-status-pill" title="Live leave workforce metrics">
                  <span className="bezent-att-sync-dot" />
                  <span>{m.workforce} Workforce</span>
                </div>
              )}
            </div>
          }
          actions={
            <Inline gap="sm" align="center" wrap={false}>
              <LocaleDatePicker value={date} onChange={(d) => setDate(d || todayIsoDate())} />
              <div className="bezent-att-filter-pill">
                <BezentIcon name="organization" size={14} className="bezent-att-filter-icon" />
                <Select
                  size="sm"
                  width="auto"
                  aria-label="Department"
                  value={departmentId}
                  onChange={(e) => setDepartmentId(e.target.value)}
                  options={[
                    { value: '', label: 'All departments' },
                    ...departments.map((d) => ({ value: d.id, label: d.name })),
                  ]}
                />
              </div>
              <div className="bezent-att-filter-pill">
                <BezentIcon name="location" size={14} className="bezent-att-filter-icon" />
                <Select
                  size="sm"
                  width="auto"
                  aria-label="Location"
                  value={locationId}
                  onChange={(e) => setLocationId(e.target.value)}
                  options={[
                    { value: '', label: 'All locations' },
                    ...locations.map((l) => ({ value: l.id, label: l.name })),
                  ]}
                />
              </div>
              {isFiltered && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="bezent-att-reset-btn"
                  leftIcon={<BezentIcon name="reset" size={13} />}
                  onClick={resetFilters}
                  title="Reset filters to today"
                >
                  Reset
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                shape="rounded"
                onClick={() => void load()}
                disabled={loading}
                aria-label="Refresh overview"
                title="Refresh overview"
              >
                <BezentIcon name="sync" size={15} />
              </Button>
            </Inline>
          }
        />

        <Stack gap="lg">
          {error && (
            <Alert variant="error" title="Could not load the overview">
              {error}
            </Alert>
          )}

          {loading && !data ? (
            <LoadingState label="Loading leave overview..." />
          ) : data && m ? (
            <>
              <Grid columns={4} gap="md">
                <AttendanceGenericKpiCard
                  heading="On Leave Today"
                  value={m.onLeaveToday}
                  colorScheme="blue"
                  subPillVariant="blue"
                  graphTag="TODAY"
                  graphType="donut"
                  sparklineData={[m.onLeaveToday, Math.max(1, m.workforce - m.onLeaveToday)]}
                  subPillText={
                    m.workforce > 0
                      ? `${Math.round((m.onLeaveToday / m.workforce) * 100)}% of ${m.workforce}`
                      : 'No workforce'
                  }
                  ariaLabel={`On Leave Today: ${m.onLeaveToday}`}
                  onClick={() => navigate('/hrms/leave/calendar')}
                />
                <AttendanceGenericKpiCard
                  heading="Pending Approvals"
                  value={m.pendingApprovals}
                  colorScheme={m.overdueApprovals > 0 ? 'rose' : 'green'}
                  subPillVariant={m.overdueApprovals > 0 ? 'rose' : 'green'}
                  graphTag="QUEUE"
                  graphType="pulse"
                  sparklineData={[0, m.pendingApprovals, m.overdueApprovals, m.pendingApprovals]}
                  subPillText={
                    m.overdueApprovals > 0 ? `${m.overdueApprovals} Overdue` : 'On Track'
                  }
                  ariaLabel={`Pending Approvals: ${m.pendingApprovals}`}
                  onClick={() => navigate('/hrms/leave/approvals')}
                />
                <AttendanceGenericKpiCard
                  heading="Starting This Week"
                  value={m.upcomingWeek}
                  colorScheme="purple"
                  subPillVariant="purple"
                  graphTag="7 DAYS"
                  graphType="bar"
                  sparklineData={[
                    1,
                    Math.max(1, m.upcomingWeek),
                    Math.max(0, m.upcomingWeek - 1),
                    m.upcomingWeek,
                    1,
                  ]}
                  subPillText="Next 7 Days"
                  ariaLabel={`Starting This Week: ${m.upcomingWeek}`}
                  onClick={() => navigate('/hrms/leave/requests')}
                />
                <AttendanceGenericKpiCard
                  heading="LOP This Month"
                  value={m.lopDaysThisMonth}
                  colorScheme={m.lopDaysThisMonth > 0 ? 'amber' : 'green'}
                  subPillVariant={m.lopDaysThisMonth > 0 ? 'amber' : 'green'}
                  graphTag="PAYROLL"
                  graphType="area"
                  sparklineData={[0, m.lopDaysThisMonth, m.lopDaysThisMonth]}
                  subPillText="Days For Payroll"
                  ariaLabel={`LOP This Month: ${m.lopDaysThisMonth}`}
                  onClick={() => navigate('/hrms/leave/reports')}
                />
              </Grid>

              {/* Analytics Deck: Leave Trends + Leave Mix Composition */}
              <Grid columns={2} gap="lg">
                {/* 1. Leave Trends (14-Day Bar / Line Chart) */}
                <Card variant="flat" padding="lg" className="bezent-att-trends-card">
                  <CardHeader className="bezent-att-trends-header">
                    <div className="bezent-att-trends-header-left">
                      <div className="bezent-att-trends-title-group">
                        <div className="bezent-att-trends-icon">
                          <BezentIcon name="reports" size={16} />
                        </div>
                        <div className="bezent-att-trends-title-wrap">
                          <CardTitle className="bezent-att-trends-title">Leave Trends</CardTitle>
                        </div>
                      </div>
                    </div>
                    <div
                      className="bezent-att-chart-type-toggle"
                      role="tablist"
                      aria-label="Chart view mode"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={trendMode === 'bars'}
                        className={`bezent-att-chart-toggle-btn ${trendMode === 'bars' ? 'bezent-att-chart-toggle-btn--active' : ''}`}
                        onClick={() => setTrendMode('bars')}
                      >
                        <svg
                          width="12"
                          height="12"
                          viewBox="0 0 16 16"
                          fill="currentColor"
                          aria-hidden="true"
                        >
                          <rect x="2" y="7" width="3" height="8" rx="1" />
                          <rect x="7" y="2" width="3" height="13" rx="1" />
                          <rect x="12" y="5" width="3" height="10" rx="1" />
                        </svg>
                        <span>Bars</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={trendMode === 'line'}
                        className={`bezent-att-chart-toggle-btn ${trendMode === 'line' ? 'bezent-att-chart-toggle-btn--active' : ''}`}
                        onClick={() => setTrendMode('line')}
                      >
                        <BezentIcon name="performance" size={12} />
                        <span>Line</span>
                      </button>
                    </div>
                  </CardHeader>

                  <Stack gap="md">
                    <div className="bezent-att-analytics-chart-header-row">
                      <div className="bezent-att-chart-summary-ribbon">
                        <div className="bezent-att-summary-stat bezent-att-summary-stat--present">
                          <span className="bezent-att-summary-label">Out Today</span>
                          <span className="bezent-att-summary-value">{m.onLeaveToday}</span>
                        </div>
                        <div className="bezent-att-summary-divider" />
                        <div className="bezent-att-summary-stat bezent-att-summary-stat--absent">
                          <span className="bezent-att-summary-label">Peak Day</span>
                          <span className="bezent-att-summary-value">{trendPoints.peak}</span>
                        </div>
                        <div className="bezent-att-summary-divider" />
                        <div className="bezent-att-summary-stat bezent-att-summary-stat--late">
                          <span className="bezent-att-summary-label">Next 7 Days</span>
                          <span className="bezent-att-summary-value">{m.upcomingWeek}</span>
                        </div>
                      </div>
                    </div>

                    <svg
                      viewBox="0 0 560 165"
                      width="100%"
                      height="165"
                      role="img"
                      aria-label="14-day leave trend chart"
                    >
                      <defs>
                        <linearGradient id="leaveTrendFill" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor="#0d9488" stopOpacity="0.22" />
                          <stop offset="100%" stopColor="#0d9488" stopOpacity="0.02" />
                        </linearGradient>
                      </defs>
                      {[0, 0.33, 0.67, 1].map((frac) => {
                        const y = 130 - frac * 100;
                        const labelVal = Math.round(frac * trendPoints.maxCount * 10) / 10;
                        return (
                          <g key={frac}>
                            <line
                              x1="34"
                              y1={y}
                              x2="548"
                              y2={y}
                              stroke={frac === 0 ? '#cbd5e1' : '#e2e8f0'}
                              strokeDasharray={frac === 0 ? undefined : '3 3'}
                              strokeWidth="1"
                            />
                            <text x="26" y={y + 3} textAnchor="end" fontSize="10" fill="#94a3b8">
                              {Number.isInteger(labelVal) ? labelVal : labelVal.toFixed(1)}
                            </text>
                          </g>
                        );
                      })}

                      {trendMode === 'bars' ? (
                        trendPoints.pts.map((pt, idx) => {
                          const slotW = 508 / trendPoints.pts.length;
                          const slotX = 38 + idx * slotW;
                          const barW = 16;
                          const x = slotX + (slotW - barW) / 2;
                          const h = Math.max(
                            pt.count > 0 ? 10 : 4,
                            (pt.count / trendPoints.maxCount) * 100,
                          );
                          const y = 130 - h;
                          const isHovered = hoveredTrendIdx === idx;
                          const tipX = Math.min(488, Math.max(40, x + barW / 2 - 36));
                          const tipY = Math.max(6, y - 26);
                          return (
                            <g
                              key={pt.iso}
                              onMouseEnter={() => setHoveredTrendIdx(idx)}
                              onMouseLeave={() => setHoveredTrendIdx(null)}
                              cursor="pointer"
                            >
                              <rect
                                x={slotX}
                                y="10"
                                width={slotW}
                                height="125"
                                fill="transparent"
                              />
                              <rect
                                x={x}
                                y={y}
                                width={barW}
                                height={h}
                                rx="6"
                                fill={isHovered ? '#0f766e' : pt.count > 0 ? '#0d9488' : '#cbd5e1'}
                                opacity={hoveredTrendIdx !== null && !isHovered ? 0.45 : 1}
                              />
                              {idx % 2 === 0 && (
                                <text
                                  x={x + barW / 2}
                                  y="150"
                                  textAnchor="middle"
                                  fontSize="10"
                                  fill={isHovered ? '#0f172a' : '#64748b'}
                                  fontWeight={isHovered ? '700' : '400'}
                                >
                                  {pt.label}
                                </text>
                              )}
                              {isHovered && (
                                <g pointerEvents="none">
                                  <rect
                                    x={tipX}
                                    y={tipY}
                                    width="72"
                                    height="20"
                                    rx="6"
                                    fill="#0f172a"
                                  />
                                  <text
                                    x={tipX + 36}
                                    y={tipY + 13.5}
                                    textAnchor="middle"
                                    fontSize="10"
                                    fontWeight="600"
                                    fill="#ffffff"
                                  >
                                    {pt.label}: {pt.count} out
                                  </text>
                                </g>
                              )}
                            </g>
                          );
                        })
                      ) : (
                        <>
                          {(() => {
                            const coords = trendPoints.pts.map((pt, idx) => {
                              const x = 44 + (idx * 496) / (trendPoints.pts.length - 1);
                              const y = 130 - (pt.count / trendPoints.maxCount) * 100;
                              return { ...pt, x, y };
                            });
                            const linePath = buildSmoothCurvePath(coords);
                            const firstCoord = coords[0];
                            const lastCoord = coords[coords.length - 1];
                            const areaPath =
                              firstCoord && lastCoord
                                ? `${linePath} L ${lastCoord.x} 130 L ${firstCoord.x} 130 Z`
                                : '';
                            const activeCoord =
                              hoveredTrendIdx !== null ? coords[hoveredTrendIdx] : undefined;
                            return (
                              <>
                                <path d={areaPath} fill="url(#leaveTrendFill)" />
                                <path
                                  d={linePath}
                                  fill="none"
                                  stroke="#0d9488"
                                  strokeWidth="2.5"
                                  strokeLinecap="round"
                                  strokeLinejoin="round"
                                />
                                {coords.map((c, idx) => {
                                  const isHovered = hoveredTrendIdx === idx;
                                  return (
                                    <g
                                      key={c.iso}
                                      onMouseEnter={() => setHoveredTrendIdx(idx)}
                                      onMouseLeave={() => setHoveredTrendIdx(null)}
                                      cursor="pointer"
                                    >
                                      <rect
                                        x={c.x - 16}
                                        y="10"
                                        width="32"
                                        height="125"
                                        fill="transparent"
                                      />
                                      {isHovered && (
                                        <>
                                          <line
                                            x1={c.x}
                                            y1="16"
                                            x2={c.x}
                                            y2="130"
                                            stroke="#94a3b8"
                                            strokeDasharray="3 3"
                                            strokeWidth="1"
                                          />
                                          <circle
                                            cx={c.x}
                                            cy={c.y}
                                            r="4.5"
                                            fill="#0d9488"
                                            stroke="#ffffff"
                                            strokeWidth="2"
                                          />
                                        </>
                                      )}
                                      {idx % 2 === 0 && (
                                        <text
                                          x={c.x}
                                          y="150"
                                          textAnchor="middle"
                                          fontSize="10"
                                          fill={isHovered ? '#0f172a' : '#64748b'}
                                          fontWeight={isHovered ? '700' : '400'}
                                        >
                                          {c.label}
                                        </text>
                                      )}
                                    </g>
                                  );
                                })}
                                {activeCoord && (
                                  <g pointerEvents="none">
                                    <rect
                                      x={Math.min(488, Math.max(40, activeCoord.x - 36))}
                                      y={Math.max(6, activeCoord.y - 26)}
                                      width="72"
                                      height="20"
                                      rx="6"
                                      fill="#0f172a"
                                    />
                                    <text
                                      x={Math.min(488, Math.max(40, activeCoord.x - 36)) + 36}
                                      y={Math.max(6, activeCoord.y - 26) + 13.5}
                                      textAnchor="middle"
                                      fontSize="10"
                                      fontWeight="600"
                                      fill="#ffffff"
                                    >
                                      {activeCoord.label}: {activeCoord.count} out
                                    </text>
                                  </g>
                                )}
                              </>
                            );
                          })()}
                        </>
                      )}
                    </svg>
                  </Stack>
                </Card>

                {/* 2. Leave Mix This Month (Donut Chart + Composition Breakdown) */}
                <Card variant="flat" padding="lg" className="bezent-att-trends-card">
                  <CardHeader className="bezent-att-trends-header">
                    <div className="bezent-att-trends-header-left">
                      <div className="bezent-att-trends-title-group">
                        <div className="bezent-att-trends-icon">
                          <BezentIcon name="leave" size={16} />
                        </div>
                        <div className="bezent-att-trends-title-wrap">
                          <CardTitle className="bezent-att-trends-title">
                            Leave mix this month
                          </CardTitle>
                        </div>
                      </div>
                    </div>
                    <Inline gap="sm" align="center" wrap={false}>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() => navigate('/hrms/leave/requests')}
                      >
                        View Leave Log →
                      </Button>
                      <Badge variant="neutral">{totalMixDays} d Total</Badge>
                    </Inline>
                  </CardHeader>
                  {mixSegments.length === 0 ? (
                    <CardDescription>No leave taken this month yet.</CardDescription>
                  ) : (
                    (() => {
                      const activeMix =
                        mixSegments.find((s) => s.leaveTypeId === hoveredMixId) ?? null;
                      return (
                        <Grid columns={2} gap="md">
                          <Inline justify="center" align="center">
                            <svg
                              viewBox="0 0 220 220"
                              width="184"
                              height="184"
                              role="img"
                              aria-label="Leave mix donut chart"
                            >
                              <defs>
                                <filter
                                  id="leaveMixShadow"
                                  x="-12%"
                                  y="-12%"
                                  width="124%"
                                  height="124%"
                                >
                                  <feDropShadow
                                    dx="0"
                                    dy="3"
                                    stdDeviation="3.5"
                                    floodColor="#0f172a"
                                    floodOpacity="0.1"
                                  />
                                </filter>
                              </defs>
                              <g filter="url(#leaveMixShadow)">
                                {mixSegments.length === 1 ? (
                                  <circle
                                    cx="110"
                                    cy="110"
                                    r="77"
                                    fill="none"
                                    stroke={mixSegments[0]!.color}
                                    strokeWidth="30"
                                    cursor="pointer"
                                    onMouseEnter={() =>
                                      setHoveredMixId(mixSegments[0]!.leaveTypeId)
                                    }
                                    onMouseLeave={() => setHoveredMixId(null)}
                                  >
                                    <title>{`${mixSegments[0]!.name}: ${mixSegments[0]!.days} d (${mixSegments[0]!.pct}%)`}</title>
                                  </circle>
                                ) : (
                                  mixSegments.map((seg) => {
                                    const isActive = hoveredMixId === seg.leaveTypeId;
                                    const isDimmed = hoveredMixId !== null && !isActive;
                                    return (
                                      <path
                                        key={seg.leaveTypeId}
                                        d={seg.path}
                                        fill={seg.color}
                                        stroke="#ffffff"
                                        strokeWidth="2.5"
                                        strokeLinejoin="round"
                                        opacity={isDimmed ? 0.35 : 1}
                                        transform={
                                          isActive
                                            ? 'translate(110 110) scale(1.035) translate(-110 -110)'
                                            : undefined
                                        }
                                        cursor="pointer"
                                        onMouseEnter={() => setHoveredMixId(seg.leaveTypeId)}
                                        onMouseLeave={() => setHoveredMixId(null)}
                                      >
                                        <title>{`${seg.name}: ${seg.days} d (${seg.pct}%)`}</title>
                                      </path>
                                    );
                                  })
                                )}
                              </g>
                              <text
                                x="110"
                                y="108"
                                textAnchor="middle"
                                fontSize="30"
                                fontWeight="800"
                                fill={activeMix ? activeMix.color : '#0f172a'}
                              >
                                {activeMix ? `${activeMix.days}d` : `${totalMixDays}d`}
                              </text>
                              <text
                                x="110"
                                y="129"
                                textAnchor="middle"
                                fontSize="11"
                                fontWeight="600"
                                fill="#64748b"
                              >
                                {activeMix ? `${activeMix.code} · ${activeMix.pct}%` : 'TOTAL USED'}
                              </text>
                            </svg>
                          </Inline>
                          <Stack gap="xs" justify="center">
                            {mixSegments.map((seg) => (
                              <div
                                key={seg.leaveTypeId}
                                onMouseEnter={() => setHoveredMixId(seg.leaveTypeId)}
                                onMouseLeave={() => setHoveredMixId(null)}
                              >
                                <Card variant="flat" padding="sm" hoverable>
                                  <Stack gap="xs">
                                    <Inline justify="between" align="center">
                                      <Inline gap="xs" align="center">
                                        <Badge variant={seg.badgeVariant}>{seg.code}</Badge>
                                        <span>{seg.name}</span>
                                      </Inline>
                                      <Inline gap="xs" align="center">
                                        <strong>{seg.days}d</strong>
                                        <Badge variant="neutral">{seg.pct}%</Badge>
                                      </Inline>
                                    </Inline>
                                    <svg
                                      viewBox="0 0 200 4"
                                      width="100%"
                                      height="4"
                                      preserveAspectRatio="none"
                                      aria-hidden="true"
                                    >
                                      <rect
                                        x="0"
                                        y="0"
                                        width="200"
                                        height="4"
                                        rx="2"
                                        fill="#e2e8f0"
                                      />
                                      <rect
                                        x="0"
                                        y="0"
                                        width={Math.max(6, Math.round((seg.pct / 100) * 200))}
                                        height="4"
                                        rx="2"
                                        fill={seg.color}
                                      />
                                    </svg>
                                  </Stack>
                                </Card>
                              </div>
                            ))}
                          </Stack>
                        </Grid>
                      );
                    })()
                  )}
                </Card>
              </Grid>

              {/* Operational Deck: Who's Out + Needs Attention */}
              <Grid columns={2} gap="lg">
                <Card variant="flat" padding="lg" className="bezent-att-trends-card">
                  <CardHeader className="bezent-att-trends-header">
                    <div className="bezent-att-trends-header-left">
                      <div className="bezent-att-trends-title-group">
                        <div className="bezent-att-trends-icon">
                          <BezentIcon name="employees" size={16} />
                        </div>
                        <Stack gap="none">
                          <Inline gap="sm" align="center" wrap={false}>
                            <CardTitle className="bezent-att-trends-title">
                              Who&apos;s out · {shortDayLabel(data.date)}
                            </CardTitle>
                            <Badge variant="info">{data.outToday.length} Out</Badge>
                          </Inline>
                          <CardDescription>Approved leave for selected day</CardDescription>
                        </Stack>
                      </div>
                    </div>
                    <Inline gap="xs" align="center" wrap={false}>
                      <div
                        className="bezent-att-chart-type-toggle"
                        role="group"
                        aria-label="Change selected day"
                      >
                        <button
                          type="button"
                          className="bezent-att-chart-toggle-btn"
                          onClick={() => setDate(addDaysIso(date, -1))}
                          aria-label="Previous day"
                        >
                          <BezentIcon name="chevronLeft" size={13} />
                        </button>
                        <button
                          type="button"
                          className={`bezent-att-chart-toggle-btn ${date === todayIsoDate() ? 'bezent-att-chart-toggle-btn--active' : ''}`}
                          onClick={() => setDate(todayIsoDate())}
                        >
                          Today
                        </button>
                        <button
                          type="button"
                          className="bezent-att-chart-toggle-btn"
                          onClick={() => setDate(addDaysIso(date, 1))}
                          aria-label="Next day"
                        >
                          <BezentIcon name="chevronRight" size={13} />
                        </button>
                      </div>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() => navigate('/hrms/leave/calendar')}
                      >
                        Calendar →
                      </Button>
                    </Inline>
                  </CardHeader>
                  {data.outToday.length === 0 ? (
                    <CardDescription>
                      Everyone is in — no approved leave covers this day.
                    </CardDescription>
                  ) : (
                    <Stack gap="sm">
                      {data.outToday.map((p) => (
                        <Card key={p.requestId} variant="flat" padding="sm" hoverable>
                          <Inline justify="between" align="center">
                            <Inline gap="sm" align="center">
                              <Avatar initials={initialsOf(p.employeeName)} size="sm" />
                              <Stack gap="none">
                                <strong>{p.employeeName}</strong>
                                <Inline gap="xs" align="center">
                                  <CardDescription>
                                    {p.departmentName ?? p.employeeNumber} ·
                                  </CardDescription>
                                  <BezentIcon name="calendar" size={12} />
                                  <CardDescription>
                                    Back on {formatDate(p.returnsOn)}
                                  </CardDescription>
                                  {p.returnsOn === data.date && (
                                    <Badge variant="neutral">Today</Badge>
                                  )}
                                </Inline>
                              </Stack>
                            </Inline>
                            <Inline gap="xs" align="center" wrap={false}>
                              <Badge variant={leaveCodeBadgeVariant(p.leaveTypeCode)}>
                                {p.leaveTypeCode}
                              </Badge>
                              {p.session ? (
                                <Badge variant="info">{sessionLabel(p.session)}</Badge>
                              ) : (
                                <Badge variant="neutral">
                                  {daysLeftLabel(data.date, p.returnsOn)}
                                </Badge>
                              )}
                              <Button
                                variant="secondary"
                                size="sm"
                                type="button"
                                onClick={() => setOpenRequest(p.requestId)}
                              >
                                <Inline gap="xs" align="center" wrap={false}>
                                  <BezentIcon name="eye" size={14} />
                                  <span>View details</span>
                                </Inline>
                              </Button>
                            </Inline>
                          </Inline>
                        </Card>
                      ))}
                    </Stack>
                  )}
                </Card>

                <Card variant="flat" padding="lg" className="bezent-att-trends-card">
                  <CardHeader className="bezent-att-trends-header">
                    <div className="bezent-att-trends-header-left">
                      <div className="bezent-att-trends-title-group">
                        <div className="bezent-att-trends-icon">
                          <BezentIcon name="warning" size={16} />
                        </div>
                        <Stack gap="none">
                          <Inline gap="sm" align="center">
                            <CardTitle className="bezent-att-trends-title">
                              Needs attention
                            </CardTitle>
                            <Badge variant={data.attention.length ? 'neutral' : 'success'}>
                              {data.attention.length
                                ? `${data.attention.length} ${data.attention.length === 1 ? 'item' : 'items'}`
                                : 'All clear'}
                            </Badge>
                          </Inline>
                          <CardDescription>
                            Items that block employees or breach SLAs.
                          </CardDescription>
                        </Stack>
                      </div>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      type="button"
                      onClick={() => navigate('/hrms/leave/approvals')}
                    >
                      Review all →
                    </Button>
                  </CardHeader>
                  {data.attention.length === 0 ? (
                    <CardDescription>
                      Nothing needs attention — approvals are on time and leave setup is complete.
                    </CardDescription>
                  ) : (
                    <Stack gap="sm">
                      {data.attention.map((a, idx) => {
                        const isWarning = a.severity === 'warning';
                        const tagLabel =
                          a.target.page === 'approvals'
                            ? '48h+ overdue'
                            : a.target.page === 'settings'
                              ? 'Setup required'
                              : 'Balance alert';
                        return (
                          <div key={a.id}>
                            {idx > 0 && <Divider />}
                            <Inline justify="between" align="center" gap="md">
                              <Inline gap="sm" align="start">
                                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                                  <circle
                                    cx="8"
                                    cy="8"
                                    r="7"
                                    fill={isWarning ? '#fef3c7' : '#ede9fe'}
                                  />
                                  <circle
                                    cx="8"
                                    cy="8"
                                    r="4"
                                    fill={isWarning ? '#f59e0b' : '#7c3aed'}
                                  />
                                </svg>
                                <Stack gap="xs">
                                  <Inline gap="sm" align="center">
                                    <strong>{a.title}</strong>
                                    <Badge variant={isWarning ? 'warning' : 'info'}>
                                      {tagLabel}
                                    </Badge>
                                  </Inline>
                                  <CardDescription>{a.detail}</CardDescription>
                                </Stack>
                              </Inline>
                              <Button
                                variant="secondary"
                                size="sm"
                                type="button"
                                onClick={() => openAttention(a)}
                              >
                                Review →
                              </Button>
                            </Inline>
                          </div>
                        );
                      })}
                    </Stack>
                  )}
                </Card>
              </Grid>

              {/* Upcoming Deck: Upcoming Leave + Upcoming Holidays */}
              <Grid columns={2} gap="lg">
                <Card variant="flat" padding="lg" className="bezent-att-trends-card">
                  <CardHeader className="bezent-att-trends-header">
                    <div className="bezent-att-trends-header-left">
                      <div className="bezent-att-trends-title-group">
                        <div className="bezent-att-trends-icon">
                          <BezentIcon name="schedule" size={16} />
                        </div>
                        <Stack gap="none">
                          <CardTitle className="bezent-att-trends-title">Upcoming leave</CardTitle>
                          <CardDescription>
                            Approved leave starting in the next 14 days.
                          </CardDescription>
                        </Stack>
                      </div>
                    </div>
                    <Inline gap="sm" align="center" wrap={false}>
                      <Badge variant="info">{data.upcoming.length} on leave</Badge>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() => navigate('/hrms/leave/calendar')}
                      >
                        View full calendar →
                      </Button>
                    </Inline>
                  </CardHeader>
                  {data.upcoming.length === 0 ? (
                    <CardDescription>No upcoming leave in the next two weeks.</CardDescription>
                  ) : (
                    <Stack gap="md">
                      <svg
                        viewBox="0 0 560 58"
                        width="100%"
                        height="58"
                        role="img"
                        aria-label="14-day upcoming leave timeline"
                      >
                        {Array.from({ length: 14 }, (_, i) => {
                          const dayIso = addDaysIso(data.date, i);
                          const d = new Date(`${dayIso}T00:00:00`);
                          const mon = Number.isNaN(d.getTime())
                            ? ''
                            : d.toLocaleDateString('en-US', { month: 'short' });
                          const dayNum = dayIso.slice(8, 10);
                          const slotW = 560 / 14;
                          const cx = i * slotW + slotW / 2;
                          return (
                            <g key={dayIso}>
                              <rect
                                x={i * slotW + 3}
                                y="2"
                                width={slotW - 6}
                                height="20"
                                rx="10"
                                fill="#f1f5f9"
                              />
                              <text x={cx} y="36" textAnchor="middle" fontSize="9.5" fill="#64748b">
                                {mon}
                              </text>
                              <text
                                x={cx}
                                y="50"
                                textAnchor="middle"
                                fontSize="11.5"
                                fontWeight="700"
                                fill="#0f172a"
                              >
                                {dayNum}
                              </text>
                            </g>
                          );
                        })}
                        {data.upcoming.map((p) => {
                          const baseMs = new Date(`${data.date}T00:00:00`).getTime();
                          const startMs = new Date(`${p.startDate}T00:00:00`).getTime();
                          const endMs = new Date(`${p.endDate}T00:00:00`).getTime();
                          if (
                            Number.isNaN(baseMs) ||
                            Number.isNaN(startMs) ||
                            Number.isNaN(endMs)
                          ) {
                            return null;
                          }
                          const sIdx = Math.max(
                            0,
                            Math.min(13, Math.round((startMs - baseMs) / 86400000)),
                          );
                          const eIdx = Math.max(
                            sIdx,
                            Math.min(13, Math.round((endMs - baseMs) / 86400000)),
                          );
                          const slotW = 560 / 14;
                          const x = sIdx * slotW + 3;
                          const w = (eIdx - sIdx + 1) * slotW - 6;
                          const isGreen = p.leaveTypeCode.toUpperCase() === 'CL';
                          const isAmber = p.leaveTypeCode.toUpperCase() === 'SL';
                          const bg = isGreen ? '#ecfdf5' : isAmber ? '#fffbeb' : '#f3e8ff';
                          const stroke = isGreen ? '#6ee7b7' : isAmber ? '#fcd34d' : '#c084fc';
                          const fg = isGreen ? '#047857' : isAmber ? '#b45309' : '#6b21a8';
                          const firstName = p.employeeName.split(' ')[0] ?? p.employeeName;
                          return (
                            <g
                              key={p.requestId}
                              cursor="pointer"
                              onClick={() => setOpenRequest(p.requestId)}
                            >
                              <rect
                                x={x}
                                y="2"
                                width={w}
                                height="20"
                                rx="10"
                                fill={bg}
                                stroke={stroke}
                                strokeWidth="1"
                              />
                              <circle cx={x + 11} cy="12" r="3" fill={fg} />
                              <text x={x + 18} y="15.5" fontSize="10" fontWeight="600" fill={fg}>
                                {`${p.leaveTypeCode} · ${firstName}`}
                              </text>
                              <title>{`${p.employeeName}: ${formatRange(p.startDate, p.endDate)}`}</title>
                            </g>
                          );
                        })}
                      </svg>
                      <Grid columns={2} gap="md">
                        {data.upcoming.map((p) => {
                          const cardVariant =
                            p.leaveTypeCode.toUpperCase() === 'CL'
                              ? 'tint-green'
                              : p.leaveTypeCode.toUpperCase() === 'SL'
                                ? 'tint-amber'
                                : 'tint-blue';
                          return (
                            <Card key={p.requestId} variant={cardVariant} padding="md" hoverable>
                              <Stack gap="sm">
                                <Inline gap="sm" align="center">
                                  <Avatar initials={initialsOf(p.employeeName)} size="sm" />
                                  <Stack gap="none">
                                    <strong>{p.employeeName}</strong>
                                    <CardDescription>
                                      {p.departmentName ?? p.employeeNumber}
                                    </CardDescription>
                                  </Stack>
                                </Inline>
                                <Inline justify="between" align="center" gap="xs" wrap={false}>
                                  <Inline gap="xs" align="center" wrap={false}>
                                    <BezentIcon name="calendar" size={13} />
                                    <CardDescription>
                                      {shortDayLabel(p.startDate)} – {shortDayLabel(p.endDate)}
                                    </CardDescription>
                                  </Inline>
                                  <Badge variant={leaveCodeBadgeVariant(p.leaveTypeCode)}>
                                    {(() => {
                                      const dCount = spanDaysCount(
                                        p.startDate,
                                        p.endDate,
                                        p.session,
                                      );
                                      return `${dCount}d · ${p.leaveTypeName}`;
                                    })()}
                                  </Badge>
                                </Inline>
                                <Divider />
                                <Inline justify="between" align="center">
                                  <CardDescription>
                                    {startsInLabel(data.date, p.startDate)}
                                  </CardDescription>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    type="button"
                                    onClick={() => setOpenRequest(p.requestId)}
                                  >
                                    Details →
                                  </Button>
                                </Inline>
                              </Stack>
                            </Card>
                          );
                        })}
                      </Grid>
                    </Stack>
                  )}
                </Card>

                <Card variant="flat" padding="lg" className="bezent-att-trends-card">
                  <CardHeader className="bezent-att-trends-header">
                    <div className="bezent-att-trends-header-left">
                      <div className="bezent-att-trends-title-group">
                        <div className="bezent-att-trends-icon">
                          <BezentIcon name="calendar" size={16} />
                        </div>
                        <Stack gap="none">
                          <CardTitle className="bezent-att-trends-title">
                            Upcoming holidays
                          </CardTitle>
                          <CardDescription>From the published holiday calendar.</CardDescription>
                        </Stack>
                      </div>
                    </div>
                    <Inline gap="sm" align="center" wrap={false}>
                      <Badge variant="neutral">
                        {data.upcomingHolidays.length}{' '}
                        {data.upcomingHolidays.length === 1 ? 'holiday' : 'holidays'}
                      </Badge>
                      <Button
                        variant="ghost"
                        size="sm"
                        type="button"
                        onClick={() => navigate('/hrms/leave/holidays')}
                      >
                        View holiday calendar →
                      </Button>
                    </Inline>
                  </CardHeader>
                  {data.upcomingHolidays.length === 0 ? (
                    <CardDescription>No more holidays this leave year.</CardDescription>
                  ) : (
                    <Grid columns={2} gap="md">
                      {data.upcomingHolidays.map((h, idx) => {
                        const tile = holidayTileParts(data.date, h.date);
                        const isEven = idx % 2 === 0;
                        const headerColor = isEven ? '#ef4444' : '#10b981';
                        return (
                          <Card
                            key={h.date}
                            variant={isEven ? 'tint-amber' : 'tint-green'}
                            padding="md"
                            hoverable
                          >
                            <Stack gap="sm">
                              <Inline justify="between" align="start">
                                <svg width="48" height="50" viewBox="0 0 48 50" aria-hidden="true">
                                  <rect
                                    x="1"
                                    y="1"
                                    width="46"
                                    height="48"
                                    rx="10"
                                    fill="#ffffff"
                                    stroke="#e2e8f0"
                                    strokeWidth="1"
                                  />
                                  <path
                                    d="M 1 11 A 10 10 0 0 1 11 1 L 37 1 A 10 10 0 0 1 47 11 L 47 18 L 1 18 Z"
                                    fill={headerColor}
                                  />
                                  <text
                                    x="24"
                                    y="13"
                                    textAnchor="middle"
                                    fontSize="9.5"
                                    fontWeight="700"
                                    fill="#ffffff"
                                  >
                                    {tile.month}
                                  </text>
                                  <text
                                    x="24"
                                    y="39"
                                    textAnchor="middle"
                                    fontSize="19"
                                    fontWeight="800"
                                    fill="#0f172a"
                                  >
                                    {tile.day}
                                  </text>
                                </svg>
                                <svg
                                  width="108"
                                  height="50"
                                  viewBox="0 0 108 50"
                                  aria-hidden="true"
                                >
                                  {/christmas|xmas/i.test(h.name) ? (
                                    <g
                                      stroke="#ef4444"
                                      strokeWidth="1.25"
                                      strokeLinecap="round"
                                      strokeLinejoin="round"
                                      fill="none"
                                      opacity="0.2"
                                    >
                                      <polygon points="32,7 22,22 27,22 19,35 25,35 17,45 47,45 39,35 45,35 37,22 42,22" />
                                      <line x1="32" y1="45" x2="32" y2="49" />
                                      <circle cx="32" cy="4" r="1.5" fill="#ef4444" stroke="none" />
                                      <line x1="78" y1="8" x2="78" y2="26" />
                                      <line x1="69" y1="17" x2="87" y2="17" />
                                      <polyline points="75,10 78,13 81,10" />
                                      <polyline points="75,24 78,21 81,24" />
                                      <polyline points="71,14 74,17 71,20" />
                                      <polyline points="85,14 82,17 85,20" />
                                      <circle cx="96" cy="34" r="2" fill="#ef4444" stroke="none" />
                                    </g>
                                  ) : /new year/i.test(h.name) ? (
                                    <g
                                      stroke="#10b981"
                                      strokeWidth="1.3"
                                      strokeLinecap="round"
                                      fill="none"
                                      opacity="0.22"
                                    >
                                      <line x1="68" y1="22" x2="68" y2="6" />
                                      <line x1="68" y1="22" x2="68" y2="38" />
                                      <line x1="68" y1="22" x2="52" y2="22" />
                                      <line x1="68" y1="22" x2="84" y2="22" />
                                      <line x1="68" y1="22" x2="57" y2="11" />
                                      <line x1="68" y1="22" x2="79" y2="33" />
                                      <line x1="68" y1="22" x2="79" y2="11" />
                                      <line x1="68" y1="22" x2="57" y2="33" />
                                      <circle cx="68" cy="22" r="2.2" fill="#ffffff" />
                                      <circle cx="68" cy="3" r="1.5" fill="#10b981" stroke="none" />
                                      <circle
                                        cx="88"
                                        cy="22"
                                        r="1.5"
                                        fill="#10b981"
                                        stroke="none"
                                      />
                                      <circle
                                        cx="48"
                                        cy="22"
                                        r="1.5"
                                        fill="#10b981"
                                        stroke="none"
                                      />
                                      <path d="M 24 38 Q 30 24 38 30 T 48 16" />
                                      <circle cx="22" cy="14" r="2" fill="#10b981" stroke="none" />
                                      <circle cx="96" cy="12" r="2" fill="#10b981" stroke="none" />
                                      <circle
                                        cx="92"
                                        cy="40"
                                        r="1.8"
                                        fill="#10b981"
                                        stroke="none"
                                      />
                                    </g>
                                  ) : (
                                    <g
                                      stroke="#6366f1"
                                      strokeWidth="1.3"
                                      strokeLinecap="round"
                                      fill="none"
                                      opacity="0.18"
                                    >
                                      <path d="M 54 8 Q 54 20 66 20 Q 54 20 54 32 Q 54 20 42 20 Q 54 20 54 8 Z" />
                                      <path d="M 84 26 Q 84 33 91 33 Q 84 33 84 40 Q 84 33 77 33 Q 84 33 84 26 Z" />
                                      <circle cx="28" cy="24" r="2" fill="#6366f1" stroke="none" />
                                    </g>
                                  )}
                                </svg>
                                <Badge variant={isEven ? 'danger' : 'success'}>
                                  {tile.leftLabel}
                                </Badge>
                              </Inline>
                              <Stack gap="xs">
                                <strong>{h.name}</strong>
                                <Inline gap="xs" align="center" wrap={false}>
                                  <BezentIcon name="calendar" size={13} />
                                  <CardDescription>
                                    {formatDate(h.date)} · {tile.weekday}
                                  </CardDescription>
                                </Inline>
                                <div>
                                  <Badge variant={h.type === 'optional' ? 'info' : 'neutral'}>
                                    {h.type === 'optional'
                                      ? 'Optional Holiday'
                                      : 'National Holiday'}
                                  </Badge>
                                </div>
                              </Stack>
                              <Divider />
                              <Inline justify="between" align="center">
                                <CardDescription>
                                  {h.type === 'optional' ? 'Optional holiday' : 'Public holiday'}
                                </CardDescription>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  type="button"
                                  onClick={() => navigate('/hrms/leave/holidays')}
                                >
                                  Details →
                                </Button>
                              </Inline>
                            </Stack>
                          </Card>
                        );
                      })}
                    </Grid>
                  )}
                </Card>
              </Grid>
            </>
          ) : null}
        </Stack>

        <LeaveRequestDrawer
          requestId={openRequest}
          onClose={() => setOpenRequest(null)}
          onChanged={() => void load()}
        />
      </div>
    </Page>
  );
}

export default LeaveOverviewPage;
