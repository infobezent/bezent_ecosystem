import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Badge, Modal, Alert, Stack, Inline, Switch } from '../../../../design-system';
import { BezentIcon, type BezentIconName } from '../../../../design-system/icons';
import { RegistrationSectionId } from './EmployeeRegistration';
import { DocumentItemState } from './DocumentsSection';
import type { EducationEntry } from '../types/registration.types';

export interface PendingFieldItem {
  sectionId: RegistrationSectionId;
  sectionLabel: string;
  fieldName: string;
  reason: string;
}

export interface ReviewSectionData {
  general: {
    employeeId: string;
    employmentType: string;
    employmentStatus: string;
    department: string;
    team: string;
    designation: string;
    gradeLevel: string;
    reportingManager: string | null;
    organisationUnit: string;
    officeLocation: string;
    joiningDate: string;
    confirmedJoiningDate: string;
    endDate: string;
    sourceOfHire: string;
    probationPeriod: string;
    noticePeriod: string;
    shiftPattern?: string;
  };
  personal: {
    fullName: string;
    gender: string;
    dob: string;
    maritalStatus: string;
    nationality: string;
    bloodGroup: string;
    differentlyAbled: string;
    aadhaarNumber: string;
    panNumber: string;
    personalEmail: string;
    mobilePhone: string;
    emergencyPhone: string;
    currentStreet: string;
    currentCity: string;
    currentState: string;
    currentPin: string;
    currentCountry: string;
    permanentStreet: string;
    permanentCity: string;
    permanentState: string;
    permanentPin: string;
    permanentCountry: string;
    educationDetails?: EducationEntry[];
    familyMembers: Array<{
      id: string;
      name: string;
      relationship: string;
      dob: string;
      dependent: boolean;
    }>;
    nominationDetails: Array<{
      id: string;
      nomineeName: string;
      relationship: string;
      percentage: number;
      isMinor: boolean;
    }>;
  };
  onboarding: {
    tasks: Array<{
      id: string;
      taskDescription: string;
      assignedTo: string;
      dueDate: string;
      status: string;
    }>;
    assets: Array<{
      id: string;
      assetName: string;
      category: string;
      serialNumber: string;
      issueDate: string;
      quantity: number;
    }>;
  };
  skills: Array<{
    id: string;
    skill: string;
    skillType: string;
    levelType: string;
    level: string;
    levelDate: string;
    yearsExperience: number;
    examiner: string;
    verifiedBy: string;
    mentor: string;
  }>;
  emergency: {
    primaryContact: {
      name: string;
      relationship: string;
      phone: string;
      altPhone?: string;
      email?: string;
      address?: string;
      isPrivate?: boolean;
    } | null;
    secondaryContact?: {
      name: string;
      relationship: string;
      phone: string;
      altPhone?: string;
      email?: string;
      address?: string;
    } | null;
  };
  accounts: {
    ifscCode: string;
    bankName: string;
    branchName?: string;
    accountHolderName: string;
    accountNumber: string;
    reEnterAccountNumber?: string;
    salaryStructure?: string;
    payGrade?: string;
    annualCtc?: number;
    monthlyBasic?: number;
    hra?: number;
    specialAllowance?: number;
    grossSalary?: number;
    employerPf?: number;
    gratuity?: number;
    payrollGroup?: string;
    salaryEffectiveDate?: string;
    paymentFrequency?: string;
    pfApplicable?: boolean;
    esiApplicable?: boolean;
    ptApplicable?: boolean;
    taxRegime?: string;
    benefits?: Record<string, boolean>;
    medicalDetails?: {
      provider?: string;
      policyNumber?: string;
      coverage?: string;
      effectiveDate?: string;
      expiryDate?: string;
    };
  } | null;
  onlineAccess: {
    username: string;
    officialEmail: string;
    invitationStatus?: string;
    invitationSentDate?: string;
    mfaRequired?: boolean;
    forcePasswordSetup?: boolean;
    accountActive?: boolean;
    employeeRole?: string;
    portalRoleScope?: string;
    moduleAccess?: Record<string, boolean>;
  };
  workingHours: {
    workSchedule: string;
    workingDays: string[];
    startTime: string;
    endTime: string;
    standardHours?: string;
    breakMinutes?: number;
    lunchMinutes?: number;
    assignedCalendar?: string;
    timeZone: string;
    assignedSchedule?: string;
    holidays?: Array<{ name: string; date: string; type: string }>;
  };
  documents: {
    isExperiencedHire: boolean;
    passportPhoto?: {
      fileName: string;
      fileSizeFormatted?: string;
      previewUrl?: string;
      status: 'Pending' | 'Verified' | 'Rejected' | 'Not Required';
    } | null;
    items: Array<
      Partial<DocumentItemState> & {
        id: string;
        name: string;
        isRequired?: boolean;
        category?: string;
        status?: string;
        docNumber?: string;
        fileName?: string;
        fileSizeFormatted?: string;
      }
    >;
  };
}

