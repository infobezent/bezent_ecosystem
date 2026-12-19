import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useOptionalAuth } from '../../../../platform/auth/AuthProvider';
import {
  Alert,
  Stack,
  Tabs,
  type SettingsRailGroup,
  type TabItem,
} from '../../../../design-system/components';
import { GeneralTab } from './tabs/GeneralTab';
import { PoliciesTab } from './tabs/PoliciesTab';
import { RegularizationTab } from './tabs/RegularizationTab';
import { CaptureDevicesTab } from './tabs/CaptureDevicesTab';
import { LocationSecurityTab } from './tabs/LocationSecurityTab';
import { PayrollLockingTab } from './tabs/PayrollLockingTab';
import { AuditHistoryTab } from './tabs/AuditHistoryTab';
import { OvertimeCompOffTab } from './tabs/OvertimeCompOffTab';
import { ShiftsTab } from './tabs/ShiftsTab';
import { ConfirmActionModal } from './components/ConfirmActionModal';
import { SettingsChangesProvider } from './components/SettingsChanges';

export type AttendanceCategoryId =
  | 'general'
  | 'policies'
  | 'regularization'
  | 'overtime_compoff'
  | 'shifts'
  | 'capture_devices'
  | 'location_security'
  | 'payroll_locking'
  | 'audit_history';

const DEFAULT_CATEGORY: AttendanceCategoryId = 'general';

/**
 * Saving attendance settings needs both of these (the attendance router's
 * write permission and the settings permission). Without them the tabs are
 * shown read-only instead of failing on save (audit ATT-42). Overtime checks
 * its own permission, and Audit has nothing to change.
 */
export const ATTENDANCE_SETTINGS_EDIT_PERMISSIONS = [
  'hrms.settings.manage',
  'hrms.attendance.regularize',
] as const;

const OWN_PERMISSION_CATEGORIES = new Set<AttendanceCategoryId>([
  'overtime_compoff',
  'audit_history',
]);

export const ATTENDANCE_SETTINGS_GROUPS: SettingsRailGroup[] = [
  {
    label: 'General',
    items: [{ id: 'general', label: 'General' }],
  },
  {
    label: 'Policies & Rules',
    items: [
      { id: 'policies', label: 'Attendance Policies' },
      { id: 'regularization', label: 'Regularization' },
      { id: 'overtime_compoff', label: 'Overtime & Comp-Off' },
    ],
  },
  {
    label: 'Shifts & Workforce',
    items: [{ id: 'shifts', label: 'Shifts & Rosters' }],
  },
  {
    label: 'Capture & Security',
    items: [
      { id: 'capture_devices', label: 'Capture & Devices' },
      { id: 'location_security', label: 'Location & Security' },
    ],
  },
  {
    label: 'Payroll',
    items: [{ id: 'payroll_locking', label: 'Payroll & Locking' }],
  },
  {
    label: 'Compliance',
    items: [{ id: 'audit_history', label: 'Audit & History' }],
  },
];

const ALL_CATEGORY_IDS = new Set<string>(
  ATTENDANCE_SETTINGS_GROUPS.flatMap((group) => group.items.map((item) => item.id)),
);

function normalizeCategoryId(tab: string | null | undefined): AttendanceCategoryId {
  if (tab && ALL_CATEGORY_IDS.has(tab)) return tab as AttendanceCategoryId;
  return DEFAULT_CATEGORY;
}

function readCategoryFromUrl(): AttendanceCategoryId | null {
  if (typeof window === 'undefined') return null;
  const tab = new URLSearchParams(window.location.search).get('tab');
  return tab ? normalizeCategoryId(tab) : null;
}

function writeCategoryToUrl(category: AttendanceCategoryId) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.set('tab', category);
  window.history.replaceState(window.history.state, '', url);
}

export interface AttendanceSettingsSectionProps {
  onBack?: () => void;
  initialTab?: AttendanceCategoryId | string;
}

