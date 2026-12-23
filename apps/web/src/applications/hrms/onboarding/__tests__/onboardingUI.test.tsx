import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { NewHireModal } from '../components/NewHireModal';
import { OnboardingPage } from '../pages/OnboardingPage';
import { EmployeeAdministrationPage } from '../../employee-administration';
import { DocumentsPage } from '../../documents';
import { StandaloneUtilityLayout } from '../../../../app/router/StandaloneUtilityLayout';
import { appRoutes } from '../../../../app/router/AppRouter';
import { RequireAuth } from '../../../../platform/auth';
import { hrmsRoutes } from '../../routes/hrmsRoutes';
import { EmployeeRegistrationPage } from '../pages/EmployeeRegistrationPage';
import { EmployeeRegistration } from '../components/EmployeeRegistration';
import { RegistrationConfigProvider } from '../registration/registrationConfig';
import { defaultRegistrationConfiguration } from './registrationConfigFixture';
import type { OrganizationMasters } from '../api/onboardingApi';

const mockMasters: OrganizationMasters = {
  company: { id: 'comp_01', name: 'BEZENT Demo Pvt Ltd', code: 'BEZENT_DEMO' },
  departments: [
    { id: 'dept_01', name: 'Engineering', code: 'ENG' },
    { id: 'dept_02', name: 'Human Resources', code: 'HR' },
  ],
  designations: [
    { id: 'desig_01', name: 'Software Engineer', code: 'SE' },
    { id: 'desig_02', name: 'Senior HR Specialist', code: 'SHR' },
  ],
  locations: [
    { id: 'loc_01', name: 'Chennai (HQ)', code: 'CHN', city: 'Chennai', country: 'India' },
    { id: 'loc_02', name: 'Bengaluru', code: 'BLR', city: 'Bengaluru', country: 'India' },
  ],
};

