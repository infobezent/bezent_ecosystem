import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  Inline,
  Input,
  LoadingState,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Tabs,
  type SettingsRailGroup,
  type TabItem,
} from '../../../../design-system/components';
import {
  fetchRecruitmentSettings,
  fetchHiringStageConfigs,
  updateRecruitmentSettings,
  updateRecruitmentStage,
  type RecruitmentSettings,
  type RecruitmentStageConfig,
} from '../../recruitment/api/recruitmentExtendedApi';
import { fetchAtsHealth, type AtsHealthResponse } from '../../recruitment/api/recruitmentApi';
import { SettingsRow } from '../attendance/components/SettingsRow';

export type HiringCategoryId =
  | 'general'
  | 'pipeline'
  | 'requisitions'
  | 'interviews'
  | 'assessments'
  | 'offers'
  | 'talent_pool'
  | 'handoff'
  | 'ats_health';

const DEFAULT_CATEGORY: HiringCategoryId = 'general';

export const HIRING_SETTINGS_GROUPS: SettingsRailGroup[] = [
  {
    label: 'General',
    items: [{ id: 'general', label: 'General & SLAs' }],
  },
  {
    label: 'Pipeline & Jobs',
    items: [
      { id: 'pipeline', label: 'Pipeline Stages' },
      { id: 'requisitions', label: 'Job Requisitions' },
    ],
  },
  {
    label: 'Evaluation',
    items: [
      { id: 'interviews', label: 'Interviews & Scorecards' },
      { id: 'assessments', label: 'Assessments' },
    ],
  },
  {
    label: 'Offers & Privacy',
    items: [
      { id: 'offers', label: 'Offers & Approvals' },
      { id: 'talent_pool', label: 'Talent Pool & Privacy' },
    ],
  },
  {
    label: 'Handoff',
    items: [{ id: 'handoff', label: 'Handoff & Notifications' }],
  },
  {
    label: 'ATS & Portals',
    items: [{ id: 'ats_health', label: 'ATS & Portal Health' }],
  },
];

const HIRING_TABS: TabItem[] = [
  { id: 'general', label: 'General' },
  { id: 'pipeline', label: 'Pipeline Stages' },
  { id: 'requisitions', label: 'Requisitions' },
  { id: 'interviews', label: 'Interviews' },
  { id: 'assessments', label: 'Assessments' },
  { id: 'offers', label: 'Offers' },
  { id: 'talent_pool', label: 'Talent Pool' },
  { id: 'handoff', label: 'Handoff & Alerts' },
  { id: 'ats_health', label: 'ATS & Portal Health' },
];

const ALL_CATEGORY_IDS = new Set<string>(HIRING_TABS.map((t) => t.id));

const STAGE_BADGE_OPTIONS = [
  { value: 'neutral', label: 'Grey' },
  { value: 'info', label: 'Blue' },
  { value: 'success', label: 'Green' },
  { value: 'warning', label: 'Amber' },
  { value: 'danger', label: 'Red' },
];

function normalizeCategoryId(tab: string | null | undefined): HiringCategoryId {
  if (tab && ALL_CATEGORY_IDS.has(tab)) return tab as HiringCategoryId;
  return DEFAULT_CATEGORY;
}

function readCategoryFromUrl(): HiringCategoryId | null {
  if (typeof window === 'undefined') return null;
  const tab = new URLSearchParams(window.location.search).get('tab');
  return tab ? normalizeCategoryId(tab) : null;
}

function writeCategoryToUrl(category: HiringCategoryId) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.set('tab', category);
  window.history.replaceState(window.history.state, '', url);
}

export interface HiringSettingsSectionProps {
  onBack?: () => void;
  initialTab?: HiringCategoryId | string;
}

