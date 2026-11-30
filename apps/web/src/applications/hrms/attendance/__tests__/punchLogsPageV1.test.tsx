import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { PunchLogsPage } from '../pages/PunchLogsPage';
import { PunchLogsFilterDrawer } from '../components/PunchLogsFilterDrawer';
import {
  EMPTY_PUNCH_LOGS_FILTERS,
  buildActivePunchLogsFilterChips,
  buildPunchLogsQueryParams,
  countActivePunchLogsFilters,
  removePunchLogsFilterChip,
  type PunchLogsFilterState,
} from '../utils/punchLogsFilters';
import * as attendanceApi from '../api/attendanceApi';

describe('BEZENT HRMS — Punch Logs V1.0 Frontend Page', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(attendanceApi, 'fetchPunchLogs').mockResolvedValue({
      punches: [
        {
          id: 'punch-001',
          tenantId: 'tenant-1',
          companyId: 'comp-1',
          employeeId: 'emp-101',
          employeeName: 'Aarav Patel',
          employeeCode: 'EMP-101',
          punchTime: '2026-10-10T09:00:00Z',
          punchType: 'in',
          source: 'biometric',
          workLocation: 'HQ - Gate 1',
          workday: '2026-10-10',
          validationStatus: 'valid',
          processingState: 'processed',
          retryCount: 0,
          investigationStatus: 'none',
          linkedAttendanceId: 'att-001',
          linkedAttendanceStatus: 'present',
          createdAt: '2026-10-10T09:00:02Z',
          updatedAt: '2026-10-10T09:00:02Z',
        },
      ],
      counters: {
        total: 42,
        valid: 38,
        needsReview: 2,
        duplicates: 1,
        unmatched: 1,
        processingFailed: 0,
      },
      total: 42,
    });
  });

  it('renders PageHeader with Attendance title and navigation tabs', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PunchLogsPage />
      </MemoryRouter>,
    );

    expect(html).toContain('Attendance');
    expect(html).toContain('Punch Logs');
    expect(html).toContain('Event Time');
    expect(html).toContain('Workday');
    expect(html).toContain('Export Punch Logs');
  });

  it('renders unified directory toolbar controls and records badge', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PunchLogsPage />
      </MemoryRouter>,
    );

    expect(html).toContain('Search name or ID');
    expect(html).toContain('Filters');
    expect(html).toContain('Records');
  });

  it('renders primary filter bar controls', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PunchLogsPage />
      </MemoryRouter>,
    );

    expect(html).toContain('Search by name or employee ID');
    expect(html).toContain('Filters');
  });

  it('uses simple visible View icon in Actions header and skeleton column without dropdown menu or floating popover', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PunchLogsPage />
      </MemoryRouter>,
    );

    expect(html).toContain('bezent-att-col--actions-single');
    expect(html).toContain('bezent-att-workspace-layout');
    expect(html).toContain('Used in Calculation');
    expect(html).not.toContain('bezent-table-action-menu');
    expect(html).not.toContain('bezent-filter-panel__body-compact');
  });

  it('renders 340px right push PunchLogsFilterDrawer matching Daily & Monthly attendance format', () => {
    const activeFilters: PunchLogsFilterState = {
      departmentIds: ['dept_eng'],
      locationIds: ['loc_hq'],
      sources: ['biometric', 'web'],
      directions: ['in'],
      results: ['accepted', 'failed'],
      device: 'Gate-01',
    };

    expect(countActivePunchLogsFilters(activeFilters)).toBe(8);
    expect(buildPunchLogsQueryParams(activeFilters)).toEqual({
      departmentId: 'dept_eng',
      locationId: 'loc_hq',
      source: 'biometric,web',
      punchType: 'in',
      result: 'accepted,failed',
      device: 'Gate-01',
    });

    const chips = buildActivePunchLogsFilterChips(
      activeFilters,
      [{ id: 'dept_eng', name: 'Engineering' }],
      [{ id: 'loc_hq', name: 'Chennai HQ' }],
    );
    expect(chips.map((c) => c.label)).toEqual([
      'Dept: Engineering',
      'Location: Chennai HQ',
      'Source: Biometric',
      'Source: Web',
      'Direction: In',
      'Result: Accepted',
      'Result: Failed to Process',
      'Device: Gate-01',
    ]);

    const afterRemove = removePunchLogsFilterChip(activeFilters, chips[2]!);
    expect(afterRemove.sources).toEqual(['web']);

    const drawerHtml = renderToStaticMarkup(
      <PunchLogsFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        appliedFilters={activeFilters}
        onApply={vi.fn()}
        departments={[{ id: 'dept_eng', name: 'Engineering' }]}
        workLocations={[{ id: 'loc_hq', name: 'Chennai HQ' }]}
        knownDevices={['Gate-01']}
      />,
    );

    expect(drawerHtml).toContain('data-testid="punch-logs-filter-drawer"');
    expect(drawerHtml).toContain('bezent-att-filter-drawer');
    expect(drawerHtml).toContain('Filter Punch Logs');
    expect(drawerHtml).toContain('8 Active');
    expect(drawerHtml).toContain('Department');
    expect(drawerHtml).toContain('Work Location');
    expect(drawerHtml).toContain('Source');
    expect(drawerHtml).toContain('Direction');
    expect(drawerHtml).toContain('Result');
    expect(drawerHtml).toContain('Device');
    expect(drawerHtml).toContain('Clear');
    expect(drawerHtml).toContain('Apply Filters (8)');

    const emptyDrawerHtml = renderToStaticMarkup(
      <PunchLogsFilterDrawer
        isOpen={true}
        onClose={vi.fn()}
        appliedFilters={EMPTY_PUNCH_LOGS_FILTERS}
        onApply={vi.fn()}
        departments={[]}
        workLocations={[]}
        knownDevices={[]}
      />,
    );
    expect(emptyDrawerHtml).toContain('Apply Filters');
  });

  it('renders RequestStatStrip summary counters above the Punch Logs toolbar', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <PunchLogsPage />
      </MemoryRouter>,
    );

    expect(html).toContain('bezent-req-stats');
    expect(html).toContain('Punch logs summary');
    expect(html).toContain('Total Punches');
    expect(html).toContain('Valid');
    expect(html).toContain('Needs Review');
    expect(html).toContain('Duplicates');
    expect(html).toContain('Unmatched');
    expect(html).toContain('Processing Failed');
  });
});
