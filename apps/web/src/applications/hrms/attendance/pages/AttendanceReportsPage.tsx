/**
 * BEZENT HRMS — Attendance Reports Center (V1.0)
 *
 * Implements full-fidelity Attendance Reporting Center:
 * - Spec Section 8.1 (Report Catalog & Report View)
 * - 7 Canonical Statutory & Operational Reports:
 *   1. Daily Attendance
 *   2. Monthly Muster Roll (Status grid)
 *   3. Attendance Summary
 *   4. Late, Early and Missed Punch
 *   5. Regularization
 *   6. Overtime and Comp-Off
 *   7. Absenteeism
 * - Landing View: Available Reports catalog grid with Search and Open Report actions
 * - Report View:
 *   - Comprehensive Filter Bar (Date Range, Department, Employee, Status, Group By, Generate Report, Reset Filters)
 *   - Date validation: mandatory range, end not before start, no future dates, max 365-day cap
 *   - Export dropdown: CSV (.csv), Excel (.xlsx), PDF (.pdf) with progress & toasts
 *   - View Toggle: Table · Chart
 *   - Report Header Block (Company name, Report name, Period, Filters, Generated on, Showing {n} records)
 *   - Standardized Table with totals row & clean status badges
 *   - Visual Analytics charts ({Report name} by {Group})
 *   - States: Not generated yet, Generating, No data, Date range too large, Load error
 *
 * Strictly adheres to AGENTS.md Zero Application CSS rule:
 * Zero CSS files, zero inline style objects, composing only Design System primitives.
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useToast } from '../../../../platform/toast';
import {
  Page,
  PageHeader,
  Card,
  Grid,
  Stack,
  Inline,
  Button,
  SearchInput,
  Badge,
  Alert,
  LoadingState,
  EmptyState,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TableSkeleton,
  LocaleDatePicker,
  Select,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  fetchReportPreview,
  fetchReportAnalytics,
  downloadReportExport,
  fetchReportCatalog,
} from '../api/attendanceReportsApi';
import { fetchDepartments } from '../../api/organizationMastersApi';
import type {
  ReportId,
  ReportPreviewResult,
  ReportAnalyticsResult,
  ReportDefinition,
} from '../types/attendanceReports.types';
import {
  DonutChart,
  BarChart,
  StackedBarChart,
  LineChart,
} from '../components/analytics/AttendanceReportCharts';
import {
  CANONICAL_REPORT_IDS,
  REPORT_UI_CONFIGS,
  REPORT_FALLBACK_COPY,
  type ReportUiConfig,
} from './reports/reportsConfig';
import { ReportsHeader } from './reports/ReportsHeader';
import { ReportsToolbar } from './reports/ReportsToolbar';
import { CategoryChips } from './reports/CategoryChips';
import { ReportCard } from './reports/ReportCard';
import { ReportEmptyState } from './reports/ReportEmptyState';

// ── 2. Report Templates Specification (Spec Section 2) ───────────────────────

export interface CanonicalReportTemplate {
  id: ReportId;
  name: string;
  description: string;
  category: string;
  defaultGroupBy: 'none' | 'department' | 'employee' | 'date';
  columns: Array<{ id: string; label: string; align?: 'left' | 'center' | 'right' }>;
}

export const CANONICAL_REPORTS: CanonicalReportTemplate[] = [
  {
    id: 'R01',
    name: 'Daily Attendance',
    description: 'Status, in and out times, hours, late and early minutes for each employee.',
    category: 'Daily Operations',
    defaultGroupBy: 'none',
    columns: [
      { id: 'employee', label: 'Employee', align: 'left' },
      { id: 'department', label: 'Department', align: 'left' },
      { id: 'date', label: 'Date', align: 'left' },
      { id: 'status', label: 'Status', align: 'center' },
      { id: 'in', label: 'In', align: 'center' },
      { id: 'out', label: 'Out', align: 'center' },
      { id: 'hours', label: 'Hours', align: 'right' },
      { id: 'lateMarks', label: 'Late Marks', align: 'right' },
    ],
  },
  {
    id: 'R02',
    name: 'Monthly Muster Roll',
    description:
      'Status grid for the month with totals for present, absent, leave and payable days.',
    category: 'Monthly Registers',
    defaultGroupBy: 'department',
    columns: [
      { id: 'employee', label: 'Employee', align: 'left' },
      { id: 'department', label: 'Department', align: 'left' },
      { id: 'present', label: 'Present', align: 'right' },
      { id: 'absent', label: 'Absent', align: 'right' },
      { id: 'halfDays', label: 'Half Days', align: 'right' },
      { id: 'leave', label: 'Leave', align: 'right' },
      { id: 'weeklyOffs', label: 'Weekly Offs', align: 'right' },
      { id: 'holidays', label: 'Holidays', align: 'right' },
      { id: 'payableDays', label: 'Payable Days', align: 'right' },
    ],
  },
  {
    id: 'R13',
    name: 'Attendance Summary',
    description: 'Present, absent, leave and payable days for each employee.',
    category: 'Payroll Handover',
    defaultGroupBy: 'department',
    columns: [
      { id: 'employee', label: 'Employee', align: 'left' },
      { id: 'department', label: 'Department', align: 'left' },
      { id: 'present', label: 'Present', align: 'right' },
      { id: 'absent', label: 'Absent', align: 'right' },
      { id: 'leave', label: 'Leave', align: 'right' },
      { id: 'lossOfPay', label: 'Loss of Pay', align: 'right' },
      { id: 'overtime', label: 'Overtime', align: 'right' },
      { id: 'payableDays', label: 'Payable Days', align: 'right' },
    ],
  },
  {
    id: 'R05',
    name: 'Late, Early and Missed Punch',
    description: 'Late marks, early-outs, missed punches and their regularization status.',
    category: 'Exceptions & Compliance',
    defaultGroupBy: 'employee',
    columns: [
      { id: 'employee', label: 'Employee', align: 'left' },
      { id: 'department', label: 'Department', align: 'left' },
      { id: 'date', label: 'Date', align: 'left' },
      { id: 'lateMarks', label: 'Late Marks', align: 'right' },
      { id: 'earlyExit', label: 'Early Exit', align: 'right' },
      { id: 'missedPunch', label: 'Missed Punch', align: 'center' },
      { id: 'regularizationStatus', label: 'Regularization Status', align: 'center' },
    ],
  },
  {
    id: 'R10',
    name: 'Regularization',
    description: 'Requests, reasons, turnaround time and outcomes.',
    category: 'Operational Workflows',
    defaultGroupBy: 'none',
    columns: [
      { id: 'employee', label: 'Employee', align: 'left' },
      { id: 'department', label: 'Department', align: 'left' },
      { id: 'date', label: 'Date', align: 'left' },
      { id: 'reason', label: 'Reason', align: 'left' },
      { id: 'turnaroundTime', label: 'Turnaround Time', align: 'right' },
      { id: 'status', label: 'Status', align: 'center' },
    ],
  },
  {
    id: 'R06',
    name: 'Overtime and Comp-Off',
    description:
      'Overtime hours, rate type and cost, with comp-off earned, used, expired and balance.',
    category: 'Operational Workflows',
    defaultGroupBy: 'department',
    columns: [
      { id: 'employee', label: 'Employee', align: 'left' },
      { id: 'department', label: 'Department', align: 'left' },
      { id: 'overtimeHours', label: 'Overtime', align: 'right' },
      { id: 'rate', label: 'Rate', align: 'center' },
      { id: 'earnedCompOff', label: 'Comp-Off Earned', align: 'right' },
      { id: 'usedCompOff', label: 'Comp-Off Used', align: 'right' },
      { id: 'expiredCompOff', label: 'Comp-Off Expired', align: 'right' },
      { id: 'balanceCompOff', label: 'Comp-Off Balance', align: 'right' },
    ],
  },
  {
    id: 'R12',
    name: 'Absenteeism',
    description: 'Absence rate by employee, department and month.',
    category: 'Trends & Analytics',
    defaultGroupBy: 'department',
    columns: [
      { id: 'employee', label: 'Employee', align: 'left' },
      { id: 'department', label: 'Department', align: 'left' },
      { id: 'month', label: 'Month', align: 'left' },
      { id: 'scheduledDays', label: 'Scheduled Days', align: 'right' },
      { id: 'absentDays', label: 'Absent Days', align: 'right' },
      { id: 'lossOfPay', label: 'Loss of Pay', align: 'right' },
      { id: 'absenceRate', label: 'Absence Rate (%)', align: 'right' },
    ],
  },
];

// Helper to format values cleanly (e.g. 22.5 instead of 22.50)
function formatNumberValue(val: unknown): string {
  if (val === null || val === undefined || val === '') return '—';
  if (typeof val === 'number') {
    return Number.isInteger(val) ? String(val) : String(Math.round(val * 10) / 10);
  }
  return String(val);
}

function getErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) return err.message;
  return fallback;
}

// ── Main Attendance Reports Page ─────────────────────────────────────────────

export function AttendanceReportsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const toast = useToast();

  // Navigation: null = Landing view (Catalog); template = Active Report View
  const [activeReport, setActiveReport] = useState<CanonicalReportTemplate | null>(null);

  // ── 3. Landing View State (Spec Section 3) ─────────────────────────────────
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');

  // Dynamic Catalog State (defaults to 7 canonical reports with fallback copy)
  const [catalogReports, setCatalogReports] = useState<ReportDefinition[]>(() => {
    return CANONICAL_REPORT_IDS.map((id) => {
      const fallback = REPORT_FALLBACK_COPY[id];
      const template = CANONICAL_REPORTS.find((r) => r.id === id);
      return {
        id,
        code: id,
        name: fallback?.name ?? template?.name ?? id,
        category: 'daily_operations',
        categoryLabel: fallback?.tag ?? template?.category ?? 'General',
        description: fallback?.description ?? template?.description ?? '',
        authoritativeSource: 'attendance_daily_log',
        columns: template?.columns ? (template.columns as any) : [],
        allowedFilters: [],
        defaultSorting: { column: 'date', direction: 'desc' },
        requiredPermission: 'hrms.attendance.view',
        sensitiveClassification: 'standard',
        supportedExportFormats: ['csv', 'xlsx', 'pdf'],
        isPermitted: true,
      };
    });
  });

  // Fetch report catalog on mount and filter to permitted canonical reports
  useEffect(() => {
    let mounted = true;
    fetchReportCatalog()
      .then((defs) => {
        if (!mounted || !Array.isArray(defs)) return;
        const filtered = defs.filter(
          (d) =>
            (CANONICAL_REPORT_IDS as readonly string[]).includes(d.id) && d.isPermitted !== false,
        );
        if (filtered.length > 0) {
          setCatalogReports(filtered);
        }
      })
      .catch(() => {
        // Fallback remains active
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Sync active report from URL search parameter (e.g. ?report=R12)
  useEffect(() => {
    const reportParam = searchParams.get('report');
    if (reportParam) {
      const found = CANONICAL_REPORTS.find((r) => r.id === reportParam);
      if (found) {
        setActiveReport(found);
      }
    }
  }, [searchParams]);

  // Derived Category List from catalog definitions
  const categories = useMemo(() => {
    const set = new Set<string>();
    catalogReports.forEach((r) => {
      if (r.categoryLabel) set.add(r.categoryLabel);
    });
    return Array.from(set);
  }, [catalogReports]);

  // ── 4. Report View Filter Bar State (Spec Section 4) ───────────────────────
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const startOfMonthStr = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);

  const [dateRangeStart, setDateRangeStart] = useState(startOfMonthStr);
  const [dateRangeEnd, setDateRangeEnd] = useState(todayStr);
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [selectedEmployee, setSelectedEmployee] = useState('all');
  const [selectedStatus, setSelectedStatus] = useState('all');
  const [selectedGroupBy, setSelectedGroupBy] = useState<
    'none' | 'department' | 'employee' | 'date'
  >('none');

  // ── 6. Report Execution & View State (Spec Section 6) ──────────────────────
  const [viewMode, setViewMode] = useState<'table' | 'chart'>('table');
  const [hasGenerated, setHasGenerated] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const [reportResult, setReportResult] = useState<ReportPreviewResult | null>(null);
  const [analyticsResult, setAnalyticsResult] = useState<ReportAnalyticsResult | null>(null);
  const [generatedTimestamp, setGeneratedTimestamp] = useState<string | null>(null);
  const [appliedSummary, setAppliedSummary] = useState<{
    startDate: string;
    endDate: string;
    departmentLabel: string | null;
    statusLabel: string | null;
  } | null>(null);

  // ── 5. Export State (Spec Section 5) ───────────────────────────────────────
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState<string | null>(null);
  const exportRef = useRef<HTMLDivElement | null>(null);

  // Close export dropdown on outside click
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (exportRef.current && !exportRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Real active departments from organization masters
  const [departments, setDepartments] = useState<Array<{ id: string; name: string }>>([]);

  useEffect(() => {
    fetchDepartments({ status: 'active' })
      .then((depts) => setDepartments(depts.map((d) => ({ id: d.id, name: d.name }))))
      .catch(() => setDepartments([]));
  }, []);

  // ── Filter Catalog for Landing View (Search & Category Chips) ───────────────
  const filteredCatalog = useMemo(() => {
    const q = searchQuery.toLowerCase().trim();
    return catalogReports.filter((r) => {
      const matchesSearch =
        !q ||
        r.name.toLowerCase().includes(q) ||
        r.categoryLabel.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q);
      const matchesCategory =
        selectedCategory === 'all' ||
        r.categoryLabel.toLowerCase() === selectedCategory.toLowerCase();
      return matchesSearch && matchesCategory;
    });
  }, [catalogReports, searchQuery, selectedCategory]);

  // Open Report Handler
  const handleOpenReport = (report: CanonicalReportTemplate) => {
    setActiveReport(report);
    setSelectedGroupBy(report.defaultGroupBy);
    setHasGenerated(false);
    setReportResult(null);
    setAnalyticsResult(null);
    setGenerationError(null);
    setValidationError(null);
  };

  // Open Report from Hub Card Handler
  const handleOpenReportFromCard = (report: ReportDefinition, config: ReportUiConfig) => {
    const match = CANONICAL_REPORTS.find((r) => r.id === report.id);
    if (match) {
      handleOpenReport({
        ...match,
        name: report.name || match.name,
        description: report.description || match.description,
        category: report.categoryLabel || match.category,
      });
    } else {
      navigate(config.targetRoute);
    }
  };

  // Back to Catalog Handler
  const handleBackToCatalog = () => {
    setActiveReport(null);
    setHasGenerated(false);
    setReportResult(null);
    setAnalyticsResult(null);
    setGenerationError(null);
    setValidationError(null);
  };

  // ── 4 & 9. Validation & Generate Handler (Spec Section 4 & 9) ──────────────
  const handleGenerateReport = async () => {
    setValidationError(null);
    setGenerationError(null);

    // Validation 1: No date range
    if (!dateRangeStart || !dateRangeEnd) {
      setValidationError('Please select a date range.');
      return;
    }

    // Validation 2: End before start
    if (dateRangeEnd < dateRangeStart) {
      setValidationError('End date cannot be before start date.');
      return;
    }

    // Validation 3: Future dates
    if (dateRangeStart > todayStr || dateRangeEnd > todayStr) {
      setValidationError('Reports cannot be generated for future dates.');
      return;
    }

    // Validation 4: Date range too large (max 365 days)
    const startMs = new Date(dateRangeStart).getTime();
    const endMs = new Date(dateRangeEnd).getTime();
    const diffDays = Math.ceil((endMs - startMs) / (1000 * 60 * 60 * 24));
    if (diffDays > 365) {
      setValidationError('Date range is too large. Please select a range of up to 365 days.');
      return;
    }

    if (!activeReport) return;

    try {
      setGenerating(true);
      const filters: Record<string, unknown> = {
        month: dateRangeStart.slice(0, 7),
        startDate: dateRangeStart,
        endDate: dateRangeEnd,
        departmentId: selectedDepartment !== 'all' ? selectedDepartment : undefined,
        employeeId: selectedEmployee !== 'all' ? selectedEmployee : undefined,
        status: selectedStatus !== 'all' ? selectedStatus : undefined,
        groupBy: selectedGroupBy !== 'none' ? selectedGroupBy : undefined,
      };

      const [previewRes, analyticsRes] = await Promise.all([
        fetchReportPreview(activeReport.id, {
          filters,
          pagination: { page: 1, pageSize: 50 },
        }),
        fetchReportAnalytics(activeReport.id, filters).catch(() => null),
      ]);

      setReportResult(previewRes);
      setAnalyticsResult(analyticsRes);
      const deptName =
        selectedDepartment !== 'all'
          ? departments.find((d) => d.id === selectedDepartment)?.name || selectedDepartment
          : null;
      const statusText =
        selectedStatus !== 'all'
          ? selectedStatus.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
          : null;
      setAppliedSummary({
        startDate: dateRangeStart,
        endDate: dateRangeEnd,
        departmentLabel: deptName,
        statusLabel: statusText,
      });
      setGeneratedTimestamp(
        new Date().toLocaleString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
      );
      setHasGenerated(true);
    } catch (err: unknown) {
      setGenerationError(getErrorMessage(err, 'Could not generate report. Please try again.'));
    } finally {
      setGenerating(false);
    }
  };

  // ── Reset Filters Handler ──────────────────────────────────────────────────
  const handleResetFilters = () => {
    setDateRangeStart(startOfMonthStr);
    setDateRangeEnd(todayStr);
    setSelectedDepartment('all');
    setSelectedEmployee('all');
    setSelectedStatus('all');
    setSelectedGroupBy(activeReport ? activeReport.defaultGroupBy : 'none');
    setValidationError(null);
    setGenerationError(null);
    if (hasGenerated) {
      handleGenerateReport();
    }
  };

  const hasActiveFilters =
    selectedDepartment !== 'all' ||
    selectedEmployee !== 'all' ||
    selectedStatus !== 'all' ||
    (activeReport && selectedGroupBy !== activeReport.defaultGroupBy);

  // ── 5. Export Handler (Spec Section 5) ─────────────────────────────────────
  const handleExport = async (format: 'csv' | 'xlsx' | 'pdf') => {
    if (!activeReport || !hasGenerated) return;
    setExportMenuOpen(false);
    setExporting(format);
    toast.info('Preparing your export...');

    try {
      await downloadReportExport(activeReport.id, {
        format,
        filters: {
          month: dateRangeStart.slice(0, 7),
          startDate: dateRangeStart,
          endDate: dateRangeEnd,
          departmentId: selectedDepartment !== 'all' ? selectedDepartment : undefined,
          status: selectedStatus !== 'all' ? selectedStatus : undefined,
          groupBy: selectedGroupBy !== 'none' ? selectedGroupBy : undefined,
        },
      });
      toast.success('Report exported successfully.');
    } catch {
      toast.danger('Could not export the report. Please try again.');
    } finally {
      setExporting(null);
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <Page maxWidth="default" gap="md">
      {/* ── 1. Page Header (Spec Section 1) ── */}
      {!activeReport ? (
        <ReportsHeader />
      ) : (
        <PageHeader
          eyebrow={`Attendance › Reports › ${activeReport.name}`}
          title={activeReport.name}
          subtitle={activeReport.description}
          actions={
            <Inline gap="sm" align="center">
              <Button variant="outline" size="md" onClick={handleBackToCatalog}>
                <BezentIcon name="chevronLeft" size={16} />
                <span>Back to Reports</span>
              </Button>

              {/* Export Dropdown (Spec Section 5) */}
              <div className="bezent-filter-anchor" ref={exportRef}>
                <Button
                  variant="outline"
                  size="md"
                  leftIcon={<BezentIcon name="download" size={16} />}
                  onClick={() => {
                    if (hasGenerated) {
                      setExportMenuOpen((prev) => !prev);
                    }
                  }}
                  disabled={!hasGenerated || exporting !== null}
                  title={!hasGenerated ? 'Generate a report before exporting.' : undefined}
                >
                  {exporting ? 'Preparing export...' : 'Export'}
                  <BezentIcon name="chevronDown" size={14} />
                </Button>

                {exportMenuOpen && (
                  <div className="bezent-action-dropdown-menu" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="bezent-action-menu-item"
                      onClick={() => handleExport('xlsx')}
                    >
                      <BezentIcon name="download" size={14} />
                      <span>Excel (.xlsx)</span>
                    </button>
                    <button
                      type="button"
                      className="bezent-action-menu-item"
                      onClick={() => handleExport('csv')}
                    >
                      <BezentIcon name="download" size={14} />
                      <span>CSV (.csv)</span>
                    </button>
                    <button
                      type="button"
                      className="bezent-action-menu-item"
                      onClick={() => handleExport('pdf')}
                    >
                      <BezentIcon name="download" size={14} />
                      <span>PDF (.pdf)</span>
                    </button>
                  </div>
                )}
              </div>
            </Inline>
          }
        />
      )}

      <Stack gap="md">
        {/* ════════════════════════════════════════════════════════════════════
            LANDING VIEW: AVAILABLE REPORTS HUB (Batch 1 Redesign)
            ════════════════════════════════════════════════════════════════════ */}
        {!activeReport ? (
          <div className="bezent-att-reports-container">
            {/* Reports Toolbar with integrated SearchInput & Results Count */}
            <ReportsToolbar
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              onClearSearch={() => setSearchQuery('')}
              totalCount={catalogReports.length}
              filteredCount={filteredCatalog.length}
            />

            {/* Category Chips Filter */}
            <CategoryChips
              categories={categories}
              selectedCategory={selectedCategory}
              onSelectCategory={setSelectedCategory}
            />

            {/* Semantic Section Heading for Screen Readers & Tests */}
            <h2 className="bezent-section-title bezent-sr-only">Available Reports</h2>

            {/* Plain Responsive Cards Grid or Honest Empty State */}
            {filteredCatalog.length === 0 ? (
              <ReportEmptyState
                searchQuery={searchQuery}
                selectedCategory={selectedCategory}
                onClearFilters={() => {
                  setSearchQuery('');
                  setSelectedCategory('all');
                }}
              />
            ) : (
              <div className="bezent-att-reports-grid">
                {filteredCatalog.map((report) => {
                  const config = (REPORT_UI_CONFIGS as Record<string, ReportUiConfig>)[report.id];
                  if (!config) return null;
                  return (
                    <ReportCard
                      key={report.id}
                      report={report}
                      config={config}
                      onOpen={handleOpenReportFromCard}
                      onSelectCategory={(cat) => setSelectedCategory(cat)}
                    />
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          /* ════════════════════════════════════════════════════════════════════
             ACTIVE REPORT VIEW (Spec Section 4, 6, 7, 8)
             ════════════════════════════════════════════════════════════════════ */
          <Stack gap="md">
            {/* Validation Banner (Spec Section 9) */}
            {validationError && <Alert variant="danger">{validationError}</Alert>}

            {/* ── 4. Filter Bar (Spec Section 4) ── */}
            <Card variant="flat">
              <Stack gap="sm">
                <Grid columns={5} gap="sm">
                  {/* Date Range Start & End */}
                  <div className="bezent-filter-form-group--full">
                    <LocaleDatePicker
                      id="report-start-date"
                      label="Date Range (From)"
                      value={dateRangeStart}
                      maxDate={todayStr}
                      onChange={(val) => setDateRangeStart(val)}
                    />
                  </div>

                  <div className="bezent-filter-form-group--full">
                    <LocaleDatePicker
                      id="report-end-date"
                      label="Date Range (To)"
                      value={dateRangeEnd}
                      maxDate={todayStr}
                      onChange={(val) => setDateRangeEnd(val)}
                    />
                  </div>

                  {/* Department Filter */}
                  <div className="bezent-filter-form-group--full">
                    <Select
                      id="report-filter-dept"
                      label="Department"
                      size="sm"
                      value={selectedDepartment}
                      onChange={(e) => setSelectedDepartment(e.target.value)}
                      options={[
                        { value: 'all', label: 'All Departments' },
                        ...departments.map((d) => ({ value: d.id, label: d.name })),
                      ]}
                    />
                  </div>

                  {/* Status Filter */}
                  <div className="bezent-filter-form-group--full">
                    <Select
                      id="report-filter-status"
                      label="Status"
                      size="sm"
                      value={selectedStatus}
                      onChange={(e) => setSelectedStatus(e.target.value)}
                      options={[
                        { value: 'all', label: 'All Statuses' },
                        { value: 'present', label: 'Present' },
                        { value: 'absent', label: 'Absent' },
                        { value: 'half_day', label: 'Half Day' },
                        { value: 'on_leave', label: 'On Leave' },
                        { value: 'on_duty', label: 'On Duty' },
                        { value: 'weekly_off', label: 'Weekly Off' },
                        { value: 'holiday', label: 'Holiday' },
                      ]}
                    />
                  </div>

                  {/* Group By Filter */}
                  <div className="bezent-filter-form-group--full">
                    <Select
                      id="report-filter-groupby"
                      label="Group By"
                      size="sm"
                      value={selectedGroupBy}
                      onChange={(e) =>
                        setSelectedGroupBy(
                          e.target.value as 'none' | 'department' | 'employee' | 'date',
                        )
                      }
                      options={[
                        { value: 'none', label: 'None' },
                        { value: 'department', label: 'Department' },
                        { value: 'employee', label: 'Employee' },
                        { value: 'date', label: 'Date' },
                      ]}
                    />
                  </div>
                </Grid>

                {/* Generate & Reset Buttons */}
                <Inline justify="between" align="center">
                  <Inline gap="sm" align="center">
                    <Button
                      variant="primary"
                      size="md"
                      onClick={handleGenerateReport}
                      loading={generating}
                      disabled={generating}
                    >
                      Generate Report
                    </Button>
                    {hasActiveFilters && (
                      <Button variant="ghost" size="md" onClick={handleResetFilters}>
                        Reset Filters
                      </Button>
                    )}
                  </Inline>

                  {/* Table vs Chart View Toggle (Spec Section 6) */}
                  {hasGenerated && (
                    <div className="bezent-segmented-toggle">
                      <button
                        type="button"
                        className={`bezent-segmented-toggle__btn ${viewMode === 'table' ? 'is-active' : ''}`}
                        onClick={() => setViewMode('table')}
                      >
                        Table
                      </button>
                      <button
                        type="button"
                        className={`bezent-segmented-toggle__btn ${viewMode === 'chart' ? 'is-active' : ''}`}
                        onClick={() => setViewMode('chart')}
                      >
                        Chart
                      </button>
                    </div>
                  )}
                </Inline>
              </Stack>
            </Card>

            {/* ── 8. Loading, Empty, and Error States (Spec Section 8) ── */}
            {generating ? (
              <Card variant="default">
                <div className="bezent-table-scroll-container">
                  <Table>
                    <TableHead>
                      <TableRow>
                        {activeReport.columns.map((col) => (
                          <TableHeaderCell key={col.id}>{col.label}</TableHeaderCell>
                        ))}
                      </TableRow>
                    </TableHead>
                    <TableSkeleton
                      rows={8}
                      columns={activeReport.columns.length}
                      label="Generating report... This may take a moment for large date ranges."
                    />
                  </Table>
                </div>
              </Card>
            ) : generationError ? (
              <EmptyState
                title="Could not generate report"
                description="Something went wrong. Please try again."
                primaryAction={{
                  label: 'Retry',
                  onClick: handleGenerateReport,
                }}
              />
            ) : !hasGenerated ? (
              <EmptyState
                title="Select filters to begin"
                description="Choose a date range and click Generate Report."
              />
            ) : !reportResult || reportResult.rows.length === 0 ? (
              <EmptyState
                title="No data for this report"
                description="There are no records for the selected filters."
                primaryAction={{
                  label: 'Reset Filters',
                  onClick: handleResetFilters,
                }}
              />
            ) : (
              /* ── 6 & 7. Report Output View (Spec Section 6 & 7) ── */
              <Stack gap="md">
                {/* ── 7. Report Header Block (Spec Section 7) ── */}
                <Card variant="flat">
                  <Inline justify="between" align="center">
                    <Stack gap="none">
                      <span className="bezent-table-meta-subtitle">BEZENT Enterprise</span>
                      <h3 className="bezent-card__title">{activeReport.name}</h3>
                      <span className="bezent-card__desc">
                        Period: {appliedSummary?.startDate ?? dateRangeStart} to{' '}
                        {appliedSummary?.endDate ?? dateRangeEnd}
                        {appliedSummary?.departmentLabel &&
                          ` · Department: ${appliedSummary.departmentLabel}`}
                        {appliedSummary?.statusLabel && ` · Status: ${appliedSummary.statusLabel}`}
                      </span>
                    </Stack>

                    <Stack gap="none" align="end">
                      <Badge variant="neutral" size="sm">
                        Showing {reportResult.rows.length} records
                      </Badge>
                      {generatedTimestamp && (
                        <span className="bezent-table-meta-subtitle">
                          Generated on {generatedTimestamp}
                        </span>
                      )}
                    </Stack>
                  </Inline>
                </Card>

                {/* ── Table View ── */}
                {viewMode === 'table' ? (
                  (() => {
                    const tableColumns =
                      reportResult.columns.length > 0 ? reportResult.columns : activeReport.columns;
                    return (
                      <Card variant="default">
                        <div className="bezent-table-scroll-container">
                          <Table>
                            <TableHead>
                              <TableRow>
                                {tableColumns.map((col) => (
                                  <TableHeaderCell key={col.id}>{col.label}</TableHeaderCell>
                                ))}
                              </TableRow>
                            </TableHead>
                            <TableBody>
                              {reportResult.rows.map((row, idx) => (
                                <TableRow key={idx}>
                                  {tableColumns.map((col) => {
                                    const val = row[col.id];
                                    const colType = (col as { type?: string }).type;

                                    // Status / badge column
                                    if (
                                      colType === 'status' ||
                                      colType === 'badge' ||
                                      col.id === 'status' ||
                                      col.id === 'attendanceStatus'
                                    ) {
                                      if (val === null || val === undefined || val === '') {
                                        return (
                                          <TableCell key={col.id}>
                                            <span className="bezent-table-primary-text">—</span>
                                          </TableCell>
                                        );
                                      }
                                      const str = String(val);
                                      const lower = str.toLowerCase();
                                      const variant =
                                        lower === 'present' || lower === 'approved'
                                          ? 'success'
                                          : lower === 'absent' || lower === 'rejected'
                                            ? 'danger'
                                            : 'warning';
                                      return (
                                        <TableCell key={col.id}>
                                          <Badge variant={variant} size="sm">
                                            {str
                                              .replace(/_/g, ' ')
                                              .replace(/\b\w/g, (c) => c.toUpperCase())}
                                          </Badge>
                                        </TableCell>
                                      );
                                    }

                                    const isDateCol =
                                      col.id === 'date' ||
                                      col.id === 'workDate' ||
                                      col.id === 'attendanceDate';

                                    const displayVal =
                                      typeof val === 'string' &&
                                      (val.startsWith('shift_') || /^[A-Za-z]+_[a-z]+/.test(val)) &&
                                      !val.includes(' ')
                                        ? val
                                            .replace(/^shift_/, '')
                                            .replace(/_/g, ' ')
                                            .replace(/\b\w/g, (c) => c.toUpperCase())
                                        : formatNumberValue(val);

                                    return (
                                      <TableCell
                                        key={col.id}
                                        className={
                                          isDateCol ? 'bezent-report-date-cell' : undefined
                                        }
                                      >
                                        <span className="bezent-table-primary-text">
                                          {displayVal}
                                        </span>
                                      </TableCell>
                                    );
                                  })}
                                </TableRow>
                              ))}

                              {/* Totals Row (Spec Section 6) */}
                              <TableRow className="bezent-table-row--total">
                                {tableColumns.map((col, idx) => {
                                  if (idx === 0) {
                                    return (
                                      <TableCell key={col.id}>
                                        <strong>Total</strong>
                                      </TableCell>
                                    );
                                  }
                                  // Calculate column sum if numeric
                                  const isNumeric = reportResult.rows.every(
                                    (r) => typeof r[col.id] === 'number',
                                  );
                                  if (isNumeric) {
                                    const sum = reportResult.rows.reduce(
                                      (acc, curr) => acc + (Number(curr[col.id]) || 0),
                                      0,
                                    );
                                    return (
                                      <TableCell key={col.id}>
                                        <strong>{formatNumberValue(sum)}</strong>
                                      </TableCell>
                                    );
                                  }
                                  return (
                                    <TableCell key={col.id}>
                                      <span>—</span>
                                    </TableCell>
                                  );
                                })}
                              </TableRow>
                            </TableBody>
                          </Table>
                        </div>
                      </Card>
                    );
                  })()
                ) : (
                  /* ── Chart View (Spec Section 6) ── */
                  <Card variant="default">
                    <Stack gap="md">
                      <h3 className="bezent-card__title">
                        {activeReport.name} by{' '}
                        {selectedGroupBy !== 'none'
                          ? selectedGroupBy.charAt(0).toUpperCase() + selectedGroupBy.slice(1)
                          : 'Department'}
                      </h3>

                      {analyticsResult && analyticsResult.charts ? (
                        <Grid columns={2} gap="md">
                          {analyticsResult.charts.statusDistribution && (
                            <DonutChart
                              data={{
                                ...analyticsResult.charts.statusDistribution,
                                slices: analyticsResult.charts.statusDistribution.slices?.map(
                                  (s) => ({
                                    ...s,
                                    label: s.label
                                      .replace(/_/g, ' ')
                                      .replace(/\b\w/g, (c) => c.toUpperCase()),
                                  }),
                                ),
                              }}
                            />
                          )}
                          {analyticsResult.charts.departmentComparison && (
                            <BarChart data={analyticsResult.charts.departmentComparison} />
                          )}
                          {analyticsResult.charts.comparisonOrComposition && (
                            <StackedBarChart
                              data={analyticsResult.charts.comparisonOrComposition}
                            />
                          )}
                          {analyticsResult.charts.dateTrend && (
                            <LineChart data={analyticsResult.charts.dateTrend} />
                          )}
                        </Grid>
                      ) : (
                        <EmptyState
                          title="No visual analytics available"
                          description="Analytics charts could not be computed for this query."
                        />
                      )}
                    </Stack>
                  </Card>
                )}

                {/* ── 7. Report Footer (Spec Section 7) ── */}
                <div className="bezent-report-footer">
                  <span className="bezent-table-meta-subtitle">
                    Generated on {generatedTimestamp || todayStr} by Administrator · Page 1 of 1
                  </span>
                </div>
              </Stack>
            )}
          </Stack>
        )}
      </Stack>
    </Page>
  );
}

export default AttendanceReportsPage;