describe('HRMS Onboarding UI Components & Pages', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('NewHireModal renders nothing when isOpen is false', () => {
    const html = renderToStaticMarkup(
      <NewHireModal
        isOpen={false}
        onClose={() => {}}
        masters={mockMasters}
        onSubmit={async () => {}}
      />,
    );
    expect(html).toBe('');
  });

  it('NewHireModal renders complete modal structure when isOpen is true', () => {
    const html = renderToStaticMarkup(
      <NewHireModal
        isOpen={true}
        onClose={() => {}}
        masters={mockMasters}
        onSubmit={async () => {}}
      />,
    );

    expect(html).toContain('Add New Hire');
    expect(html).toContain('Personal Details');
    expect(html).toContain('Employment Details');
    expect(html).toContain('BEZENT Demo Pvt Ltd');
    expect(html).toContain('Engineering');
    expect(html).toContain('Software Engineer');
    expect(html).toContain('Chennai (HQ)');
    expect(html).toContain('Joining Date');
    expect(html).toContain('Employment Type');
    expect(html).toContain('Create New Hire');
  });

  it('OnboardingPage renders header, description, add button, and real metrics', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <OnboardingPage />
      </MemoryRouter>,
    );

    // Header
    expect(html).toContain('Onboarding');
    expect(html).toContain('Manage new hires from pre-joining through employee creation.');
    expect(html).toContain('Add New Hire');

    // Onboarding KPI summary cards (matching Job Openings design)
    expect(html).toContain('Total New Hires');
    expect(html).toContain('Onboarding in Progress');
    expect(html).toContain('Completed Onboarding');
    expect(html).toContain('Withdrawn');

    // Stage Filter Tabs
    expect(html).toContain('All');
    expect(html).toContain('Preboarding');
    expect(html).toContain('Documents');
    expect(html).toContain('Completed');

    // Search
    expect(html).toContain('Search by name, email, department...');

    // No localStorage drafts or fake progress
    expect(html).not.toContain('View Drafts');
    expect(html).not.toContain('35%');
    expect(html).not.toContain('60%');
    expect(html).not.toContain('90%');
  });

  it('hrmsRoutes routes administration/onboarding to OnboardingPage', () => {
    const basePathRoute = hrmsRoutes[0];
    expect(basePathRoute).toBeDefined();

    const onboardingRoute = basePathRoute?.children?.find(
      (r) => r.path === 'administration/onboarding',
    );
    expect(onboardingRoute).toBeDefined();
    expect(onboardingRoute?.element).toBeDefined();

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <OnboardingPage title="Onboarding" />
      </MemoryRouter>,
    );
    expect(html).toContain('Onboarding');
    expect(html).toContain('Manage new hires from pre-joining through employee creation.');
    expect(html).toContain('Add New Hire');
    expect(html).toContain('New Hires');
  });

  it('routes /hrms/administration/onboarding/registration to StandaloneUtilityLayout with EmployeeRegistrationPage', () => {
    // The standalone workspace requires a signed-in session (ADR-018).
    const standaloneRoute = appRoutes.find((r) => {
      const element = r.element as
        React.ReactElement<{ children?: React.ReactElement }> | undefined;
      return (
        element?.type === RequireAuth && element.props.children?.type === StandaloneUtilityLayout
      );
    });
    expect(standaloneRoute).toBeDefined();
    const registrationRoute = standaloneRoute?.children?.find(
      (r) => r.path === '/hrms/administration/onboarding/registration',
    );
    expect(registrationRoute).toBeDefined();
    expect(registrationRoute?.element).toBeDefined();

    // The page first loads the company's resolved Registration configuration.
    expect(
      renderToStaticMarkup(
        <MemoryRouter>
          <EmployeeRegistrationPage />
        </MemoryRouter>,
      ),
    ).toContain('Loading employee registration');

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <RegistrationConfigProvider configuration={defaultRegistrationConfiguration}>
          <EmployeeRegistration onCancel={() => {}} initialDraft={null} />
        </RegistrationConfigProvider>
      </MemoryRouter>,
    );
    // Dedicated flush workspace structure & tokens — no padded Page wrapper
    expect(html).not.toContain('bezent-page--max-width');
    expect(html).toContain('bezent-page-header');
    expect(html).toContain('Employee Registration');

    // 6 JourneyNav Steps (Working Hours, Skills, Emergency Contact, and Online Access removed)
    expect(html).toContain('General');
    expect(html).toContain('Personal Information');
    expect(html).toContain('Onboarding');
    expect(html).not.toContain('Skills');
    expect(html).not.toContain('Emergency Contact');
    expect(html).toContain('Accounts');
    expect(html).not.toContain('Online Access');
    expect(html).not.toContain('Working Hours');
    expect(html).toContain('Documents');
    expect(html).toContain('Review');

    // Action buttons
    expect(html).toContain('Save Draft');
    expect(html).toContain('Cancel');
    expect(html).toContain('Save &amp; Next →');
    expect(html).toContain('Close registration');
  });

  it('routes /hrms/workforce/onboarding/registration to StandaloneUtilityLayout with EmployeeRegistrationPage', () => {
    const standaloneRoute = appRoutes.find((r) => {
      const element = r.element as
        React.ReactElement<{ children?: React.ReactElement }> | undefined;
      return (
        element?.type === RequireAuth && element.props.children?.type === StandaloneUtilityLayout
      );
    });
    expect(standaloneRoute).toBeDefined();

    const canonicalRoute = standaloneRoute?.children?.find(
      (r) => r.path === '/hrms/workforce/onboarding/registration',
    );
    expect(canonicalRoute).toBeDefined();
    expect(canonicalRoute?.element).toBeDefined();

    const caseRoute = standaloneRoute?.children?.find(
      (r) => r.path === '/hrms/workforce/onboarding/registration/:caseId',
    );
    expect(caseRoute).toBeDefined();
    expect(caseRoute?.element).toBeDefined();

    // Verify ShellLayout's hrmsRoutes does NOT contain registration
    const basePathRoute = hrmsRoutes[0];
    const leakedRegistration = basePathRoute?.children?.find((r) =>
      r.path?.includes('registration'),
    );
    expect(leakedRegistration).toBeUndefined();
  });

  it('hrmsRoutes routes administration/employee-administration to Employee Administration', () => {
    const basePathRoute = hrmsRoutes[0];
    const empAdminRoute = basePathRoute?.children?.find(
      (r) => r.path === 'administration/employee-administration',
    );
    expect(empAdminRoute).toBeDefined();
    expect(empAdminRoute?.element).toBeDefined();

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <EmployeeAdministrationPage
          title="Employee Administration"
          subtitle="Manage employee changes, confirmations, transfers and employment actions."
          defaultCategory="all"
        />
      </MemoryRouter>,
    );
    expect(html).toContain('Employee Administration');
    expect(html).toContain('New Employee Action');
    expect(html).not.toContain('Add New Hire');
  });

  it('hrmsRoutes routes administration/documents to Documents destination', () => {
    const basePathRoute = hrmsRoutes[0];
    const docsRoute = basePathRoute?.children?.find((r) => r.path === 'administration/documents');
    expect(docsRoute).toBeDefined();
    expect(docsRoute?.element).toBeDefined();

    const html = renderToStaticMarkup(
      <MemoryRouter>
        <DocumentsPage />
      </MemoryRouter>,
    );
    expect(html).toContain('Documents');
    expect(html).toContain('Manage, verify and monitor employee documents.');
  });
});
