import { useEffect, useState, type ReactNode } from 'react';
import {
  Avatar,
  Badge,
  Button,
  IconButton,
  Section,
  Stack,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import type {
  EmployeeActionListItem,
  EmployeeActionType,
} from '../../employee-administration/api/employeeAdministrationApi';
import type { EmployeeProfile } from '../api/employeesApi';
import type { EditableSectionType } from './ProfileSectionInlineForms';
import {
  EMPLOYMENT_STATUS_LABELS,
  employmentStatusVariant,
  employmentTypeLabel,
  formatDate,
  getAvatarColor,
  getInitials,
} from '../model/employeeModel';
import {
  AccountsSection,
  CanonicalPersonalSection,
  ContactSection,
  EmergencyContactsSection,
  EmploymentSection,
  OrganizationSection,
  PayrollSection,
  ProfileOverview,
  DocumentsSection,
  SystemAccountsSection,
  SkillsSection,
  WorkSection,
} from './ProfileSections';
import { MilestonesSection } from './MilestonesSection';
import { ChangeShiftModal } from '../../shifts/components/ChangeShiftModal';
import { useToast } from '../../../../platform/toast';

/**
 * 10 Canonical sections for Employee Profile V2 Workspace:
 * 1. Overview
 * 2. Personal
 * 3. Employment
 * 4. Organization
 * 5. Attendance
 * 6. Payroll
 * 7. Documents
 * 8. Skills
 * 9. Access
 * 10. History
 */
export const PROFILE_TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'personal', label: 'Personal' },
  { id: 'employment', label: 'Employment' },
  { id: 'organization', label: 'Organization' },
  { id: 'attendance', label: 'Attendance' },
  { id: 'payroll', label: 'Payroll' },
  { id: 'documents', label: 'Documents' },
  { id: 'skills', label: 'Skills' },
  { id: 'access', label: 'Access' },
  { id: 'history', label: 'History' },
] as const;

export type ProfileTabId =
  | (typeof PROFILE_TABS)[number]['id']
  | 'emergency'
  | 'contact'
  | 'work'
  | 'accounts'
  | 'milestones';

const LEGACY_TAB_MAP: Record<string, ProfileTabId> = {
  emergency: 'personal',
  contact: 'personal',
  work: 'attendance',
  accounts: 'payroll',
  milestones: 'history',
};

export function resolveProfileTab(value: string | null): ProfileTabId {
  if (!value) return 'overview';
  if (PROFILE_TABS.some((tab) => tab.id === value)) return value as ProfileTabId;
  return LEGACY_TAB_MAP[value] ?? 'overview';
}

export function isProfileTab(value: string | null): value is ProfileTabId {
  if (!value) return false;
  return PROFILE_TABS.some((tab) => tab.id === value) || value in LEGACY_TAB_MAP;
}

export interface EmployeeProfileViewProps {
  profile: EmployeeProfile;
  activeTab: ProfileTabId;
  onTabChange: (tab: ProfileTabId) => void;
  onBack: () => void;
  onOpenEmployee: (employeeId: string) => void;
  onNavigateWorkflow?: (path: string) => void;
  /** Edit profile action callback (permission checked by caller) */
  onEditProfile?: () => void;
  /** Opens a pre-filled Employee Administration action modal for this employee. */
  onStartAction?: (actionType: EmployeeActionType) => void;
  canEdit?: boolean;
  canViewPayroll?: boolean;
  canViewDocuments?: boolean;
  canViewAttendance?: boolean;
  canManageActions?: boolean;
  /** Shows "Change Shift" on Working Hours (permission checked by caller). */
  canChangeShift?: boolean;
  onEditSection?: (section: EditableSectionType) => void;
  onReload?: () => void;
  /** Documents tab state */
  documents?: Array<{
    id: string;
    documentName: string;
    category: string;
    status: string;
    expiryDate: string | null;
    updatedAt: string;
  }>;
  documentsLoading?: boolean;
  documentsError?: string | null;
  documentsHasMore?: boolean;
  documentsLoadingMore?: boolean;
  onViewDocument?: (id: string) => void;
  onRetryDocuments?: () => void;
  onLoadMoreDocuments?: () => void;
  /** Recent actions for Overview */
  recentActions?: EmployeeActionListItem[];
  onOpenAction?: (actionId: string) => void;
  /** Employment history content (loaded separately from Employee Administration). */
  history: ReactNode;
}

/**
 * Working Hours, with the Change Shift dialog for users who may change shifts. Kept apart
 * so that EmployeeProfileView itself stays free of hooks.
 */
function WorkingHoursSection({
  profile,
  canChangeShift,
  onReload,
}: {
  profile: EmployeeProfile;
  canChangeShift: boolean;
  onReload?: () => void;
}) {
  const toast = useToast();
  const [changingShift, setChangingShift] = useState(false);
  const { employee } = profile;
  // People who have left keep their last working hours.
  const showChangeShift =
    canChangeShift &&
    employee.employmentStatus !== 'terminated' &&
    employee.employmentStatus !== 'resigned';

  return (
    <>
      <WorkSection
        workSchedule={profile.workSchedule}
        onChangeShift={showChangeShift ? () => setChangingShift(true) : undefined}
      />
      {showChangeShift && (
        <ChangeShiftModal
          isOpen={changingShift}
          employeeId={employee.id}
          employeeName={employee.fullName}
          onClose={() => setChangingShift(false)}
          onChanged={(message) => {
            toast.success(message);
            onReload?.();
          }}
        />
      )}
    </>
  );
}

