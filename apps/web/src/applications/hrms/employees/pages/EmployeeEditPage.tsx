import { useCallback, useEffect, useState, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Button,
  EmptyState,
  LoadingState,
  Page,
  Stack,
} from '../../../../design-system/components';
import { useOptionalAuth } from '../../../../platform/auth';
import { EmployeesApiError, fetchEmployeeProfile, type EmployeeProfile } from '../api/employeesApi';
import { fetchDocuments, type EmployeeDocument } from '../../documents/api/documentsApi';
import { EmployeeEditorWorkspace } from '../components/EmployeeEditorWorkspace';

type EditorState =
  | { status: 'loading' }
  | { status: 'ready'; profile: EmployeeProfile }
  | { status: 'not-found' }
  | { status: 'error'; error: string };

/**
 * Route: /hrms/workforce/employees/:employeeId/edit
 * Full-page Employee Editor V2 workspace with section-level save & RBAC guards.
 */
export function EmployeeEditPage() {
  const { employeeId } = useParams<{ employeeId: string }>();
  const navigate = useNavigate();
  const auth = useOptionalAuth();
  const canEdit = auth ? auth.can('hrms.employees.edit') : true;
  const canViewPayroll = auth ? auth.can('hrms.payroll.view') : true;
  const canViewDocuments = auth ? auth.can('hrms.documents.view') : true;
  const canManageDocuments = auth ? auth.can('hrms.documents.manage') : true;
  const canManageActions = auth
    ? auth.can('hrms.administration.view') || auth.can('hrms.employees.edit')
    : true;

  const [state, setState] = useState<EditorState>({ status: 'loading' });
  const [documents, setDocuments] = useState<EmployeeDocument[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState<string | null>(null);

  const profilePath = useMemo(() => {
    return employeeId
      ? `/hrms/workforce/employees/${encodeURIComponent(employeeId)}`
      : '/hrms/workforce/employees';
  }, [employeeId]);

  const loadProfile = useCallback(async () => {
    if (!employeeId) {
      setState({ status: 'not-found' });
      return;
    }
    setState((prev) => (prev.status === 'ready' ? prev : { status: 'loading' }));
    try {
      const profile = await fetchEmployeeProfile(employeeId);
      setState({ status: 'ready', profile });
    } catch (err) {
      if (err instanceof EmployeesApiError && err.status === 404) {
        setState({ status: 'not-found' });
      } else {
        setState({
          status: 'error',
          error:
            err instanceof Error ? err.message : 'Failed to load employee profile for editing.',
        });
      }
    }
  }, [employeeId]);

  const loadDocuments = useCallback(() => {
    if (!employeeId || !canViewDocuments) {
      setDocuments([]);
      return;
    }
    setDocumentsLoading(true);
    setDocumentsError(null);
    fetchDocuments({ employeeId, pageSize: 50 })
      .then((res) => setDocuments(res.data))
      .catch((err: unknown) =>
        setDocumentsError(err instanceof Error ? err.message : 'Failed to load documents.'),
      )
      .finally(() => setDocumentsLoading(false));
  }, [employeeId, canViewDocuments]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleCancel = useCallback(() => {
    navigate(profilePath);
  }, [navigate, profilePath]);

  // Permission check
  if (!canEdit) {
    return (
      <Page maxWidth="default">
        <EmptyState
          title="Access Restricted"
          description="You do not have permission to edit employee records (hrms.employees.edit required)."
          primaryAction={{
            label: 'Back to Employee Profile',
            onClick: handleCancel,
          }}
        />
      </Page>
    );
  }

  if (state.status === 'loading') {
    return (
      <Page maxWidth="default">
        <LoadingState label="Loading employee workspace for editing..." />
      </Page>
    );
  }

  if (state.status === 'not-found') {
    return (
      <Page maxWidth="default">
        <EmptyState
          title="Employee Not Found"
          description={`No employee record exists for ID "${employeeId}".`}
          primaryAction={{
            label: 'Back to Employees',
            onClick: () => navigate('/hrms/workforce/employees'),
          }}
        />
      </Page>
    );
  }

  if (state.status === 'error') {
    return (
      <Page maxWidth="default">
        <Stack gap="lg">
          <Alert variant="danger">{state.error}</Alert>
          <Button variant="secondary" onClick={() => void loadProfile()}>
            Retry Loading
          </Button>
        </Stack>
      </Page>
    );
  }

  return (
    <Page maxWidth="full" gap="md" className="bezent-editor-v2-page-host">
      <EmployeeEditorWorkspace
        profile={state.profile}
        canViewPayroll={canViewPayroll}
        canViewDocuments={canViewDocuments}
        canManageDocuments={canManageDocuments}
        canManageActions={canManageActions}
        documents={documents}
        documentsLoading={documentsLoading}
        documentsError={documentsError}
        onReloadProfile={loadProfile}
        onReloadDocuments={loadDocuments}
        onBackToProfile={handleCancel}
        onNavigateWorkflow={(path) => navigate(path)}
      />
    </Page>
  );
}