export interface ReviewSectionProps {
  data: ReviewSectionData;
  onEditSection: (sectionId: RegistrationSectionId) => void;
  onDeleteFamilyMember?: (id: string) => void;
  onDeleteNominee?: (id: string) => void;
  onDeleteTask?: (id: string) => void;
  onDeleteAsset?: (id: string) => void;
  onDeleteSkill?: (id: string) => void;
  portalAccessEnabled?: boolean;
  onPortalAccessChange?: (enabled: boolean) => void;
  onDeleteSecondaryContact?: () => void;
  onDeleteDocument?: (id: string) => void;
  onCreateEmployee?: () => void;
  isSubmitting?: boolean;
  submitError?: string | null;
  documentSyncWarning?: string | null;
  createdEmployee?: { id: string; employeeNumber?: string | null; name?: string } | null;
  onDone?: () => void;
  mode?: 'registration' | 'edit';
}

function formatText(val?: string | number | null): string {
  if (val === undefined || val === null || String(val).trim() === '') return '—';
  return String(val);
}

function formatEnum(val?: string | null): string {
  if (!val || !val.trim()) return '—';
  return val.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function maskAccountNumber(num?: string | null): string {
  const clean = (num ?? '').trim();
  if (!clean) return '—';
  if (clean.length <= 4) return '•••• ••••';
  return `•••• •••• ${clean.slice(-4)}`;
}

interface KvItemProps {
  label: string;
  value: ReactNode;
  fullWidth?: boolean;
  mutedNote?: boolean;
}

function KvItem({ label, value, fullWidth, mutedNote }: KvItemProps) {
  const isEmpty = value === '—' || value === null || value === undefined || value === '';
  return (
    <div
      className={`reg-review-kv-item${fullWidth ? ' reg-review-kv-item--full' : ''}${mutedNote ? ' reg-review-kv-item--note' : ''}`}
    >
      <span className="reg-review-kv-label">{label}</span>
      <span className={`reg-review-kv-value${isEmpty ? ' is-empty' : ''}`}>{value || '—'}</span>
    </div>
  );
}

type CardStatus = 'complete' | 'action_required' | 'optional';

interface ReviewSummaryCardProps {
  id?: string;
  title: string;
  icon: BezentIconName;
  status: CardStatus;
  sectionId: RegistrationSectionId;
  onEdit: (sectionId: RegistrationSectionId) => void;
  summaryFields: ReactNode;
  expandedContent?: ReactNode;
  kvCols?: 2 | 3 | 4;
  compactEmpty?: boolean;
}

function ReviewSummaryCard({
  id,
  title,
  icon,
  status,
  sectionId,
  onEdit,
  summaryFields,
  expandedContent,
  kvCols = 3,
  compactEmpty = false,
}: ReviewSummaryCardProps) {
  const [expanded, setExpanded] = useState(false);

  const badgeVariant =
    status === 'complete' ? 'success' : status === 'action_required' ? 'warning' : 'neutral';
  const badgeLabel =
    status === 'complete'
      ? 'Complete'
      : status === 'action_required'
        ? 'Action Required'
        : 'Not Configured';

  return (
    <section
      id={id}
      className={`reg-review-card reg-review-card--${status}${compactEmpty ? ' reg-review-card--compact' : ''}`}
    >
      <div className="reg-review-card-header">
        <div className="reg-review-card-title-wrap">
          <span className="reg-review-card-icon" aria-hidden="true">
            <BezentIcon name={icon} size={15} />
          </span>
          <h4 className="reg-review-card-title">{title}</h4>
          <Badge variant={badgeVariant} size="sm">
            {badgeLabel}
          </Badge>
        </div>
        <div className="reg-review-card-header-actions">
          {expandedContent && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="reg-review-card-edit-btn"
              onClick={() => onEdit(sectionId)}
            >
              Edit
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            className="reg-review-card-review-btn"
            onClick={() => {
              if (expandedContent) {
                setExpanded((prev) => !prev);
              } else {
                onEdit(sectionId);
              }
            }}
          >
            {expanded ? 'Show Less' : 'Review'}
          </Button>
        </div>
      </div>

      <div
        className={`reg-review-kv-list${kvCols === 4 ? ' reg-review-kv-list--4col' : kvCols === 3 ? ' reg-review-kv-list--3col' : ''}`}
      >
        {summaryFields}
      </div>

      {expanded && expandedContent && (
        <div className="reg-review-expanded-block">{expandedContent}</div>
      )}
    </section>
  );
}

export function ReviewSection({
  data,
  onEditSection,
  onDeleteFamilyMember,
  onDeleteNominee,
  onDeleteTask,
  onDeleteAsset,
  onDeleteSkill,
  onDeleteSecondaryContact,
  onDeleteDocument,
  onCreateEmployee,
  portalAccessEnabled,
  onPortalAccessChange,
  isSubmitting = false,
  submitError = null,
  documentSyncWarning = null,
  createdEmployee = null,
  onDone,
  mode = 'registration',
}: ReviewSectionProps) {
  const navigate = useNavigate();
  const [showValidationModal, setShowValidationModal] = useState(false);

  const calculatePendingFields = (): PendingFieldItem[] => {
    const pending: PendingFieldItem[] = [];

    if (!data.general.employeeId?.trim()) {
      pending.push({
        sectionId: 'general',
        sectionLabel: 'General Information',
        fieldName: 'Employee ID',
        reason: 'Required',
      });
    }
    if (!data.general.joiningDate?.trim()) {
      pending.push({
        sectionId: 'general',
        sectionLabel: 'General Information',
        fieldName: 'Joining Date',
        reason: 'Required',
      });
    }
    if (!data.general.department?.trim()) {
      pending.push({
        sectionId: 'general',
        sectionLabel: 'General Information',
        fieldName: 'Department',
        reason: 'Required',
      });
    }

    if (!data.personal.fullName?.trim()) {
      pending.push({
        sectionId: 'personal',
        sectionLabel: 'Personal Information',
        fieldName: 'Full Name',
        reason: 'Required',
      });
    }
    if (!data.personal.personalEmail?.trim()) {
      pending.push({
        sectionId: 'personal',
        sectionLabel: 'Personal Information',
        fieldName: 'Personal Email',
        reason: 'Required',
      });
    }
    if (!data.personal.mobilePhone?.trim()) {
      pending.push({
        sectionId: 'personal',
        sectionLabel: 'Personal Information',
        fieldName: 'Mobile Phone',
        reason: 'Required',
      });
    }
    if ((data.personal.educationDetails?.length ?? 0) === 0) {
      pending.push({
        sectionId: 'personal',
        sectionLabel: 'Personal Information',
        fieldName: 'Education Details',
        reason: 'At least one qualification required',
      });
    }

    if (data.emergency.primaryContact?.name && !data.emergency.primaryContact?.phone?.trim()) {
      pending.push({
        sectionId: 'emergency',
        sectionLabel: 'Emergency Contact',
        fieldName: 'Primary Contact Phone',
        reason: 'Phone required when name is entered',
      });
    }

    if (data.accounts) {
      if (data.accounts.accountNumber && !data.accounts.ifscCode) {
        pending.push({
          sectionId: 'accounts',
          sectionLabel: 'Accounts',
          fieldName: 'IFSC Code',
          reason: 'Required when bank account is provided',
        });
      }
      if (
        data.accounts.accountNumber &&
        data.accounts.reEnterAccountNumber &&
        data.accounts.accountNumber !== data.accounts.reEnterAccountNumber
      ) {
        pending.push({
          sectionId: 'accounts',
          sectionLabel: 'Accounts',
          fieldName: 'Account Number Verification',
          reason: 'Account numbers do not match',
        });
      }
    }

    const companyEmail = data.onlineAccess?.officialEmail?.trim() ?? '';
    if (!companyEmail) {
      pending.push({
        sectionId: 'online_access',
        sectionLabel: 'Online Access',
        fieldName: 'Company Email',
        reason: 'Required',
      });
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(companyEmail)) {
      pending.push({
        sectionId: 'online_access',
        sectionLabel: 'Online Access',
        fieldName: 'Company Email',
        reason: 'Invalid email format',
      });
    }

    if (data.documents.items.length > 0) {
      data.documents.items.forEach((doc) => {
        if (!data.documents.isExperiencedHire && doc.category?.includes('Professional History')) {
          return;
        }
        if (doc.isRequired && doc.status === 'Rejected') {
          pending.push({
            sectionId: 'documents',
            sectionLabel: 'Documents',
            fieldName: doc.name,
            reason: 'Verification Rejected',
          });
        }
      });
    }

    return pending;
  };

  const pendingItems = calculatePendingFields();
  const isComplete = pendingItems.length === 0;

  const sectionPendingMap: Record<string, PendingFieldItem[]> = {};
  pendingItems.forEach((item) => {
    if (!sectionPendingMap[item.sectionId]) {
      sectionPendingMap[item.sectionId] = [];
    }
    sectionPendingMap[item.sectionId]!.push(item);
  });

  const handleFinalCreateClick = () => {
    if (isSubmitting) return;
    if (!isComplete) {
      setShowValidationModal(true);
    } else {
      onCreateEmployee?.();
    }
  };

  const confirmAndDelete = (itemName: string, deleteCallback?: () => void) => {
    if (
      deleteCallback &&
      window.confirm(`Are you sure you want to delete ${itemName}? This action cannot be undone.`)
    ) {
      deleteCallback();
    }
  };

  const sectionStatus = (id: RegistrationSectionId, hasData: boolean): CardStatus => {
    if (sectionPendingMap[id]?.length) return 'action_required';
    return hasData ? 'complete' : 'optional';
  };

  const currentAddress = [
    data.personal.currentStreet,
    data.personal.currentCity,
    data.personal.currentState,
    data.personal.currentPin,
    data.personal.currentCountry,
  ]
    .filter(Boolean)
    .join(', ');

  const permanentAddress = [
    data.personal.permanentStreet,
    data.personal.permanentCity,
    data.personal.permanentState,
    data.personal.permanentPin,
    data.personal.permanentCountry,
  ]
    .filter(Boolean)
    .join(', ');

  const enabledModules = data.onlineAccess.moduleAccess
    ? Object.entries(data.onlineAccess.moduleAccess)
        .filter(([, enabled]) => enabled)
        .map(([mod]) => formatEnum(mod))
    : [];

  const enabledBenefits = data.accounts?.benefits
    ? Object.entries(data.accounts.benefits)
        .filter(([, enabled]) => enabled)
        .map(([name]) => formatEnum(name))
    : [];

  const hasSkills = data.skills.length > 0;

  const generalStatus = sectionStatus('general', Boolean(data.general.employeeId));
  const personalStatus = sectionStatus('personal', Boolean(data.personal.fullName));
  const onboardingStatus = sectionStatus(
    'onboarding',
    data.onboarding.tasks.length > 0 || data.onboarding.assets.length > 0,
  );
  const emergencyStatus = sectionStatus('emergency', Boolean(data.emergency.primaryContact?.name));
  const accountsStatus = sectionStatus(
    'accounts',
    Boolean(data.accounts?.bankName || data.accounts?.accountNumber || data.accounts?.annualCtc),
  );
  const onlineAccessStatus = sectionStatus(
    'personal',
    Boolean(data.onlineAccess.officialEmail || data.onlineAccess.username),
  );
  const documentsStatus = sectionStatus(
    'documents',
    data.documents.items.length > 0 || Boolean(data.documents.passportPhoto?.fileName),
  );

  const outlineSections: Array<{
    anchorId: string;
    label: string;
    status: CardStatus;
  }> = [
    { anchorId: 'review-card-general', label: 'General', status: generalStatus },
    { anchorId: 'review-card-personal', label: 'Personal', status: personalStatus },
    { anchorId: 'review-card-onboarding', label: 'Onboarding', status: onboardingStatus },
    ...(hasSkills
      ? [{ anchorId: 'review-card-skills', label: 'Skills', status: 'complete' as CardStatus }]
      : []),
    { anchorId: 'review-card-emergency', label: 'Emergency Contact', status: emergencyStatus },
    { anchorId: 'review-card-accounts', label: 'Accounts', status: accountsStatus },
    { anchorId: 'review-card-online-access', label: 'Online Access', status: onlineAccessStatus },
    { anchorId: 'review-card-documents', label: 'Documents', status: documentsStatus },
  ];

  const scrollToSectionCard = (anchorId: string) => {
    if (typeof document !== 'undefined') {
      document.getElementById(anchorId)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  };

  return (
    <div className="review-section">
      {submitError && (
        <Alert variant="danger">
          <Stack gap="xs">
            <strong>Creation Failed</strong>
            <span>{submitError}</span>
          </Stack>
        </Alert>
      )}

      <div className="reg-review-workspace">
        {/* LEFT STICKY SUMMARY & SUBMISSION RAIL */}
        <aside className="reg-review-rail">
          <div
            className={`reg-review-status-panel${isComplete ? ' is-complete' : ' is-pending'}`}
            role="status"
          >
            <div className="reg-review-status-panel__top">
              <div className="reg-review-status-panel__heading">
                <span className="reg-review-status-panel__icon" aria-hidden="true">
                  <BezentIcon name={isComplete ? 'checkCircle' : 'warning'} size={18} />
                </span>
                <div className="reg-review-status-panel__copy">
                  <strong className="reg-review-status-panel__title">
                    {isComplete ? 'Registration Ready' : 'Pending Action Required'}
                  </strong>
                  <span className="reg-review-status-panel__desc">
                    {isComplete
                      ? 'Core registration details verified. Ready to create employee record.'
                      : `${pendingItems.length} required field${pendingItems.length > 1 ? 's' : ''} need attention across ${Object.keys(sectionPendingMap).length} section(s).`}
                  </span>
                </div>
              </div>
              <Badge variant={isComplete ? 'success' : 'warning'}>
                {isComplete ? 'Verified' : `${pendingItems.length} Pending`}
              </Badge>
            </div>

            {!isComplete && (
              <div className="reg-review-pending-bar">
                <div className="reg-review-pending-header">
                  <span>Pending Work Summary ({pendingItems.length})</span>
                </div>
                <div className="reg-review-pending-list">
                  {pendingItems.map((item, idx) => (
                    <button
                      key={`${item.sectionId}-${item.fieldName}-${idx}`}
                      type="button"
                      className="reg-review-pending-row"
                      onClick={() => onEditSection(item.sectionId)}
                    >
                      <span className="reg-review-pending-row__text">
                        <strong>{item.sectionLabel}:</strong> {item.fieldName}
                      </span>
                      <span className="reg-review-pending-row__action" aria-hidden="true">
                        Fix →
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Section Readiness Quick Jump */}
          <div className="reg-review-outline">
            <div className="reg-review-outline__header">Sections Overview</div>
            <div className="reg-review-outline__list">
              {outlineSections.map((sec) => (
                <button
                  key={sec.anchorId}
                  type="button"
                  className="reg-review-outline__item"
                  onClick={() => scrollToSectionCard(sec.anchorId)}
                >
                  <span
                    className={`reg-review-outline__dot reg-review-outline__dot--${sec.status}`}
                    aria-hidden="true"
                  />
                  <span className="reg-review-outline__label">{sec.label}</span>
                  <span className="reg-review-outline__status">
                    {sec.status === 'complete'
                      ? 'Ready'
                      : sec.status === 'action_required'
                        ? 'Action'
                        : 'Optional'}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* ESS Portal Access + Final Submit Actions */}
          {mode !== 'edit' && onPortalAccessChange && (
            <div className="reg-review-complete-bar reg-review-complete-bar--rail">
              <div className="reg-review-complete-bar__copy">
                <strong>ESS Portal Access</strong>
                <span className="reg-review-kv-label">
                  Provision an Employee Self-Service login account using the employee&apos;s Work
                  Email upon creation.
                </span>
              </div>
              <Switch
                checked={Boolean(portalAccessEnabled)}
                onChange={(e) => onPortalAccessChange(e.target.checked)}
                label="Grant ESS Portal Access"
              />
            </div>
          )}

          <div className="reg-review-complete-bar reg-review-complete-bar--rail">
            <div className="reg-review-complete-bar__copy">
              <strong>
                {mode === 'edit'
                  ? 'Update Review & Save Changes'
                  : 'Registration Review & Completion'}
              </strong>
              <span className="reg-review-kv-label">
                {mode === 'edit'
                  ? 'Verify updated sections before saving changes to the employee record.'
                  : 'Verify required sections before creating the official employee record.'}
              </span>
            </div>
            <Button
              type="button"
              variant="primary"
              size="lg"
              disabled={isSubmitting}
              onClick={handleFinalCreateClick}
              className="reg-review-submit-btn"
            >
              {isSubmitting
                ? mode === 'edit'
                  ? 'Saving Changes...'
                  : 'Creating Employee...'
                : mode === 'edit'
                  ? 'Save Changes'
                  : 'Create Employee'}
            </Button>
          </div>
        </aside>

        {/* RIGHT VERTICAL SCANNABLE REVIEW DOSSIER */}
        <div className="reg-review-grid">
          {/* 1. General Information */}
          <ReviewSummaryCard
            id="review-card-general"
            title="1. General Information"
            icon="workforce"
            status={generalStatus}
            sectionId="general"
            onEdit={onEditSection}
            kvCols={3}
            summaryFields={
              <>
                <KvItem label="Employee ID" value={formatText(data.general.employeeId)} />
                <KvItem label="Department" value={formatText(data.general.department)} />
                <KvItem label="Designation" value={formatText(data.general.designation)} />
                <KvItem label="Joining Date" value={formatText(data.general.joiningDate)} />
                <KvItem label="Employment Type" value={formatEnum(data.general.employmentType)} />
                <KvItem label="Shift Pattern" value={formatText(data.general.shiftPattern)} />
              </>
            }
            expandedContent={
              <div className="reg-review-kv-list">
                <KvItem label="Status" value={formatEnum(data.general.employmentStatus)} />
                <KvItem label="Team" value={formatText(data.general.team)} />
                <KvItem label="Grade / Level" value={formatText(data.general.gradeLevel)} />
                <KvItem
                  label="Reporting Manager"
                  value={data.general.reportingManager || 'Unassigned'}
                />
                <KvItem
                  label="Organisation Unit"
                  value={formatText(data.general.organisationUnit)}
                />
                <KvItem label="Office Location" value={formatText(data.general.officeLocation)} />
                <KvItem
                  label="Confirmed Joining"
                  value={formatText(data.general.confirmedJoiningDate)}
                />
                <KvItem label="End Date" value={formatText(data.general.endDate)} />
                <KvItem label="Source of Hire" value={formatEnum(data.general.sourceOfHire)} />
                <KvItem label="Probation Period" value={formatText(data.general.probationPeriod)} />
                <KvItem label="Notice Period" value={formatText(data.general.noticePeriod)} />
              </div>
            }
          />

          {/* 2. Personal Information */}
          <ReviewSummaryCard
            id="review-card-personal"
            title="2. Personal Information"
            icon="user"
            status={personalStatus}
            sectionId="personal"
            onEdit={onEditSection}
            kvCols={4}
            summaryFields={
              <>
                <KvItem label="Full Name" value={formatText(data.personal.fullName)} />
                <KvItem label="Personal Email" value={formatText(data.personal.personalEmail)} />
                <KvItem label="Mobile Phone" value={formatText(data.personal.mobilePhone)} />
                <KvItem label="Gender" value={formatEnum(data.personal.gender)} />
              </>
            }
            expandedContent={
              <>
                <div className="reg-review-kv-list">
                  <KvItem label="Date of Birth" value={formatText(data.personal.dob)} />
                  <KvItem label="Marital Status" value={formatEnum(data.personal.maritalStatus)} />
                  <KvItem label="Nationality" value={formatText(data.personal.nationality)} />
                  <KvItem label="Blood Group" value={formatText(data.personal.bloodGroup)} />
                  <KvItem label="Aadhaar" value={formatText(data.personal.aadhaarNumber)} />
                  <KvItem label="PAN" value={formatText(data.personal.panNumber)} />
                  <KvItem
                    label="Differently Abled"
                    value={formatText(data.personal.differentlyAbled)}
                  />
                  <KvItem
                    label="Emergency Phone"
                    value={formatText(data.personal.emergencyPhone)}
                  />
                  <KvItem label="Current Address" value={currentAddress || '—'} fullWidth />
                  <KvItem label="Permanent Address" value={permanentAddress || '—'} fullWidth />
                </div>
                {(data.personal.educationDetails?.length ?? 0) > 0 && (
                  <Stack gap="xs">
                    <span className="reg-review-kv-label">
                      Education Details ({data.personal.educationDetails!.length})
                    </span>
                    {data.personal.educationDetails!.map((edu) => (
                      <div key={edu.id} className="reg-review-subitem">
                        <span>
                          <strong>{edu.qualificationLevel}</strong>
                          {edu.degreeCourse ? ` — ${edu.degreeCourse}` : ''}
                          {edu.institution ? ` (${edu.institution})` : ''}
                          {edu.yearOfPassing ? ` · ${edu.yearOfPassing}` : ''}
                          {edu.score ? ` · ${edu.score}` : ''}
                        </span>
                      </div>
                    ))}
                  </Stack>
                )}
                {data.personal.familyMembers.length > 0 && (
                  <Stack gap="xs">
                    <span className="reg-review-kv-label">
                      Family Members ({data.personal.familyMembers.length})
                    </span>
                    {data.personal.familyMembers.map((fm) => (
                      <div key={fm.id} className="reg-review-subitem">
                        <span>
                          <strong>{fm.name}</strong> ({fm.relationship})
                        </span>
                        {onDeleteFamilyMember && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              confirmAndDelete(fm.name, () => onDeleteFamilyMember(fm.id))
                            }
                          >
                            Delete
                          </Button>
                        )}
                      </div>
                    ))}
                  </Stack>
                )}
                {data.personal.nominationDetails.length > 0 && (
                  <Stack gap="xs">
                    <span className="reg-review-kv-label">
                      Nominations ({data.personal.nominationDetails.length})
                    </span>
                    {data.personal.nominationDetails.map((nom) => (
                      <div key={nom.id} className="reg-review-subitem">
                        <span>
                          <strong>{nom.nomineeName}</strong> ({nom.relationship} · {nom.percentage}
                          %)
                        </span>
                        {onDeleteNominee && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              confirmAndDelete(nom.nomineeName, () => onDeleteNominee(nom.id))
                            }
                          >
                            Delete
                          </Button>
                        )}
                      </div>
                    ))}
                  </Stack>
                )}
              </>
            }
          />

          {/* 3. Onboarding */}
          <ReviewSummaryCard
            id="review-card-onboarding"
            title="3. Onboarding"
            icon="onboarding"
            status={onboardingStatus}
            sectionId="onboarding"
            onEdit={onEditSection}
            kvCols={3}
            compactEmpty={data.onboarding.tasks.length === 0 && data.onboarding.assets.length === 0}
            summaryFields={
              data.onboarding.tasks.length > 0 || data.onboarding.assets.length > 0 ? (
                <>
                  <KvItem label="Tasks Assigned" value={String(data.onboarding.tasks.length)} />
                  <KvItem label="Assets Allocated" value={String(data.onboarding.assets.length)} />
                  <KvItem
                    label="Next Task"
                    value={data.onboarding.tasks[0]?.taskDescription || 'None'}
                  />
                </>
              ) : (
                <KvItem
                  label="Onboarding"
                  value="No onboarding tasks or assets configured for this registration."
                  fullWidth
                  mutedNote
                />
              )
            }
            expandedContent={
              data.onboarding.tasks.length > 0 || data.onboarding.assets.length > 0 ? (
                <>
                  {data.onboarding.tasks.map((task) => (
                    <div key={task.id} className="reg-review-subitem">
                      <span>
                        <strong>{task.taskDescription}</strong>
                        {task.assignedTo ? ` · ${task.assignedTo}` : ''}
                      </span>
                      {onDeleteTask && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            confirmAndDelete(task.taskDescription, () => onDeleteTask(task.id))
                          }
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  ))}
                  {data.onboarding.assets.map((asset) => (
                    <div key={asset.id} className="reg-review-subitem">
                      <span>
                        <strong>{asset.assetName}</strong> ({asset.category} × {asset.quantity})
                      </span>
                      {onDeleteAsset && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            confirmAndDelete(asset.assetName, () => onDeleteAsset(asset.id))
                          }
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  ))}
                </>
              ) : undefined
            }
          />

          {/* Skills & Qualifications (shown only when pre-populated, e.g. from recruitment) */}
          {hasSkills && (
            <ReviewSummaryCard
              id="review-card-skills"
              title="Skills & Qualifications"
              icon="learning"
              status="complete"
              sectionId="skills"
              onEdit={onEditSection}
              kvCols={3}
              summaryFields={
                <>
                  <KvItem label="Total Skills" value={String(data.skills.length)} />
                  <KvItem label="Primary Skill" value={data.skills[0]?.skill || '—'} />
                  <KvItem
                    label="Proficiency / Exp"
                    value={
                      data.skills[0]
                        ? `${data.skills[0].level || '—'} · ${data.skills[0].yearsExperience} yrs`
                        : '—'
                    }
                    fullWidth
                  />
                </>
              }
              expandedContent={
                <>
                  {data.skills.map((skill) => (
                    <div key={skill.id} className="reg-review-subitem">
                      <span>
                        <strong>{skill.skill}</strong> ({skill.level} · {skill.yearsExperience} yrs)
                      </span>
                      {onDeleteSkill && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            confirmAndDelete(skill.skill, () => onDeleteSkill(skill.id))
                          }
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  ))}
                </>
              }
            />
          )}

          {/* 4. Emergency Contact */}
          <ReviewSummaryCard
            id="review-card-emergency"
            title="4. Emergency Contact"
            icon="employees"
            status={emergencyStatus}
            sectionId="personal"
            onEdit={onEditSection}
            kvCols={3}
            compactEmpty={!data.emergency.primaryContact}
            summaryFields={
              data.emergency.primaryContact ? (
                <>
                  <KvItem
                    label="Primary Contact"
                    value={formatText(data.emergency.primaryContact.name)}
                  />
                  <KvItem
                    label="Relationship"
                    value={formatText(data.emergency.primaryContact.relationship)}
                  />
                  <KvItem label="Phone" value={formatText(data.emergency.primaryContact.phone)} />
                </>
              ) : (
                <KvItem
                  label="Emergency Contact"
                  value="No emergency contacts registered for this employee."
                  fullWidth
                  mutedNote
                />
              )
            }
            expandedContent={
              data.emergency.primaryContact || data.emergency.secondaryContact ? (
                <>
                  {data.emergency.primaryContact && (
                    <div className="reg-review-kv-list">
                      <KvItem
                        label="Alt Phone"
                        value={formatText(data.emergency.primaryContact.altPhone)}
                      />
                      <KvItem
                        label="Email"
                        value={formatText(data.emergency.primaryContact.email)}
                      />
                      <KvItem
                        label="Address"
                        value={formatText(data.emergency.primaryContact.address)}
                        fullWidth
                      />
                    </div>
                  )}
                  {data.emergency.secondaryContact && (
                    <div className="reg-review-subitem">
                      <span>
                        Secondary: <strong>{data.emergency.secondaryContact.name}</strong> (
                        {data.emergency.secondaryContact.relationship} ·{' '}
                        {data.emergency.secondaryContact.phone})
                      </span>
                      {onDeleteSecondaryContact && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            confirmAndDelete('secondary contact', onDeleteSecondaryContact)
                          }
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  )}
                </>
              ) : undefined
            }
          />

          {/* 5. Accounts */}
          <ReviewSummaryCard
            id="review-card-accounts"
            title="5. Accounts"
            icon="payroll"
            status={accountsStatus}
            sectionId="accounts"
            onEdit={onEditSection}
            kvCols={4}
            compactEmpty={!data.accounts}
            summaryFields={
              data.accounts ? (
                <>
                  <KvItem label="Bank Name" value={formatText(data.accounts.bankName)} />
                  <KvItem label="IFSC Code" value={formatText(data.accounts.ifscCode)} />
                  <KvItem
                    label="Account Number"
                    value={maskAccountNumber(data.accounts.accountNumber)}
                  />
                  <KvItem
                    label="Annual CTC"
                    value={
                      data.accounts.annualCtc
                        ? `₹${data.accounts.annualCtc.toLocaleString('en-IN')}`
                        : '—'
                    }
                  />
                </>
              ) : (
                <KvItem
                  label="Accounts"
                  value="Bank account and statutory details not configured."
                  fullWidth
                  mutedNote
                />
              )
            }
            expandedContent={
              data.accounts ? (
                <div className="reg-review-kv-list">
                  <KvItem label="Holder Name" value={formatText(data.accounts.accountHolderName)} />
                  <KvItem label="Branch" value={formatText(data.accounts.branchName)} />
                  <KvItem label="Pay Grade" value={formatText(data.accounts.payGrade)} />
                  <KvItem
                    label="Salary Structure"
                    value={formatText(data.accounts.salaryStructure)}
                  />
                  <KvItem label="Payroll Group" value={formatText(data.accounts.payrollGroup)} />
                  <KvItem label="Tax Regime" value={formatText(data.accounts.taxRegime)} />
                  <KvItem
                    label="Statutory"
                    value={
                      [
                        data.accounts.pfApplicable ? 'PF' : null,
                        data.accounts.esiApplicable ? 'ESI' : null,
                        data.accounts.ptApplicable ? 'PT' : null,
                      ]
                        .filter(Boolean)
                        .join(', ') || '—'
                    }
                  />
                  <KvItem
                    label="Benefits"
                    value={enabledBenefits.length > 0 ? enabledBenefits.join(', ') : '—'}
                  />
                </div>
              ) : undefined
            }
          />

          {/* 6. Online Access */}
          <ReviewSummaryCard
            id="review-card-online-access"
            title="6. Online Access"
            icon="settings"
            status={onlineAccessStatus}
            sectionId="personal"
            onEdit={onEditSection}
            kvCols={3}
            compactEmpty={!(data.onlineAccess.officialEmail || data.onlineAccess.username)}
            summaryFields={
              data.onlineAccess.officialEmail || data.onlineAccess.username ? (
                <>
                  <KvItem
                    label="Official Email"
                    value={formatText(data.onlineAccess.officialEmail)}
                  />
                  <KvItem label="Username" value={formatText(data.onlineAccess.username)} />
                  <KvItem
                    label="Role"
                    value={formatText(
                      data.onlineAccess.employeeRole || data.onlineAccess.portalRoleScope,
                    )}
                  />
                </>
              ) : (
                <KvItem
                  label="Online Access"
                  value="Online access and credentials not yet configured."
                  fullWidth
                  mutedNote
                />
              )
            }
            expandedContent={
              <div className="reg-review-kv-list">
                <KvItem
                  label="Account Active"
                  value={data.onlineAccess.accountActive ? 'Active' : 'Inactive'}
                />
                <KvItem label="MFA Required" value={data.onlineAccess.mfaRequired ? 'Yes' : 'No'} />
                <KvItem label="Invitation" value={formatText(data.onlineAccess.invitationStatus)} />
                <KvItem
                  label="Modules"
                  value={enabledModules.length > 0 ? enabledModules.join(', ') : 'Standard'}
                />
              </div>
            }
          />

          {/* 7. Documents */}
          <ReviewSummaryCard
            id="review-card-documents"
            title="7. Documents"
            icon="documents"
            status={documentsStatus}
            sectionId="documents"
            onEdit={onEditSection}
            kvCols={3}
            compactEmpty={
              data.documents.items.length === 0 && !data.documents.passportPhoto?.fileName
            }
            summaryFields={
              data.documents.items.length > 0 || Boolean(data.documents.passportPhoto?.fileName) ? (
                <>
                  <KvItem
                    label="Hire Type"
                    value={data.documents.isExperiencedHire ? 'Experienced' : 'Fresher'}
                  />
                  <KvItem label="Documents" value={String(data.documents.items.length)} />
                  <KvItem
                    label="Passport Photo"
                    value={
                      data.documents.passportPhoto?.previewUrl ? (
                        <Inline gap="sm" align="center">
                          <div className="reg-review-photo-thumb">
                            <img
                              src={data.documents.passportPhoto.previewUrl}
                              alt="Passport photograph"
                              className="reg-photo-img"
                            />
                          </div>
                          <span>
                            {data.documents.passportPhoto.fileName || 'Uploaded'}
                            {data.documents.passportPhoto.fileSizeFormatted
                              ? ` (${data.documents.passportPhoto.fileSizeFormatted})`
                              : ''}
                          </span>
                        </Inline>
                      ) : (
                        data.documents.passportPhoto?.fileName || 'Not Uploaded'
                      )
                    }
                  />
                </>
              ) : (
                <KvItem
                  label="Documents"
                  value="No documents uploaded yet for this employee."
                  fullWidth
                  mutedNote
                />
              )
            }
            expandedContent={
              data.documents.items.length > 0 ? (
                <>
                  {data.documents.items.map((doc) => (
                    <div key={doc.id} className="reg-review-subitem">
                      <span>
                        <strong>{doc.name}</strong> · {doc.status || 'Pending'}
                      </span>
                      {onDeleteDocument && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => confirmAndDelete(doc.name, () => onDeleteDocument(doc.id))}
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  ))}
                </>
              ) : undefined
            }
          />
        </div>
      </div>

      {showValidationModal && (
        <Modal
          isOpen={showValidationModal}
          onClose={() => setShowValidationModal(false)}
          title={
            mode === 'edit'
              ? `Cannot Save Changes — Pending Items (${pendingItems.length})`
              : `Cannot Create Employee — Pending Items (${pendingItems.length})`
          }
          size="md"
        >
          <Stack gap="md">
            <Alert variant="danger">
              The registration cannot be completed because required information is still pending:
            </Alert>
            <Stack gap="xs">
              {pendingItems.map((item, idx) => (
                <Inline key={idx} justify="between" align="center">
                  <span>
                    <strong>{item.sectionLabel}</strong>: {item.fieldName} ({item.reason})
                  </span>
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setShowValidationModal(false);
                      onEditSection(item.sectionId);
                    }}
                  >
                    Fix Now →
                  </Button>
                </Inline>
              ))}
            </Stack>
            <Inline justify="end">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowValidationModal(false)}
              >
                Close &amp; Review
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}

      {Boolean(createdEmployee) && (
        <Modal
          isOpen={Boolean(createdEmployee)}
          onClose={onDone || (() => {})}
          title="Employee Registration Complete!"
          size="md"
        >
          <Stack gap="md">
            <Alert variant="success">
              Employee{' '}
              <strong>{createdEmployee?.name || data.personal.fullName || 'New Employee'}</strong>{' '}
              (ID: <strong>{createdEmployee?.employeeNumber || data.general.employeeId}</strong>)
              has been successfully created and registered in BEZENT HRMS.
            </Alert>
            {documentSyncWarning && (
              <Alert variant="warning" title="Document Upload Incomplete">
                {documentSyncWarning}
              </Alert>
            )}
            <Stack gap="xs">
              <span>General employment record created in database</span>
              {data.accounts?.accountNumber && <span>Bank account configured</span>}
              {data.onlineAccess.officialEmail && <span>Official email registered</span>}
              <span>Employee profile activated</span>
            </Stack>
            <Inline justify="end" gap="sm">
              {createdEmployee?.id && (
                <Button
                  type="button"
                  variant="primary"
                  onClick={() =>
                    navigate(`/hrms/workforce/employees/${encodeURIComponent(createdEmployee.id)}`)
                  }
                >
                  View Employee Profile
                </Button>
              )}
              <Button type="button" variant="secondary" onClick={onDone}>
                Go to Directory
              </Button>
            </Inline>
          </Stack>
        </Modal>
      )}
    </div>
  );
}
