import { Navigate, Outlet, type RouteObject } from 'react-router-dom';
import { useAuth } from '../../../../platform/auth';
import { landingPath } from '../../../../platform/auth/landing';
import { LoadingState } from '../../../../design-system/components';
import { lazyRoute } from '../../../../shared/utils/lazyRoute';

export const ESS_BASE_PATH = '/ess';
export const ESS_DEFAULT_DESTINATION_ID = 'dashboard';

/**
 * ESS workspace guard (layout route).
 * Requires an authenticated user whose active company grants the `ess` workspace
 * (i.e. there is a linked, active Employee record — server-resolved).
 *
 * Users without ESS eligibility are redirected to their correct workspace
 * (e.g. an HR Manager goes to /hrms/dashboard). This is UX-layer gating;
 * the backend enforces eligibility on every /api/v1/ess route via requireEssAuth.
 */
export function RequireEssWorkspace() {
  const { status, access, activeCompany } = useAuth();

  if (status === 'loading') {
    return <LoadingState label="Verifying access…" fill />;
  }

  if (status !== 'authenticated' || !access) {
    return <Navigate to="/login" replace />;
  }

  // The server places 'ess' in workspaces only when essEligible is true
  // (linked, active Employee record). Check the server-resolved flag directly.
  const hasEssAccess = activeCompany?.workspaces.includes('ess') ?? false;

  if (!hasEssAccess) {
    return <Navigate to={landingPath(access)} replace />;
  }

  return <Outlet />;
}

const basePath = ESS_BASE_PATH.replace(/^\//, '');

export const essRoutes: RouteObject[] = [
  {
    path: basePath,
    element: <RequireEssWorkspace />,
    children: [
      {
        index: true,
        element: <Navigate to={`${ESS_BASE_PATH}/dashboard`} replace />,
      },
      {
        path: 'dashboard',
        element: lazyRoute(() => import('../pages/EssDashboardPage'), 'EssDashboardPage'),
      },
      {
        path: 'profile',
        element: lazyRoute(() => import('../pages/EssProfilePage'), 'EssProfilePage'),
      },
      {
        path: 'attendance',
        element: lazyRoute(() => import('../pages/EssAttendancePage'), 'EssAttendancePage'),
      },
      {
        path: 'leave',
        element: lazyRoute(() => import('../pages/EssLeavePage'), 'EssLeavePage'),
      },
      {
        path: 'leave/calendar',
        element: lazyRoute(() => import('../pages/EssLeaveCalendarPage'), 'EssLeaveCalendarPage'),
      },
      {
        path: 'leave/team',
        element: lazyRoute(
          () => import('../pages/EssTeamLeaveCalendarPage'),
          'EssTeamLeaveCalendarPage',
        ),
      },
      {
        path: 'timesheets',
        element: lazyRoute(() => import('../pages/EssTimesheetsPage'), 'EssTimesheetsPage'),
      },
      {
        path: 'documents',
        element: lazyRoute(() => import('../pages/EssDocumentsPage'), 'EssDocumentsPage'),
      },
      {
        path: 'requests',
        element: lazyRoute(() => import('../pages/EssRequestsPage'), 'EssRequestsPage'),
      },
      {
        path: 'payslips',
        element: lazyRoute(() => import('../pages/EssPayslipsPage'), 'EssPayslipsPage'),
      },
      {
        path: 'tasks',
        element: lazyRoute(() => import('../pages/EssTasksPage'), 'EssTasksPage'),
      },
      {
        path: 'notifications',
        element: lazyRoute(() => import('../pages/EssNotificationsPage'), 'EssNotificationsPage'),
      },
    ],
  },
];