export function HiringSettingsSection({
  initialTab = DEFAULT_CATEGORY,
}: HiringSettingsSectionProps) {
  const [activeCategory, setActiveCategory] = useState<HiringCategoryId>(
    () => readCategoryFromUrl() ?? normalizeCategoryId(initialTab),
  );
  const [settings, setSettings] = useState<RecruitmentSettings | null>(null);
  const [stages, setStages] = useState<RecruitmentStageConfig[]>([]);
  const [atsHealth, setAtsHealth] = useState<AtsHealthResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const [editingStageName, setEditingStageName] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [s, st, health] = await Promise.all([
        fetchRecruitmentSettings(),
        fetchHiringStageConfigs(),
        fetchAtsHealth().catch(() => null),
      ]);
      setSettings(s);
      setStages(st);
      setAtsHealth(health);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load hiring settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleCategoryChange = (categoryId: string) => {
    const normalized = normalizeCategoryId(categoryId);
    setActiveCategory(normalized);
    setSuccessMsg(null);
    writeCategoryToUrl(normalized);
  };

  const updateField = <K extends keyof RecruitmentSettings>(
    key: K,
    value: RecruitmentSettings[K],
  ) => {
    setSettings((prev) => (prev ? { ...prev, [key]: value } : prev));
    setSuccessMsg(null);
  };

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const saved = await updateRecruitmentSettings(settings);
      setSettings(saved);
      setSuccessMsg('Hiring settings saved and applied.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save hiring settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleStageBadge = async (stage: RecruitmentStageConfig, badgeVariant: string) => {
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await updateRecruitmentStage(stage.id, {
        badgeVariant: badgeVariant as RecruitmentStageConfig['badgeVariant'],
      });
      setStages(updated);
      setSuccessMsg(`Stage "${stage.name}" colour updated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stage.');
    }
  };

  const handleSaveStageName = async (stageId: string) => {
    if (!editingStageName.trim()) return;
    setError(null);
    setSuccessMsg(null);
    try {
      const updated = await updateRecruitmentStage(stageId, { name: editingStageName.trim() });
      setStages(updated);
      setEditingStageId(null);
      setSuccessMsg('Pipeline stage name updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename stage.');
    }
  };

  const renderSaveFooter = () => (
    <Inline justify="end" gap="sm">
      <Button variant="secondary" onClick={() => void loadData()} disabled={saving}>
        Reset
      </Button>
      <Button variant="primary" onClick={() => void handleSave()} disabled={saving}>
        {saving ? 'Saving…' : 'Save Settings'}
      </Button>
    </Inline>
  );

  const renderTabContent = () => {
    if (loading || !settings) {
      return <LoadingState label="Loading hiring settings…" />;
    }

    switch (activeCategory) {
      case 'general':
        return (
          <Card variant="flat" padding="lg">
            <CardHeader>
              <CardTitle>General &amp; SLA Configuration</CardTitle>
            </CardHeader>
            <CardBody>
              <Stack gap="lg">
                <SettingsRow
                  label="Requisition Number Prefix"
                  info="Prefix applied to auto-generated job requisition codes (e.g., REQ-)."
                  control={
                    <Input
                      value={settings.requisitionCodePrefix}
                      onChange={(e) => updateField('requisitionCodePrefix', e.target.value)}
                      placeholder="REQ-"
                    />
                  }
                />
                <SettingsRow
                  label="Requisition SLA (Days)"
                  info="Open requisitions exceeding this threshold are flagged At Risk in Hiring Overview."
                  control={
                    <Input
                      type="number"
                      min={1}
                      max={365}
                      value={String(settings.requisitionSlaDays)}
                      onChange={(e) =>
                        updateField('requisitionSlaDays', Math.max(1, Number(e.target.value) || 30))
                      }
                    />
                  }
                />
                <SettingsRow
                  label="Duplicate Candidate Window (Days)"
                  info="Not applied yet: a candidate email is always unique per company, and re-applications follow the reapplication cooldown."
                  control={
                    <Input
                      type="number"
                      min={1}
                      max={730}
                      value={String(settings.duplicateWindowDays)}
                      onChange={(e) =>
                        updateField(
                          'duplicateWindowDays',
                          Math.max(1, Number(e.target.value) || 90),
                        )
                      }
                    />
                  }
                />
                <SettingsRow
                  label="Default Hiring Currency"
                  info="Default currency pre-selected for requisition budgets and job offers."
                  control={
                    <Select
                      value={settings.defaultCurrency}
                      onChange={(e) => updateField('defaultCurrency', e.target.value)}
                      options={[
                        { value: 'INR', label: 'INR (₹)' },
                        { value: 'USD', label: 'USD ($)' },
                        { value: 'EUR', label: 'EUR (€)' },
                        { value: 'GBP', label: 'GBP (£)' },
                        { value: 'SGD', label: 'SGD (S$)' },
                      ]}
                    />
                  }
                />
                <SettingsRow
                  label="Public Careers Portal"
                  info="Allow publishing job postings to external careers links and public apply forms."
                  control={
                    <Switch
                      checked={settings.publicCareersEnabled}
                      onChange={(e) => updateField('publicCareersEnabled', e.target.checked)}
                    />
                  }
                />
                <SettingsRow
                  label="Public Careers URL Slug"
                  info="Unique company slug used in /careers/:companySlug."
                  control={
                    <Input
                      value={settings.companySlug ?? ''}
                      onChange={(e) => updateField('companySlug', e.target.value)}
                      placeholder="e.g. acme-corp"
                      aria-label="Public Careers URL Slug"
                    />
                  }
                />
                <SettingsRow
                  label="Daily Public Application Cap"
                  info={
                    settings.dailyCapNotifiedDate === new Date().toISOString().slice(0, 10)
                      ? 'Daily cap was reached today; HR has been notified.'
                      : 'Maximum public applications accepted per day.'
                  }
                  control={
                    <Input
                      type="number"
                      min={1}
                      max={5000}
                      value={String(settings.publicDailyApplicationCap ?? 100)}
                      onChange={(e) =>
                        updateField('publicDailyApplicationCap', Number(e.target.value) || 100)
                      }
                      aria-label="Daily Public Application Cap"
                    />
                  }
                />
                {renderSaveFooter()}
              </Stack>
            </CardBody>
          </Card>
        );

      case 'pipeline':
        return (
          <Stack gap="lg">
            <Card variant="flat" padding="lg">
              <CardHeader>
                <CardTitle>Pipeline Transition &amp; Inactivity Rules</CardTitle>
              </CardHeader>
              <CardBody>
                <Stack gap="lg">
                  <SettingsRow
                    label="Stage Inactivity Threshold (Days)"
                    info="Active candidates stuck in a stage longer than this trigger the Inactive alert on Overview."
                    control={
                      <Input
                        type="number"
                        min={1}
                        max={180}
                        value={String(settings.stageInactivityDays)}
                        onChange={(e) =>
                          updateField(
                            'stageInactivityDays',
                            Math.max(1, Number(e.target.value) || 7),
                          )
                        }
                      />
                    }
                  />
                  <SettingsRow
                    label="Require Scorecard Before Moving Past Interview"
                    info="Block advancing candidates out of the Interview stage until feedback is submitted."
                    control={
                      <Switch
                        checked={settings.requireScorecardBeforeMove}
                        onChange={(e) =>
                          updateField('requireScorecardBeforeMove', e.target.checked)
                        }
                      />
                    }
                  />
                  <SettingsRow
                    label="Require Rejection Reason"
                    info="Mandate a structured rejection reason whenever a candidate is rejected."
                    control={
                      <Switch
                        checked={settings.requireRejectionReason}
                        onChange={(e) => updateField('requireRejectionReason', e.target.checked)}
                      />
                    }
                  />
                  {renderSaveFooter()}
                </Stack>
              </CardBody>
            </Card>

            <Card variant="flat" padding="lg">
              <CardHeader>
                <CardTitle>ATS Pipeline Stages</CardTitle>
              </CardHeader>
              <CardBody>
                <Table hoverable>
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Order</TableHeaderCell>
                      <TableHeaderCell>Stage Name</TableHeaderCell>
                      <TableHeaderCell>Code</TableHeaderCell>
                      <TableHeaderCell>Type</TableHeaderCell>
                      <TableHeaderCell>Colour</TableHeaderCell>
                      <TableHeaderCell align="right">Actions</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {stages.map((st) => (
                      <TableRow key={st.id}>
                        <TableCell>{st.stageOrder}</TableCell>
                        <TableCell>
                          {editingStageId === st.id ? (
                            <Inline gap="xs" align="center">
                              <Input
                                value={editingStageName}
                                onChange={(e) => setEditingStageName(e.target.value)}
                              />
                              <Button
                                size="sm"
                                variant="primary"
                                onClick={() => void handleSaveStageName(st.id)}
                              >
                                Save
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                onClick={() => setEditingStageId(null)}
                              >
                                Cancel
                              </Button>
                            </Inline>
                          ) : (
                            <span className="bezent-font-medium">{st.name}</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <code>{st.code}</code>
                        </TableCell>
                        <TableCell>
                          <Badge variant={st.isSystem ? 'neutral' : 'info'} size="sm">
                            {st.stageType}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Inline gap="xs" align="center">
                            <Badge variant={st.badgeVariant} size="sm">
                              {st.name}
                            </Badge>
                            <Select
                              aria-label={`Colour for ${st.name}`}
                              value={st.badgeVariant}
                              onChange={(e) => void handleStageBadge(st, e.target.value)}
                              options={STAGE_BADGE_OPTIONS}
                            />
                          </Inline>
                        </TableCell>
                        <TableCell align="right">
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setEditingStageId(st.id);
                              setEditingStageName(st.name);
                            }}
                          >
                            Rename
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardBody>
            </Card>
          </Stack>
        );

      case 'requisitions':
        return (
          <Card variant="flat" padding="lg">
            <CardHeader>
              <CardTitle>Job Requisition Governance</CardTitle>
            </CardHeader>
            <CardBody>
              <Stack gap="lg">
                <SettingsRow
                  label="Require Requisition Approval"
                  info="New job requisitions must be approved before publishing to job boards."
                  control={
                    <Switch
                      checked={settings.requisitionApprovalRequired}
                      onChange={(e) => updateField('requisitionApprovalRequired', e.target.checked)}
                    />
                  }
                />
                <SettingsRow
                  label="Mandatory Salary Band on Requisition"
                  info="Require min/max compensation range before submitting a requisition."
                  control={
                    <Switch
                      checked={settings.requireSalaryBandOnRequisition}
                      onChange={(e) =>
                        updateField('requireSalaryBandOnRequisition', e.target.checked)
                      }
                    />
                  }
                />
                <SettingsRow
                  label="Auto-Close Filled Requisitions"
                  info="Automatically mark a requisition closed once hired count reaches total openings."
                  control={
                    <Switch
                      checked={settings.autoCloseFilledRequisition}
                      onChange={(e) => updateField('autoCloseFilledRequisition', e.target.checked)}
                    />
                  }
                />
                {renderSaveFooter()}
              </Stack>
            </CardBody>
          </Card>
        );

      case 'interviews':
        return (
          <Card variant="flat" padding="lg">
            <CardHeader>
              <CardTitle>Interviews &amp; Scorecard Policies</CardTitle>
            </CardHeader>
            <CardBody>
              <Stack gap="lg">
                <SettingsRow
                  label="Feedback SLA (Hours)"
                  info="Completed interviews without feedback after these hours trigger the Feedback Overdue alert."
                  control={
                    <Input
                      type="number"
                      min={1}
                      max={240}
                      value={String(settings.interviewFeedbackSlaHours)}
                      onChange={(e) =>
                        updateField(
                          'interviewFeedbackSlaHours',
                          Math.max(1, Number(e.target.value) || 24),
                        )
                      }
                    />
                  }
                />
                <SettingsRow
                  label="Default Interview Duration (Minutes)"
                  info="Default slot duration when scheduling a new interview round."
                  control={
                    <Select
                      value={String(settings.defaultInterviewDurationMins)}
                      onChange={(e) =>
                        updateField('defaultInterviewDurationMins', Number(e.target.value) || 45)
                      }
                      options={[
                        { value: '30', label: '30 minutes' },
                        { value: '45', label: '45 minutes' },
                        { value: '60', label: '60 minutes' },
                        { value: '90', label: '90 minutes' },
                      ]}
                    />
                  }
                />
                <SettingsRow
                  label="Default Interview Mode"
                  info="Not applied yet: interviews do not record a channel; use the location or link field."
                  control={
                    <Select
                      value={settings.defaultInterviewMode}
                      onChange={(e) =>
                        updateField(
                          'defaultInterviewMode',
                          e.target.value as 'video' | 'in_person' | 'phone',
                        )
                      }
                      options={[
                        { value: 'video', label: 'Video Call' },
                        { value: 'in_person', label: 'In-Person' },
                        { value: 'phone', label: 'Phone Screen' },
                      ]}
                    />
                  }
                />
                <SettingsRow
                  label="Blind Feedback"
                  info="Not applied yet: each interview holds one combined scorecard."
                  control={
                    <Switch
                      checked={settings.blindFeedbackEnabled}
                      onChange={(e) => updateField('blindFeedbackEnabled', e.target.checked)}
                    />
                  }
                />
                {renderSaveFooter()}
              </Stack>
            </CardBody>
          </Card>
        );

      case 'assessments':
        return (
          <Card variant="flat" padding="lg">
            <CardHeader>
              <CardTitle>Assessment Defaults &amp; Grading</CardTitle>
            </CardHeader>
            <CardBody>
              <Stack gap="lg">
                <SettingsRow
                  label="Default Assessment Expiry (Days)"
                  info="Number of days candidates have to complete an assigned assessment."
                  control={
                    <Input
                      type="number"
                      min={1}
                      max={90}
                      value={String(settings.assessmentExpiryDays)}
                      onChange={(e) =>
                        updateField(
                          'assessmentExpiryDays',
                          Math.max(1, Number(e.target.value) || 7),
                        )
                      }
                    />
                  }
                />
                <SettingsRow
                  label="Minimum Passing Score (%)"
                  info="Default benchmark score percentage to recommend a pass decision."
                  control={
                    <Input
                      type="number"
                      min={1}
                      max={100}
                      value={String(settings.assessmentPassScorePct)}
                      onChange={(e) =>
                        updateField(
                          'assessmentPassScorePct',
                          Math.min(100, Math.max(1, Number(e.target.value) || 70)),
                        )
                      }
                    />
                  }
                />
                <SettingsRow
                  label="Auto-Send Expiry Reminders"
                  info="Send an automatic reminder 24 hours before the assessment due date."
                  control={
                    <Switch
                      checked={settings.assessmentAutoReminder}
                      onChange={(e) => updateField('assessmentAutoReminder', e.target.checked)}
                    />
                  }
                />
                {renderSaveFooter()}
              </Stack>
            </CardBody>
          </Card>
        );

      case 'offers':
        return (
          <Card variant="flat" padding="lg">
            <CardHeader>
              <CardTitle>Offers &amp; Approval Chain</CardTitle>
            </CardHeader>
            <CardBody>
              <Stack gap="lg">
                <SettingsRow
                  label="Offer Number Prefix"
                  info="Prefix used when generating new formal offer numbers (e.g., OFR-)."
                  control={
                    <Input
                      value={settings.offerCodePrefix}
                      onChange={(e) => updateField('offerCodePrefix', e.target.value)}
                      placeholder="OFR-"
                    />
                  }
                />
                <SettingsRow
                  label="Default Offer Validity (Days)"
                  info="Default acceptance deadline window from the date an offer is sent."
                  control={
                    <Input
                      type="number"
                      min={1}
                      max={90}
                      value={String(settings.offerValidityDays)}
                      onChange={(e) =>
                        updateField('offerValidityDays', Math.max(1, Number(e.target.value) || 7))
                      }
                    />
                  }
                />
                <SettingsRow
                  label="Require Multi-Step Offer Approval"
                  info="Route newly drafted offers through Hiring Manager & HR Director approval before sending."
                  control={
                    <Switch
                      checked={settings.offerApprovalRequired}
                      onChange={(e) => updateField('offerApprovalRequired', e.target.checked)}
                    />
                  }
                />
                <SettingsRow
                  label="Require Candidate E-Signature"
                  info="Not applied yet: there is no e-signature integration; HR records the candidate's acceptance."
                  control={
                    <Switch
                      checked={settings.offerEsignRequired}
                      onChange={(e) => updateField('offerEsignRequired', e.target.checked)}
                    />
                  }
                />
                {renderSaveFooter()}
              </Stack>
            </CardBody>
          </Card>
        );

      case 'talent_pool':
        return (
          <Card variant="flat" padding="lg">
            <CardHeader>
              <CardTitle>Talent Pool &amp; DPDP Privacy</CardTitle>
            </CardHeader>
            <CardBody>
              <Stack gap="lg">
                <SettingsRow
                  label="Consent Retention Period (Months)"
                  info="Duration candidate data consent remains valid under DPDP compliance."
                  control={
                    <Input
                      type="number"
                      min={1}
                      max={60}
                      value={String(settings.talentPoolConsentMonths)}
                      onChange={(e) =>
                        updateField(
                          'talentPoolConsentMonths',
                          Math.max(1, Number(e.target.value) || 12),
                        )
                      }
                    />
                  }
                />
                <SettingsRow
                  label="Consent Renewal Reminder (Days)"
                  info="Trigger renewal outreach this many days before consent expires."
                  control={
                    <Input
                      type="number"
                      min={1}
                      max={180}
                      value={String(settings.consentRenewalReminderDays)}
                      onChange={(e) =>
                        updateField(
                          'consentRenewalReminderDays',
                          Math.max(1, Number(e.target.value) || 30),
                        )
                      }
                    />
                  }
                />
                <SettingsRow
                  label="Re-Application Cooldown (Days)"
                  info="Minimum cooling-off period before a rejected candidate can re-apply to the same role."
                  control={
                    <Input
                      type="number"
                      min={0}
                      max={365}
                      value={String(settings.reapplicationCooldownDays)}
                      onChange={(e) =>
                        updateField(
                          'reapplicationCooldownDays',
                          Math.max(0, Number(e.target.value) || 0),
                        )
                      }
                    />
                  }
                />
                <SettingsRow
                  label="Auto-Suggest Silver Medalists"
                  info="Not applied yet: add runners-up to the Talent Pool from their profile."
                  control={
                    <Switch
                      checked={settings.autoSuggestSilverMedalists}
                      onChange={(e) => updateField('autoSuggestSilverMedalists', e.target.checked)}
                    />
                  }
                />
                {renderSaveFooter()}
              </Stack>
            </CardBody>
          </Card>
        );

      case 'handoff':
        return (
          <Card variant="flat" padding="lg">
            <CardHeader>
              <CardTitle>Onboarding Handoff &amp; Notifications</CardTitle>
            </CardHeader>
            <CardBody>
              <Stack gap="lg">
                <SettingsRow
                  label="Auto-Create Onboarding Case on Offer Acceptance"
                  info="Automatically initialize a Workforce Onboarding handoff record when an offer is accepted."
                  control={
                    <Switch
                      checked={settings.autoCreateOnboardingOnOfferAccept}
                      onChange={(e) =>
                        updateField('autoCreateOnboardingOnOfferAccept', e.target.checked)
                      }
                    />
                  }
                />
                <SettingsRow
                  label="Notify on New Application"
                  info="Alert the assigned recruiter when a new candidate applies."
                  control={
                    <Switch
                      checked={settings.notifyOnNewApplication}
                      onChange={(e) => updateField('notifyOnNewApplication', e.target.checked)}
                    />
                  }
                />
                <SettingsRow
                  label="Notify on Interview Scheduled"
                  info="Send calendar & in-app alerts to panel members and candidates."
                  control={
                    <Switch
                      checked={settings.notifyOnInterviewScheduled}
                      onChange={(e) => updateField('notifyOnInterviewScheduled', e.target.checked)}
                    />
                  }
                />
                <SettingsRow
                  label="Notify on Feedback Overdue"
                  info="Remind interviewers when scorecard feedback passes the configured SLA."
                  control={
                    <Switch
                      checked={settings.notifyOnFeedbackOverdue}
                      onChange={(e) => updateField('notifyOnFeedbackOverdue', e.target.checked)}
                    />
                  }
                />
                <SettingsRow
                  label="Notify on Offer Status Change"
                  info="Alert HR & hiring manager when an offer is approved, accepted, or declined."
                  control={
                    <Switch
                      checked={settings.notifyOnOfferStatusChange}
                      onChange={(e) => updateField('notifyOnOfferStatusChange', e.target.checked)}
                    />
                  }
                />
                {renderSaveFooter()}
              </Stack>
            </CardBody>
          </Card>
        );

      case 'ats_health':
        return (
          <Card variant="flat" padding="lg">
            <CardHeader>
              <Inline justify="between" align="center">
                <CardTitle>ATS Pipeline, Malware Scanner &amp; Portal Health</CardTitle>
                <Button variant="outline" size="sm" onClick={() => void loadData()}>
                  Refresh Health
                </Button>
              </Inline>
            </CardHeader>
            <CardBody>
              {!atsHealth ? (
                <Alert variant="info">
                  ATS health metrics are currently unavailable. Save settings or refresh to retry.
                </Alert>
              ) : (
                <Stack gap="lg">
                  <SettingsRow
                    label="Malware Scanner Engine"
                    info="Production requires ClamAV; dev-noop is blocked when NODE_ENV=production."
                    control={
                      <Badge variant={atsHealth.scannerEngine === 'clamav' ? 'success' : 'warning'}>
                        {atsHealth.scannerEngine}
                      </Badge>
                    }
                  />
                  <SettingsRow
                    label="Resume Scan Queue"
                    info="Counts across all uploaded resumes in this company."
                    control={
                      <Inline gap="xs" wrap>
                        <Badge variant="success">Clean: {atsHealth.scanCounts.clean}</Badge>
                        <Badge variant="warning">Pending: {atsHealth.scanCounts.pending}</Badge>
                        <Badge variant="danger">Failed: {atsHealth.scanCounts.scan_failed}</Badge>
                        <Badge variant="danger">Infected: {atsHealth.scanCounts.infected}</Badge>
                      </Inline>
                    }
                  />
                  <SettingsRow
                    label="Resume Parse Worker"
                    info={`Isolated worker pool (${atsHealth.parseWorker.activeCount}/${atsHealth.parseWorker.maxConcurrency} active).`}
                    control={
                      <Inline gap="xs" wrap>
                        <Badge variant="success">Done: {atsHealth.parseCounts.done}</Badge>
                        <Badge variant="info">Pending: {atsHealth.parseCounts.pending}</Badge>
                        <Badge variant="warning">
                          No Text: {atsHealth.parseCounts.failed_no_text}
                        </Badge>
                        <Badge variant="danger">Failed: {atsHealth.parseCounts.failed}</Badge>
                        <Badge variant="warning">Needs Review: {atsHealth.needsReviewCount}</Badge>
                      </Inline>
                    }
                  />
                  <SettingsRow
                    label="ATS Scoring Mode"
                    info="Configured in standalone Settings → AI Settings. Scores remain advisory only."
                    control={
                      <Badge
                        variant={
                          atsHealth.aiMode.enabled && !atsHealth.aiMode.strictLocalOnly
                            ? 'info'
                            : 'neutral'
                        }
                      >
                        {atsHealth.aiMode.enabled && !atsHealth.aiMode.strictLocalOnly
                          ? 'Gemini Assisted (Redacted)'
                          : 'Local Deterministic Only'}
                      </Badge>
                    }
                  />
                  <SettingsRow
                    label="DPDP Retention Sweep Scheduler"
                    info="Automated daily retention check (dry-run unless RETENTION_SWEEP_LIVE=true)."
                    control={
                      <Badge variant={atsHealth.retentionScheduler.running ? 'success' : 'neutral'}>
                        {atsHealth.retentionScheduler.running ? 'Scheduled (Active)' : 'Idle'}
                      </Badge>
                    }
                  />
                </Stack>
              )}
            </CardBody>
          </Card>
        );

      default:
        return null;
    }
  };

  return (
    <Stack gap="lg">
      <Tabs
        items={HIRING_TABS}
        activeId={activeCategory}
        onChange={handleCategoryChange}
        variant="underline"
      />
      {error && <Alert variant="error">{error}</Alert>}
      {successMsg && <Alert variant="success">{successMsg}</Alert>}
      {renderTabContent()}
    </Stack>
  );
}

export default HiringSettingsSection;
