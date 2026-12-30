import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Button,
  Card,
  CardTitle,
  CardDescription,
  Input,
  Select,
  ChapterFocusCarousel,
  Toolbar,
  Actions,
  Stack,
  Inline,
  FormGrid,
  FormField,
  Modal,
  PageHeader,
  IconButton,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import { deepEqual } from '../utils/dirtyDetection';
import { GeneralInformation } from './GeneralInformation';
import { PersonalInformation } from './PersonalInformation';
import { RegistrationField, useRegistrationConfig } from '../registration/registrationConfig';
import { OnboardingSection } from './OnboardingSection';
import { AccountsSection } from './AccountsSection';
import {
  DocumentsSection,
  buildDocumentItemsFromRequirements,
  readStoredRequiredDocumentsFallback,
  DocumentItemState,
  PassportPhotoState,
} from './DocumentsSection';
import {
  fetchDocumentCategories,
  fetchDocumentRequirements,
} from '../../settings/api/documentRequirementApi';
import type {
  DocumentCategory,
  DocumentRequirement,
} from '../../settings/types/documentRequirement.types';
import { ReviewSection, ReviewSectionData } from './ReviewSection';
import { DraftsModal, EmployeeRegistrationDraft } from './DraftsModal';
import {
  type RegistrationFormData,
  INITIAL_REGISTRATION_DATA,
  toReviewSectionData,
  type Chapter01GeneralState,
  type Chapter02PersonalState,
  type Chapter03OnboardingState,
  type Chapter05EmergencyState,
  type Chapter06AccountsState,
  type Chapter07OnlineAccessState,
  type Chapter09DocumentsState,
} from '../types/registration.types';

export type RegistrationSectionId = string;

export interface RegistrationSection {
  id: RegistrationSectionId;
  label: string;
}

export interface RegistrationChapterMeta {
  id: RegistrationSectionId;
  stepNumber: string;
  label: string;
  title: string;
  description: string;
  kicker: string;
}

export const REGISTRATION_CHAPTERS: readonly RegistrationChapterMeta[] = [
  {
    id: 'general',
    stepNumber: '01',
    label: 'General',
    title: 'GENERAL INFORMATION',
    description: 'Core identity, organizational placement, and employment classification details',
    kicker: 'CHAPTER // 01',
  },
  {
    id: 'personal',
    stepNumber: '02',
    label: 'Personal Information',
    title: 'PERSONAL INFORMATION',
    description:
      'Legal identity, demographics, contact details, permanent residence, and family profile',
    kicker: 'CHAPTER // 02',
  },
  {
    id: 'onboarding',
    stepNumber: '03',
    label: 'Onboarding',
    title: 'ONBOARDING & WORKFLOW',
    description: 'Pre-boarding setup, compliance checklist items, and hardware/asset provisioning',
    kicker: 'CHAPTER // 03',
  },
  {
    id: 'accounts',
    stepNumber: '04',
    label: 'Accounts',
    title: 'STATUTORY & BANK ACCOUNTS',
    description:
      'Disbursement bank accounts, PF/ESI numbers, tax classification, and payroll setup',
    kicker: 'CHAPTER // 04',
  },
  {
    id: 'documents',
    stepNumber: '05',
    label: 'Documents',
    title: 'DOCUMENT REPOSITORY & VERIFICATION',
    description:
      'Mandatory identification proof, experience letters, certificates, and photo upload',
    kicker: 'CHAPTER // 05',
  },
  {
    id: 'review',
    stepNumber: '06',
    label: 'Review',
    title: 'REGISTRATION REVIEW & SUBMISSION',
    description:
      'Comprehensive overview of all registration chapters prior to employee profile activation',
    kicker: 'CHAPTER // 06',
  },
];

export const REGISTRATION_SECTIONS: readonly RegistrationSection[] = [
  { id: 'general', label: 'General' },
  { id: 'personal', label: 'Personal Information' },
  { id: 'onboarding', label: 'Onboarding' },
  { id: 'accounts', label: 'Accounts' },
  { id: 'documents', label: 'Documents' },
  { id: 'review', label: 'Review' },
];

export interface EmployeeRegistrationProps {
  /** Organization masters used to populate Department / Designation / Location. */
  masters?: React.ComponentProps<typeof GeneralInformation>['masters'];
  isOpen?: boolean;
  onCancel: () => void;
  onDone?: () => void;
  onSave?: (data: Record<string, unknown>) => void;
  onSubmit?: (formData: RegistrationFormData) => Promise<void>;
  isSubmitting?: boolean;
  submitError?: string | null;
  documentSyncWarning?: string | null;
  createdEmployee?: { id: string; employeeNumber?: string | null; name?: string } | null;
  initialDraft?: EmployeeRegistrationDraft | null;

  // Standalone Edit Employee Workspace mode
  mode?: 'registration' | 'edit';
  initialFormData?: RegistrationFormData;
  employeeId?: string;
  employeeName?: string;
  employeeNumber?: string;
  onSaveEdit?: (formData: RegistrationFormData) => Promise<void>;
  isSavingEdit?: boolean;
  saveEditError?: string | null;
}

import { useCustomFieldsOptional } from '../../settings/context/CustomFieldsContext';
import { authorizedFetch } from '../../../../platform/auth';
import { appConfig } from '../../../../app/config/env';

