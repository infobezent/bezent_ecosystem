import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { OrganizationSection } from '../components/ProfileSections';
import { PositionPlacementInlineForm } from '../components/ProfileSectionInlineForms';
import type { EmployeeRecord } from '../api/employeesApi';

function makeEmployee(overrides: Partial<EmployeeRecord> = {}): EmployeeRecord {
  return {
    id: 'emp_001',
    employeeNumber: 'EMP-001',
    firstName: 'Arjun',
    lastName: 'Kumar',
    email: 'arjun.k@bezent.com',
    phone: '+91 98765 43210',
    joiningDate: '2026-01-15',
    confirmedJoiningDate: null,
    probationEndDate: null,
    departmentId: 'dept_eng',
    departmentName: 'Engineering',
    designationId: 'desig_swe',
    designationName: 'Software Engineer',
    locationId: 'loc_chn',
    locationName: 'Chennai - Main Office',
    reportingManagerId: 'emp_mgr',
    reportingManagerName: 'Kavya Iyer',
    employmentType: 'full_time',
    employmentStatus: 'active',
    sourceOfHire: 'direct_applicant',
    referralCode: null,
    referredByEmployeeId: null,
    noticePeriodDays: 30,
    contractEndDate: null,
    userId: 'usr_001',
    createdAt: '2026-01-15T00:00:00Z',
    updatedAt: '2026-01-15T00:00:00Z',
    ...overrides,
  } as EmployeeRecord;
}

describe('Position & Placement — OrganizationSection', () => {
  it('shows pencil edit icon beside Initiate Transfer when canEdit is true', () => {
    const html = renderToStaticMarkup(
      <OrganizationSection
        employee={makeEmployee()}
        canEdit={true}
        onOpenEmployee={vi.fn()}
        onNavigateWorkflow={vi.fn()}
      />,
    );

    expect(html).toContain('Position &amp; Placement');
    expect(html).toContain('aria-label="Edit position and placement"');
    expect(html).not.toContain('Edit Details');
    expect(html).toContain('Initiate Transfer');
    expect(html).toContain('Engineering');
    expect(html).toContain('Software Engineer');
    expect(html).toContain('Chennai - Main Office');
    expect(html).toContain('Kavya Iyer');
  });

  it('hides pencil edit icon when canEdit is false while preserving Initiate Transfer', () => {
    const html = renderToStaticMarkup(
      <OrganizationSection
        employee={makeEmployee()}
        canEdit={false}
        onOpenEmployee={vi.fn()}
        onNavigateWorkflow={vi.fn()}
      />,
    );

    expect(html).not.toContain('aria-label="Edit position and placement"');
    expect(html).toContain('Initiate Transfer');
  });
});

describe('PositionPlacementInlineForm', () => {
  it('renders Department, Designation, Work Location, and searchable Reporting Manager fields with Save Changes and Cancel', () => {
    const html = renderToStaticMarkup(
      <PositionPlacementInlineForm
        employee={makeEmployee()}
        onCancel={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(html).toContain('Department');
    expect(html).toContain('Designation');
    expect(html).toContain('Work Location');
    expect(html).toContain('Reporting Manager');
    expect(html).toContain('Search manager by name or ID...');
    expect(html).toContain('Save Changes');
    expect(html).toContain('Cancel');
  });
});