const ATTENDANCE_TABS: TabItem[] = [
  { id: 'general', label: 'General' },
  { id: 'policies', label: 'Policies' },
  { id: 'regularization', label: 'Regularization' },
  { id: 'overtime_compoff', label: 'Overtime' },
  { id: 'shifts', label: 'Shifts' },
  { id: 'capture_devices', label: 'Devices' },
  { id: 'location_security', label: 'Security' },
  { id: 'payroll_locking', label: 'Payroll' },
  { id: 'audit_history', label: 'Audit' },
];

export function AttendanceSettingsSection({
  initialTab = DEFAULT_CATEGORY,
}: AttendanceSettingsSectionProps) {
  const [activeCategory, setActiveCategory] = useState<AttendanceCategoryId>(
    () => readCategoryFromUrl() ?? normalizeCategoryId(initialTab),
  );
  const auth = useOptionalAuth();
  // Outside an AuthProvider nothing is known: leave the server to decide.
  const readOnly = auth ? !auth.canAll(ATTENDANCE_SETTINGS_EDIT_PERMISSIONS) : false;

  // Unsaved changes on the open tab (audit ATT-40): an edit in its form marks
  // them; a save clears them. Edits in dialogs save on their own, and view
  // controls (scope picker, filters) change nothing.
  const [unsaved, setUnsaved] = useState(false);
  const [pendingCategory, setPendingCategory] = useState<AttendanceCategoryId | null>(null);
  const changes = useMemo(() => ({ markSaved: () => setUnsaved(false) }), []);

  const handleFormChange = (event: FormEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (activeCategory === 'audit_history') return;
    if (target.closest('[role="dialog"], [data-settings-view-control]')) return;
    setUnsaved(true);
  };

  useEffect(() => {
    if (!unsaved) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsaved]);

  const openCategory = (category: AttendanceCategoryId) => {
    setUnsaved(false);
    setPendingCategory(null);
    setActiveCategory(category);
    writeCategoryToUrl(category);
  };

  const handleCategoryChange = (categoryId: string) => {
    const normalized = normalizeCategoryId(categoryId);
    if (normalized === activeCategory) return;
    if (unsaved) {
      setPendingCategory(normalized);
      return;
    }
    openCategory(normalized);
  };

  const renderCategory = () => {
    switch (activeCategory) {
      case 'general':
        return <GeneralTab readOnly={readOnly} />;
      case 'policies':
        return (
          <PoliciesTab readOnly={readOnly} onNavigateTab={(tab) => handleCategoryChange(tab)} />
        );
      case 'regularization':
        return <RegularizationTab readOnly={readOnly} />;
      case 'overtime_compoff':
        return <OvertimeCompOffTab />;
      case 'shifts':
        return <ShiftsTab readOnly={readOnly} />;
      case 'capture_devices':
        return <CaptureDevicesTab readOnly={readOnly} />;
      case 'location_security':
        return <LocationSecurityTab readOnly={readOnly} />;
      case 'payroll_locking':
        return <PayrollLockingTab readOnly={readOnly} />;
      case 'audit_history':
        return <AuditHistoryTab />;
      default:
        return null;
    }
  };

  return (
    <Stack gap="lg">
      <Tabs
        items={ATTENDANCE_TABS}
        activeId={activeCategory}
        onChange={handleCategoryChange}
        variant="underline"
      />
      {readOnly && !OWN_PERMISSION_CATEGORIES.has(activeCategory) && (
        <Alert variant="info" title="View only">
          You can view these settings. Changing them needs the permission to manage settings.
        </Alert>
      )}
      <SettingsChangesProvider value={changes}>
        <div onChange={handleFormChange}>{renderCategory()}</div>
      </SettingsChangesProvider>
      <ConfirmActionModal
        isOpen={pendingCategory !== null}
        title="Leave without saving?"
        confirmLabel="Leave"
        confirmVariant="danger"
        onConfirm={() => pendingCategory && openCategory(pendingCategory)}
        onCancel={() => setPendingCategory(null)}
      >
        You changed settings on this tab and did not save them. If you leave, the changes are lost.
      </ConfirmActionModal>
    </Stack>
  );
}

export default AttendanceSettingsSection;