export function EmployeeRegistration({
  masters,
  isOpen = true,
  onCancel,
  onDone,
  onSave,
  onSubmit,
  isSubmitting = false,
  submitError = null,
  documentSyncWarning = null,
  createdEmployee = null,
  initialDraft,
  mode = 'registration',
  initialFormData,
  employeeId: employeeIdProp,
  employeeName,
  employeeNumber,
  onSaveEdit,
  isSavingEdit = false,
  saveEditError = null,
}: EmployeeRegistrationProps) {
  const toast = useToast();
  const isEditMode = mode === 'edit';
  // Optional: custom-fields context is only present inside the settings builder;
  // the registration form renders without it in production. Call the hook
  // unconditionally (Rules of Hooks) and branch on the returned value.
  const customCtx = useCustomFieldsOptional();
  // Resolved company Registration configuration (field visibility / required).
  const registrationConfig = useRegistrationConfig();

  const customFields = customCtx?.fields ?? [];
  const customCards = customCtx?.cards ?? [];

  const allSections: Array<{ id: string; label: string; description?: string | null }> =
    useMemo(() => {
      // The Form Engine's resolved section order (as reordered in the builder) is
      // authoritative — iterate it directly instead of the fixed canonical array,
      // which previously locked tab order regardless of any builder reordering.
      if (registrationConfig?.sections && registrationConfig.sections.length > 0) {
        const canonicalLabels = new Map(REGISTRATION_SECTIONS.map((cs) => [cs.id, cs.label]));
        const ordered = registrationConfig.sections
          .filter(
            (s) =>
              s.visible !== false &&
              s.id !== 'working_hours' &&
              s.id !== 'skills' &&
              s.id !== 'emergency' &&
              s.id !== 'online_access',
          )
          .map((s) => ({
            id: s.id,
            label: s.label || canonicalLabels.get(s.id) || s.id,
            description: s.description,
          }));
        return ordered.length > 0 ? ordered : [...REGISTRATION_SECTIONS];
      }

      if (customCtx?.sections && customCtx.sections.length > 0) {
        const configMap = new Map<
          string,
          { label: string; description?: string | null; visible?: boolean }
        >();
        for (const s of customCtx.sections) {
          configMap.set(s.id, { label: s.title, description: null, visible: !s.hidden });
        }

        const ordered: Array<{ id: string; label: string; description?: string | null }> = [];
        for (const cs of REGISTRATION_SECTIONS) {
          const conf = configMap.get(cs.id);
          if (conf?.visible !== false) {
            ordered.push({
              id: cs.id,
              label: conf?.label || cs.label,
              description: conf?.description,
            });
          }
        }
        for (const s of customCtx.sections) {
          if (!REGISTRATION_SECTIONS.some((cs) => cs.id === s.id) && !s.hidden) {
            ordered.push({
              id: s.id,
              label: s.title,
              description: null,
            });
          }
        }
        return ordered.length > 0 ? ordered : [...REGISTRATION_SECTIONS];
      }

      return [...REGISTRATION_SECTIONS];
    }, [registrationConfig, customCtx]);

  const [searchParams, setSearchParams] = useSearchParams();
  const contentContainerRef = useRef<HTMLDivElement | null>(null);

  // Single authoritative source of truth for active chapter is the URL searchParam ?chapter= (or legacy ?section=)
  const urlChapter = searchParams.get('chapter') || searchParams.get('section');
  const activeSection = (
    urlChapter && allSections.some((s) => s.id === urlChapter)
      ? urlChapter
      : initialDraft?.activeSection && allSections.some((s) => s.id === initialDraft.activeSection)
        ? initialDraft.activeSection
        : allSections[0]?.id || 'personal'
  ) as RegistrationSectionId;

  // Scroll content to top whenever activeSection changes
  useEffect(() => {
    if (contentContainerRef.current) {
      contentContainerRef.current.scrollTop = 0;
    }
  }, [activeSection]);

  const [customFieldValues, setCustomFieldValues] = useState<Record<string, unknown>>({});

  // Authoritative centralized registration form state
  const [formData, setFormData] = useState<RegistrationFormData>(() => {
    if (initialFormData) {
      return initialFormData;
    }
    if (initialDraft?.formData) {
      return initialDraft.formData;
    }
    const base: RegistrationFormData = JSON.parse(JSON.stringify(INITIAL_REGISTRATION_DATA));
    if (initialDraft?.employeeId) {
      base.general.employeeId = initialDraft.employeeId;
    }
    if (initialDraft?.reviewData?.general) {
      base.general.employeeId =
        initialDraft.reviewData.general.employeeId || base.general.employeeId;
      base.general.department =
        initialDraft.reviewData.general.department || base.general.department;
      base.general.designation =
        initialDraft.reviewData.general.designation || base.general.designation;
      base.general.joiningDate =
        initialDraft.reviewData.general.joiningDate || base.general.joiningDate;
    }
    return base;
  });

  const updateGeneral = (fields: Partial<Chapter01GeneralState>) => {
    if (fields.employeeId) {
      setEmployeeId(fields.employeeId);
    }
    setFormData((prev) => ({
      ...prev,
      general: { ...prev.general, ...fields },
    }));
  };

  const updatePersonal = (fields: Partial<Chapter02PersonalState>) => {
    setFormData((prev) => ({
      ...prev,
      personal: { ...prev.personal, ...fields },
    }));
  };

  const updateOnboarding = (val: Chapter03OnboardingState) => {
    setFormData((prev) => ({ ...prev, onboarding: val }));
  };

  const updateEmergency = (val: Chapter05EmergencyState) => {
    setFormData((prev) => ({ ...prev, emergency: val }));
  };

  const updateAccounts = (val: Chapter06AccountsState) => {
    setFormData((prev) => ({ ...prev, accounts: val }));
  };

  const updateOnlineAccess = (val: Chapter07OnlineAccessState) => {
    setFormData((prev) => ({ ...prev, onlineAccess: val }));
  };

  // General Form State
  const [employeeId, setEmployeeId] = useState(
    initialFormData?.general.employeeId || employeeIdProp || initialDraft?.employeeId || '',
  );
  const [employeeNumberError, setEmployeeNumberError] = useState<string | null>(null);

  // Sync initialFormData when loaded or changed asynchronously
  useEffect(() => {
    if (initialFormData) {
      setFormData(initialFormData);
      if (initialFormData.general.employeeId) {
        setEmployeeId(initialFormData.general.employeeId);
      }
      if (initialFormData.documents?.items) {
        setDocumentsList(initialFormData.documents.items as unknown as DocumentItemState[]);
      }
      savedStepDataRef.current = {
        personal: JSON.parse(JSON.stringify(initialFormData.personal)),
        general: JSON.parse(JSON.stringify(initialFormData.general)),
        onboarding: JSON.parse(JSON.stringify(initialFormData.onboarding)),
        skills: JSON.parse(JSON.stringify(initialFormData.skills)),
        emergency: JSON.parse(JSON.stringify(initialFormData.emergency)),
        accounts: JSON.parse(JSON.stringify(initialFormData.accounts)),
        online_access: JSON.parse(JSON.stringify(initialFormData.onlineAccess)),
        working_hours: JSON.parse(JSON.stringify(initialFormData.workingHours)),
      };
    }
  }, [initialFormData]);

  const fetchNextEmployeeNumber = useCallback(() => {
    setEmployeeNumberError(null);
    authorizedFetch(`${appConfig.apiBaseUrl}/hrms/employees/next-number`)
      .then((res) => {
        if (!res.ok) throw new Error('Unable to preview next employee ID from server.');
        return res.json();
      })
      .then((body) => {
        if (body?.data?.employeeNumber) {
          const nextNum = body.data.employeeNumber;
          setEmployeeId(nextNum);
          setFormData((prev) => ({
            ...prev,
            general: { ...prev.general, employeeId: nextNum },
          }));
          if (savedStepDataRef.current['general']) {
            (savedStepDataRef.current['general'] as Record<string, unknown>).employeeId = nextNum;
          }
        }
      })
      .catch((err: unknown) => {
        setEmployeeNumberError(
          err instanceof Error
            ? err.message
            : 'Unable to preview next employee ID. Server will assign one on submit.',
        );
      });
  }, []);

  // Auto-fetch next unique Employee ID from backend on mount (Registration mode only)
  useEffect(() => {
    if (
      isEditMode ||
      initialFormData?.general.employeeId ||
      employeeIdProp ||
      initialDraft?.employeeId
    ) {
      return;
    }
    fetchNextEmployeeNumber();
  }, [
    isEditMode,
    initialFormData?.general.employeeId,
    employeeIdProp,
    initialDraft?.employeeId,
    fetchNextEmployeeNumber,
  ]);

  // Document Section State — backed by Settings → Workforce → Required Documents
  const [docSettings, setDocSettings] = useState<{
    categories: DocumentCategory[];
    requirements: DocumentRequirement[];
  } | null>(null);
  const [docSettingsLoading, setDocSettingsLoading] = useState(true);
  const [docSettingsError, setDocSettingsError] = useState<string | null>(null);
  const [documentsList, setDocumentsList] = useState<DocumentItemState[]>(
    initialDraft?.reviewData?.documents?.items
      ? (initialDraft.reviewData.documents.items as unknown as DocumentItemState[])
      : [],
  );

  const loadDocumentSettings = useCallback(async (silent = false) => {
    if (!silent) {
      setDocSettingsLoading(true);
    }
    setDocSettingsError(null);
    try {
      const [categories, requirements] = await Promise.all([
        fetchDocumentCategories(),
        fetchDocumentRequirements(),
      ]);
      setDocSettings({ categories, requirements });
    } catch (err) {
      const fallback = readStoredRequiredDocumentsFallback();
      if (fallback) {
        setDocSettings(fallback);
      } else if (!silent) {
        setDocSettingsError(
          err instanceof Error ? err.message : 'Failed to load required document settings',
        );
      }
    } finally {
      if (!silent) {
        setDocSettingsLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    void loadDocumentSettings();
    const handleFocus = () => {
      void loadDocumentSettings(true);
    };
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [loadDocumentSettings]);

  const docApplicabilityContext = useMemo(() => {
    const departmentId = formData.general.department
      ? (masters?.departments.find((d) => d.name === formData.general.department)?.id ?? null)
      : null;
    const locationId = formData.general.officeLocation
      ? (masters?.locations.find((l) => l.name === formData.general.officeLocation)?.id ?? null)
      : null;
    return {
      employmentType: formData.general.employmentType || null,
      departmentId,
      locationId,
    };
  }, [
    formData.general.employmentType,
    formData.general.department,
    formData.general.officeLocation,
    masters,
  ]);

  useEffect(() => {
    if (!docSettings) return;
    setDocumentsList((prev) =>
      buildDocumentItemsFromRequirements(
        docSettings.categories,
        docSettings.requirements,
        docApplicabilityContext,
        prev,
      ),
    );
  }, [docSettings, docApplicabilityContext]);
  const [isExperiencedHire, setIsExperiencedHire] = useState(
    initialDraft?.reviewData?.documents?.isExperiencedHire !== undefined
      ? initialDraft.reviewData.documents.isExperiencedHire
      : true,
  );
  const [passportPhoto, setPassportPhoto] = useState<PassportPhotoState>(
    initialDraft?.reviewData?.documents?.passportPhoto
      ? ({
          file: null,
          previewUrl: '',
          ...initialDraft.reviewData.documents.passportPhoto,
        } as PassportPhotoState)
      : {
          file: null,
          fileName: '',
          previewUrl: '',
          status: 'Pending',
        },
  );

  // Deletion Handlers for Repeatable Items (backed directly by authoritative formData)
  const handleDeleteFamilyMember = (id: string) => {
    setFormData((prev) => ({
      ...prev,
      personal: {
        ...prev.personal,
        familyMembers: prev.personal.familyMembers.filter((item) => item.id !== id),
      },
    }));
  };

  const handleDeleteNominee = (id: string) => {
    setFormData((prev) => ({
      ...prev,
      personal: {
        ...prev.personal,
        nominationDetails: prev.personal.nominationDetails.filter((item) => item.id !== id),
      },
    }));
  };

  const handleDeleteTask = (id: string) => {
    setFormData((prev) => ({
      ...prev,
      onboarding: {
        ...prev.onboarding,
        tasks: prev.onboarding.tasks.filter((item) => item.id !== id),
      },
    }));
  };

  const handleDeleteAsset = (id: string) => {
    setFormData((prev) => ({
      ...prev,
      onboarding: {
        ...prev.onboarding,
        assets: prev.onboarding.assets.filter((item) => item.id !== id),
      },
    }));
  };

  const handleDeleteSkill = (id: string) => {
    setFormData((prev) => ({
      ...prev,
      skills: {
        ...prev.skills,
        skills: prev.skills.skills.filter((item) => item.id !== id),
      },
    }));
  };

  const handleDeleteSecondaryContact = () => {
    setFormData((prev) => ({
      ...prev,
      emergency: {
        ...prev.emergency,
        secondaryContact: null,
      },
    }));
  };

  const handleDeleteDocument = (id: string) => {
    setDocumentsList((prev) =>
      prev.map((doc) =>
        doc.id === id
          ? {
              ...doc,
              file: null,
              fileName: '',
              filePreviewUrl: '',
              docNumber: '',
              status: 'Pending' as const,
            }
          : doc,
      ),
    );
  };

  // Consolidated Data Object for Review Section
  // Documents are edited in their own state; merge them so review and submit see the uploads.
  const registrationData: RegistrationFormData = useMemo(
    () => ({
      ...formData,
      documents: {
        isExperiencedHire,
        passportPhoto,
        items: documentsList as unknown as RegistrationFormData['documents']['items'],
      },
      ...(Object.keys(customFieldValues).length > 0 ? { customFields: customFieldValues } : {}),
    }),
    [formData, documentsList, isExperiencedHire, passportPhoto, customFieldValues],
  );

  const reviewData: ReviewSectionData = useMemo(() => {
    return toReviewSectionData(registrationData);
  }, [registrationData]);

  // Employee Identity Context
  const employeeFullName = useMemo(() => {
    const parts = [
      formData.personal.firstName,
      formData.personal.middleName,
      formData.personal.lastName,
    ]
      .map((s) => s?.trim())
      .filter(Boolean);
    if (parts.length > 0) return parts.join(' ');
    if (formData.personal.preferredName?.trim()) return formData.personal.preferredName.trim();
    if (initialDraft?.employeeName && initialDraft.employeeName !== 'Draft Employee') {
      return initialDraft.employeeName;
    }
    return null;
  }, [
    formData.personal.firstName,
    formData.personal.middleName,
    formData.personal.lastName,
    formData.personal.preferredName,
    initialDraft?.employeeName,
  ]);

  const currentEmployeeNumber =
    formData.general.employeeId || employeeId || initialDraft?.employeeId || null;

  const employeeIdentityContext = useMemo(() => {
    if (employeeFullName && currentEmployeeNumber) {
      return `${employeeFullName} • ${currentEmployeeNumber}`;
    }
    if (employeeFullName) return employeeFullName;
    if (currentEmployeeNumber) return currentEmployeeNumber;
    return null;
  }, [employeeFullName, currentEmployeeNumber]);

  // Checkpoint snapshots for each section to track unsaved edits cleanly
  const savedStepDataRef = useRef<Record<string, unknown>>(
    initialFormData
      ? {
          personal: JSON.parse(JSON.stringify(initialFormData.personal)),
          general: JSON.parse(JSON.stringify(initialFormData.general)),
          onboarding: JSON.parse(JSON.stringify(initialFormData.onboarding)),
          skills: JSON.parse(JSON.stringify(initialFormData.skills)),
          emergency: JSON.parse(JSON.stringify(initialFormData.emergency)),
          accounts: JSON.parse(JSON.stringify(initialFormData.accounts)),
          online_access: JSON.parse(JSON.stringify(initialFormData.onlineAccess)),
          working_hours: JSON.parse(JSON.stringify(initialFormData.workingHours)),
        }
      : initialDraft?.formData
        ? {
            personal: JSON.parse(JSON.stringify(initialDraft.formData.personal)),
            general: JSON.parse(JSON.stringify(initialDraft.formData.general)),
            onboarding: JSON.parse(JSON.stringify(initialDraft.formData.onboarding)),
            skills: JSON.parse(JSON.stringify(initialDraft.formData.skills)),
            emergency: JSON.parse(JSON.stringify(initialDraft.formData.emergency)),
            accounts: JSON.parse(JSON.stringify(initialDraft.formData.accounts)),
            online_access: JSON.parse(JSON.stringify(initialDraft.formData.onlineAccess)),
            working_hours: JSON.parse(JSON.stringify(initialDraft.formData.workingHours)),
          }
        : {},
  );

  const getSectionSnapshot = useCallback(
    (sectionId: string) => {
      switch (sectionId) {
        case 'personal':
          return JSON.parse(JSON.stringify(formData.personal));
        case 'general':
          return JSON.parse(JSON.stringify(formData.general));
        case 'onboarding':
          return JSON.parse(JSON.stringify(formData.onboarding));
        case 'emergency':
          return JSON.parse(JSON.stringify(formData.emergency));
        case 'accounts':
          return JSON.parse(JSON.stringify(formData.accounts));
        case 'online_access':
          return JSON.parse(JSON.stringify(formData.onlineAccess));
        case 'working_hours':
          return JSON.parse(JSON.stringify(formData.workingHours));
        case 'documents':
          return JSON.parse(
            JSON.stringify({
              documents: formData.documents,
              documentsList,
              isExperiencedHire,
              photo: passportPhoto.fileName,
            }),
          );
        case 'review':
          return {};
        default:
          return JSON.parse(JSON.stringify(customFieldValues));
      }
    },
    [formData, documentsList, isExperiencedHire, passportPhoto, customFieldValues],
  );

  const hasUserInteractedRef = useRef(false);

  // Sync baseline checkpoint until the user actually interacts with the form body,
  // so async defaults (employeeId, masters, child initializers) are not
  // treated as unsaved user edits.
  useEffect(() => {
    if (!hasUserInteractedRef.current || !savedStepDataRef.current[activeSection]) {
      savedStepDataRef.current[activeSection] = getSectionSnapshot(activeSection);
    }
  }, [activeSection, getSectionSnapshot]);

  const isSectionDirty = useCallback(
    (sectionId: string) => {
      if (sectionId === 'review') return false;
      const snapshot = savedStepDataRef.current[sectionId];
      if (!snapshot) return false;
      const current = getSectionSnapshot(sectionId);
      return !deepEqual(current, snapshot);
    },
    [getSectionSnapshot],
  );

  const markAllSectionsSaved = useCallback(() => {
    for (const section of allSections) {
      if (section.id !== 'review') {
        savedStepDataRef.current[section.id] = getSectionSnapshot(section.id);
      }
    }
    hasUserInteractedRef.current = false;
  }, [allSections, getSectionSnapshot]);

  const revertSectionToSnapshot = useCallback((sectionId: string) => {
    const snapshot = savedStepDataRef.current[sectionId];
    if (!snapshot) return;
    switch (sectionId) {
      case 'personal':
        setFormData((prev) => ({ ...prev, personal: JSON.parse(JSON.stringify(snapshot)) }));
        break;
      case 'general':
        setFormData((prev) => ({ ...prev, general: JSON.parse(JSON.stringify(snapshot)) }));
        break;
      case 'onboarding':
        setFormData((prev) => ({ ...prev, onboarding: JSON.parse(JSON.stringify(snapshot)) }));
        break;
      case 'emergency':
        setFormData((prev) => ({ ...prev, emergency: JSON.parse(JSON.stringify(snapshot)) }));
        break;
      case 'accounts':
        setFormData((prev) => ({ ...prev, accounts: JSON.parse(JSON.stringify(snapshot)) }));
        break;
      case 'online_access':
        setFormData((prev) => ({ ...prev, onlineAccess: JSON.parse(JSON.stringify(snapshot)) }));
        break;
      case 'working_hours':
        setFormData((prev) => ({ ...prev, workingHours: JSON.parse(JSON.stringify(snapshot)) }));
        break;
      case 'documents': {
        const docSnap = snapshot as {
          documents: Chapter09DocumentsState;
          documentsList: DocumentItemState[];
          isExperiencedHire: boolean;
        };
        if (docSnap.documents) {
          setFormData((prev) => ({
            ...prev,
            documents: JSON.parse(JSON.stringify(docSnap.documents)),
          }));
        }
        if (docSnap.documentsList) {
          setDocumentsList(JSON.parse(JSON.stringify(docSnap.documentsList)));
        }
        if (docSnap.isExperiencedHire !== undefined) {
          setIsExperiencedHire(docSnap.isExperiencedHire);
        }
        break;
      }
      case 'review':
        break;
      default:
        setCustomFieldValues(JSON.parse(JSON.stringify(snapshot)));
        break;
    }
  }, []);

  // Single reliable navigation method that updates searchParams atomically
  const navigateToSection = useCallback(
    (id: string) => {
      if (!savedStepDataRef.current[id]) {
        savedStepDataRef.current[id] = getSectionSnapshot(id);
      }
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete('section');
          next.set('chapter', id);
          return next;
        },
        { replace: true },
      );
      if (contentContainerRef.current) {
        contentContainerRef.current.scrollTop = 0;
      }
    },
    [setSearchParams, getSectionSnapshot],
  );

  // Drafts & Unsaved Changes State
  const [currentDraftId, setCurrentDraftId] = useState<string | null>(
    initialDraft ? initialDraft.id : null,
  );
  const [isDraftsModalOpen, setIsDraftsModalOpen] = useState(false);
  const [showUnsavedModal, setShowUnsavedModal] = useState(false);
  const [pendingDestination, setPendingDestination] = useState<string | null>(null);

  const [draftsList, setDraftsList] = useState<EmployeeRegistrationDraft[]>(() => {
    try {
      const saved = localStorage.getItem('bezent_hrms_registration_drafts');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const refreshDrafts = () => {
    try {
      const saved = localStorage.getItem('bezent_hrms_registration_drafts');
      setDraftsList(saved ? JSON.parse(saved) : []);
    } catch {
      setDraftsList([]);
    }
  };

  const showToast = useCallback(
    (msg: string) => {
      toast.info(msg);
    },
    [toast],
  );

  const handleSaveDraft = useCallback(
    (overrideExit = false) => {
      const draftId = currentDraftId || `draft-${Date.now()}`;
      if (!currentDraftId) {
        setCurrentDraftId(draftId);
      }

      const empName =
        employeeFullName ||
        [formData.personal.firstName, formData.personal.lastName].filter(Boolean).join(' ') ||
        formData.personal.preferredName ||
        reviewData.personal.fullName ||
        'Draft Employee';
      const now = new Date();
      const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
      const lastUpdated = `Today at ${timeStr}`;

      // Strip raw bank account numbers before persisting drafts to browser localStorage
      const sanitizedFormData: RegistrationFormData = formData.accounts.bankAccount
        ? {
            ...formData,
            accounts: {
              ...formData.accounts,
              bankAccount: {
                ...formData.accounts.bankAccount,
                accountNumber: '',
                reEnterAccountNumber: '',
              },
            },
          }
        : formData;
      const sanitizedReviewData: ReviewSectionData = reviewData.accounts
        ? {
            ...reviewData,
            accounts: {
              ...reviewData.accounts,
              accountNumber: '',
              reEnterAccountNumber: '',
            },
          }
        : reviewData;

      const newDraft: EmployeeRegistrationDraft = {
        id: draftId,
        employeeId: currentEmployeeNumber || employeeId,
        employeeName: empName,
        activeSection,
        completedSectionsCount: 8,
        pendingSectionLabels: ['Personal Information', 'Documents'],
        lastUpdated,
        reviewData: sanitizedReviewData,
        formData: sanitizedFormData,
      };

      setDraftsList((prev) => {
        const exists = prev.some((d) => d.id === draftId);
        const nextList = exists
          ? prev.map((d) => (d.id === draftId ? newDraft : d))
          : [newDraft, ...prev];
        try {
          localStorage.setItem('bezent_hrms_registration_drafts', JSON.stringify(nextList));
        } catch {
          // fallback
        }
        return nextList;
      });

      // Update checkpoint for all sections so the saved draft is treated as clean
      markAllSectionsSaved();

      showToast('Draft saved successfully.');

      if (overrideExit) {
        setShowUnsavedModal(false);
        setPendingDestination(null);
        onCancel();
      }
    },
    [
      currentDraftId,
      employeeFullName,
      formData,
      reviewData,
      currentEmployeeNumber,
      employeeId,
      activeSection,
      onCancel,
      showToast,
      markAllSectionsSaved,
    ],
  );

  // Protected navigation handler: internal step navigation never triggers the popup;
  // exiting checks whether any section has actual unsaved modifications.
  const requestNavigation = useCallback(
    (destination: string | '__EXIT__') => {
      if (destination === activeSection) return;

      if (destination !== '__EXIT__') {
        navigateToSection(destination);
        return;
      }
      const isDirty = allSections.some((s) => isSectionDirty(s.id));
      if (isDirty) {
        setPendingDestination('__EXIT__');
        setShowUnsavedModal(true);
      } else {
        onCancel();
      }
    },
    [activeSection, allSections, isSectionDirty, onCancel, navigateToSection],
  );

  const handleSaveEditClick = useCallback(async () => {
    if (isSavingEdit || isSubmitting) return;

    if (!formData.personal.firstName.trim()) {
      showToast('First Name is required.');
      return;
    }

    if (onSaveEdit) {
      await onSaveEdit(formData);
    }
  }, [formData, isSavingEdit, isSubmitting, onSaveEdit, showToast]);

  useEffect(() => {
    if (!isEditMode) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (allSections.some((s) => isSectionDirty(s.id))) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [isEditMode, allSections, isSectionDirty]);

  const handleModalCancel = useCallback(() => {
    setShowUnsavedModal(false);
    setPendingDestination(null);
  }, []);

  const handleModalLeaveWithoutSaving = useCallback(() => {
    const dest = pendingDestination;
    revertSectionToSnapshot(activeSection);
    setShowUnsavedModal(false);
    setPendingDestination(null);
    if (dest === '__EXIT__') {
      onCancel();
    } else if (dest) {
      navigateToSection(dest);
    }
  }, [activeSection, pendingDestination, revertSectionToSnapshot, onCancel, navigateToSection]);

  const handleModalSaveDraft = useCallback(() => {
    const dest = pendingDestination;
    handleSaveDraft(false);
    setShowUnsavedModal(false);
    setPendingDestination(null);
    if (dest === '__EXIT__') {
      onCancel();
    } else if (dest) {
      navigateToSection(dest);
    }
  }, [pendingDestination, handleSaveDraft, onCancel, navigateToSection]);

  const handleBack = useCallback(() => {
    const currentIndex = allSections.findIndex((s) => s.id === activeSection);
    if (currentIndex > 0) {
      requestNavigation(allSections[currentIndex - 1]!.id);
    }
  }, [allSections, activeSection, requestNavigation]);

  const isNavigatingRef = useRef(false);

  const handleNext = useCallback(() => {
    if (isNavigatingRef.current) return;

    // Company-configured required fields of this section must be filled first.
    const missing = registrationConfig.validateSection(activeSection);
    if (missing.length > 0) {
      showToast('Complete the required fields before continuing.');
      return;
    }

    isNavigatingRef.current = true;
    setTimeout(() => {
      isNavigatingRef.current = false;
    }, 300);

    // Checkpoint current section data so it is saved/clean
    savedStepDataRef.current[activeSection] = getSectionSnapshot(activeSection);

    const currentIndex = allSections.findIndex((s) => s.id === activeSection);
    if (currentIndex < allSections.length - 1) {
      const nextSectionId = allSections[currentIndex + 1]!.id;
      if (!savedStepDataRef.current[nextSectionId]) {
        savedStepDataRef.current[nextSectionId] = getSectionSnapshot(nextSectionId);
      }
      navigateToSection(nextSectionId);
    }
  }, [
    activeSection,
    allSections,
    registrationConfig,
    getSectionSnapshot,
    navigateToSection,
    showToast,
  ]);

  const handleContinueDraft = (draft: EmployeeRegistrationDraft) => {
    setCurrentDraftId(draft.id);
    navigateToSection(draft.activeSection);

    if (draft.formData) {
      setFormData(draft.formData);
      if (draft.formData.general.employeeId) {
        setEmployeeId(draft.formData.general.employeeId);
      }
    } else if (draft.reviewData?.general?.employeeId) {
      setEmployeeId(draft.reviewData.general.employeeId);
    }
    if (draft.reviewData?.documents?.items) {
      setDocumentsList(draft.reviewData.documents.items as unknown as DocumentItemState[]);
    }
    if (draft.reviewData?.documents?.passportPhoto) {
      setPassportPhoto({
        file: null,
        previewUrl: '',
        ...draft.reviewData.documents.passportPhoto,
      } as PassportPhotoState);
    }
    if (draft.reviewData?.documents?.isExperiencedHire !== undefined) {
      setIsExperiencedHire(draft.reviewData.documents.isExperiencedHire);
    }

    // Reset saved checkpoints to the restored draft values so the loaded draft is established as clean baseline
    savedStepDataRef.current = {};
    if (draft.formData) {
      savedStepDataRef.current.personal = JSON.parse(JSON.stringify(draft.formData.personal));
      savedStepDataRef.current.general = JSON.parse(JSON.stringify(draft.formData.general));
      savedStepDataRef.current.onboarding = JSON.parse(JSON.stringify(draft.formData.onboarding));
      savedStepDataRef.current.skills = JSON.parse(JSON.stringify(draft.formData.skills));
      savedStepDataRef.current.emergency = JSON.parse(JSON.stringify(draft.formData.emergency));
      savedStepDataRef.current.accounts = JSON.parse(JSON.stringify(draft.formData.accounts));
      savedStepDataRef.current.online_access = JSON.parse(
        JSON.stringify(draft.formData.onlineAccess),
      );
      savedStepDataRef.current.working_hours = JSON.parse(
        JSON.stringify(draft.formData.workingHours),
      );
    }
    savedStepDataRef.current[draft.activeSection] = getSectionSnapshot(draft.activeSection);
    hasUserInteractedRef.current = false;

    setIsDraftsModalOpen(false);
    showToast(`Draft restored for ${draft.employeeName || draft.employeeId}.`);
  };

  const handleDeleteDraft = (draftId: string) => {
    setDraftsList((prev) => {
      const updated = prev.filter((d) => d.id !== draftId);
      try {
        localStorage.setItem('bezent_hrms_registration_drafts', JSON.stringify(updated));
      } catch {
        // fallback
      }
      return updated;
    });
    if (currentDraftId === draftId) {
      setCurrentDraftId(null);
    }
    showToast('Draft deleted.');
  };

  if (isOpen === false) return null;

  const chapterSteps = allSections.map((s, idx) => {
    const meta = REGISTRATION_CHAPTERS.find((c) => c.id === s.id);
    return {
      id: s.id,
      stepNumber: String(idx + 1).padStart(2, '0'),
      label: s.label,
      title: s.label,
      description: s.description ?? meta?.description ?? '',
    };
  });

  return (
    <>
      {/* Region A: Workspace Header */}
      <div className="bezent-modal__header bezent-modal__header--brand">
        <PageHeader
          title={isEditMode ? 'Edit Employee' : 'Employee Registration'}
          subtitle={
            isEditMode
              ? employeeIdentityContext ||
                (employeeName ? `${employeeName} • ${employeeNumber || employeeId}` : undefined)
              : (employeeIdentityContext ?? undefined)
          }
          actions={
            <Inline gap="md" align="center">
              {!isEditMode && (
                <button
                  type="button"
                  className="onboarding-page__drafts-btn bezent-btn-draft"
                  onClick={() => {
                    refreshDrafts();
                    setIsDraftsModalOpen(true);
                  }}
                >
                  <BezentIcon name="documents" size={16} />
                  <span>View Drafts ({draftsList.length})</span>
                </button>
              )}
              {isEditMode && (
                <Button
                  variant="primary"
                  type="button"
                  disabled={isSavingEdit || isSubmitting}
                  onClick={handleSaveEditClick}
                >
                  {isSavingEdit ? 'Saving Changes...' : 'Save Changes'}
                </Button>
              )}
              <IconButton
                label={isEditMode ? 'Back to Employee Profile' : 'Close registration'}
                variant="ghost"
                onClick={() => requestNavigation('__EXIT__')}
              >
                <BezentIcon name="close" size={18} />
              </IconButton>
            </Inline>
          }
        />
      </div>

      {/* Region B: Edge-to-Edge Chapter Focus Carousel */}
      <ChapterFocusCarousel
        chapters={chapterSteps}
        activeId={activeSection}
        onSelectChapter={(id) => requestNavigation(id)}
      />

      {/* Region C: Scrollable Active Tab Content */}
      <div
        ref={contentContainerRef}
        className="bezent-modal__body employee-registration-workspace-content"
        onPointerDownCapture={() => {
          hasUserInteractedRef.current = true;
        }}
        onKeyDownCapture={() => {
          hasUserInteractedRef.current = true;
        }}
      >
        <Stack gap="xl">
          {/* Animated Chapter Page Container */}
          <div key={activeSection} className="bezent-chapter-page-transition">
            {activeSection === 'general' ? (
              <GeneralInformation
                masters={masters}
                employeeId={employeeId}
                employeeIdError={employeeNumberError}
                onRetryEmployeeId={fetchNextEmployeeNumber}
                data={formData.general}
                mode={mode}
                onChange={updateGeneral}
              />
            ) : activeSection === 'personal' ? (
              <PersonalInformation
                employeeId={employeeId}
                data={formData.personal}
                timeZone={formData.workingHours.timeZone}
                onTimeZoneChange={(tz) =>
                  setFormData((prev) => ({
                    ...prev,
                    workingHours: { ...prev.workingHours, timeZone: tz },
                  }))
                }
                officialEmail={formData.onlineAccess.officialEmail}
                onOfficialEmailChange={(email) =>
                  setFormData((prev) => ({
                    ...prev,
                    onlineAccess: { ...prev.onlineAccess, officialEmail: email },
                  }))
                }
                emergency={formData.emergency}
                onEmergencyChange={updateEmergency}
                onChange={updatePersonal}
              />
            ) : activeSection === 'onboarding' ? (
              <OnboardingSection value={formData.onboarding} onChange={updateOnboarding} />
            ) : activeSection === 'accounts' ? (
              <AccountsSection
                value={formData.accounts}
                onChange={updateAccounts}
                grades={masters?.grades}
              />
            ) : activeSection === 'documents' ? (
              <DocumentsSection
                documents={documentsList}
                loading={docSettingsLoading}
                error={docSettingsError}
                onRetryLoad={loadDocumentSettings}
                isExperiencedHire={isExperiencedHire}
                passportPhoto={passportPhoto}
                onDocumentsChange={setDocumentsList}
                onClassificationChange={setIsExperiencedHire}
                onPassportPhotoChange={setPassportPhoto}
              />
            ) : activeSection === 'review' ? (
              <ReviewSection
                data={reviewData}
                mode={mode}
                portalAccessEnabled={formData.onlineAccess.accountActive}
                onPortalAccessChange={(checked) =>
                  setFormData((prev) => ({
                    ...prev,
                    onlineAccess: { ...prev.onlineAccess, accountActive: checked },
                  }))
                }
                onEditSection={(sectionId) => requestNavigation(sectionId)}
                onDeleteFamilyMember={handleDeleteFamilyMember}
                onDeleteNominee={handleDeleteNominee}
                onDeleteTask={handleDeleteTask}
                onDeleteAsset={handleDeleteAsset}
                onDeleteSkill={handleDeleteSkill}
                onDeleteSecondaryContact={handleDeleteSecondaryContact}
                onDeleteDocument={handleDeleteDocument}
                onCreateEmployee={() => {
                  if (isEditMode) {
                    void handleSaveEditClick();
                  } else if (onSubmit) {
                    if (!registrationData.general.joiningDate.trim()) {
                      showToast('Joining Date is required before creating an employee.');
                      return;
                    }
                    if (!registrationData.personal.firstName.trim()) {
                      showToast('First Name is required before creating an employee.');
                      return;
                    }
                    const resolvedEmail = (
                      registrationData.onlineAccess.officialEmail ||
                      registrationData.personal.personalEmail ||
                      ''
                    ).trim();
                    if (!resolvedEmail) {
                      showToast('Work or Personal Email is required before creating an employee.');
                      return;
                    }
                    void onSubmit(registrationData);
                  } else if (onSave) {
                    onSave(reviewData as unknown as Record<string, unknown>);
                  }
                }}
                isSubmitting={isEditMode ? isSavingEdit : isSubmitting}
                submitError={isEditMode ? saveEditError : submitError}
                documentSyncWarning={isEditMode ? null : documentSyncWarning}
                createdEmployee={createdEmployee}
                onDone={onDone ?? onCancel}
              />
            ) : (
              <Stack gap="lg">
                <Toolbar
                  left={
                    <Inline gap="md" align="center">
                      <BezentIcon name="documents" size={22} />
                      <div>
                        <CardTitle>
                          {allSections.find((s) => s.id === activeSection)?.label ||
                            'Custom Section'}
                        </CardTitle>
                        <CardDescription>
                          Configured custom fields and section details.
                        </CardDescription>
                      </div>
                    </Inline>
                  }
                />

                <Stack gap="md">
                  {customCards
                    .filter((c) => c.sectionId === activeSection)
                    .map((c) => {
                      const cardFields = customFields.filter((f) => f.cardId === c.id);
                      return (
                        <Card key={c.id} padding="md">
                          <Stack gap="sm">
                            <CardTitle>{c.title}</CardTitle>
                            <FormGrid columns={2} layout="horizontal" labelWidth="md">
                              {cardFields.map((f) => (
                                <FormField key={f.id} label={f.label} required={f.required}>
                                  {f.fieldType === 'select' ? (
                                    <Select
                                      disabled={f.readOnly}
                                      options={[
                                        { value: '', label: `Select ${f.label}` },
                                        ...(f.options?.map((opt: string) => ({
                                          value: opt,
                                          label: opt,
                                        })) || []),
                                      ]}
                                    />
                                  ) : (
                                    <Input
                                      type={
                                        f.fieldType === 'date'
                                          ? 'date'
                                          : f.fieldType === 'number'
                                            ? 'number'
                                            : 'text'
                                      }
                                      placeholder={f.defaultValue || `Enter ${f.label}`}
                                      disabled={f.readOnly}
                                    />
                                  )}
                                </FormField>
                              ))}
                            </FormGrid>
                          </Stack>
                        </Card>
                      );
                    })}

                  {/* Form Engine Custom Fields for this section */}
                  {(() => {
                    const engineFields = registrationConfig.customFields(activeSection);
                    if (engineFields.length === 0) return null;
                    return (
                      <Card padding="md">
                        <Stack gap="sm">
                          <CardTitle>
                            {allSections.find((s) => s.id === activeSection)?.label ||
                              'Custom Fields'}
                          </CardTitle>
                          <FormGrid columns={2} layout="horizontal" labelWidth="md">
                            {engineFields.map((f) => (
                              <RegistrationField
                                key={f.key}
                                fieldKey={f.key}
                                value={customFieldValues[f.key] ?? ''}
                                span={f.width === 'full' ? 'full' : undefined}
                              >
                                {f.type === 'dropdown' ||
                                f.type === 'select' ||
                                f.type === 'radio' ? (
                                  <Select
                                    value={(customFieldValues[f.key] as string) || ''}
                                    onChange={(e) =>
                                      setCustomFieldValues((prev) => ({
                                        ...prev,
                                        [f.key]: e.target.value,
                                      }))
                                    }
                                    options={[
                                      { value: '', label: `Select ${f.label}` },
                                      ...(
                                        (f.config?.options as Array<{
                                          value: string;
                                          label: string;
                                        }>) ?? []
                                      ).map((opt) => ({
                                        value: opt.value,
                                        label: opt.label,
                                      })),
                                    ]}
                                  />
                                ) : f.type === 'multi_select' ||
                                  (f.type === 'checkbox' &&
                                    Array.isArray(f.config?.options) &&
                                    f.config.options.length > 0) ? (
                                  <Select
                                    value={
                                      Array.isArray(customFieldValues[f.key])
                                        ? ((customFieldValues[f.key] as string[])[0] ?? '')
                                        : (customFieldValues[f.key] as string) || ''
                                    }
                                    onChange={(e) =>
                                      setCustomFieldValues((prev) => ({
                                        ...prev,
                                        [f.key]: e.target.value,
                                      }))
                                    }
                                    options={[
                                      { value: '', label: `Select ${f.label}` },
                                      ...(
                                        (f.config?.options as Array<{
                                          value: string;
                                          label: string;
                                        }>) ?? []
                                      ).map((opt) => ({
                                        value: opt.value,
                                        label: opt.label,
                                      })),
                                    ]}
                                  />
                                ) : (
                                  <Input
                                    value={(customFieldValues[f.key] as string) || ''}
                                    onChange={(e) =>
                                      setCustomFieldValues((prev) => ({
                                        ...prev,
                                        [f.key]: e.target.value,
                                      }))
                                    }
                                    type={
                                      f.type === 'date'
                                        ? 'date'
                                        : f.type === 'number'
                                          ? 'number'
                                          : 'text'
                                    }
                                    placeholder={f.description || `Enter ${f.label}`}
                                  />
                                )}
                              </RegistrationField>
                            ))}
                          </FormGrid>
                        </Stack>
                      </Card>
                    );
                  })()}
                </Stack>
              </Stack>
            )}
          </div>
        </Stack>
      </div>

      {/* Region D: Persistent Bottom Action Bar (Non-scrolling) */}
      <div className="bezent-modal__footer employee-registration-workspace-actions">
        <Toolbar
          left={
            <Actions gap="sm">
              <Button
                variant="secondary"
                type="button"
                disabled={activeSection === allSections[0]?.id}
                onClick={handleBack}
              >
                ← Back
              </Button>
              {!isEditMode && (
                <Button variant="secondary" type="button" onClick={() => handleSaveDraft(false)}>
                  💾 Save Draft
                </Button>
              )}
              <Button
                variant="secondary"
                type="button"
                onClick={() => requestNavigation('__EXIT__')}
              >
                Cancel
              </Button>
            </Actions>
          }
          right={
            isEditMode ? (
              <Inline gap="sm">
                {activeSection !== 'review' && (
                  <Button variant="secondary" type="button" onClick={handleNext}>
                    Next →
                  </Button>
                )}
                <Button
                  variant="primary"
                  type="button"
                  disabled={isSavingEdit || isSubmitting}
                  onClick={handleSaveEditClick}
                >
                  {isSavingEdit ? 'Saving Changes...' : 'Save Changes'}
                </Button>
              </Inline>
            ) : activeSection !== 'review' ? (
              <Button variant="secondary" type="button" onClick={handleNext}>
                Save &amp; Next →
              </Button>
            ) : undefined
          }
        />
      </div>

      {/* Drafts Modal */}
      {!isEditMode && (
        <DraftsModal
          isOpen={isDraftsModalOpen}
          drafts={draftsList}
          onClose={() => setIsDraftsModalOpen(false)}
          onContinueDraft={handleContinueDraft}
          onDeleteDraft={handleDeleteDraft}
        />
      )}

      {/* Unsaved Changes Modal */}
      {showUnsavedModal && (
        <Modal
          isOpen={showUnsavedModal}
          onClose={handleModalCancel}
          title="Unsaved Changes"
          size="sm"
          footer={
            <Actions align="end" gap="sm">
              <Button variant="secondary" type="button" onClick={handleModalCancel}>
                {isEditMode ? 'Keep Editing' : 'Cancel'}
              </Button>
              <Button variant="secondary" type="button" onClick={handleModalLeaveWithoutSaving}>
                {isEditMode ? 'Discard & Exit' : 'Leave Without Saving'}
              </Button>
              {!isEditMode && (
                <Button variant="secondary" type="button" onClick={handleModalSaveDraft}>
                  Save Draft
                </Button>
              )}
            </Actions>
          }
        >
          <p>
            {isEditMode
              ? 'You have unsaved changes. Are you sure you want to discard them and return to the Employee Profile?'
              : 'You have unsaved changes. Save as draft before leaving?'}
          </p>
        </Modal>
      )}
    </>
  );
}
