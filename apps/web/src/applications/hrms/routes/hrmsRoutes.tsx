import { useEffect } from 'react';
import { Navigate, Outlet, type RouteObject } from 'react-router-dom';
import { hrmsNavigation } from '../navigation';
import { prefetchWorkforceOverview } from '../overview/api/workforceOverviewCache';
import { ModulePlaceholder } from '../pages/ModulePlaceholder';
import { EMPLOYEES_PATH } from '../employees/model/employeeModel';
import { destinationPath } from '../../../shared/utils/navigation';
import { lazyRoute } from '../../../shared/utils/lazyRoute';
import { useAuth } from '../../../platform/auth';
import { landingPath } from '../../../platform/auth/landing';
import { LoadingState } from '../../../design-system/components';

export const HRMS_BASE_PATH = '/hrms';
export const HRMS_DEFAULT_DESTINATION_ID = 'dashboard';

const APPLICATION = 'HRMS';

/**
 * HRMS workspace guard (layout route). Requires the user to hold the `hrms`
 * workspace (i.e. at least one HRMS admin permission resolved by the server).
 *
 * An Employee whose only workspace is `ess` is redirected to their authorized
 * landing path. This is UX-layer gating; the backend enforces the same boundary
 * via requireApplicationAccess('hrms', 'hrms') on every /api/v1/hrms route.
 */
export function RequireHrmsWorkspace() {
  const { status, access, activeCompany } = useAuth();
  const hasHrmsWorkspace = activeCompany?.workspaces.includes('hrms') ?? false;
  const activeCompanyId = activeCompany?.companyId;

  useEffect(() => {
    if (status === 'authenticated' && hasHrmsWorkspace && activeCompanyId) {
      prefetchWorkforceOverview(activeCompanyId);
    }
  }, [status, hasHrmsWorkspace, activeCompanyId]);

  if (status === 'loading') {
    return <LoadingState label="Verifying access…" fill />;
  }

  // Not authenticated at all — RequireAuth (parent) will handle this,
  // but guard defensively here too.
  if (status !== 'authenticated' || !access) {
    return <Navigate to="/login" replace />;
  }

  if (!hasHrmsWorkspace) {
    // Redirect to the correct workspace for this user (e.g. /ess for an Employee).
    return <Navigate to={landingPath(access)} replace />;
  }

  // Render children via React Router's Outlet (layout route pattern).
  return <Outlet />;
}

/**
 * HRMS routes, generated from the ONE canonical navigation catalog — there
 * is no separate route map to keep in sync.
 *
 * Workforce maps:
 * - overview -> Workforce Overview placeholder
 * - employees -> canonical Employee Directory; employees/:employeeId -> canonical Employee Profile
 * - onboarding -> Direct Employee Registration and onboarding pipeline workspace
 * - transfers -> Employee Administration action queue filtered to Transfers
 * - promotions -> Employee Administration action queue filtered to Job Changes / Promotions
 * - offboarding -> Employee Administration action queue filtered to Separations / Offboarding
 * - records -> Documents main page (canonical workforce documents & records)
 *
 * Backward-compatible aliases ensure legacy `/hrms/administration/*`, `/hrms/onboarding`,
 * and `/hrms/administrative` deep links resolve.
 */
