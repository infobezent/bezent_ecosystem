import React, { useState, useEffect, useCallback } from 'react';
import {
  Alert,
  Button,
  Card,
  LoadingState,
  Stack,
  Tabs,
  type SettingsRailGroup,
  type TabItem,
} from '../../../../design-system/components';
import type { WorkforceSettingsBundle, WorkforceCategoryId } from './types/workforceSettings.types';
import { fetchWorkforceSettingsBundle } from './api/workforceSettingsApi';
import { GeneralNumberingTab } from './tabs/GeneralNumberingTab';
import { EmploymentTypesTab } from './tabs/EmploymentTypesTab';
import { DesignationsSection } from '../administration/employee-configuration/DesignationsSection';
import { JobLevelsGradesSection } from '../administration/employee-configuration/JobLevelsGradesSection';
import { PipelineStagesManagement } from './tabs/pipeline-stages/PipelineStagesManagement';
import { ChecklistTemplatesManagement } from './tabs/checklist-templates/ChecklistTemplatesManagement';
import { RequiredDocumentsManagement } from './tabs/required-documents/RequiredDocumentsManagement';
import { EmployeeConversionManagement } from './tabs/employee-conversion/EmployeeConversionManagement';
import { NotificationsRemindersManagement } from './tabs/notifications-reminders/NotificationsRemindersManagement';
import { OnboardingGeneralSettingsManagement } from './tabs/general-settings/OnboardingGeneralSettingsManagement';
import { ProbationConfirmationTab } from './tabs/ProbationConfirmationTab';
import { TransfersLifecycleTab } from './tabs/TransfersLifecycleTab';
import { OffboardingClearanceTab } from './tabs/OffboardingClearanceTab';
import { AiSettingsPanel } from '../../../../platform/ai/AiSettingsPanel';

export interface WorkforceSettingsSectionProps {
  onBack?: () => void;
  initialTab?: WorkforceCategoryId | string;
}

const DEFAULT_CATEGORY: WorkforceCategoryId = 'numbering';

/** Categories that render from the shared settings bundle rather than fetching their own data. */
const BUNDLE_DEPENDENT_CATEGORIES: ReadonlySet<WorkforceCategoryId> = new Set([
  'numbering',
  'employment-types',
  'lc-probation',
  'lc-transfer',
  'lc-offboard',
]);

export const WORKFORCE_SETTINGS_GROUPS: SettingsRailGroup[] = [
  {
    label: 'Setup & Hierarchy',
    items: [
      { id: 'numbering', label: 'Employee Numbering' },
      { id: 'employment-types', label: 'Employment Types' },
      { id: 'designations', label: 'Designations' },
      { id: 'joblevels', label: 'Job Levels & Grades' },
      { id: 'ai-config', label: 'AI & Smart Import' },
    ],
  },
  {
    label: 'Onboarding',
    items: [
      { id: 'ob-general', label: 'General Settings' },
      { id: 'ob-pipeline', label: 'Pipeline Stages' },
      { id: 'ob-checklist', label: 'Checklist Templates' },
      { id: 'ob-docs', label: 'Required Documents' },
      { id: 'ob-conversion', label: 'Employee Conversion' },
      { id: 'ob-notify', label: 'Notifications & Reminders' },
    ],
  },
  {
    label: 'Employee Lifecycle',
    items: [
      { id: 'lc-probation', label: 'Probation & Confirmation' },
      { id: 'lc-transfer', label: 'Transfers & Lifecycle' },
      { id: 'lc-offboard', label: 'Offboarding & Clearance' },
    ],
  },
];

const ALL_CATEGORY_IDS = new Set<string>(
  WORKFORCE_SETTINGS_GROUPS.flatMap((group) => group.items.map((item) => item.id)),
);

/** Legacy coarse tab ids (pre-SettingsShell) map onto a sensible category within the same area. */
const LEGACY_TAB_REDIRECTS: Record<string, WorkforceCategoryId> = {
  setup: 'numbering',
  general: 'numbering',
  organization: 'designations',
  onboarding: 'ob-general',
  'forms-onboarding': 'ob-general',
  'registration-forms': 'ob-general',
  'onboarding-workflows': 'ob-pipeline',
  lifecycle: 'lc-probation',
  probation: 'lc-probation',
  offboarding: 'lc-offboard',
};

