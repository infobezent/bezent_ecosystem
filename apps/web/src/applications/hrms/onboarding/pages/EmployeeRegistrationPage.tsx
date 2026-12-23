import { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate, useLocation, useParams, useSearchParams, Navigate } from 'react-router-dom';
import { EmployeeRegistration } from '../components/EmployeeRegistration';
import type { EmployeeRegistrationDraft } from '../components/DraftsModal';
import type { ReviewSectionData } from '../components/ReviewSection';
import { RegistrationConfigLoader } from '../registration/registrationConfig';
import { createEmployee } from '../../employees/api/employeesApi';
import { syncRegistrationDocuments } from '../api/syncEmployeeDocuments';
import {
  fetchOrganizationMasters,
  fetchJobLevels,
  fetchGrades,
  fetchBusinessUnits,
  type OrganizationMasters,
  type MasterOption,
} from '../../api/organizationMastersApi';
import { buildCreateEmployeePayload, type RegistrationFormData } from '../types/registration.types';
import { useOptionalAuth } from '../../../../platform/auth';
import { landingPath } from '../../../../platform/auth/landing';
import { LoadingState } from '../../../../design-system/components';

export function EmployeeRegistrationPage({ onCancel }: { onCancel?: () => void } = {}) {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const { caseId } = useParams<{ caseId?: string }>();
  const auth = useOptionalAuth();

  const state = location.state as {
    draft?: EmployeeRegistrationDraft;
    caseId?: string;
    from?: string;
    newHire?: { id: string; candidateName?: string; employeeName?: string };
  } | null;

  const originParam = searchParams.get('from') || state?.from;
  const originReturnPath =
    originParam === 'onboarding' || Boolean(caseId || state?.caseId)
      ? '/hrms/workforce/onboarding'
      : '/hrms/workforce/employees';

  const directDraft = state?.draft || null;
  const candidateName = state?.newHire?.candidateName || state?.newHire?.employeeName;
  const effectiveCaseId = caseId || state?.caseId;

  const initialDraft: EmployeeRegistrationDraft | null = useMemo(() => {
    if (directDraft) return directDraft;
    if (effectiveCaseId || candidateName) {
      return {
        id: effectiveCaseId || 'case-draft',
        employeeId: effectiveCaseId ? `CASE-${effectiveCaseId.slice(-6).toUpperCase()}` : '',
        employeeName: candidateName || 'New Hire Case',
        activeSection: 'general',
        completedSectionsCount: 0,
        pendingSectionLabels: [],
        lastUpdated: new Date().toISOString(),
        reviewData: {
          personal: {},
          general: {},
          onboarding: {},
          skills: [],
          emergency: [],
          accounts: {},
          onlineAccess: {},
          workingHours: {},
          documents: [],
          documentsList: [],
          isExperiencedHire: false,
          passportPhoto: { fileName: '', filePreviewUrl: '' },
        } as unknown as ReviewSectionData,
      };
    }
    return null;
  }, [directDraft, effectiveCaseId, candidateName]);

  const [masters, setMasters] = useState<OrganizationMasters | null>(null);
  const [jobLevels, setJobLevels] = useState<MasterOption[]>([]);
  const [grades, setGrades] = useState<MasterOption[]>([]);
  const [businessUnits, setBusinessUnits] = useState<MasterOption[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [documentSyncWarning, setDocumentSyncWarning] = useState<string | null>(null);
  const [createdEmployee, setCreatedEmployee] = useState<{
    id: string;
    employeeNumber?: string | null;
    name?: string;
  } | null>(null);

  useEffect(() => {
    let isMounted = true;
    fetchOrganizationMasters()
      .then((data) => {
        if (isMounted) setMasters(data);
      })
      .catch((err) => {
        // Masters are optional for code-to-ID mapping fallback
        console.warn('Could not load organization masters for employee registration:', err);
      });
    fetchJobLevels()
      .then((data) => {
        if (isMounted) setJobLevels(data);
      })
      .catch((err) => {
        // Job levels are optional for code-to-ID mapping fallback
        console.warn('Could not load job levels for employee registration:', err);
      });
    fetchGrades()
      .then((data) => {
        if (isMounted) setGrades(data);
      })
      .catch((err) => {
        // Grades are optional for code-to-ID mapping fallback
        console.warn('Could not load grades for employee registration:', err);
      });
    fetchBusinessUnits()
      .then((data) => {
        if (isMounted) setBusinessUnits(data);
      })
      .catch((err) => {
        console.warn('Could not load organisation units for employee registration:', err);
      });
    return () => {
      isMounted = false;
    };
  }, []);

  const handleCancel = useCallback(() => {
    if (onCancel) {
      onCancel();
    } else {
      navigate(originReturnPath);
    }
  }, [onCancel, navigate, originReturnPath]);

  const handleDone = useCallback(() => {
    if (onCancel) {
      onCancel();
    } else {
      navigate(originReturnPath);
    }
  }, [onCancel, navigate, originReturnPath]);

  const handleSubmit = useCallback(
    async (formData: RegistrationFormData) => {
      if (isSubmitting) return;

      setIsSubmitting(true);
      setSubmitError(null);
      setDocumentSyncWarning(null);

      try {
        const payload = buildCreateEmployeePayload(formData, masters ?? undefined);
        const record = await createEmployee(payload);
        // File the uploaded documents into the new employee's Records folder.
        try {
          await syncRegistrationDocuments(record.id, formData);
        } catch (docErr: unknown) {
          const docMsg =
            docErr instanceof Error
              ? docErr.message
              : 'Some uploaded documents could not be saved.';
          setDocumentSyncWarning(
            `Employee created, but document upload failed: ${docMsg} You can re-upload documents from the Employee Profile.`,
          );
        }
        const fullName = `${record.firstName} ${record.lastName ?? ''}`.trim();
        setCreatedEmployee({
          id: record.id,
          employeeNumber: record.employeeNumber ?? null,
          name: fullName || 'New Employee',
        });

        // Clean up draft from local storage if this registration was based on one
        if (initialDraft?.id) {
          try {
            const rawDrafts = localStorage.getItem('bezent_hrms_registration_drafts');
            if (rawDrafts) {
              const parsed: EmployeeRegistrationDraft[] = JSON.parse(rawDrafts);
              const remaining = parsed.filter((d) => d.id !== initialDraft.id);
              localStorage.setItem('bezent_hrms_registration_drafts', JSON.stringify(remaining));
            }
          } catch {
            // Non-critical local storage cleanup failure
          }
        }
      } catch (err: unknown) {
        const message =
          err instanceof Error
            ? err.message
            : 'Failed to create employee profile. Please review entered fields and try again.';
        setSubmitError(message);
        setCreatedEmployee(null);
      } finally {
        setIsSubmitting(false);
      }
    },
    [isSubmitting, masters, initialDraft?.id],
  );

  // RBAC workspace + permission guard: require HRMS workspace and hrms.employees.create.
  if (auth?.status === 'loading') {
    return <LoadingState label="Verifying access…" fill />;
  }
  if (auth?.status === 'authenticated') {
    if (auth.activeCompany && !auth.activeCompany.workspaces.includes('hrms') && auth.access) {
      return <Navigate to={landingPath(auth.access)} replace />;
    }
    if (!auth.can('hrms.employees.create')) {
      return (
        <Navigate
          to={auth.access ? landingPath(auth.access) : '/hrms/workforce/employees'}
          replace
        />
      );
    }
  }

  // The form renders only once the company's resolved Registration configuration is loaded.
  return (
    <RegistrationConfigLoader>
      <EmployeeRegistration
        masters={masters ? { ...masters, jobLevels, grades, businessUnits } : null}
        onCancel={handleCancel}
        onDone={handleDone}
        initialDraft={initialDraft}
        onSubmit={handleSubmit}
        isSubmitting={isSubmitting}
        submitError={submitError}
        documentSyncWarning={documentSyncWarning}
        createdEmployee={createdEmployee}
      />
    </RegistrationConfigLoader>
  );
}

export default EmployeeRegistrationPage;