const basePath = HRMS_BASE_PATH.replace(/^\//, '');
const defaultDestination = hrmsNavigation.destinations.find(
  (d) => d.id === HRMS_DEFAULT_DESTINATION_ID,
)!;

export const hrmsRoutes: RouteObject[] = [
  {
    path: basePath,
    element: <RequireHrmsWorkspace />,
    children: [
      {
        index: true,
        element: <Navigate to={destinationPath(HRMS_BASE_PATH, defaultDestination)} replace />,
      },
      ...hrmsNavigation.destinations.flatMap((destination): RouteObject[] => {
        const isWorkforce = destination.id === 'workforce';
        const isSettings = destination.id === 'settings';
        const isAttendance = destination.id === 'attendance';
        const isRecruitment = destination.id === 'recruitment';
        const isLeave = destination.id === 'leave';
        const isShifts = destination.id === 'shifts';
        // Workforce, Attendance, Recruitment, and Leave land on Overview.
        return [
          {
            path: destination.segment,
            element: isWorkforce ? (
              <Navigate to="/hrms/workforce/overview" replace />
            ) : isSettings ? (
              lazyRoute(() => import('../settings'), 'SettingsPage')
            ) : isAttendance ? (
              <Navigate to="/hrms/attendance/overview" replace />
            ) : isRecruitment ? (
              <Navigate to="/hrms/recruitment/overview" replace />
            ) : isLeave ? (
              <Navigate to="/hrms/leave/overview" replace />
            ) : isShifts ? (
              lazyRoute(() => import('../shifts/pages/ShiftsPage'), 'ShiftsPage')
            ) : (
              <ModulePlaceholder
                application={APPLICATION}
                destinationId={destination.id}
                title={destination.label}
              />
            ),
          },
          ...(destination.children ?? []).map((child): RouteObject => ({
            path: `${destination.segment}/${child.id}`,
            element:
              isWorkforce && child.id === 'overview' ? (
                lazyRoute(() => import('../overview'), 'WorkforceOverviewPage')
              ) : isWorkforce && child.id === 'employees' ? (
                lazyRoute(() => import('../employees'), 'EmployeeDirectoryPage')
              ) : isWorkforce && child.id === 'onboarding' ? (
                lazyRoute(() => import('../onboarding'), 'OnboardingPage', {
                  title: 'Onboarding',
                })
              ) : isWorkforce && child.id === 'transfers' ? (
                lazyRoute(() => import('../transfers'), 'TransfersPage')
              ) : isWorkforce && child.id === 'promotions' ? (
                lazyRoute(() => import('../promotions'), 'PromotionsPage')
              ) : isWorkforce && child.id === 'offboarding' ? (
                lazyRoute(() => import('../offboarding'), 'OffboardingPage')
              ) : isWorkforce && child.id === 'records' ? (
                lazyRoute(() => import('../records'), 'RecordsPage')
              ) : isSettings ? (
                lazyRoute(() => import('../settings'), 'SettingsPage')
              ) : isAttendance && child.id === 'overview' ? (
                lazyRoute(() => import('../attendance'), 'AttendanceOverviewPage')
              ) : isAttendance && child.id === 'daily-log' ? (
                lazyRoute(() => import('../attendance'), 'DailyAttendanceLogPage')
              ) : isAttendance && child.id === 'regularization' ? (
                lazyRoute(() => import('../attendance'), 'AttendanceRegularizationPage')
              ) : isAttendance && child.id === 'exceptions' ? (
                lazyRoute(() => import('../attendance'), 'AttendanceExceptionsPage')
              ) : isAttendance && child.id === 'reports' ? (
                lazyRoute(() => import('../attendance'), 'AttendanceReportsPage')
              ) : isRecruitment && child.id === 'overview' ? (
                lazyRoute(
                  () => import('../recruitment/pages/HiringOverviewPage'),
                  'HiringOverviewPage',
                )
              ) : isRecruitment && child.id === 'job-openings' ? (
                lazyRoute(() => import('../recruitment/pages/JobOpeningsPage'), 'JobOpeningsPage')
              ) : isRecruitment && child.id === 'candidates' ? (
                lazyRoute(() => import('../recruitment/pages/CandidatesPage'), 'CandidatesPage')
              ) : isRecruitment && child.id === 'interviews' ? (
                lazyRoute(() => import('../recruitment/pages/InterviewsPage'), 'InterviewsPage')
              ) : isRecruitment && child.id === 'offers' ? (
                lazyRoute(() => import('../recruitment/pages/OffersPage'), 'OffersPage')
              ) : isRecruitment && child.id === 'reports' ? (
                lazyRoute(
                  () => import('../recruitment/pages/HiringReportsPage'),
                  'HiringReportsPage',
                )
              ) : isLeave && child.id === 'overview' ? (
                lazyRoute(() => import('../leave'), 'LeaveOverviewPage')
              ) : isLeave && child.id === 'requests' ? (
                lazyRoute(() => import('../leave'), 'LeaveRequestsPage')
              ) : isLeave && child.id === 'calendar' ? (
                lazyRoute(() => import('../leave'), 'LeaveTeamCalendarPage')
              ) : isLeave && child.id === 'balances' ? (
                lazyRoute(() => import('../leave'), 'LeaveBalancesPage')
              ) : isLeave && child.id === 'reports' ? (
                lazyRoute(() => import('../leave'), 'LeaveReportsPage')
              ) : (
                <ModulePlaceholder
                  application={APPLICATION}
                  destinationId={destination.id}
                  title={destination.label}
                  section={child.label}
                  sectionId={child.id}
                />
              ),
          })),
        ];
      }),
      // Legacy attendance policy path redirected to HR Settings -> Attendance
      {
        path: 'attendance/policies',
        element: <Navigate to="/hrms/settings?module=attendance" replace />,
      },
      // Recruitment sub-nav consolidation (9 -> 5 flyout items): pipeline,
      // assessments, talent-pool and onboarding-handoff are no longer entries
      // in hrmsNavigation's recruitment.children (so the flyout groups them
      // under the "Job Openings" / "Candidates" / "Interviews" / "Offers" hubs
      // — see RecruitmentSectionTabs), but their routes and page components
      // are unchanged.
      {
        path: 'recruitment/jobs',
        element: <Navigate to="/hrms/recruitment/job-openings" replace />,
      },
      {
        path: 'recruitment/pipeline',
        element: lazyRoute(
          () => import('../recruitment/pages/HiringPipelinePage'),
          'HiringPipelinePage',
        ),
      },
      {
        path: 'recruitment/assessments',
        element: lazyRoute(() => import('../recruitment/pages/AssessmentsPage'), 'AssessmentsPage'),
      },
      {
        path: 'recruitment/talent-pool',
        element: lazyRoute(() => import('../recruitment/pages/TalentPoolPage'), 'TalentPoolPage'),
      },
      {
        path: 'recruitment/onboarding-handoff',
        element: lazyRoute(
          () => import('../recruitment/pages/OnboardingHandoffPage'),
          'OnboardingHandoffPage',
        ),
      },
      // Attendance sub-nav consolidation (10 -> 5 flyout items): monthly-summary,
      // punch-logs, on-duty, overtime and comp-off are no longer entries in
      // hrmsNavigation's attendance.children (so the flyout groups them under
      // the "Attendance" / "Requests" hubs — see AttendanceSectionTabs), but
      // their routes and page components are unchanged.
      {
        path: 'attendance/monthly-summary',
        element: lazyRoute(() => import('../attendance'), 'MonthlyAttendanceSummaryPage'),
      },
      {
        path: 'attendance/punch-logs',
        element: lazyRoute(() => import('../attendance'), 'PunchLogsPage'),
      },
      {
        path: 'attendance/on-duty',
        element: lazyRoute(() => import('../attendance'), 'AttendanceOnDutyPage'),
      },
      {
        path: 'attendance/overtime',
        element: lazyRoute(() => import('../attendance'), 'AttendanceOvertimePage'),
      },
      {
        path: 'attendance/comp-off',
        element: lazyRoute(() => import('../attendance'), 'AttendanceCompOffPage'),
      },
      // Hub entry points for the "Attendance" and "Requests" nav items.
      {
        path: 'attendance/records',
        element: <Navigate to="/hrms/attendance/daily-log" replace />,
      },
      {
        path: 'attendance/requests',
        element: <Navigate to="/hrms/attendance/regularization" replace />,
      },
      // Leave sub-nav consolidation (8 -> 5 flyout items): approvals, holidays,
      // and year-end are grouped under Requests, Calendar, and Balances tabs,
      // while preserving their direct URLs and bookmarks.
      {
        path: 'leave/approvals',
        element: lazyRoute(() => import('../leave'), 'LeaveApprovalsPage'),
      },
      {
        path: 'leave/holidays',
        element: lazyRoute(() => import('../leave'), 'LeaveHolidayCalendarPage'),
      },
      {
        path: 'leave/year-end',
        element: lazyRoute(() => import('../leave'), 'LeaveYearEndPage'),
      },
      // Bulk Employee Import & History
      {
        path: 'workforce/employees/import',
        element: lazyRoute(() => import('../employees'), 'EmployeeImportPage'),
      },
      {
        path: 'workforce/employees/import/history',
        element: lazyRoute(() => import('../employees'), 'EmployeeImportHistoryPage'),
      },
      // Employee Registration alias (redirects to canonical Workforce / Onboarding / Registration)
      {
        path: 'workforce/employees/register',
        element: <Navigate to="/hrms/workforce/onboarding/registration" replace />,
      },
      // Canonical Employee Profile (under Workforce and legacy Administration)
      {
        path: 'workforce/employees/:employeeId',
        element: lazyRoute(() => import('../employees'), 'EmployeeProfilePage'),
      },
      {
        path: 'administration/employees/:employeeId',
        element: lazyRoute(() => import('../employees'), 'EmployeeProfilePage'),
      },

      {
        path: 'workforce/approvals',
        element: <Navigate to="/hrms/administration/employee-administration" replace />,
      },
      {
        path: 'workforce/employee-administration',
        element: <Navigate to="/hrms/administration/employee-administration" replace />,
      },
      {
        path: 'workforce/career',
        element: <Navigate to="/hrms/workforce/promotions" replace />,
      },
      // Legacy top-level Employees URL (redirects to canonical Workforce / Employees)
      {
        path: 'employees',
        element: <Navigate to={EMPLOYEES_PATH} replace />,
      },

      // Backward-compatible routes for existing Administration & legacy deep links
      {
        path: 'administration',
        element: <Navigate to="/hrms/workforce/overview" replace />,
      },
      {
        path: 'administration/employees',
        element: lazyRoute(() => import('../employees'), 'EmployeeDirectoryPage'),
      },
      {
        path: 'administration/onboarding',
        element: lazyRoute(() => import('../onboarding'), 'OnboardingPage', {
          title: 'Onboarding',
        }),
      },
      {
        path: 'administration/employee-administration',
        element: lazyRoute(
          () => import('../employee-administration'),
          'EmployeeAdministrationPage',
          {
            title: 'Employee Administration',
            subtitle: 'Manage employee changes, confirmations, transfers and employment actions.',
            defaultCategory: 'all',
          },
        ),
      },
      {
        path: 'administration/documents',
        element: lazyRoute(() => import('../documents'), 'DocumentsPage'),
      },
      {
        path: 'administration/*',
        element: <Navigate to="/hrms/workforce/overview" replace />,
      },

      // Backward-compatible routes for existing Onboarding and Administrative URLs
      {
        path: 'onboarding',
        element: lazyRoute(() => import('../onboarding'), 'OnboardingPage', {
          title: 'Onboarding',
        }),
      },
      {
        path: 'onboarding/new-hires',
        element: lazyRoute(() => import('../onboarding'), 'OnboardingPage', {
          title: 'Onboarding',
        }),
      },
      {
        path: 'onboarding/workflow-settings',
        element: lazyRoute(() => import('../settings'), 'SettingsPage'),
      },
      {
        path: 'onboarding/*',
        element: <Navigate to="/hrms/workforce/onboarding" replace />,
      },
      {
        path: 'administrative/employee-administration',
        element: <Navigate to="/hrms/workforce/transfers" replace />,
      },
      {
        path: 'administrative/onboarding',
        element: <Navigate to="/hrms/workforce/onboarding" replace />,
      },
      {
        path: 'administrative/documents',
        element: <Navigate to="/hrms/workforce/records" replace />,
      },
      {
        path: 'administrative/*',
        element: <Navigate to="/hrms/workforce/overview" replace />,
      },
      {
        path: 'settings/forms/:formKey',
        element: lazyRoute(() => import('../settings/forms/FormBuilderPage'), 'FormBuilderPage'),
      },
      {
        path: 'settings/forms',
        element: <Navigate to="/hrms/settings?module=templates" replace />,
      },
      // Organization masters are now owned by Company Administration.
      // These backward-compatible redirects preserve any existing deep links into
      // the old /hrms/settings/organization/* and /hrms/organization/* paths.
      {
        path: 'settings/organization/profile',
        element: <Navigate to="/company-admin/profile" replace />,
      },
      {
        path: 'settings/organization/structure',
        element: <Navigate to="/company-admin/organization/structure" replace />,
      },
      {
        path: 'settings/organization/departments',
        element: <Navigate to="/company-admin/organization/departments" replace />,
      },
      {
        path: 'settings/organization/designations',
        element: (
          <Navigate
            to="/hrms/settings/administration?tab=employee-configuration&sub=designations"
            replace
          />
        ),
      },
      {
        path: 'settings/organization/locations',
        element: <Navigate to="/company-admin/organization/work-locations" replace />,
      },
      {
        path: 'settings/organization/job-levels',
        element: (
          <Navigate
            to="/hrms/settings/administration?tab=employee-configuration&sub=job-levels"
            replace
          />
        ),
      },
      {
        path: 'settings/organization',
        element: <Navigate to="/company-admin/organization" replace />,
      },
      {
        path: 'organization/job-levels',
        element: (
          <Navigate
            to="/hrms/settings/administration?tab=employee-configuration&sub=job-levels"
            replace
          />
        ),
      },
      {
        path: 'organization/locations',
        element: <Navigate to="/company-admin/organization/work-locations" replace />,
      },
      {
        path: 'organization/designations',
        element: (
          <Navigate
            to="/hrms/settings/administration?tab=employee-configuration&sub=designations"
            replace
          />
        ),
      },
      {
        path: 'organization/departments',
        element: <Navigate to="/company-admin/organization/departments" replace />,
      },
      {
        path: 'organization/structure',
        element: <Navigate to="/company-admin/organization/structure" replace />,
      },
      {
        path: 'organization/profile',
        element: <Navigate to="/company-admin/profile" replace />,
      },
      {
        path: 'organization',
        element: <Navigate to="/company-admin/organization" replace />,
      },
      {
        path: '*',
        element: (
          <ModulePlaceholder
            application={APPLICATION}
            homePath={destinationPath(HRMS_BASE_PATH, defaultDestination)}
          />
        ),
      },
    ],
  },
];
