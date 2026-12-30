import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Page,
  Skeleton,
  Stack,
} from '../../../../design-system/components';
import { useOptionalAuth } from '../../../../platform/auth';
import { EmployeesApiError, fetchEmployeeProfile, type EmployeeProfile } from '../api/employeesApi';
import {
  fetchEmployeeActions,
  type EmployeeActionListItem,
  type EmployeeActionType,
} from '../../employee-administration/api/employeeAdministrationApi';
import { EmployeeActionDetailModal } from '../../employee-administration/components/EmployeeActionDetailModal';
import { NewEmployeeActionModal } from '../../employee-administration/components/NewEmployeeActionModal';
import { fetchDocuments, type EmployeeDocument } from '../../documents/api/documentsApi';
import { DocumentDetailModal } from '../../documents/components/DocumentDetail';
import { EMPLOYEES_PATH, employeeProfilePath } from '../model/employeeModel';
import {
  EmployeeProfileView,
  isProfileTab,
  type ProfileTabId,
} from '../components/EmployeeProfileView';
import { EmploymentHistory } from '../components/EmploymentHistory';

const HISTORY_PAGE_SIZE = 20;
const DOCUMENTS_PAGE_SIZE = 20;

type ProfileState =
  | { status: 'loading' }
  | { status: 'ready'; profile: EmployeeProfile }
  | { status: 'not-found' }
  | { status: 'error'; error: string };

interface HistoryState {
  status: 'loading' | 'error' | 'ready';
  actions: EmployeeActionListItem[];
  page: number;
  hasMore: boolean;
  loadingMore: boolean;
  error: string | null;
}

interface DocumentsState {
  status: 'loading' | 'error' | 'ready';
  documents: EmployeeDocument[];
  page: number;
  hasMore: boolean;
  loadingMore: boolean;
  error: string | null;
}

