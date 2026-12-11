import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { AttendanceExceptionsPage } from '../pages/AttendanceExceptionsPage';
import * as attendanceApi from '../api/attendanceApi';

describe('BEZENT HRMS — Attendance Exceptions V1.0 Frontend Page', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(attendanceApi, 'fetchExceptionCases').mockResolvedValue({
      items: [
        {
          id: 'exc-101',
          tenantId: 'tenant-1',
          companyId: 'comp-1',
          employeeId: 'emp-101',
          employeeName: 'Aarav Patel',
          employeeCode: 'EMP-101',
          departmentName: 'Engineering',
          workday: '2026-10-10',
          exceptionType: 'missing_out',
          severity: 'high',
          source: 'engine',
          sourceRecordType: 'attendance_daily',
          sourceRecordId: 'att-001',
          title: 'Missing Out Punch on 2026-10-10',
          description: 'Single IN punch registered at 09:15 with no corresponding OUT punch.',
          status: 'open',
          assignedTo: null,
          assignedToName: null,
          assignedQueue: null,
          pendingActionReason: null,
          pendingActionAwaitedFrom: null,
          resolutionType: null,
          resolutionNotes: null,
          resolvedAt: null,
          resolvedByUserId: null,
          closedAt: null,
          closedByUserId: null,
          detectedAt: '2026-10-10T20:00:00Z',
          createdAt: '2026-10-10T20:00:00Z',
          updatedAt: '2026-10-10T20:00:00Z',
          relatedRecordSummary: {
            type: 'attendance_daily',
            id: 'att-001',
            label: 'ATTENDANCE DAILY #att-001',
          },
        },
      ],
      counters: {
        activeCases: 14,
        critical: 3,
        highPriority: 5,
        unassigned: 6,
        pendingAction: 2,
        resolvedToday: 4,
      },
      total: 14,
      page: 1,
      limit: 20,
      totalPages: 1,
    });
  });

  it('renders clean Exceptions PageHeader without eyebrow or subtitle, plus Export action', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <AttendanceExceptionsPage />
      </MemoryRouter>,
    );

    expect(html).toContain('Exceptions');
    expect(html).not.toContain('Attendance › Exceptions');
    expect(html).not.toContain('Review, assign and resolve attendance exceptions.');
    expect(html).toContain('Export');
  });

  it('renders exactly all six summary counters', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <AttendanceExceptionsPage />
      </MemoryRouter>,
    );

    expect(html).toContain('Active');
    expect(html).toContain('Critical');
    expect(html).toContain('High priority');
    expect(html).toContain('Unassigned');
    expect(html).toContain('Pending action');
    expect(html).toContain('Resolved today');
  });

  it('renders compact toolbar, push drawer layout, clean single-line columns, and Eye actions', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <AttendanceExceptionsPage />
      </MemoryRouter>,
    );

    const headerStart = html.indexOf('bezent-page-header');
    const toolbarStart = html.indexOf('bezent-att-directory-toolbar');
    expect(toolbarStart).toBeGreaterThan(headerStart);

    const searchIdx = html.indexOf('bezent-att-search', toolbarStart);
    const filterIdx = html.indexOf('aria-label="Filters"', toolbarStart);
    const resetIdx = html.indexOf('aria-label="Reset all active filters"', toolbarStart);
    const dateIdx = html.indexOf('bezent-att-toolbar-date', toolbarStart);
    expect(html).toContain('Search employee, ID or case');
    expect(searchIdx).toBeGreaterThan(toolbarStart);
    expect(filterIdx).toBeGreaterThan(searchIdx);
    expect(resetIdx).toBeGreaterThan(filterIdx);
    expect(dateIdx).toBeGreaterThan(resetIdx);
    expect(html.slice(dateIdx)).toContain('bezent-date-range-trigger');

    expect(html).toContain('bezent-att-workspace-layout');
    expect(html).toContain('bezent-att-table-container');
    expect(html).toContain('bezent-att-col--actions-single');
    expect(html).not.toContain('>Related Record<');
    expect(html).not.toContain('>Filters<');
    expect(html).not.toContain('>Reset Filters<');
  });
});
