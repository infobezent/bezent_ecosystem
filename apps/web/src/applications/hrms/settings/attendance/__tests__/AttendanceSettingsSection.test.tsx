import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  AttendanceSettingsSection,
  ATTENDANCE_SETTINGS_GROUPS,
} from '../AttendanceSettingsSection';
import { CaptureDevicesTab } from '../tabs/CaptureDevicesTab';
import { LocationSecurityTab } from '../tabs/LocationSecurityTab';
import { PayrollLockingTab } from '../tabs/PayrollLockingTab';
import { AuditHistoryTab } from '../tabs/AuditHistoryTab';

describe('AttendanceSettingsSection on SettingsShell', () => {
  it('defines the 6 rail groups covering all 9 settings categories', () => {
    expect(ATTENDANCE_SETTINGS_GROUPS.map((g) => g.label)).toEqual([
      'General',
      'Policies & Rules',
      'Shifts & Workforce',
      'Capture & Security',
      'Payroll',
      'Compliance',
    ]);
    const allIds = ATTENDANCE_SETTINGS_GROUPS.flatMap((g) => g.items.map((i) => i.id));
    expect(allIds).toEqual([
      'general',
      'policies',
      'regularization',
      'overtime_compoff',
      'shifts',
      'capture_devices',
      'location_security',
      'payroll_locking',
      'audit_history',
    ]);
  });

  it('renders the SettingsShell with breadcrumb and the default General category', () => {
    const html = renderToStaticMarkup(<AttendanceSettingsSection />);

    expect(html).toContain('bezent-settings-shell');
    expect(html).toContain('Attendance');
    expect(html).toContain('Attendance Policies');
    expect(html).toContain('Payroll &amp; Locking');
  });
});

// Zero-CLS regression (AGENTS.md Article 7.3/7.4): each of these tabs used to
// return a page-replacing <LoadingState> while loading, wiping out the card
// header, toolbar and table columns. They must now keep that chrome stable
// and render <TableSkeleton> in place of the table body instead.
describe('Attendance settings tabs keep their page shell stable while loading', () => {
  it('CaptureDevicesTab keeps both card headers and toolbars visible, with skeleton rows', () => {
    const html = renderToStaticMarkup(<CaptureDevicesTab />);

    expect(html).toContain('Hardware Terminals &amp; Biometric Devices');
    expect(html).toContain('Register Terminal');
    expect(html).toContain('Attendance Ingestion &amp; Import Batches');
    expect(html).toContain('Import CSV Data');
    expect(html).toContain('bezent-table-skeleton-body');
    expect(html).not.toContain('Loading Attendance Hardware');
  });

  it('LocationSecurityTab keeps its settings form visible, with the geofence table skeletoned', () => {
    const html = renderToStaticMarkup(<LocationSecurityTab />);

    expect(html).toContain('Allow Web Browser Punch');
    expect(html).toContain('GPS Coordinate Capture');
    expect(html).toContain('bezent-table-skeleton-body');
    expect(html).not.toContain('Loading Attendance Location');
  });

  it('PayrollLockingTab keeps both tables and the cycle-rules form visible, with skeleton rows', () => {
    const html = renderToStaticMarkup(<PayrollLockingTab />);

    expect(html).toContain('Attendance Cycle Type');
    expect(html).toContain('Attendance Periods &amp; Closure Status');
    expect(html).toContain('Payroll Handover Batches');
    expect(html).toContain('bezent-table-skeleton-body');
    expect(html).not.toContain('Loading Attendance Payroll');
  });

  it('AuditHistoryTab keeps the toolbar and category filter visible, with skeleton rows', () => {
    const html = renderToStaticMarkup(<AuditHistoryTab />);

    expect(html).toContain('Configuration Audit Trail');
    expect(html).toContain('All Settings Domains');
    expect(html).toContain('bezent-table-skeleton-body');
    expect(html).not.toContain('Loading Attendance Settings Audit Trail');
  });
});
