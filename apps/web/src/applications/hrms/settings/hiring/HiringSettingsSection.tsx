import { useCallback, useEffect, useMemo, useState } from 'react';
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
  peekRecruitmentSettings,
  peekHiringStageConfigs,
  updateRecruitmentSettings,
  updateRecruitmentStage,
  type RecruitmentSettings,
  type RecruitmentStageConfig,
} from '../../recruitment/api/recruitmentExtendedApi';
import {
  fetchAtsHealth,
  peekAtsHealth,
  type AtsHealthResponse,
} from '../../recruitment/api/recruitmentApi';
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

function normalizeSlugPreview(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

const NUMERIC_BOUNDS: Partial<
  Record<keyof RecruitmentSettings, { min: number; max: number; fallback: number }>
> = {
  requisitionSlaDays: { min: 1, max: 365, fallback: 30 },
  duplicateWindowDays: { min: 1, max: 730, fallback: 90 },
  publicDailyApplicationCap: { min: 1, max: 5000, fallback: 100 },
  stageInactivityDays: { min: 1, max: 180, fallback: 7 },
  interviewFeedbackSlaHours: { min: 1, max: 240, fallback: 24 },
  assessmentExpiryDays: { min: 1, max: 90, fallback: 7 },
  assessmentPassScorePct: { min: 1, max: 100, fallback: 70 },
  offerValidityDays: { min: 1, max: 90, fallback: 7 },
  talentPoolConsentMonths: { min: 1, max: 60, fallback: 12 },
  consentRenewalReminderDays: { min: 1, max: 180, fallback: 30 },
  reapplicationCooldownDays: { min: 0, max: 365, fallback: 90 },
};

export interface HiringSettingsSectionProps {
  onBack?: () => void;
  initialTab?: HiringCategoryId | string;
}

export function HiringSettingsSection({
  initialTab = DEFAULT_CATEGORY,
}: HiringSettingsSectionProps) {
  const initialCachedSettings = useMemo(() => peekRecruitmentSettings(), []);
  const initialCachedStages = useMemo(() => peekHiringStageConfigs(), []);
  const initialCachedHealth = useMemo(() => peekAtsHealth(), []);

  const [activeCategory, setActiveCategory] = useState<HiringCategoryId>(
    () => readCategoryFromUrl() ?? normalizeCategoryId(initialTab),
  );
  const [settings, setSettings] = useState<RecruitmentSettings | null>(initialCachedSettings);
  const [savedSettings, setSavedSettings] = useState<RecruitmentSettings | null>(
    initialCachedSettings,
  );
  const [numericDrafts, setNumericDrafts] = useState<
    Partial<Record<keyof RecruitmentSettings, string>>
  >({});
  const [stages, setStages] = useState<RecruitmentStageConfig[]>(initialCachedStages ?? []);
  const [atsHealth, setAtsHealth] = useState<AtsHealthResponse | null>(initialCachedHealth);
  const [healthLoading, setHealthLoading] = useState(false);
  const [loading, setLoading] = useState(!initialCachedSettings || !initialCachedStages);
  const [saving, setSaving] = useState(false);
  const [updatingStageId, setUpdatingStageId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [editingStageId, setEditingStageId] = useState<string | null>(null);
  const [editingStageName, setEditingStageName] = useState('');

  const loadData = useCallback(
    async (force = false) => {
      const hasCached = !force && Boolean(peekRecruitmentSettings() && peekHiringStageConfigs());
      if (!hasCached && !settings) {
        setLoading(true);
      }
      setError(null);
      try {
        const [s, st] = await Promise.all([
          fetchRecruitmentSettings({ force }),
          fetchHiringStageConfigs({ force }),
        ]);
        setSettings(s);
        setSavedSettings(s);
        setNumericDrafts({});
        setStages([...st].sort((a, b) => a.stageOrder - b.stageOrder));
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load hiring settings.');
      } finally {
        setLoading(false);
      }
    },
    [settings],
  );

  const loadAtsHealth = useCallback(async (force = false) => {
    if (force) {
      setHealthLoading(true);
    } else if (!peekAtsHealth()) {
      setHealthLoading(true);
    }
    try {
      const health = await fetchAtsHealth({ force });
      setAtsHealth(health);
    } catch {
      setAtsHealth(null);
    } finally {
      setHealthLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData(false);
    // Only run on mount; Reset/Retry call loadData(true) explicitly
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (activeCategory === 'ats_health') {
      void loadAtsHealth(false);
    }
  }, [activeCategory, loadAtsHealth]);

  const isDirty = useMemo(() => {
    if (!settings || !savedSettings) return false;
    if (Object.keys(numericDrafts).length > 0) return true;
    return (Object.keys(settings) as Array<keyof RecruitmentSettings>).some(
      (k) => settings[k] !== savedSettings[k],
    );
  }, [settings, savedSettings, numericDrafts]);

  const handleCategoryChange = (categoryId: string) => {
    const normalized = normalizeCategoryId(categoryId);
    setActiveCategory(normalized);
    setSuccessMsg(null);
    setError(null);
    writeCategoryToUrl(normalized);
  };

  const updateField = <K extends keyof RecruitmentSettings>(
    key: K,
    value: RecruitmentSettings[K],
  ) => {
    setSettings((prev) => (prev ? { ...prev, [key]: value } : prev));
    setSuccessMsg(null);
  };

  const handleNumericChange = (key: keyof RecruitmentSettings, raw: string) => {
    setNumericDrafts((prev) => ({ ...prev, [key]: raw }));
    setSuccessMsg(null);
    const bounds = NUMERIC_BOUNDS[key];
    if (!bounds || raw.trim() === '') return;
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= bounds.min && parsed <= bounds.max) {
      updateField(key, parsed as RecruitmentSettings[typeof key]);
    }
  };

  const handleNumericBlur = (key: keyof RecruitmentSettings) => {
    const bounds = NUMERIC_BOUNDS[key];
    const draft = numericDrafts[key];
    setNumericDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    if (!bounds || draft === undefined) return;
    const parsed = Number(draft);
    const nextVal =
      draft.trim() === '' || !Number.isFinite(parsed)
        ? bounds.fallback
        : Math.min(bounds.max, Math.max(bounds.min, Math.round(parsed)));
    updateField(key, nextVal as RecruitmentSettings[typeof key]);
  };

  const renderNumberControl = (key: keyof RecruitmentSettings, opts?: { ariaLabel?: string }) => {
    const bounds = NUMERIC_BOUNDS[key] ?? { min: 0, max: 9999, fallback: 0 };
    const valueStr =
      numericDrafts[key] !== undefined
        ? numericDrafts[key]!
        : String(settings?.[key] ?? bounds.fallback);
    return (
      <Input
        type="number"
        min={bounds.min}
        max={bounds.max}
        value={valueStr}
        onChange={(e) => handleNumericChange(key, e.target.value)}
        onBlur={() => handleNumericBlur(key)}
        aria-label={opts?.ariaLabel}
      />
    );
  };

  const handleReset = () => {
    if (savedSettings) {
      setSettings(savedSettings);
    }
    setNumericDrafts({});
    setError(null);
    setSuccessMsg(null);
    void loadData(true);
  };

  const handleSave = async () => {
    if (!settings) return;
    setError(null);
    setSuccessMsg(null);

    if (!settings.requisitionCodePrefix.trim()) {
      setError('Requisition Number Prefix cannot be empty.');
      return;
    }
    if (!settings.offerCodePrefix.trim()) {
      setError('Offer Number Prefix cannot be empty.');
      return;
    }

    let nextSlug: string | null | undefined = settings.companySlug;
    if (typeof settings.companySlug === 'string') {
      if (settings.companySlug.trim() === '') {
        nextSlug = null;
      } else {
        const cleaned = normalizeSlugPreview(settings.companySlug);
        if (!cleaned) {
          setError('Public Careers URL Slug must contain at least one letter or number.');
          return;
        }
        nextSlug = cleaned;
      }
    }

    const sanitized: RecruitmentSettings = {
      ...settings,
      requisitionCodePrefix: settings.requisitionCodePrefix.trim(),
      offerCodePrefix: settings.offerCodePrefix.trim(),
      companySlug: nextSlug,
    };

    for (const [fieldKey, bounds] of Object.entries(NUMERIC_BOUNDS) as Array<
      [keyof RecruitmentSettings, { min: number; max: number; fallback: number }]
    >) {
      const rawDraft = numericDrafts[fieldKey];
      const rawNum = rawDraft !== undefined ? Number(rawDraft) : Number(sanitized[fieldKey]);
      const clamped =
        rawDraft !== undefined && rawDraft.trim() === ''
          ? bounds.fallback
          : Number.isFinite(rawNum)
            ? Math.min(bounds.max, Math.max(bounds.min, Math.round(rawNum)))
            : bounds.fallback;
      (sanitized as unknown as Record<string, unknown>)[fieldKey] = clamped;
    }

    setSaving(true);
    try {
      const saved = await updateRecruitmentSettings(sanitized);
      setSettings(saved);
      setSavedSettings(saved);
      setNumericDrafts({});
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
    setUpdatingStageId(stage.id);
    try {
      const updated = await updateRecruitmentStage(stage.id, {
        badgeVariant: badgeVariant as RecruitmentStageConfig['badgeVariant'],
      });
      setStages([...updated].sort((a, b) => a.stageOrder - b.stageOrder));
      setSuccessMsg(`Stage "${stage.name}" colour updated.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update stage.');
    } finally {
      setUpdatingStageId(null);
    }
  };

  const handleSaveStageName = async (stageId: string) => {
    const trimmed = editingStageName.trim();
    if (!trimmed) return;
    setError(null);
    setSuccessMsg(null);
    setUpdatingStageId(stageId);
    try {
      const updated = await updateRecruitmentStage(stageId, { name: trimmed });
      setStages([...updated].sort((a, b) => a.stageOrder - b.stageOrder));
      setEditingStageId(null);
      setSuccessMsg('Pipeline stage name updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename stage.');
    } finally {
      setUpdatingStageId(null);
    }
  };

  const handleMoveStage = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    const current = stages[index];
    const adjacent = stages[targetIndex];
    if (!current || !adjacent) return;

    setError(null);
    setSuccessMsg(null);
    setUpdatingStageId(current.id);
    try {
      const nextCurrentOrder = adjacent.stageOrder;
      const nextAdjacentOrder = current.stageOrder;
      await Promise.all([
        updateRecruitmentStage(current.id, { stageOrder: nextCurrentOrder }),
        updateRecruitmentStage(adjacent.id, { stageOrder: nextAdjacentOrder }),
      ]);
      const refreshed = await fetchHiringStageConfigs({ force: true });
      setStages([...refreshed].sort((a, b) => a.stageOrder - b.stageOrder));
      setSuccessMsg(`Moved stage "${current.name}" ${direction < 0 ? 'up' : 'down'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to reorder pipeline stage.');
    } finally {
      setUpdatingStageId(null);
    }
  };

  const renderSaveFooter = () => (
    <Inline justify="end" gap="sm">
      <Button variant="secondary" onClick={handleReset} disabled={saving}>
        Reset
      </Button>
      <Button variant="primary" onClick={() => void handleSave()} disabled={saving || !isDirty}>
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
                  control={renderNumberControl('requisitionSlaDays')}
                />
                <SettingsRow
                  label="Duplicate Candidate Window (Days)"
                  info="Not applied yet: a candidate email is always unique per company, and re-applications follow the reapplication cooldown."
                  control={renderNumberControl('duplicateWindowDays')}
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
                  info={
                    settings.companySlug?.trim() && normalizeSlugPreview(settings.companySlug)
                      ? `Portal link: /careers/${normalizeSlugPreview(settings.companySlug)}`
                      : 'Unique company slug used in /careers/:companySlug.'
                  }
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
                  control={renderNumberControl('publicDailyApplicationCap', {
                    ariaLabel: 'Daily Public Application Cap',
                  })}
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
                    control={renderNumberControl('stageInactivityDays')}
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
                    {stages.map((st, idx) => {
                      const isRowBusy = updatingStageId === st.id;
                      return (
                        <TableRow key={st.id}>
                          <TableCell>{st.stageOrder}</TableCell>
                          <TableCell>
                            {editingStageId === st.id ? (
                              <Inline gap="xs" align="center">
                                <Input
                                  value={editingStageName}
                                  onChange={(e) => setEditingStageName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      e.preventDefault();
                                      void handleSaveStageName(st.id);
                                    } else if (e.key === 'Escape') {
                                      setEditingStageId(null);
                                    }
                                  }}
                                />
                                <Button
                                  size="sm"
                                  variant="primary"
                                  disabled={isRowBusy || !editingStageName.trim()}
                                  onClick={() => void handleSaveStageName(st.id)}
                                >
                                  Save
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  disabled={isRowBusy}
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
                                disabled={isRowBusy}
                                onChange={(e) => void handleStageBadge(st, e.target.value)}
                                options={STAGE_BADGE_OPTIONS}
                              />
                            </Inline>
                          </TableCell>
                          <TableCell align="right">
                            <Inline gap="xs" justify="end">
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isRowBusy || idx === 0}
                                aria-label={`Move ${st.name} up`}
                                onClick={() => void handleMoveStage(idx, -1)}
                              >
                                ↑
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isRowBusy || idx === stages.length - 1}
                                aria-label={`Move ${st.name} down`}
                                onClick={() => void handleMoveStage(idx, 1)}
                              >
                                ↓
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isRowBusy}
                                onClick={() => {
                                  setEditingStageId(st.id);
                                  setEditingStageName(st.name);
                                }}
                              >
                                Rename
                              </Button>
                            </Inline>
                          </TableCell>
                        </TableRow>
                      );
                    })}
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
                  control={renderNumberControl('interviewFeedbackSlaHours')}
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
                  control={renderNumberControl('assessmentExpiryDays')}
                />
                <SettingsRow
                  label="Minimum Passing Score (%)"
                  info="Default benchmark score percentage to recommend a pass decision."
                  control={renderNumberControl('assessmentPassScorePct')}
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
                  control={renderNumberControl('offerValidityDays')}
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
                  control={renderNumberControl('talentPoolConsentMonths')}
                />
                <SettingsRow
                  label="Consent Renewal Reminder (Days)"
                  info="Trigger renewal outreach this many days before consent expires."
                  control={renderNumberControl('consentRenewalReminderDays')}
                />
                <SettingsRow
                  label="Re-Application Cooldown (Days)"
                  info="Minimum cooling-off period before a rejected candidate can re-apply to the same role."
                  control={renderNumberControl('reapplicationCooldownDays')}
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
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void loadAtsHealth(true)}
                  disabled={healthLoading}
                >
                  {healthLoading ? 'Refreshing…' : 'Refresh Health'}
                </Button>
              </Inline>
            </CardHeader>
            <CardBody>
              {healthLoading && !atsHealth ? (
                <LoadingState label="Loading ATS health…" />
              ) : !atsHealth ? (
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