function normalizeCategoryId(tab: string | null | undefined): WorkforceCategoryId {
  if (!tab) return DEFAULT_CATEGORY;
  if (ALL_CATEGORY_IDS.has(tab)) return tab as WorkforceCategoryId;
  return LEGACY_TAB_REDIRECTS[tab] ?? DEFAULT_CATEGORY;
}

function readCategoryFromUrl(): WorkforceCategoryId | null {
  if (typeof window === 'undefined') return null;
  const tab = new URLSearchParams(window.location.search).get('tab');
  return tab ? normalizeCategoryId(tab) : null;
}

function writeCategoryToUrl(category: WorkforceCategoryId) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.set('tab', category);
  window.history.replaceState(window.history.state, '', url);
}

const WORKFORCE_TABS: TabItem[] = [
  { id: 'numbering', label: 'Numbering' },
  { id: 'employment-types', label: 'Types' },
  { id: 'designations', label: 'Designations' },
  { id: 'joblevels', label: 'Grades' },
  { id: 'ob-general', label: 'Onboarding' },
  { id: 'ob-pipeline', label: 'Pipeline' },
  { id: 'ob-checklist', label: 'Checklists' },
  { id: 'ob-docs', label: 'Documents' },
  { id: 'ob-conversion', label: 'Conversion' },
  { id: 'ob-notify', label: 'Alerts' },
  { id: 'lc-probation', label: 'Probation' },
  { id: 'lc-transfer', label: 'Transfers' },
  { id: 'lc-offboard', label: 'Offboarding' },
  { id: 'ai-config', label: 'AI & Import' },
];

export function WorkforceSettingsSection({
  initialTab = DEFAULT_CATEGORY,
}: WorkforceSettingsSectionProps) {
  const [activeCategory, setActiveCategory] = useState<WorkforceCategoryId>(
    () => readCategoryFromUrl() ?? normalizeCategoryId(initialTab),
  );

  const [bundle, setBundle] = useState<WorkforceSettingsBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchWorkforceSettingsBundle();
      setBundle(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workforce settings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCategoryChange = (categoryId: string) => {
    const normalized = normalizeCategoryId(categoryId);
    setActiveCategory(normalized);
    writeCategoryToUrl(normalized);
  };

  const needsBundle = BUNDLE_DEPENDENT_CATEGORIES.has(activeCategory);

  if (error) {
    return (
      <Card variant="flat" padding="lg">
        <Stack gap="md" align="center">
          <Alert variant="danger">{error}</Alert>
          <Button variant="secondary" size="sm" onClick={loadData} type="button">
            Retry
          </Button>
        </Stack>
      </Card>
    );
  }

  const renderCategory = () => {
    if (needsBundle) {
      if (loading || !bundle) {
        return <LoadingState label="Loading Workforce Settings..." minHeight="md" />;
      }
      switch (activeCategory) {
        case 'numbering':
          return <GeneralNumberingTab initialSettings={bundle.general} onReload={loadData} />;
        case 'employment-types':
          return (
            <EmploymentTypesTab
              initialEmploymentTypes={bundle.employmentTypes}
              onReload={loadData}
            />
          );
        case 'lc-probation':
          return <ProbationConfirmationTab initialPolicy={bundle.probation} onReload={loadData} />;
        case 'lc-transfer':
          return <TransfersLifecycleTab initialPolicy={bundle.lifecycle} onReload={loadData} />;
        case 'lc-offboard':
          return (
            <OffboardingClearanceTab
              initialPolicy={bundle.offboarding}
              initialClearanceTemplates={bundle.clearanceTemplates}
              onReload={loadData}
            />
          );
        default:
          return null;
      }
    }

    switch (activeCategory) {
      case 'designations':
        return <DesignationsSection />;
      case 'joblevels':
        return <JobLevelsGradesSection />;
      case 'ob-general':
        return <OnboardingGeneralSettingsManagement />;
      case 'ob-pipeline':
        return <PipelineStagesManagement />;
      case 'ob-checklist':
        return <ChecklistTemplatesManagement />;
      case 'ob-docs':
        return <RequiredDocumentsManagement />;
      case 'ob-conversion':
        return <EmployeeConversionManagement />;
      case 'ob-notify':
        return <NotificationsRemindersManagement />;
      case 'ai-config':
        return <AiSettingsPanel />;
      default:
        return null;
    }
  };

  return (
    <Stack gap="lg">
      <Tabs
        items={WORKFORCE_TABS}
        activeId={activeCategory}
        onChange={handleCategoryChange}
        variant="underline"
      />
      {renderCategory()}
    </Stack>
  );
}

export default WorkforceSettingsSection;
