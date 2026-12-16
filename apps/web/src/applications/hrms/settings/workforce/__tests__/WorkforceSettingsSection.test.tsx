import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { WorkforceSettingsSection, WORKFORCE_SETTINGS_GROUPS } from '../WorkforceSettingsSection';
import { GeneralNumberingTab } from '../tabs/GeneralNumberingTab';
import { EmploymentTypesTab } from '../tabs/EmploymentTypesTab';
import { ProbationConfirmationTab } from '../tabs/ProbationConfirmationTab';
import { TransfersLifecycleTab } from '../tabs/TransfersLifecycleTab';
import { OffboardingClearanceTab } from '../tabs/OffboardingClearanceTab';
import type {
  WorkforceGeneralSettings,
  WorkforceEmploymentType,
  WorkforceProbationPolicy,
  WorkforceLifecyclePolicy,
  WorkforceOffboardingPolicy,
  WorkforceClearanceChecklistTemplate,
} from '../types/workforceSettings.types';

const mockGeneralSettings: WorkforceGeneralSettings = {
  id: 'set-gen-1',
  tenantId: 'tenant-1',
  companyId: 'comp-1',
  generationMode: 'automatic',
  idPrefix: 'EMP-',
  idSuffix: null,
  sequenceLength: 4,
  startingNumber: 1001,
  currentCounter: 1000,
  resetFrequency: 'never',
  allowManualOverride: true,
  preventIdReuse: true,
  autoProvisionUser: true,
  activationTiming: 'instant',
  nextSuggestedId: 'EMP-1001',
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const mockEmploymentTypes: WorkforceEmploymentType[] = [
  {
    id: 'et-1',
    tenantId: 'tenant-1',
    companyId: 'comp-1',
    code: 'FT',
    name: 'Full Time Regular',
    description: 'Permanent employee',
    workHoursPerWeek: '40.0',
    isBenefitsEligible: true,
    defaultNoticeDays: 60,
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'et-2',
    tenantId: 'tenant-1',
    companyId: 'comp-1',
    code: 'PT',
    name: 'Part Time',
    description: 'Part time employee',
    workHoursPerWeek: '20.0',
    isBenefitsEligible: false,
    defaultNoticeDays: 30,
    isActive: true,
    createdAt: '2026-01-01T00:00:00Z',
    updatedAt: '2026-01-01T00:00:00Z',
  },
];

const mockProbationPolicy: WorkforceProbationPolicy = {
  id: 'prob-1',
  tenantId: 'tenant-1',
  companyId: 'comp-1',
  defaultProbationDays: 90,
  confirmationMode: 'manager_review',
  reminderLeadDays: 14,
  maxExtensionDays: 90,
  maxExtensionsAllowed: 1,
  autoGenerateLetter: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const mockLifecyclePolicy: WorkforceLifecyclePolicy = {
  id: 'life-1',
  tenantId: 'tenant-1',
  companyId: 'comp-1',
  requireReleasingManagerApproval: true,
  effectiveDateAlignment: 'next_payroll_month',
  autoReassignShifts: true,
  autoReassignLeaveApprover: true,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const mockOffboardingPolicy: WorkforceOffboardingPolicy = {
  id: 'off-1',
  tenantId: 'tenant-1',
  companyId: 'comp-1',
  probationNoticeDays: 15,
  confirmedNoticeDays: 60,
  leadershipNoticeDays: 90,
  allowNoticeBuyout: true,
  allowLeaveOffset: true,
  resignationWithdrawalWindowDays: 7,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

const mockClearanceTemplates: WorkforceClearanceChecklistTemplate[] = [
  {
    id: 'clr-1',
    tenantId: 'tenant-1',
    companyId: 'comp-1',
    department: 'it',
    itemTitle: 'Collect MacBook & Peripherals',
    description: 'Hardware handover',
    isMandatory: true,
    displayOrder: 1,
    createdAt: '2026-01-01T00:00:00Z',
  },
  {
    id: 'clr-2',
    tenantId: 'tenant-1',
    companyId: 'comp-1',
    department: 'finance',
    itemTitle: 'Clear Pending Expense Vouchers',
    description: null,
    isMandatory: true,
    displayOrder: 1,
    createdAt: '2026-01-01T00:00:00Z',
  },
];

describe('Workforce Settings with top tabs', () => {
  it('renders top underline tabs covering all categories and an inline loading pane', () => {
    const html = renderToStaticMarkup(<WorkforceSettingsSection />);

    expect(html).toContain('role="tablist"');
    expect(html).toContain('Numbering');
    expect(html).toContain('Loading Workforce Settings...');
  });

  it('defines the 3 rail groups covering all 13 workforce settings categories (AI Settings is standalone)', () => {
    expect(WORKFORCE_SETTINGS_GROUPS.map((g) => g.label)).toEqual([
      'Setup & Hierarchy',
      'Onboarding',
      'Employee Lifecycle',
    ]);
    const allIds = WORKFORCE_SETTINGS_GROUPS.flatMap((g) => g.items.map((i) => i.id));
    expect(allIds).toEqual([
      'numbering',
      'employment-types',
      'designations',
      'joblevels',
      'ob-general',
      'ob-pipeline',
      'ob-checklist',
      'ob-docs',
      'ob-conversion',
      'ob-notify',
      'lc-probation',
      'lc-transfer',
      'lc-offboard',
    ]);
  });

  it('GeneralNumberingTab renders the auto-numbering engine without the employment types master', () => {
    const html = renderToStaticMarkup(
      <GeneralNumberingTab initialSettings={mockGeneralSettings} onReload={() => {}} />,
    );

    expect(html).toContain('Employee Auto-Numbering Engine');
    expect(html).toContain('Next ID Preview:');
    expect(html).toContain('EMP-1001');
    expect(html).toContain('Generation Mode');
    expect(html).toContain('Auto-provision User Account');
    expect(html).not.toContain('Employment Types');
  });

  it('EmploymentTypesTab renders the employment types master as its own category', () => {
    const html = renderToStaticMarkup(
      <EmploymentTypesTab initialEmploymentTypes={mockEmploymentTypes} onReload={() => {}} />,
    );

    expect(html).toContain('Employment Types');
    expect(html).toContain('Full Time Regular');
    expect(html).toContain('Part Time');
  });

  it('ProbationConfirmationTab renders evaluation rules and confirmation mode', () => {
    const html = renderToStaticMarkup(
      <ProbationConfirmationTab initialPolicy={mockProbationPolicy} onReload={() => {}} />,
    );

    expect(html).toContain('Probation &amp; Confirmation Policy');
    expect(html).toContain('Default Probation Duration (Days)');
    expect(html).toContain('Confirmation Mode');
    expect(html).toContain('Manager Review Required');
    expect(html).toContain('Auto-generate Confirmation Letter');
  });

  it('TransfersLifecycleTab renders dual-manager and cross-module policies', () => {
    const html = renderToStaticMarkup(
      <TransfersLifecycleTab initialPolicy={mockLifecyclePolicy} onReload={() => {}} />,
    );

    expect(html).toContain('Internal Transfers &amp; Lifecycle Governance');
    expect(html).toContain('Effective Date Alignment');
    expect(html).toContain('Require Dual-Manager Approval');
    expect(html).toContain('Auto-Reassign Attendance Shifts');
    expect(html).toContain('Auto-Reassign Leave Approver');
  });

  it('OffboardingClearanceTab renders notice matrix and department clearance items', () => {
    const html = renderToStaticMarkup(
      <OffboardingClearanceTab
        initialPolicy={mockOffboardingPolicy}
        initialClearanceTemplates={mockClearanceTemplates}
        onReload={() => {}}
      />,
    );

    expect(html).toContain('Notice Period Governance Matrix');
    expect(html).toContain('Probationary Notice');
    expect(html).toContain('Confirmed Employee Notice');
    expect(html).toContain('Department Clearance Checklist Templates');
    expect(html).toContain('Collect MacBook &amp; Peripherals');
    expect(html).toContain('Clear Pending Expense Vouchers');
    expect(html).toContain('Mandatory (Blocks F&amp;F)');
  });
});
