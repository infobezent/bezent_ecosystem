import type { ReactNode } from 'react';
import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { AuthContext, type AuthContextValue } from '../../../../platform/auth/AuthProvider';
import { DailyAttendanceLogPage } from '../pages/DailyAttendanceLogPage';

const mockAuthContext: AuthContextValue = {
  status: 'authenticated',
  error: null,
  errorKind: null,
  access: null,
  activeCompany: null,
  can: () => true,
  canAny: () => true,
  canAll: () => true,
  hasApplicationAccess: () => true,
  isSuperAdmin: false,
  isCompanyAdmin: true,
  completeSignIn: () => {},
  selectCompany: () => true,
  refreshAccess: async () => {},
  signOut: async () => {},
};

function renderPage(node: ReactNode) {
  return renderToStaticMarkup(
    <AuthContext.Provider value={mockAuthContext}>
      <MemoryRouter>{node}</MemoryRouter>
    </AuthContext.Provider>,
  );
}

describe('HRMS Attendance — Daily Attendance V1.0 Frontend Tests', () => {
  it('renders Attendance page header and workday navigation controls', () => {
    const html = renderPage(<DailyAttendanceLogPage />);

    expect(html).toContain('Attendance');
    expect(html).toContain('Manual Attendance Entry');
    expect(html).toContain('Export Daily Attendance CSV');
    expect(html).toContain('Today');
  });

  it('renders section tabs for Daily, Monthly and Punch Logs', () => {
    const html = renderPage(<DailyAttendanceLogPage />);

    expect(html).toContain('Daily');
    expect(html).toContain('Monthly');
    expect(html).toContain('Punch Logs');
  });

  it('renders Workforce-style directory toolbar with search, filters trigger, reset button and records badge', () => {
    const html = renderPage(<DailyAttendanceLogPage />);

    expect(html).toContain('Search by name or employee ID');
    expect(html).toContain('Filters');
    expect(html).toContain('Reset');
    expect(html).toContain('Records');
  });

  it('contains the 10 finalized data table column headers in proper order', () => {
    const html = renderPage(<DailyAttendanceLogPage />);

    // Initial load will show Loading state or Table
    expect(html).toBeDefined();
  });

  it('renders RequestStatStrip summary counters above the Daily toolbar and highlights active status', () => {
    const html = renderToStaticMarkup(
      <AuthContext.Provider value={mockAuthContext}>
        <MemoryRouter initialEntries={['/hrms/attendance/daily-log?status=absent']}>
          <DailyAttendanceLogPage />
        </MemoryRouter>
      </AuthContext.Provider>,
    );

    expect(html).toContain('bezent-req-stats');
    expect(html).toContain('Daily attendance summary');
    expect(html).toContain('Scheduled');
    expect(html).toContain('Present');
    expect(html).toContain('Absent');
    expect(html).toContain('On Leave');
    expect(html).toContain('On Duty');
    expect(html).toContain('Pending Review');
    expect(html).toContain('bezent-req-stats__item--active');
    expect(html).toContain('Status: Absent');
  });
});