/** Isolated More Actions dropdown so EmployeeProfileView itself stays free of hooks. */
function EmployeeMoreActionsMenu({
  items,
}: {
  items: Array<{ label: string; onClick: () => void }>;
}) {
  const [moreOpen, setMoreOpen] = useState(false);

  useEffect(() => {
    if (!moreOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest?.('.bezent-profile-v2-more-wrap')) {
        setMoreOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false);
      }
    };
    window.addEventListener('click', handleOutside);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('click', handleOutside);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [moreOpen]);

  if (items.length === 0) return null;

  return (
    <div className="bezent-profile-v2-more-wrap">
      <Button
        variant="secondary"
        size="sm"
        aria-expanded={moreOpen}
        aria-haspopup="menu"
        onClick={() => setMoreOpen((prev) => !prev)}
      >
        More Actions
        <BezentIcon name="chevronDown" size={14} />
      </Button>
      {moreOpen && (
        <div className="bezent-profile-v2-more-menu" role="menu">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className="bezent-profile-v2-more-item"
              onClick={() => {
                setMoreOpen(false);
                item.onClick();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Canonical Employee Profile V2 Workspace: the employee's current HR record. */
export function EmployeeProfileView({
  profile,
  activeTab,
  onTabChange,
  onBack,
  onOpenEmployee,
  onNavigateWorkflow = () => {},
  onEditProfile,
  onStartAction,
  canEdit = false,
  canViewPayroll = true,
  canViewDocuments = true,
  canViewAttendance = true,
  canManageActions = false,
  canChangeShift = false,
  onEditSection,
  onReload,
  documents = [],
  documentsLoading = false,
  documentsError = null,
  documentsHasMore = false,
  documentsLoadingMore = false,
  onViewDocument = () => {},
  onRetryDocuments = () => {},
  onLoadMoreDocuments,
  recentActions = [],
  onOpenAction,
  history,
}: EmployeeProfileViewProps) {
  const { employee } = profile;
  const avatarColor = getAvatarColor(employee.id || employee.employeeNumber);

  const visibleTabs = PROFILE_TABS.filter((tab) => {
    if (tab.id === 'attendance' && !canViewAttendance) return false;
    if (tab.id === 'payroll' && !canViewPayroll) return false;
    if (tab.id === 'documents' && !canViewDocuments) return false;
    return true;
  });

  const normalizedTab: ProfileTabId = resolveProfileTab(activeTab);
  const effectiveTab: ProfileTabId = visibleTabs.some((t) => t.id === normalizedTab)
    ? normalizedTab
    : 'overview';

  const isSeparated =
    employee.employmentStatus === 'terminated' || employee.employmentStatus === 'resigned';

  const moreMenuItems: Array<{ label: string; onClick: () => void }> = [];
  if (canManageActions && !isSeparated) {
    moreMenuItems.push(
      {
        label: 'Change Reporting Manager',
        onClick: () =>
          onStartAction
            ? onStartAction('reporting_manager_change')
            : onNavigateWorkflow('/hrms/workforce/transfers'),
      },
      {
        label: 'Initiate Transfer',
        onClick: () =>
          onStartAction
            ? onStartAction('location_transfer')
            : onNavigateWorkflow('/hrms/workforce/transfers'),
      },
      {
        label: 'Request Employment Change',
        onClick: () =>
          onStartAction
            ? onStartAction('employment_status_change')
            : onNavigateWorkflow('/hrms/workforce/promotions'),
      },
    );
  }

  return (
    <Stack gap="lg" className="bezent-employee-profile-workspace">
      <div className="bezent-profile-v2-shell">
        {/* Layer 1: Dark Charcoal / Slate Employee Identity Header */}
        <div className="bezent-profile-v2-hero">
          <div className="bezent-profile-v2-hero__left">
            <IconButton
              label="Back to Employees"
              variant="ghost"
              tooltipDirection="right"
              className="bezent-profile-v2-back-btn"
              onClick={onBack}
              aria-label="Back to Employees"
            >
              <BezentIcon name="arrowLeft" size={20} />
            </IconButton>

            <Avatar
              initials={getInitials(employee.fullName)}
              color={avatarColor}
              size="lg"
              alt={employee.fullName}
            />

            <div className="bezent-profile-v2-identity">
              <h1 className="bezent-profile-v2-name">{employee.fullName}</h1>
              <p className="bezent-profile-v2-meta">
                <span>
                  {[employee.employeeNumber, employee.designationName, employee.departmentName]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {employee.locationName && <span>· {employee.locationName}</span>}
              </p>
            </div>
          </div>

          <div className="bezent-profile-v2-hero__right">
            <Badge variant={employmentStatusVariant(employee.employmentStatus)} size="md">
              {EMPLOYMENT_STATUS_LABELS[employee.employmentStatus]}
            </Badge>
            {canEdit && onEditProfile && (
              <Button variant="primary" size="sm" onClick={onEditProfile}>
                <BezentIcon name="edit" size={14} />
                Edit Profile
              </Button>
            )}
            <EmployeeMoreActionsMenu items={moreMenuItems} />
          </div>
        </div>

        {/* Layer 2: Employee Quick Information */}
        <div className="bezent-profile-v2-quickinfo">
          <div className="bezent-profile-v2-quickitem">
            <span className="bezent-profile-v2-quickitem__label">Date of Joining</span>
            <span className="bezent-profile-v2-quickitem__value">
              {employee.joiningDate ? formatDate(employee.joiningDate) : 'Not Available'}
            </span>
          </div>
          <div className="bezent-profile-v2-quickitem">
            <span className="bezent-profile-v2-quickitem__label">Employment Type</span>
            <span className="bezent-profile-v2-quickitem__value">
              {employmentTypeLabel(employee.employmentType)}
            </span>
          </div>
          <div className="bezent-profile-v2-quickitem">
            <span className="bezent-profile-v2-quickitem__label">Reporting Manager</span>
            <span className="bezent-profile-v2-quickitem__value">
              {employee.reportingManagerId && employee.reportingManagerName ? (
                <Button
                  variant="text"
                  size="sm"
                  onClick={() => onOpenEmployee(employee.reportingManagerId!)}
                >
                  {employee.reportingManagerName}
                </Button>
              ) : (
                'Not Assigned'
              )}
            </span>
          </div>
          <div className="bezent-profile-v2-quickitem">
            <span className="bezent-profile-v2-quickitem__label">Work Location</span>
            <span className="bezent-profile-v2-quickitem__value">
              {employee.locationName || 'Not Available'}
            </span>
          </div>
        </div>

        {/* Layer 3: Single-Row Horizontal Navigation */}
        <div
          className="bezent-profile-v2-tabs"
          role="tablist"
          aria-label="Employee profile sections"
        >
          {visibleTabs.map((tab) => {
            const isSelected = effectiveTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`bezent-profile-v2-tab ${isSelected ? 'is-active' : ''}`}
                onClick={() => onTabChange(tab.id)}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Layer 4: Active Section Content Workspace (Only selected tab renders) */}
      <div className="bezent-profile-v2-workspace" role="tabpanel">
        {effectiveTab === 'overview' && (
          <ProfileOverview
            employee={employee}
            profile={profile}
            documents={documents}
            recentActions={recentActions}
            onOpenEmployee={onOpenEmployee}
            onOpenAction={onOpenAction}
          />
        )}

        {effectiveTab === 'personal' && (
          <Stack gap="lg">
            <CanonicalPersonalSection
              profile={profile}
              canEdit={canEdit}
              onEditSection={onEditSection}
              includeContact={false}
              onReload={onReload}
            />
            <ContactSection
              profile={profile}
              canEdit={canEdit}
              onEditSection={onEditSection}
              includeEmergency
              onReload={onReload}
            />
          </Stack>
        )}

        {effectiveTab === 'employment' && (
          <EmploymentSection
            employee={employee}
            canManageActions={canManageActions}
            onNavigateWorkflow={onNavigateWorkflow}
          />
        )}

        {effectiveTab === 'organization' && (
          <OrganizationSection
            employee={employee}
            canEdit={canEdit}
            canManageActions={canManageActions}
            onOpenEmployee={onOpenEmployee}
            onNavigateWorkflow={onNavigateWorkflow}
            onReload={onReload}
          />
        )}

        {effectiveTab === 'attendance' && canViewAttendance && (
          <WorkingHoursSection
            profile={profile}
            canChangeShift={canChangeShift}
            onReload={onReload}
          />
        )}

        {effectiveTab === 'payroll' && canViewPayroll && (
          <PayrollSection
            profile={profile}
            canEdit={canEdit}
            onEditSection={onEditSection}
            onReload={onReload}
          />
        )}

        {effectiveTab === 'documents' && canViewDocuments && (
          <DocumentsSection
            documents={documents}
            loading={documentsLoading}
            error={documentsError}
            hasMore={documentsHasMore}
            loadingMore={documentsLoadingMore}
            onViewDocument={onViewDocument}
            onRetry={onRetryDocuments}
            onLoadMore={onLoadMoreDocuments}
          />
        )}

        {effectiveTab === 'skills' && (
          <Section title="Skills & Competencies">
            <SkillsSection skills={profile.skills} onOpenEmployee={onOpenEmployee} />
          </Section>
        )}

        {effectiveTab === 'access' && <SystemAccountsSection employee={employee} />}

        {effectiveTab === 'history' && (
          <Stack gap="xl">
            {history}
            <MilestonesSection employeeId={employee.id} />
          </Stack>
        )}
      </div>
    </Stack>
  );
}
