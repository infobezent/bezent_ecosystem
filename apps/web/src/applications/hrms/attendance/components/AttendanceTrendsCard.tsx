import React, { useState, useId, useMemo } from 'react';
import { Card, CardHeader, CardTitle, CardBody } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { WorkforceInfoPopover } from '../../components/WorkforceInfoPopover';
import type { AttendanceTrendsResult, AttendanceTrendItem } from '../types/attendance.types';

export interface AttendanceTrendsCardProps {
  trends?: AttendanceTrendsResult;
  recentTrends?: Array<{
    date: string;
    present: number;
    absent: number;
    late: number;
  }>;
  loading?: boolean;
}

interface TrendDayItem {
  date: string;
  label: string;
  dayOfWeek?: string;
  present: number;
  absent: number;
  late: number;
  attendanceRate?: number;
}

interface Point {
  x: number;
  y: number;
}

function formatDateShort(dateStr: string): string {
  try {
    const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  } catch {
    return dateStr;
  }
}

function formatDateFull(dateStr: string): string {
  try {
    const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T00:00:00`);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
}

/**
 * Builds a smooth cubic Bézier spline curve connecting an array of 2D data points.
 * Matches the modern curved graph design of Workforce Analytics.
 */
function buildSmoothSplinePath(pts: Point[]): string {
  if (pts.length === 0) return '';
  const first = pts[0];
  if (!first) return '';
  let d = `M ${first.x.toFixed(1)} ${first.y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    if (!p0 || !p1) continue;
    const midX = (p0.x + p1.x) / 2;
    d += ` C ${midX.toFixed(1)} ${p0.y.toFixed(1)}, ${midX.toFixed(1)} ${p1.y.toFixed(1)}, ${p1.x.toFixed(1)} ${p1.y.toFixed(1)}`;
  }
  return d;
}

function buildSmoothSplineArea(pts: Point[], baselineY: number): string {
  if (pts.length < 2) return '';
  const linePath = buildSmoothSplinePath(pts);
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return '';
  return `${linePath} L ${last.x.toFixed(1)} ${baselineY.toFixed(1)} L ${first.x.toFixed(1)} ${baselineY.toFixed(1)} Z`;
}

export const AttendanceTrendsCard: React.FC<AttendanceTrendsCardProps> = ({
  trends,
  recentTrends,
  loading = false,
}) => {
  const clipPrefix = useId().replace(/:/g, '');
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  // Chart view mode: 'line' (Smooth Spline curve, default) | 'bar' (Side-by-side Grouped Bars)
  const [chartType, setChartType] = useState<'line' | 'bar'>('line');

  // Active series visibility
  const showPresent = true;
  const showAbsent = true;
  const showLate = true;

  // Chart Dimensions (compact viewBox for streamlined card height)
  const chartW = 760;
  const chartH = 155;
  const padLeft = 48;
  const padRight = 24;
  const padTop = 18;
  const padBottom = 26;
  const plotW = chartW - padLeft - padRight;
  const plotH = chartH - padTop - padBottom;
  const baselineY = chartH - padBottom;

  // Normalize raw data points
  const rawItems: TrendDayItem[] = useMemo(() => {
    if (trends?.items && trends.items.length > 0) {
      return trends.items.map((item: AttendanceTrendItem) => ({
        date: item.date,
        dayOfWeek: item.dayOfWeek,
        label: formatDateShort(item.date),
        present: Math.round(item.presentEquivalentDays ?? 0),
        absent: Math.round(item.absentEquivalentDays ?? 0),
        late: Math.round(item.lateOccurrences ?? 0),
        attendanceRate: item.attendanceRate ?? undefined,
      }));
    }

    if (recentTrends && recentTrends.length > 0) {
      return recentTrends.map((rt) => ({
        date: rt.date,
        dayOfWeek: undefined,
        label: formatDateShort(rt.date),
        present: Math.round(rt.present ?? 0),
        absent: Math.round(rt.absent ?? 0),
        late: Math.round(rt.late ?? 0),
        attendanceRate: undefined,
      }));
    }

    return [];
  }, [trends?.items, recentTrends]);

  // Calculate scales, coordinates, and filleted paths
  const { columns, maxVal, yTicks, paths, slotW } = useMemo(() => {
    if (rawItems.length === 0) {
      return {
        columns: [],
        maxVal: 40,
        yTicks: [10, 20, 30, 40],
        paths: {
          presentLine: '',
          presentArea: '',
          absentLine: '',
          absentArea: '',
          lateLine: '',
          lateArea: '',
        },
        slotW: plotW,
      };
    }

    const maxTotal = Math.max(...rawItems.map((d) => Math.max(d.present, d.absent, d.late)), 10);

    // Calculate a clean rounded max scale
    const magnitude = Math.pow(10, Math.floor(Math.log10(maxTotal)));
    const normalized = maxTotal / magnitude;
    let cleanTop: number;
    if (normalized <= 1.2) cleanTop = 1.2 * magnitude;
    else if (normalized <= 2) cleanTop = 2 * magnitude;
    else if (normalized <= 3) cleanTop = 3 * magnitude;
    else if (normalized <= 5) cleanTop = 5 * magnitude;
    else cleanTop = 10 * magnitude;

    const topLimit = Math.max(Math.ceil(cleanTop), 20);
    const step = topLimit / 4;
    const ticks = [Math.round(step), Math.round(step * 2), Math.round(step * 3), topLimit];

    const n = rawItems.length;
    const slotW = n > 0 ? plotW / n : plotW;

    const computedCols = rawItems.map((item, idx) => {
      // Center each column within its slot to maintain comfortable spacing from Y-axis numbers
      const cx = padLeft + (idx + 0.5) * slotW;
      const rate =
        item.attendanceRate !== undefined
          ? Math.round(item.attendanceRate)
          : item.present + item.absent > 0
            ? Math.round((item.present / (item.present + item.absent)) * 100)
            : 0;

      const pY = baselineY - Math.min(plotH, (item.present / topLimit) * plotH);
      const aY = baselineY - Math.min(plotH, (item.absent / topLimit) * plotH);
      const lY = baselineY - Math.min(plotH, (item.late / topLimit) * plotH);

      return {
        ...item,
        idx,
        cx,
        rate,
        pY,
        aY,
        lY,
      };
    });

    const pPts = computedCols.map((c) => ({ x: c.cx, y: c.pY }));
    const aPts = computedCols.map((c) => ({ x: c.cx, y: c.aY }));
    const lPts = computedCols.map((c) => ({ x: c.cx, y: c.lY }));

    const computedPaths = {
      presentLine: buildSmoothSplinePath(pPts),
      presentArea: buildSmoothSplineArea(pPts, baselineY),
      absentLine: buildSmoothSplinePath(aPts),
      absentArea: buildSmoothSplineArea(aPts, baselineY),
      lateLine: buildSmoothSplinePath(lPts),
      lateArea: buildSmoothSplineArea(lPts, baselineY),
    };

    return {
      columns: computedCols,
      maxVal: topLimit,
      yTicks: ticks,
      paths: computedPaths,
      slotW,
    };
  }, [rawItems, plotW, plotH, padLeft, baselineY]);

  const activeCol = hoveredIdx !== null && columns[hoveredIdx] ? columns[hoveredIdx] : null;

  // Aggregate stats
  const avgAttendance = trends?.avgAttendanceRate ?? null;
  const totalLate =
    trends?.totalLateOccurrences ?? rawItems.reduce((sum, p) => sum + (p.late || 0), 0);
  const avgAbsence = trends?.avgAbsenceRate ?? null;

  return (
    <Card className="bezent-att-trends-card">
      <CardHeader className="bezent-att-trends-header">
        <div className="bezent-att-trends-header-left">
          <div className="bezent-att-trends-title-group">
            <div className="bezent-att-trends-icon">
              <BezentIcon name="reports" size={16} />
            </div>
            <div className="bezent-att-trends-title-wrap">
              <CardTitle className="bezent-att-trends-title">Attendance Trends</CardTitle>
              <WorkforceInfoPopover
                label="Attendance Trends"
                tooltip="Daily workforce presence, absence rate, and punctuality trends across active shifts"
              />
            </div>
          </div>
        </div>
      </CardHeader>

      <CardBody className="bezent-att-trends-body">
        {/* Executive Header Controls: Capsule Summary Ribbon on Left + Legends & View Switcher on Right (Single Clean Row) */}
        <div className="bezent-att-analytics-chart-header-row">
          {/* Executive Summary Ribbon */}
          <div className="bezent-att-chart-summary-ribbon">
            <div className="bezent-att-summary-stat bezent-att-summary-stat--present">
              <span className="bezent-sr-only">Average Attendance</span>
              <span className="bezent-att-summary-label" aria-hidden="true">
                Present
              </span>
              <span className="bezent-att-summary-value">
                {loading
                  ? '—'
                  : avgAttendance !== null
                    ? `${avgAttendance}%`
                    : columns.length > 0
                      ? `${columns[columns.length - 1]?.present}`
                      : '0'}
              </span>
            </div>
            <div className="bezent-att-summary-divider" />
            <div className="bezent-att-summary-stat bezent-att-summary-stat--absent">
              <span className="bezent-sr-only">Average Absence</span>
              <span className="bezent-att-summary-label" aria-hidden="true">
                Absent
              </span>
              <span className="bezent-att-summary-value">
                {loading
                  ? '—'
                  : avgAbsence !== null
                    ? `${avgAbsence}%`
                    : columns.length > 0
                      ? `${columns[columns.length - 1]?.absent}`
                      : '0'}
              </span>
            </div>
            <div className="bezent-att-summary-divider" />
            <div className="bezent-att-summary-stat bezent-att-summary-stat--late">
              <span className="bezent-sr-only">Total Late Occurrences (Late Arrival)</span>
              <span className="bezent-att-summary-label" aria-hidden="true">
                Late
              </span>
              <span className="bezent-att-summary-value">{loading ? '—' : totalLate}</span>
            </div>
          </div>

          {/* Header Controls: View Switcher */}
          <div className="bezent-att-chart-header-controls">
            {/* View Switcher: [ Bars ] [ Line ] */}
            <div
              className="bezent-att-chart-type-toggle"
              role="tablist"
              aria-label="Chart view mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={chartType === 'bar'}
                className={`bezent-att-chart-toggle-btn ${chartType === 'bar' ? 'bezent-att-chart-toggle-btn--active' : ''}`}
                onClick={() => setChartType('bar')}
                title="Grouped Bars View"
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
                aria-selected={chartType === 'line'}
                className={`bezent-att-chart-toggle-btn ${chartType === 'line' ? 'bezent-att-chart-toggle-btn--active' : ''}`}
                onClick={() => setChartType('line')}
                title="Trend Line View"
              >
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <polyline points="2 12 6 7 10 10 14 3" />
                </svg>
                <span>Line</span>
              </button>
            </div>
          </div>
        </div>

        {/* SVG Filleted Polyline Chart / Grouped Bars or Skeleton */}
        {loading ? (
          <div className="bezent-att-trends-skeleton" aria-label="Loading trends..." />
        ) : (
          <div className="bezent-att-chart-container">
            <svg
              viewBox={`0 0 ${chartW} ${chartH}`}
              className="bezent-att-trend-svg"
              role="img"
              aria-label="Attendance Trends Chart"
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <defs>
                <filter id="att-trend-shadow" x="-30%" y="-30%" width="160%" height="160%">
                  <feDropShadow
                    dx="0"
                    dy="8"
                    stdDeviation="8"
                    floodColor="#0f172a"
                    floodOpacity="0.25"
                  />
                </filter>

                {/* Line Mode Area Gradients */}
                <linearGradient id={`${clipPrefix}-grad-present`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" stopOpacity="0.22" />
                  <stop offset="85%" stopColor="#10b981" stopOpacity="0.02" />
                  <stop offset="100%" stopColor="#10b981" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${clipPrefix}-grad-absent`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#e11d48" stopOpacity="0.18" />
                  <stop offset="85%" stopColor="#e11d48" stopOpacity="0.02" />
                  <stop offset="100%" stopColor="#e11d48" stopOpacity="0" />
                </linearGradient>
                <linearGradient id={`${clipPrefix}-grad-late`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#0284c7" stopOpacity="0.20" />
                  <stop offset="85%" stopColor="#0284c7" stopOpacity="0.02" />
                  <stop offset="100%" stopColor="#0284c7" stopOpacity="0" />
                </linearGradient>

                {/* Bar Mode Rich Gradients */}
                <linearGradient
                  id={`${clipPrefix}-att-bar-grad-present`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#34d399" />
                  <stop offset="100%" stopColor="#059669" />
                </linearGradient>
                <linearGradient
                  id={`${clipPrefix}-att-bar-grad-absent`}
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="1"
                >
                  <stop offset="0%" stopColor="#fb7185" />
                  <stop offset="100%" stopColor="#e11d48" />
                </linearGradient>
                <linearGradient id={`${clipPrefix}-att-bar-grad-late`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38bdf8" />
                  <stop offset="100%" stopColor="#0284c7" />
                </linearGradient>
              </defs>

              {/* Horizontal Gridlines & Y-Axis Labels */}
              {yTicks.map((val) => {
                const y = baselineY - (val / maxVal) * plotH;
                return (
                  <g key={val}>
                    <line
                      x1={padLeft}
                      y1={y}
                      x2={chartW - padRight}
                      y2={y}
                      strokeDasharray="4 4"
                      className="bezent-att-trend-gridline"
                    />
                    <text
                      x={padLeft - 12}
                      y={y + 4}
                      textAnchor="end"
                      className="bezent-att-trend-axis-label"
                    >
                      {val.toLocaleString()}
                    </text>
                  </g>
                );
              })}

              {/* Baseline Line */}
              <line
                x1={padLeft}
                y1={baselineY}
                x2={chartW - padRight}
                y2={baselineY}
                className="bezent-att-trend-baseline"
              />
              <text
                x={padLeft - 12}
                y={baselineY + 4}
                textAnchor="end"
                className="bezent-att-trend-axis-label"
              >
                0
              </text>

              {/* ── MODE 1: STRUCTURED EXECUTIVE GROUPED BARS ── */}
              {chartType === 'bar' && (
                <g className="bezent-att-bars-group">
                  {columns.map((col, idx) => {
                    const isHovered = hoveredIdx === idx;
                    const trackW = Math.min(
                      48,
                      Math.max(12, slotW * (columns.length > 15 ? 0.8 : 0.52)),
                    );

                    // Filter active series
                    const activeSeries = [];
                    if (showPresent)
                      activeSeries.push({
                        key: 'present',
                        val: col.present,
                        grad: 'att-bar-grad-present',
                        cls: 'bezent-att-bar--present',
                      });
                    if (showAbsent)
                      activeSeries.push({
                        key: 'absent',
                        val: col.absent,
                        grad: 'att-bar-grad-absent',
                        cls: 'bezent-att-bar--absent',
                      });
                    if (showLate)
                      activeSeries.push({
                        key: 'late',
                        val: col.late,
                        grad: 'att-bar-grad-late',
                        cls: 'bezent-att-bar--late',
                      });

                    if (activeSeries.length === 0) return null;

                    const barGap = columns.length > 15 ? 2 : 4;
                    const availableW = Math.max(6, trackW - (columns.length > 15 ? 4 : 10));
                    const barW = Math.max(
                      2,
                      Math.min(
                        18,
                        (availableW - (activeSeries.length - 1) * barGap) / activeSeries.length,
                      ),
                    );
                    const totalClusterW =
                      activeSeries.length * barW + (activeSeries.length - 1) * barGap;
                    let startX = col.cx - totalClusterW / 2;

                    return (
                      <g
                        key={`bar-slot-${col.date}`}
                        className={`bezent-att-bar-column ${isHovered ? 'bezent-att-bar-column--active' : ''}`}
                      >
                        {/* Soft rounded background track for clear day structure */}
                        <rect
                          x={col.cx - trackW / 2}
                          y={padTop}
                          width={trackW}
                          height={plotH}
                          rx={6}
                          className={`bezent-att-col-slot-bg ${isHovered ? 'bezent-att-col-slot-bg--active' : ''}`}
                        />

                        {/* Series Bars with Rich Gradients & Rounded Tops */}
                        {activeSeries.map((s) => {
                          const h = (s.val / maxVal) * plotH;
                          const displayH = s.val > 0 ? Math.max(5, Math.min(plotH, h)) : 0;
                          const currentX = startX;
                          startX += barW + barGap;

                          if (displayH === 0) return null;

                          return (
                            <rect
                              key={`bar-${s.key}-${col.date}`}
                              x={currentX}
                              y={baselineY - displayH}
                              width={barW}
                              height={displayH}
                              rx={3.5}
                              fill={`url(#${clipPrefix}-${s.grad})`}
                              className={`bezent-att-bar ${s.cls} ${isHovered ? 'bezent-att-bar--active' : ''}`}
                            />
                          );
                        })}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* ── MODE 2: SMOOTH SPLINE CURVED LINES ── */}
              {chartType === 'line' && (
                <>
                  {/* Subtle Gradient Areas */}
                  {showAbsent && paths.absentArea && (
                    <path
                      d={paths.absentArea}
                      fill={`url(#${clipPrefix}-grad-absent)`}
                      className="bezent-att-area"
                    />
                  )}
                  {showPresent && paths.presentArea && (
                    <path
                      d={paths.presentArea}
                      fill={`url(#${clipPrefix}-grad-present)`}
                      className="bezent-att-area"
                    />
                  )}
                  {showLate && paths.lateArea && (
                    <path
                      d={paths.lateArea}
                      fill={`url(#${clipPrefix}-grad-late)`}
                      className="bezent-att-area"
                    />
                  )}

                  {/* Smooth Curved Spline Tracks */}
                  {showAbsent && paths.absentLine && (
                    <path
                      d={paths.absentLine}
                      className="bezent-att-line bezent-att-line--absent"
                    />
                  )}
                  {showPresent && paths.presentLine && (
                    <path
                      d={paths.presentLine}
                      className="bezent-att-line bezent-att-line--present"
                    />
                  )}
                  {showLate && paths.lateLine && (
                    <path d={paths.lateLine} className="bezent-att-line bezent-att-line--late" />
                  )}
                </>
              )}

              {/* Vertical Hover Guideline */}
              {activeCol && (
                <line
                  x1={activeCol.cx}
                  y1={padTop}
                  x2={activeCol.cx}
                  y2={baselineY}
                  className="bezent-att-trend-guideline"
                />
              )}

              {/* Active Hover Data Point Indicators (Scrub only, no resting markers) */}
              {activeCol && chartType === 'line' && (
                <g className="bezent-att-trend-tracker">
                  {showAbsent && (
                    <circle
                      cx={activeCol.cx}
                      cy={activeCol.aY}
                      r={4.5}
                      className="bezent-att-hover-dot bezent-att-hover-dot--absent"
                    />
                  )}
                  {showPresent && (
                    <circle
                      cx={activeCol.cx}
                      cy={activeCol.pY}
                      r={4.5}
                      className="bezent-att-hover-dot bezent-att-hover-dot--present"
                    />
                  )}
                  {showLate && (
                    <circle
                      cx={activeCol.cx}
                      cy={activeCol.lY}
                      r={4.5}
                      className="bezent-att-hover-dot bezent-att-hover-dot--late"
                    />
                  )}
                </g>
              )}

              {/* X-Axis Date / Day Labels (Intelligently sampled when >8 days to prevent collision) */}
              {(() => {
                const step =
                  columns.length <= 8
                    ? 1
                    : columns.length <= 15
                      ? 2
                      : Math.ceil(columns.length / 6);

                return columns.map((col, idx) => {
                  const isHovered = hoveredIdx === col.idx;
                  const isFirst = idx === 0;
                  const isLast = idx === columns.length - 1;
                  const isStep = idx % step === 0;
                  // Don't show step label if too close to the last column label
                  const tooCloseToLast = !isLast && isStep && columns.length - 1 - idx < step * 0.6;
                  const shouldShow = isHovered || isFirst || isLast || (isStep && !tooCloseToLast);

                  if (!shouldShow) return null;

                  return (
                    <text
                      key={`label-${col.date}`}
                      x={col.cx}
                      y={baselineY + 18}
                      textAnchor="middle"
                      className={`bezent-att-trend-axis-label ${
                        isHovered ? 'bezent-att-trend-axis-label--active' : ''
                      }`}
                    >
                      {col.label}
                    </text>
                  );
                });
              })()}

              {/* Invisible Interactive Scrub Columns */}
              {columns.map((col, idx) => {
                const colX = padLeft + idx * slotW;
                return (
                  <rect
                    key={`scrub-${col.date}`}
                    x={colX}
                    y={padTop}
                    width={slotW}
                    height={plotH}
                    className="bezent-att-scrub-col"
                    onMouseEnter={() => setHoveredIdx(idx)}
                  />
                );
              })}

              {/* Interactive Floating Tooltip */}
              {activeCol &&
                (() => {
                  const tooltipW = 195;
                  const tooltipH = 106;
                  let tipX = activeCol.cx + 14;
                  if (tipX + tooltipW > chartW - padRight) {
                    tipX = activeCol.cx - tooltipW - 14;
                  }
                  const tipY = Math.max(
                    padTop,
                    Math.min(baselineY - tooltipH - 4, Math.min(activeCol.pY, activeCol.aY) - 30),
                  );

                  return (
                    <g
                      transform={`translate(${tipX}, ${tipY})`}
                      filter="url(#att-trend-shadow)"
                      pointerEvents="none"
                    >
                      <rect
                        width={tooltipW}
                        height={tooltipH}
                        rx={8}
                        className="bezent-att-tooltip-bg"
                      />
                      <text x={14} y={20} className="bezent-att-tooltip-title">
                        {formatDateFull(activeCol.date)}
                      </text>
                      <line
                        x1={14}
                        y1={28}
                        x2={tooltipW - 14}
                        y2={28}
                        className="bezent-att-tooltip-line"
                      />

                      {/* Present Row */}
                      <circle cx={20} cy={45} r={3.5} className="bezent-att-tooltip-dot--present" />
                      <text x={30} y={48} className="bezent-att-tooltip-label">
                        Present:
                      </text>
                      <text
                        x={tooltipW - 14}
                        y={48}
                        textAnchor="end"
                        className="bezent-att-tooltip-val--present"
                      >
                        {activeCol.present.toLocaleString()}{' '}
                        {activeCol.attendanceRate !== undefined
                          ? `(${Math.round(activeCol.attendanceRate)}%)`
                          : ''}
                      </text>

                      {/* Absent Row */}
                      <circle cx={20} cy={67} r={3.5} className="bezent-att-tooltip-dot--absent" />
                      <text x={30} y={70} className="bezent-att-tooltip-label">
                        Absent:
                      </text>
                      <text
                        x={tooltipW - 14}
                        y={70}
                        textAnchor="end"
                        className="bezent-att-tooltip-val--absent"
                      >
                        {activeCol.absent.toLocaleString()}
                      </text>

                      {/* Late Arrival Row */}
                      <circle cx={20} cy={89} r={3.5} className="bezent-att-tooltip-dot--late" />
                      <text x={30} y={92} className="bezent-att-tooltip-label">
                        Late:
                      </text>
                      <text
                        x={tooltipW - 14}
                        y={92}
                        textAnchor="end"
                        className="bezent-att-tooltip-val--late"
                      >
                        {activeCol.late.toLocaleString()}
                      </text>
                    </g>
                  );
                })()}
            </svg>
          </div>
        )}

        {/* Bottom Trend Metadata & Status Bar */}
        <div className="bezent-att-trends-footer">
          <div className="bezent-att-trends-footer-left">
            <span className="bezent-att-trends-footer-pulse" />
            <span className="bezent-att-trends-footer-text">
              {rawItems.length} Days Active Cycle · Daily Workforce Flow
            </span>
          </div>
          <div className="bezent-att-trends-footer-hint">
            Hover over data points to inspect daily headcount
          </div>
        </div>
      </CardBody>
    </Card>
  );
};
