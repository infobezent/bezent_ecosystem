import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ContactDetailsInlineForm } from '../components/ProfileSectionInlineForms';
import type { EmployeeProfile } from '../api/employeesApi';

function makeProfile(email = 'arjun.k@bezent.com'): EmployeeProfile {
  return {
    employee: {
      id: 'emp_001',
      employeeNumber: 'EMP-001',
      firstName: 'Arjun',
      lastName: 'Kumar',
      email,
      phone: '+91 98765 43210',
      joiningDate: '2026-01-15',
      confirmedJoiningDate: null,
      probationEndDate: null,
      departmentId: null,
      departmentName: null,
      designationId: null,
      designationTitle: null,
      locationId: null,
      locationName: null,
      reportingManagerId: null,
      reportingManagerName: null,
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
    },
    personal: {
      personalEmail: 'arjun.personal@example.com',
      workPhone: '+91 98765 43210',
      addressStreet: '42 Compiler Way',
    },
  } as unknown as EmployeeProfile;
}

describe('ContactDetailsInlineForm — Work Email', () => {
  it('renders Work Email as the first editable field populated with the saved company email', () => {
    const html = renderToStaticMarkup(
      <ContactDetailsInlineForm
        profile={makeProfile('emp_convert_mxymkze9@bezent.test')}
        onCancel={vi.fn()}
        onSaved={vi.fn()}
      />,
    );

    expect(html).toContain('Work Email');
    expect(html).toContain('value="emp_convert_mxymkze9@bezent.test"');
    const workEmailIdx = html.indexOf('Work Email');
    const workPhoneIdx = html.indexOf('Work Phone / Mobile');
    expect(workEmailIdx).toBeGreaterThan(-1);
    expect(workPhoneIdx).toBeGreaterThan(workEmailIdx);
  });
});