function todayIsoDate(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

/**
 * Route: /hrms/workforce/employees/:employeeId (and legacy /hrms/administration/employees/:employeeId)
 * Canonical Employee Profile Workspace View.
 */
export function EmployeeProfilePage() {
  const { employeeId } = useParams<{ employeeId: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const auth = useOptionalAuth();
  const canEdit = auth ? auth.can('hrms.employees.edit') : true;
  const canViewPayroll = auth ? auth.can('hrms.payroll.view') : true;
  const canViewDocuments = auth ? auth.can('hrms.documents.view') : true;
  const canViewAttendance = auth ? auth.can('hrms.attendance.view') : true;
  const canManageActions = auth
    ? auth.can('hrms.administration.view') || auth.can('hrms.employees.edit')
    : true;
  // Changing a shift lists the shift templates, so it needs both permissions.
  const canChangeShift = auth
    ? auth.can('hrms.shift_assignments.manage') && auth.can('hrms.shifts.view')
    : true;

  const requestedTab = searchParams.get('tab');
  const activeTab: ProfileTabId = isProfileTab(requestedTab) ? requestedTab : 'overview';

  const [state, setState] = useState<ProfileState>({ status: 'loading' });

  // History state
  const [history, setHistory] = useState<HistoryState>({
    status: 'loading',
    actions: [],
    page: 1,
    hasMore: false,
    loadingMore: false,
    error: null,
  });
  const [openActionId, setOpenActionId] = useState<string | null>(null);
  const [newActionType, setNewActionType] = useState<EmployeeActionType | null>(null);

  // Documents state
  const [documentsState, setDocumentsState] = useState<DocumentsState>({
    status: 'loading',
    documents: [],
    page: 1,
    hasMore: false,
    loadingMore: false,
    error: null,
  });
  const [openDocId, setOpenDocId] = useState<string | null>(null);

  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((key) => key + 1), []);

  // Fetch Core Profile
  useEffect(() => {
    if (!employeeId) return;
    let active = true;
    setState({ status: 'loading' });

    fetchEmployeeProfile(employeeId)
      .then((profile) => {
        if (!active) return;
        setState({ status: 'ready', profile });
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof EmployeesApiError && err.status === 404) {
          setState({ status: 'not-found' });
        } else {
          setState({
            status: 'error',
            error: err instanceof Error ? err.message : 'Failed to load employee profile',
          });
        }
      });

    return () => {
      active = false;
    };
  }, [employeeId, reloadKey]);

  // Fetch Employment history
  useEffect(() => {
    if (!employeeId) return;
    let active = true;
    setHistory((prev) => ({ ...prev, status: 'loading', error: null }));

    fetchEmployeeActions({ employeeId, page: 1, pageSize: HISTORY_PAGE_SIZE })
      .then(
        (res) =>
          active &&
          setHistory({
            status: 'ready',
            actions: res.data,
            page: 1,
            hasMore: res.pagination.page < res.pagination.totalPages,
            loadingMore: false,
            error: null,
          }),
      )
      .catch((err: unknown) => {
        if (!active) return;
        setHistory({
          status: 'error',
          actions: [],
          page: 1,
          hasMore: false,
          loadingMore: false,
          error: err instanceof Error ? err.message : 'Failed to load employment history',
        });
      });

    return () => {
      active = false;
    };
  }, [employeeId, reloadKey]);

  // Fetch Documents (only when authorized to view employee documents)
  useEffect(() => {
    if (!employeeId || !canViewDocuments) {
      setDocumentsState({
        status: 'ready',
        documents: [],
        page: 1,
        hasMore: false,
        loadingMore: false,
        error: null,
      });
      return;
    }
    let active = true;
    setDocumentsState((prev) => ({ ...prev, status: 'loading', error: null }));

    fetchDocuments({ employeeId, page: 1, pageSize: DOCUMENTS_PAGE_SIZE })
      .then(
        (res) =>
          active &&
          setDocumentsState({
            status: 'ready',
            documents: res.data,
            page: 1,
            hasMore: res.pagination.page < res.pagination.totalPages,
            loadingMore: false,
            error: null,
          }),
      )
      .catch((err: unknown) => {
        if (!active) return;
        setDocumentsState({
          status: 'error',
          documents: [],
          page: 1,
          hasMore: false,
          loadingMore: false,
          error: err instanceof Error ? err.message : 'Failed to load employee documents',
        });
      });

    return () => {
      active = false;
    };
  }, [employeeId, canViewDocuments, reloadKey]);

  // Keep legacy deep-link scroll clean without forcing vertical stack jumps
  useEffect(() => {
    if (state.status !== 'ready') return;
    if (requestedTab && !isProfileTab(requestedTab)) {
      setSearchParams({}, { replace: true });
    }
  }, [state.status, requestedTab, setSearchParams]);

  const backToDirectory = () => {
    navigate(EMPLOYEES_PATH);
  };

  const openEmployee = (id: string) => navigate(employeeProfilePath(id));

  const changeTab = (tab: ProfileTabId) => {
    setSearchParams(tab === 'overview' ? {} : { tab });
  };

  const handleStartEdit = () => {
    if (!canEdit || !employeeId) return;
    navigate(`/hrms/workforce/employees/${encodeURIComponent(employeeId)}/edit`);
  };

  const handleLoadMoreHistory = useCallback(() => {
    if (!employeeId || history.loadingMore || !history.hasMore) return;
    const nextPage = history.page + 1;
    setHistory((prev) => ({ ...prev, loadingMore: true }));
    fetchEmployeeActions({ employeeId, page: nextPage, pageSize: HISTORY_PAGE_SIZE })
      .then((res) => {
        setHistory((prev) => ({
          ...prev,
          actions: [...prev.actions, ...res.data],
          page: nextPage,
          hasMore: res.pagination.page < res.pagination.totalPages,
          loadingMore: false,
        }));
      })
      .catch(() => {
        setHistory((prev) => ({ ...prev, loadingMore: false }));
      });
  }, [employeeId, history.loadingMore, history.hasMore, history.page]);

  const handleLoadMoreDocuments = useCallback(() => {
    if (!employeeId || !canViewDocuments || documentsState.loadingMore || !documentsState.hasMore) {
      return;
    }
    const nextPage = documentsState.page + 1;
    setDocumentsState((prev) => ({ ...prev, loadingMore: true }));
    fetchDocuments({ employeeId, page: nextPage, pageSize: DOCUMENTS_PAGE_SIZE })
      .then((res) => {
        setDocumentsState((prev) => ({
          ...prev,
          documents: [...prev.documents, ...res.data],
          page: nextPage,
          hasMore: res.pagination.page < res.pagination.totalPages,
          loadingMore: false,
        }));
      })
      .catch(() => {
        setDocumentsState((prev) => ({ ...prev, loadingMore: false }));
      });
  }, [
    employeeId,
    canViewDocuments,
    documentsState.loadingMore,
    documentsState.hasMore,
    documentsState.page,
  ]);

  return (
    <Page maxWidth="full" gap="lg" className="bezent-employee-profile-page">
      {state.status === 'loading' && (
        <Stack gap="lg" aria-label="Loading employee profile">
          <Card padding="lg">
            <Stack gap="md">
              <Skeleton width="40%" height="28px" />
              <Skeleton width="65%" height="16px" />
              <Skeleton width="100%" height="44px" />
            </Stack>
          </Card>
          <Card padding="lg">
            <Stack gap="sm">
              <Skeleton width="30%" height="20px" />
              <Skeleton width="100%" height="120px" />
            </Stack>
          </Card>
        </Stack>
      )}

      {state.status === 'error' && (
        <Stack gap="sm" align="start">
          <Alert variant="error" title="The employee could not be loaded">
            {state.error}
          </Alert>
          <Button variant="outline" size="sm" onClick={reload}>
            Retry
          </Button>
        </Stack>
      )}

      {state.status === 'not-found' && (
        <EmptyState
          size="compact"
          variant="employees"
          title="Employee not found"
          description="This employee does not exist or belongs to another company."
          primaryAction={{ label: 'Back to Employees', onClick: backToDirectory }}
        />
      )}

      {state.status === 'ready' && (
        <EmployeeProfileView
          profile={state.profile}
          activeTab={activeTab}
          onTabChange={changeTab}
          onBack={backToDirectory}
          onOpenEmployee={openEmployee}
          onNavigateWorkflow={(path) => navigate(path)}
          onEditProfile={handleStartEdit}
          onStartAction={(actionType) => setNewActionType(actionType)}
          canEdit={canEdit}
          canViewPayroll={canViewPayroll}
          canViewDocuments={canViewDocuments}
          canViewAttendance={canViewAttendance}
          canManageActions={canManageActions}
          canChangeShift={canChangeShift}
          onReload={reload}
          documents={documentsState.documents}
          documentsLoading={documentsState.status === 'loading'}
          documentsError={documentsState.error}
          documentsHasMore={documentsState.hasMore}
          documentsLoadingMore={documentsState.loadingMore}
          onViewDocument={(docId) => setOpenDocId(docId)}
          onRetryDocuments={reload}
          onLoadMoreDocuments={handleLoadMoreDocuments}
          recentActions={history.actions}
          onOpenAction={setOpenActionId}
          history={
            <EmploymentHistory
              status={history.status}
              actions={history.actions}
              error={history.error}
              hasMore={history.hasMore}
              loadingMore={history.loadingMore}
              onRetry={reload}
              onLoadMore={handleLoadMoreHistory}
              onOpenAction={setOpenActionId}
            />
          }
        />
      )}

      {/* New Employee Action Modal (pre-selected for this employee) */}
      <NewEmployeeActionModal
        isOpen={Boolean(newActionType)}
        preset={
          state.status === 'ready' && newActionType
            ? { employee: state.profile.employee, actionType: newActionType }
            : undefined
        }
        onClose={() => setNewActionType(null)}
        onCreated={(created) => {
          setNewActionType(null);
          reload();
          setOpenActionId(created.id);
        }}
      />

      {/* Workflow Action Detail Modal */}
      <EmployeeActionDetailModal
        actionId={openActionId}
        today={todayIsoDate()}
        onClose={() => setOpenActionId(null)}
        onChanged={() => reload()}
        onOpenEmployee={(id) => {
          setOpenActionId(null);
          if (id !== employeeId) openEmployee(id);
        }}
      />

      {/* Document View Modal */}
      <DocumentDetailModal documentId={openDocId} onClose={() => setOpenDocId(null)} />
    </Page>
  );
}
