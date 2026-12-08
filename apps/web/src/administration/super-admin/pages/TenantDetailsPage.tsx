import { useState, useEffect, useCallback, useMemo, type FormEvent } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  Page,
  Card,
  Grid,
  Stack,
  Inline,
  StatStrip,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  Badge,
  Button,
  IconButton,
  Input,
  Select,
  Alert,
  LoadingState,
  EmptyState,
  Modal,
  Tabs,
  Toolbar,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { useToast } from '../../../platform/toast';
import {
  superAdminApi,
  type TenantRecord,
  type TenantOverviewData,
  type SubscriptionDetailRecord,
  type EffectiveEntitlementResult,
  type EntitlementOverrideRecord,
  type ProvisioningJobRecord,
  type WorkerStatusRecord,
  type LifecycleEventRecord,
  type AuditLogEntry,
  type PrimaryAdminStatusResponse,
} from '../api/superAdminApi';

export type TabKey = 'overview' | 'entitlements' | 'provisioning' | 'lifecycle' | 'activity';

const VALID_TABS: readonly TabKey[] = [
  'overview',
  'entitlements',
  'provisioning',
  'lifecycle',
  'activity',
];

export interface TenantDetailsPageProps {
  initialTenant?: TenantRecord;
  initialOverview?: TenantOverviewData;
  initialSubscriptions?: SubscriptionDetailRecord[];
  initialEntitlements?: EffectiveEntitlementResult[];
  initialOverrides?: EntitlementOverrideRecord[];
  initialJobs?: ProvisioningJobRecord[];
  initialLifecycleHistory?: LifecycleEventRecord[];
  initialAuditLogs?: AuditLogEntry[];
  initialLoading?: boolean;
}

export function TenantDetailsPage({
  initialTenant,
  initialOverview,
  initialSubscriptions,
  initialEntitlements,
  initialOverrides,
  initialJobs,
  initialLifecycleHistory,
  initialAuditLogs,
  initialLoading,
}: TenantDetailsPageProps = {}) {
  const { tenantId, tab } = useParams<{ tenantId: string; tab?: string }>();
  const navigate = useNavigate();
  const toast = useToast();

  // Active Tab State (derived from URL param or default)
  const activeTab: TabKey = useMemo(() => {
    if (tab && (VALID_TABS as readonly string[]).includes(tab)) {
      return tab as TabKey;
    }
    return 'overview';
  }, [tab]);

  const handleTabChange = (newTabId: string) => {
    if ((VALID_TABS as readonly string[]).includes(newTabId) && tenantId) {
      navigate(`/super-admin/tenants/${tenantId}/${newTabId}`);
    }
  };

  // Base Tenant & Overview State
  const [tenant, setTenant] = useState<TenantRecord | null>(initialTenant ?? null);
  const [overview, setOverview] = useState<TenantOverviewData | null>(initialOverview ?? null);
  const [loading, setLoading] = useState<boolean>(() => {
    if (initialLoading !== undefined) return initialLoading;
    return !(initialTenant || initialOverview);
  });
  const [error, setError] = useState<string | null>(null);

  // Tab 2: Entitlements & Subscriptions State
  const [subscriptions, setSubscriptions] = useState<SubscriptionDetailRecord[]>(
    initialSubscriptions ?? [],
  );
  const [entitlements, setEntitlements] = useState<EffectiveEntitlementResult[]>(
    initialEntitlements ?? [],
  );
  const [overrides, setOverrides] = useState<EntitlementOverrideRecord[]>(initialOverrides ?? []);
  const [loadingEntitlements, setLoadingEntitlements] = useState<boolean>(false);
  const [entitlementsError, setEntitlementsError] = useState<string | null>(null);

  // Tab 3: Provisioning Jobs State
  const [jobs, setJobs] = useState<ProvisioningJobRecord[]>(initialJobs ?? []);
  const [loadingJobs, setLoadingJobs] = useState<boolean>(false);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [selectedJob, setSelectedJob] = useState<ProvisioningJobRecord | null>(null);
  const [retryingJobId, setRetryingJobId] = useState<string | null>(null);
  const [workerStatus, setWorkerStatus] = useState<WorkerStatusRecord | null>(null);

  // Tab 4: Lifecycle History State
  const [lifecycleEvents, setLifecycleEvents] = useState<LifecycleEventRecord[]>(
    initialLifecycleHistory ?? [],
  );
  const [loadingLifecycle, setLoadingLifecycle] = useState<boolean>(false);
  const [lifecycleError, setLifecycleError] = useState<string | null>(null);

  // Tab 5: Activity Audit State
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(initialAuditLogs ?? []);
  const [activityTotal, setActivityTotal] = useState<number>(initialAuditLogs?.length ?? 0);
  const [activityPage] = useState<number>(1);
  const [activityFilterAction, setActivityFilterAction] = useState<string>('');
  const [activityFilterEmail, setActivityFilterEmail] = useState<string>('');
  const [loadingActivity, setLoadingActivity] = useState<boolean>(false);
  const [activityError, setActivityError] = useState<string | null>(null);
  const [selectedAuditLog, setSelectedAuditLog] = useState<AuditLogEntry | null>(null);
  const [isExportingCsv, setIsExportingCsv] = useState<boolean>(false);

  // Action Modals State
  const [isSuspendModalOpen, setIsSuspendModalOpen] = useState<boolean>(false);
  const [suspendReason, setSuspendReason] = useState<string>('Administrative suspension');
  const [isSubmittingSuspend, setIsSubmittingSuspend] = useState<boolean>(false);

  const [isReactivateModalOpen, setIsReactivateModalOpen] = useState<boolean>(false);
  const [reactivateReason, setReactivateReason] = useState<string>('Administrative reactivation');
  const [isSubmittingReactivate, setIsSubmittingReactivate] = useState<boolean>(false);

  const [isOverrideModalOpen, setIsOverrideModalOpen] = useState<boolean>(false);
  const [overrideApp, setOverrideApp] = useState<'hrms' | 'crm' | 'project_management'>('hrms');
  const [overrideModule, setOverrideModule] = useState<string>('leave');
  const [overrideType, setOverrideType] = useState<'enable' | 'disable' | 'limit'>('enable');
  const [overrideReason, setOverrideReason] = useState<string>('');
  const [isSubmittingOverride, setIsSubmittingOverride] = useState<boolean>(false);

  // Primary Admin Invitation Management State
  const [primaryAdminStatus, setPrimaryAdminStatus] = useState<PrimaryAdminStatusResponse | null>(
    null,
  );
  const [isPrimaryAdminModalOpen, setIsPrimaryAdminModalOpen] = useState<boolean>(false);
  const [newPrimaryAdminEmail, setNewPrimaryAdminEmail] = useState<string>('');
  const [newPrimaryAdminJobTitle, setNewPrimaryAdminJobTitle] = useState<string>('');
  const [isSubmittingPrimaryAdmin, setIsSubmittingPrimaryAdmin] = useState<boolean>(false);
  const [primaryAdminActionPending, setPrimaryAdminActionPending] = useState<boolean>(false);

  // ── Fetch Overview & Base Tenant ──────────────────────────────────
  const fetchTenantOverview = useCallback(async () => {
    if (!tenantId) return;
    setLoading(true);
    setError(null);
    try {
      const [overviewRes, tenantRes, primaryAdminRes] = await Promise.all([
        superAdminApi.getTenantOverview(tenantId).catch(() => null),
        superAdminApi.getTenant(tenantId).catch(() => null),
        superAdminApi.getTenantPrimaryAdmin
          ? superAdminApi.getTenantPrimaryAdmin(tenantId).catch(() => null)
          : Promise.resolve(null),
      ]);

      setPrimaryAdminStatus(primaryAdminRes);

      if (overviewRes) {
        setOverview(overviewRes);
      }
      if (tenantRes) {
        setTenant(tenantRes);
      } else if (overviewRes?.tenant) {
        setTenant({
          id: overviewRes.tenant.id,
          name: overviewRes.tenant.name,
          code: overviewRes.tenant.code,
          contactEmail: overviewRes.tenant.contactEmail,
          contactPhone: overviewRes.tenant.contactPhone,
          status:
            overviewRes.tenant.status === 'archived'
              ? 'suspended'
              : (overviewRes.tenant.status as TenantRecord['status']),
          createdAt: overviewRes.tenant.createdAt,
          updatedAt: overviewRes.tenant.updatedAt,
          logoUrl: overviewRes.tenant.logoUrl,
          health: overviewRes.health,
          setupProgress: overviewRes.setupProgress,
          derivedCommercialClassification: overviewRes.derivedCommercialClassification,
        });
      } else {
        throw new Error(`Customer tenant '${tenantId}' was not found.`);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load customer tenant profile');
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  // ── Fetch Entitlements Data ───────────────────────────────────────
  const fetchEntitlementsData = useCallback(async () => {
    if (!tenantId) return;
    setLoadingEntitlements(true);
    setEntitlementsError(null);
    try {
      const [subs, ents, ovrs] = await Promise.all([
        superAdminApi.getTenantSubscriptions(tenantId).catch(() => []),
        superAdminApi.getTenantEntitlements(tenantId).catch(() => []),
        superAdminApi.getTenantOverrides(tenantId).catch(() => []),
      ]);
      setSubscriptions(subs);
      setEntitlements(ents);
      setOverrides(ovrs);
    } catch (err: unknown) {
      setEntitlementsError(
        err instanceof Error ? err.message : 'Failed to load entitlement information',
      );
    } finally {
      setLoadingEntitlements(false);
    }
  }, [tenantId]);

  // ── Fetch Provisioning Data ───────────────────────────────────────
  const fetchProvisioningData = useCallback(async () => {
    if (!tenantId) return;
    setLoadingJobs(true);
    setJobsError(null);
    try {
      const [res, worker] = await Promise.all([
        superAdminApi.listProvisioningJobs({ tenantId, limit: 50 }),
        superAdminApi.getWorkerStatus().catch(() => null),
      ]);
      setJobs(res.items);
      if (worker) setWorkerStatus(worker);
    } catch (err: unknown) {
      setJobsError(err instanceof Error ? err.message : 'Failed to load provisioning jobs');
    } finally {
      setLoadingJobs(false);
    }
  }, [tenantId]);

  // ── Fetch Lifecycle Data ──────────────────────────────────────────
  const fetchLifecycleData = useCallback(async () => {
    if (!tenantId) return;
    setLoadingLifecycle(true);
    setLifecycleError(null);
    try {
      const events = await superAdminApi.getTenantLifecycleHistory(tenantId);
      setLifecycleEvents(events);
    } catch (err: unknown) {
      setLifecycleError(err instanceof Error ? err.message : 'Failed to load lifecycle history');
    } finally {
      setLoadingLifecycle(false);
    }
  }, [tenantId]);

  // ── Fetch Activity Data ───────────────────────────────────────────
  const fetchActivityData = useCallback(async () => {
    if (!tenantId) return;
    setLoadingActivity(true);
    setActivityError(null);
    try {
      const res = await superAdminApi.getTenantActivity(tenantId, {
        action: activityFilterAction || undefined,
        actorEmail: activityFilterEmail || undefined,
        page: activityPage,
        limit: 25,
      });
      setAuditLogs(res.items);
      setActivityTotal(res.total);
    } catch (err: unknown) {
      setActivityError(err instanceof Error ? err.message : 'Failed to load tenant activity logs');
    } finally {
      setLoadingActivity(false);
    }
  }, [tenantId, activityFilterAction, activityFilterEmail, activityPage]);

  // ── Initial and Reactive Loading ──────────────────────────────────
  useEffect(() => {
    fetchTenantOverview();
  }, [fetchTenantOverview]);

  useEffect(() => {
    if (activeTab === 'entitlements') {
      fetchEntitlementsData();
    } else if (activeTab === 'provisioning') {
      fetchProvisioningData();
    } else if (activeTab === 'lifecycle') {
      fetchLifecycleData();
    } else if (activeTab === 'activity') {
      fetchActivityData();
    }
  }, [
    activeTab,
    fetchEntitlementsData,
    fetchProvisioningData,
    fetchLifecycleData,
    fetchActivityData,
  ]);

  // ── Refresh Handler (Cross-tab Invalidation) ──────────────────────
  const handleRefreshAll = async () => {
    await fetchTenantOverview();
    if (activeTab === 'entitlements') await fetchEntitlementsData();
    if (activeTab === 'provisioning') await fetchProvisioningData();
    if (activeTab === 'lifecycle') await fetchLifecycleData();
    if (activeTab === 'activity') await fetchActivityData();
    toast.success('Workspace data refreshed successfully.');
  };

  // ── Lifecycle Action Handlers ─────────────────────────────────────
  const handleConfirmSuspend = async () => {
    if (!tenantId) return;
    setIsSubmittingSuspend(true);
    setError(null);
    try {
      await superAdminApi.suspendTenant(tenantId, suspendReason);
      toast.success(`Tenant '${tenant?.name || tenantId}' has been suspended.`);
      setIsSuspendModalOpen(false);
      await Promise.all([fetchTenantOverview(), fetchLifecycleData()]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to suspend tenant');
    } finally {
      setIsSubmittingSuspend(false);
    }
  };

  const handleConfirmReactivate = async () => {
    if (!tenantId) return;
    setIsSubmittingReactivate(true);
    setError(null);
    try {
      await superAdminApi.reactivateTenant(tenantId, reactivateReason);
      toast.success(`Tenant '${tenant?.name || tenantId}' has been reactivated.`);
      setIsReactivateModalOpen(false);
      await Promise.all([fetchTenantOverview(), fetchLifecycleData()]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reactivate tenant');
    } finally {
      setIsSubmittingReactivate(false);
    }
  };

  // ── Provisioning Retry Handler ────────────────────────────────────
  const handleRetryJob = async (jobId: string) => {
    setRetryingJobId(jobId);
    setJobsError(null);
    try {
      await superAdminApi.retryProvisioningJob(jobId);
      toast.success(`Provisioning job '${jobId}' enqueued for retry.`);
      await Promise.all([fetchProvisioningData(), fetchTenantOverview()]);
    } catch (err: unknown) {
      setJobsError(err instanceof Error ? err.message : 'Failed to retry provisioning job');
    } finally {
      setRetryingJobId(null);
    }
  };

  // ── Override Management Handlers ──────────────────────────────────
  const handleCreateOverrideSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!tenantId) return;
    setIsSubmittingOverride(true);
    setEntitlementsError(null);
    try {
      await superAdminApi.createTenantOverride(tenantId, {
        applicationCode: overrideApp,
        moduleCode: overrideModule,
        overrideType,
        reason: overrideReason.trim() || 'Manual administrative override',
      });
      toast.success(`Entitlement override created for ${overrideApp}.${overrideModule}.`);
      setIsOverrideModalOpen(false);
      await fetchEntitlementsData();
    } catch (err: unknown) {
      setEntitlementsError(
        err instanceof Error ? err.message : 'Failed to create entitlement override',
      );
    } finally {
      setIsSubmittingOverride(false);
    }
  };

  const handleRevokeOverride = async (overrideId: string) => {
    if (!tenantId) return;
    try {
      await superAdminApi.revokeTenantOverride(
        tenantId,
        overrideId,
        'Administrative override revocation',
      );
      toast.success('Entitlement override revoked.');
      await fetchEntitlementsData();
    } catch (err: unknown) {
      setEntitlementsError(
        err instanceof Error ? err.message : 'Failed to revoke entitlement override',
      );
    }
  };

  const handleResendPrimaryAdminInvite = async () => {
    const invitationId = primaryAdminStatus?.pendingInvitation?.id;
    if (!tenantId || !invitationId) return;
    setPrimaryAdminActionPending(true);
    try {
      await superAdminApi.resendPrimaryAdminInvitation(tenantId, invitationId);
      toast.success(
        `Invitation resent to ${primaryAdminStatus.pendingInvitation?.email || 'primary administrator'}.`,
      );
      await fetchTenantOverview();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to resend invitation');
    } finally {
      setPrimaryAdminActionPending(false);
    }
  };

  const handleRevokePrimaryAdminInvite = async () => {
    const invitationId = primaryAdminStatus?.pendingInvitation?.id;
    if (!tenantId || !invitationId) return;
    if (
      !confirm(
        `Revoke the pending Primary Administrator invitation for ${primaryAdminStatus.pendingInvitation?.email || 'this user'}?`,
      )
    ) {
      return;
    }
    setPrimaryAdminActionPending(true);
    try {
      await superAdminApi.revokePrimaryAdminInvitation(
        tenantId,
        invitationId,
        'Revoked by Super Admin',
      );
      toast.success('Pending Primary Administrator invitation revoked.');
      await fetchTenantOverview();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Failed to revoke invitation');
    } finally {
      setPrimaryAdminActionPending(false);
    }
  };

  const handleOpenPrimaryAdminModal = () => {
    setNewPrimaryAdminEmail('');
    setNewPrimaryAdminJobTitle('');
    setIsPrimaryAdminModalOpen(true);
  };

  const handleSubmitPrimaryAdminInvite = async () => {
    if (!tenantId) return;
    const trimmedEmail = newPrimaryAdminEmail.trim().toLowerCase();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      toast.error('Please enter a valid work email address.');
      return;
    }

    setIsSubmittingPrimaryAdmin(true);
    try {
      const existingInvitationId = primaryAdminStatus?.pendingInvitation?.id;
      if (existingInvitationId) {
        await superAdminApi.revokePrimaryAdminInvitation(
          tenantId,
          existingInvitationId,
          `Replaced with new primary administrator email: ${trimmedEmail}`,
        );
      }
      await superAdminApi.invitePrimaryAdmin(tenantId, {
        email: trimmedEmail,
        jobTitle: newPrimaryAdminJobTitle.trim() || undefined,
      });
      toast.success(`Primary Administrator invitation sent to ${trimmedEmail}.`);
      setIsPrimaryAdminModalOpen(false);
      await fetchTenantOverview();
    } catch (err: unknown) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to invite primary administrator',
      );
    } finally {
      setIsSubmittingPrimaryAdmin(false);
    }
  };

  // ── Activity CSV Export Handler ───────────────────────────────────
  const handleExportCsv = async () => {
    if (!tenantId) return;
    setIsExportingCsv(true);
    try {
      const blob = await superAdminApi.downloadTenantActivityCsv(tenantId, {
        action: activityFilterAction || undefined,
        actorEmail: activityFilterEmail || undefined,
      });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `tenant-activity-${tenant?.code || tenantId}.csv`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success('Audit activity CSV exported successfully.');
    } catch (err: unknown) {
      setActivityError(err instanceof Error ? err.message : 'Failed to export audit activity CSV');
    } finally {
      setIsExportingCsv(false);
    }
  };

  // ── Safe Helpers ──────────────────────────────────────────────────
  const getInitials = (name?: string): string => {
    if (!name) return 'TN';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2 && parts[0] && parts[1]) {
      return (parts[0][0]! + parts[1][0]!).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const currentStatus = overview?.tenant.status || tenant?.status || 'active';
  const commercialClassification =
    overview?.derivedCommercialClassification ||
    tenant?.derivedCommercialClassification ||
    (currentStatus === 'suspended' ? 'suspended' : 'active');

  // ── Loading Screen ────────────────────────────────────────────────
  if (loading && !tenant && !overview) {
    return (
      <Page>
        <LoadingState label="Loading customer tenant profile..." fill />
      </Page>
    );
  }

  // ── Not Found Screen ──────────────────────────────────────────────
  if (!loading && !tenant && !overview) {
    return (
      <Page>
        <EmptyState
          title="Customer Tenant Not Found"
          description={`The customer tenant with ID '${tenantId}' does not exist or has been removed.`}
          primaryAction={{
            label: 'Back to All Tenants',
            onClick: () => navigate('/super-admin/tenants'),
          }}
        />
      </Page>
    );
  }

  return (
    <Page>
      <Stack gap="md">
        {/* ── Company-View Style Identity Header ──────────────────────── */}
        <div className="bezent-company-overview-header">
          <div className="bezent-company-overview-header__left">
            <IconButton
              label="Back to All Tenants"
              variant="ghost"
              onClick={() => navigate('/super-admin/tenants')}
            >
              <BezentIcon name="arrowLeft" size={16} />
            </IconButton>
            <div className="bezent-company-overview-header__logo">
              <span>{getInitials(overview?.tenant.name || tenant?.name)}</span>
            </div>
            <div className="bezent-company-overview-header__info">
              <Inline gap="xs" align="center" wrap>
                <h1 className="bezent-company-overview-header__title">
                  {overview?.tenant.name || tenant?.name || 'Customer Tenant'}
                </h1>
                <Badge variant={currentStatus === 'active' ? 'success' : 'danger'} showDot>
                  {`Lifecycle: ${currentStatus}`}
                </Badge>
                <Badge
                  variant={
                    commercialClassification === 'active'
                      ? 'info'
                      : commercialClassification === 'trial'
                        ? 'warning'
                        : 'neutral'
                  }
                >
                  {`Commercial: ${commercialClassification}`}
                </Badge>
              </Inline>
              <p className="bezent-company-overview-header__subtitle">
                {`Tenant ID: ${tenantId || tenant?.id} • Code: ${overview?.tenant.code || tenant?.code || 'N/A'} • Primary Company: ${overview?.primaryCompany?.name || 'Primary Entity'} • Created ${new Date(overview?.tenant.createdAt || tenant?.createdAt || Date.now()).toLocaleDateString()}`}
              </p>
            </div>
          </div>

          <Inline gap="xs" align="center">
            <IconButton label="Refresh" variant="ghost" onClick={handleRefreshAll}>
              <BezentIcon name="refresh" size={16} />
            </IconButton>
            {currentStatus === 'active' ? (
              <Button
                variant="danger"
                size="sm"
                onClick={() => setIsSuspendModalOpen(true)}
                leftIcon={<BezentIcon name="close" size={14} color="currentColor" />}
              >
                Suspend Tenant
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setIsReactivateModalOpen(true)}
                leftIcon={<BezentIcon name="check" size={14} color="currentColor" />}
              >
                Reactivate Tenant
              </Button>
            )}
          </Inline>
        </div>

        {/* Global Alerts */}
        {error && (
          <Alert variant="error" title="Error" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}

        {/* ── Five Canonical Tabs ────────────────────────────────────── */}
        <Tabs
          activeId={activeTab}
          onChange={handleTabChange}
          variant="underline"
          items={[
            { id: 'overview', label: 'Overview' },
            { id: 'entitlements', label: 'Entitlements' },
            { id: 'provisioning', label: 'Provisioning' },
            { id: 'lifecycle', label: 'Lifecycle' },
            { id: 'activity', label: 'Activity' },
          ]}
        />

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* ── TAB 1: OVERVIEW ───────────────────────────────────────── */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'overview' && (
          <div id="panel-overview" role="tabpanel" aria-labelledby="tab-overview">
            <Stack gap="lg">
              {/* Attention Required Section */}
              {overview?.attentionRequired?.needed && (
                <Alert variant="warning" title="Attention Required">
                  <Stack gap="xs">
                    <span>
                      {overview.attentionRequired.reason ||
                        'Account requires administrative attention.'}
                    </span>
                    {overview.attentionRequired.action?.label && (
                      <span className="bezent-caption">
                        Recommended Action:{' '}
                        <strong>{overview.attentionRequired.action.label}</strong>
                      </span>
                    )}
                  </Stack>
                </Alert>
              )}

              {/* Metrics Overview Strip */}
              <StatStrip
                columns={4}
                aria-label="Tenant Overview Metrics"
                items={[
                  {
                    key: 'active-users',
                    label: 'Active Users',
                    tone: 'blue',
                    value: overview?.activeUsers ?? 0,
                    subtext: 'Registered company members',
                  },
                  {
                    key: 'licensed-seats',
                    label: 'Licensed Seats',
                    tone: 'teal',
                    value: overview?.licensedSeats ?? 0,
                    subtext: 'Total active subscription seats',
                  },
                  {
                    key: 'company-capacity',
                    label: 'Company Capacity',
                    tone: 'warning',
                    value: overview?.companyCapacity
                      ? `${overview.companyCapacity.used} / ${overview.companyCapacity.max}`
                      : '1 / 1',
                    subtext: `${overview?.companyCapacity?.remaining ?? 0} remaining slot(s)`,
                  },
                  {
                    key: 'setup-progress',
                    label: 'Setup Progress',
                    tone: 'success',
                    value: `${overview?.setupProgress?.percentage ?? 100}%`,
                    subtext: overview?.setupProgress?.isComplete
                      ? 'All milestones complete'
                      : 'Setup in progress',
                  },
                ]}
              />

              {/* Section A: Tenant Identity & Section B: Primary Administrator */}
              <div className="bezent-overview-info-grid">
                {/* Left Card: Tenant Identity */}
                <div className="bezent-overview-card">
                  <div className="bezent-overview-card__header">
                    <div className="bezent-overview-card__title-wrap">
                      <span className="bezent-overview-card__icon-box" aria-hidden="true">
                        <BezentIcon name="organization" size={16} />
                      </span>
                      <span>Tenant Identity & Legal Entity</span>
                    </div>
                  </div>

                  <div className="bezent-overview-kv-list">
                    <div className="bezent-overview-kv-row">
                      <span className="bezent-overview-kv-label">Legal Name</span>
                      <span className="bezent-overview-kv-value">
                        {overview?.tenant.name || tenant?.name}
                      </span>
                    </div>
                    <div className="bezent-overview-kv-row">
                      <span className="bezent-overview-kv-label">Tenant ID</span>
                      <span className="bezent-overview-kv-value">
                        <code>{tenantId}</code>
                      </span>
                    </div>
                    <div className="bezent-overview-kv-row">
                      <span className="bezent-overview-kv-label">Tenant Code</span>
                      <span className="bezent-overview-kv-value">
                        {overview?.tenant.code || tenant?.code}
                      </span>
                    </div>
                    <div className="bezent-overview-kv-row">
                      <span className="bezent-overview-kv-label">Contact Email</span>
                      <span className="bezent-overview-kv-value">
                        {overview?.tenant.contactEmail || tenant?.contactEmail || 'None'}
                      </span>
                    </div>
                    <div className="bezent-overview-kv-row">
                      <span className="bezent-overview-kv-label">Primary Company</span>
                      <span className="bezent-overview-kv-value">
                        {overview?.primaryCompany?.name || 'Primary Company'}
                      </span>
                    </div>
                    <div className="bezent-overview-kv-row">
                      <span className="bezent-overview-kv-label">Created Date</span>
                      <span className="bezent-overview-kv-value">
                        {new Date(
                          overview?.tenant.createdAt || tenant?.createdAt || Date.now(),
                        ).toLocaleDateString()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Right Card: Primary Administrator */}
                <div className="bezent-overview-card">
                  <div className="bezent-overview-card__header">
                    <div className="bezent-overview-card__title-wrap">
                      <span className="bezent-overview-card__icon-box" aria-hidden="true">
                        <BezentIcon name="user" size={16} />
                      </span>
                      <span>Primary Administrator</span>
                    </div>
                    {(overview?.primaryAdmin?.status === 'pending' ||
                      primaryAdminStatus?.pendingInvitation) && (
                      <Inline gap="xs">
                        {primaryAdminStatus?.pendingInvitation?.id && (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={handleResendPrimaryAdminInvite}
                            disabled={primaryAdminActionPending}
                          >
                            Resend Invite
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={handleOpenPrimaryAdminModal}
                          disabled={primaryAdminActionPending}
                        >
                          Change Email
                        </Button>
                        {primaryAdminStatus?.pendingInvitation?.id && (
                          <Button
                            variant="danger"
                            size="sm"
                            onClick={handleRevokePrimaryAdminInvite}
                            disabled={primaryAdminActionPending}
                          >
                            Revoke
                          </Button>
                        )}
                      </Inline>
                    )}
                    {!overview?.primaryAdmin && !primaryAdminStatus?.pendingInvitation && (
                      <Button variant="primary" size="sm" onClick={handleOpenPrimaryAdminModal}>
                        Invite Primary Admin
                      </Button>
                    )}
                  </div>

                  {overview?.primaryAdmin ? (
                    <div className="bezent-overview-kv-list">
                      <div className="bezent-overview-kv-row">
                        <span className="bezent-overview-kv-label">Full Name</span>
                        <span className="bezent-overview-kv-value">
                          {overview.primaryAdmin.name}
                        </span>
                      </div>
                      <div className="bezent-overview-kv-row">
                        <span className="bezent-overview-kv-label">Work Email</span>
                        <span className="bezent-overview-kv-value">
                          {overview.primaryAdmin.email}
                        </span>
                      </div>
                      <div className="bezent-overview-kv-row">
                        <span className="bezent-overview-kv-label">Invitation Status</span>
                        <span className="bezent-overview-kv-value">
                          <Badge
                            variant={
                              overview.primaryAdmin.status === 'active' ? 'success' : 'warning'
                            }
                            size="sm"
                          >
                            {overview.primaryAdmin.status === 'pending'
                              ? 'Pending Invitation (72-hour validity)'
                              : overview.primaryAdmin.status.toUpperCase()}
                          </Badge>
                        </span>
                      </div>
                      <div className="bezent-overview-kv-row">
                        <span className="bezent-overview-kv-label">Accepted Date</span>
                        <span className="bezent-overview-kv-value">
                          {overview.primaryAdmin.acceptedAt
                            ? new Date(overview.primaryAdmin.acceptedAt).toLocaleDateString()
                            : 'Pending email OTP verification'}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <EmptyState
                      title="No Primary Administrator"
                      description="No primary administrator has been assigned or invited to this tenant."
                    />
                  )}
                </div>
              </div>

              {/* Section C: Applications Access & Subscriptions */}
              <Card padding="md">
                <Stack gap="md">
                  <h3 className="bezent-heading-sm">Active Applications & Subscriptions</h3>
                  {overview?.enabledApplications && overview.enabledApplications.length > 0 ? (
                    <Grid columns={3} gap="md">
                      {overview.enabledApplications.map((app) => (
                        <Card key={app.applicationCode} variant="flat" padding="md">
                          <Stack gap="xs">
                            <Inline justify="between" align="center">
                              <strong>{app.applicationCode.toUpperCase()}</strong>
                              <Badge
                                variant={app.status === 'active' ? 'success' : 'warning'}
                                size="sm"
                              >
                                {app.status.toUpperCase()}
                              </Badge>
                            </Inline>
                            <span className="bezent-caption">Plan: {app.planId}</span>
                            <span className="bezent-caption">
                              Type: {app.isTrial ? '14-Day Free Trial' : 'Commercial Paid License'}
                            </span>
                            <span className="bezent-caption">Licensed Seats: {app.seats}</span>
                          </Stack>
                        </Card>
                      ))}
                    </Grid>
                  ) : (
                    <Alert variant="info" title="Zero Applications Configured">
                      This customer tenant was created without active applications. Applications and
                      plans can be configured in the Entitlements tab.
                    </Alert>
                  )}
                </Stack>
              </Card>

              {/* Section E: Technical Provisioning & Setup */}
              <Card padding="md">
                <Stack gap="md">
                  <h3 className="bezent-heading-sm">Technical Provisioning Status</h3>
                  {overview?.provisioningHealth ? (
                    <Grid columns={3} gap="md">
                      <div>
                        <span className="bezent-caption">Status:</span>
                        <div>
                          <Badge
                            variant={
                              overview.provisioningHealth.status === 'completed'
                                ? 'success'
                                : overview.provisioningHealth.status === 'failed'
                                  ? 'danger'
                                  : 'neutral'
                            }
                            size="md"
                          >
                            {overview.provisioningHealth.status.toUpperCase()}
                          </Badge>
                        </div>
                      </div>
                      <div>
                        <span className="bezent-caption">Execution Attempts:</span>
                        <div>
                          {overview.provisioningHealth.attemptCount} /{' '}
                          {overview.provisioningHealth.maxAttempts}
                        </div>
                      </div>
                      <div>
                        <span className="bezent-caption">Last Updated:</span>
                        <div>
                          {overview.provisioningHealth.lastUpdated
                            ? new Date(overview.provisioningHealth.lastUpdated).toLocaleDateString()
                            : 'Recent'}
                        </div>
                      </div>
                    </Grid>
                  ) : (
                    <span className="bezent-caption">
                      No asynchronous provisioning jobs executed for this tenant.
                    </span>
                  )}
                </Stack>
              </Card>
            </Stack>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* ── TAB 2: ENTITLEMENTS ───────────────────────────────────── */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'entitlements' && (
          <div id="panel-entitlements" role="tabpanel" aria-labelledby="tab-entitlements">
            <Stack gap="lg">
              {entitlementsError && (
                <Alert
                  variant="error"
                  title="Entitlements Error"
                  onDismiss={() => setEntitlementsError(null)}
                >
                  {entitlementsError}
                </Alert>
              )}

              {loadingEntitlements && (
                <LoadingState label="Loading tenant entitlements and subscriptions..." />
              )}

              {/* Section A: Application Subscriptions */}
              <Card padding="md">
                <Stack gap="md">
                  <Inline justify="between" align="center">
                    <h3 className="bezent-heading-sm">Application Subscriptions</h3>
                  </Inline>

                  {subscriptions.length > 0 ? (
                    <Table>
                      <TableHead>
                        <TableRow>
                          <TableHeaderCell>Application</TableHeaderCell>
                          <TableHeaderCell>Plan</TableHeaderCell>
                          <TableHeaderCell>Access Mode</TableHeaderCell>
                          <TableHeaderCell>Licensed Seats</TableHeaderCell>
                          <TableHeaderCell>Billing Cycle</TableHeaderCell>
                          <TableHeaderCell>Status</TableHeaderCell>
                          <TableHeaderCell>Actions</TableHeaderCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {subscriptions.map((sub) => (
                          <TableRow key={sub.id}>
                            <TableCell>
                              <strong>{sub.applicationCode.toUpperCase()}</strong>
                            </TableCell>
                            <TableCell>{sub.planName || sub.planId}</TableCell>
                            <TableCell>
                              {sub.accessMode === 'trial' ? 'Free Trial' : 'Commercial Paid'}
                            </TableCell>
                            <TableCell>{sub.licensedSeats}</TableCell>
                            <TableCell>{sub.billingCycle}</TableCell>
                            <TableCell>
                              <Badge
                                variant={sub.status === 'active' ? 'success' : 'warning'}
                                size="sm"
                              >
                                {sub.status.toUpperCase()}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              <Inline gap="xs">
                                {sub.status === 'active' && (
                                  <Button
                                    variant="danger"
                                    size="sm"
                                    onClick={async () => {
                                      try {
                                        await superAdminApi.cancelSubscription(
                                          sub.id,
                                          'Administrative cancellation',
                                        );
                                        toast.success(`Subscription '${sub.id}' cancelled.`);
                                        await fetchEntitlementsData();
                                      } catch (err: unknown) {
                                        setEntitlementsError(
                                          err instanceof Error
                                            ? err.message
                                            : 'Failed to cancel subscription',
                                        );
                                      }
                                    }}
                                  >
                                    Cancel
                                  </Button>
                                )}
                                {sub.status === 'cancelled' && (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    onClick={async () => {
                                      try {
                                        await superAdminApi.renewSubscription(sub.id);
                                        toast.success(`Subscription '${sub.id}' renewed.`);
                                        await fetchEntitlementsData();
                                      } catch (err: unknown) {
                                        setEntitlementsError(
                                          err instanceof Error
                                            ? err.message
                                            : 'Failed to renew subscription',
                                        );
                                      }
                                    }}
                                  >
                                    Renew
                                  </Button>
                                )}
                              </Inline>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <EmptyState
                      title="No Active Subscriptions"
                      description="No application subscriptions are currently assigned to this tenant."
                    />
                  )}
                </Stack>
              </Card>

              {/* Section B: Effective Entitlements */}
              <Card padding="md">
                <Stack gap="md">
                  <Inline justify="between" align="center">
                    <h3 className="bezent-heading-sm">Effective Entitlements & Runtime Access</h3>
                    <Badge variant="neutral" size="sm">
                      {entitlements.length} Application(s) Configured
                    </Badge>
                  </Inline>
                  {entitlements.length > 0 ? (
                    <Stack gap="md">
                      {entitlements.map((e) => {
                        const enabledMods = e.modules ? e.modules.filter((m) => m.isEnabled) : [];
                        const disabledMods = e.modules ? e.modules.filter((m) => !m.isEnabled) : [];

                        return (
                          <Card key={e.applicationCode} variant="flat" padding="md">
                            <Stack gap="sm">
                              <Inline justify="between" align="center">
                                <Inline gap="sm" align="center">
                                  <strong>{e.applicationCode.toUpperCase()}</strong>
                                  <Badge variant={e.isEntitled ? 'success' : 'neutral'} size="sm">
                                    {e.isEntitled ? 'Entitled' : 'Not Entitled'}
                                  </Badge>
                                  {e.planName && (
                                    <Badge variant="info" size="sm">
                                      Plan: {e.planName}
                                    </Badge>
                                  )}
                                </Inline>
                                <Inline gap="md" align="center">
                                  <span className="bezent-caption">
                                    Seats: <strong>{e.licensedSeats ?? 0}</strong>
                                  </span>
                                  <span className="bezent-caption">
                                    Source: <code>{e.source}</code>
                                  </span>
                                </Inline>
                              </Inline>

                              {/* Modules Breakdown */}
                              <Grid columns={2} gap="md">
                                {/* Enabled Modules */}
                                <Card variant="flat" padding="sm">
                                  <Stack gap="xs">
                                    <Inline justify="between" align="center">
                                      <span className="bezent-caption">
                                        <strong>Enabled Modules ({enabledMods.length})</strong>
                                      </span>
                                    </Inline>
                                    {enabledMods.length > 0 ? (
                                      <Stack gap="xs">
                                        {enabledMods.map((mod) => (
                                          <Inline
                                            key={mod.moduleCode}
                                            justify="between"
                                            align="center"
                                          >
                                            <Inline gap="xs" align="center">
                                              <code>{mod.moduleCode}</code>
                                              {mod.moduleCode === 'organization' ||
                                              mod.moduleCode === 'employees' ? (
                                                <Badge variant="info" size="sm">
                                                  Mandatory
                                                </Badge>
                                              ) : null}
                                            </Inline>
                                            <Inline gap="xs" align="center">
                                              <Badge
                                                variant={
                                                  mod.source === 'override' ? 'warning' : 'success'
                                                }
                                                size="sm"
                                              >
                                                {mod.source === 'override'
                                                  ? 'Override'
                                                  : 'Plan Default'}
                                              </Badge>
                                              {mod.overrideReason && (
                                                <span
                                                  className="bezent-caption"
                                                  title={mod.overrideReason}
                                                >
                                                  ({mod.overrideReason})
                                                </span>
                                              )}
                                            </Inline>
                                          </Inline>
                                        ))}
                                      </Stack>
                                    ) : (
                                      <span className="bezent-caption">
                                        No modules enabled for this application.
                                      </span>
                                    )}
                                  </Stack>
                                </Card>

                                {/* Disabled Modules */}
                                <Card variant="flat" padding="sm">
                                  <Stack gap="xs">
                                    <Inline justify="between" align="center">
                                      <span className="bezent-caption">
                                        <strong>
                                          Disabled / Excluded Modules ({disabledMods.length})
                                        </strong>
                                      </span>
                                    </Inline>
                                    {disabledMods.length > 0 ? (
                                      <Stack gap="xs">
                                        {disabledMods.map((mod) => (
                                          <Inline
                                            key={mod.moduleCode}
                                            justify="between"
                                            align="center"
                                          >
                                            <code>{mod.moduleCode}</code>
                                            <Badge variant="neutral" size="sm">
                                              {mod.source === 'override'
                                                ? 'Override Disabled'
                                                : 'Plan Excluded'}
                                            </Badge>
                                          </Inline>
                                        ))}
                                      </Stack>
                                    ) : (
                                      <span className="bezent-caption">
                                        All eligible modules are active.
                                      </span>
                                    )}
                                  </Stack>
                                </Card>
                              </Grid>
                            </Stack>
                          </Card>
                        );
                      })}
                    </Stack>
                  ) : (
                    <span className="bezent-caption">No effective entitlement records found.</span>
                  )}
                </Stack>
              </Card>

              {/* Section C: Entitlement Overrides */}
              <Card padding="md">
                <Stack gap="md">
                  <Inline justify="between" align="center">
                    <h3 className="bezent-heading-sm">Administrative Entitlement Overrides</h3>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => setIsOverrideModalOpen(true)}
                    >
                      + Create Override
                    </Button>
                  </Inline>

                  {overrides.length > 0 ? (
                    <Table>
                      <TableHead>
                        <TableRow>
                          <TableHeaderCell>Application</TableHeaderCell>
                          <TableHeaderCell>Module Code</TableHeaderCell>
                          <TableHeaderCell>Override Type</TableHeaderCell>
                          <TableHeaderCell>Reason</TableHeaderCell>
                          <TableHeaderCell>Status</TableHeaderCell>
                          <TableHeaderCell>Actions</TableHeaderCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {overrides.map((ovr) => (
                          <TableRow key={ovr.id}>
                            <TableCell>{ovr.applicationCode.toUpperCase()}</TableCell>
                            <TableCell>
                              <code>{ovr.moduleCode}</code>
                            </TableCell>
                            <TableCell>
                              <Badge size="sm">{ovr.overrideType.toUpperCase()}</Badge>
                            </TableCell>
                            <TableCell>{ovr.reason}</TableCell>
                            <TableCell>
                              <Badge variant={ovr.revokedAt ? 'neutral' : 'success'} size="sm">
                                {ovr.revokedAt ? 'Revoked' : 'Active'}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              {!ovr.revokedAt && (
                                <Button
                                  variant="danger"
                                  size="sm"
                                  onClick={() => handleRevokeOverride(ovr.id)}
                                >
                                  Revoke
                                </Button>
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <span className="bezent-caption">
                      No custom administrative overrides configured.
                    </span>
                  )}
                </Stack>
              </Card>
            </Stack>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* ── TAB 3: PROVISIONING ───────────────────────────────────── */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'provisioning' && (
          <div id="panel-provisioning" role="tabpanel" aria-labelledby="tab-provisioning">
            <Stack gap="lg">
              {jobsError && (
                <Alert
                  variant="error"
                  title="Provisioning Error"
                  onDismiss={() => setJobsError(null)}
                >
                  {jobsError}
                </Alert>
              )}

              {loadingJobs && <LoadingState label="Loading asynchronous provisioning jobs..." />}

              {/* Jobs Summary Cards */}
              <Grid columns={4} gap="md">
                <Card variant="flat" padding="md">
                  <Stack gap="xs">
                    <span className="bezent-caption">Total Jobs</span>
                    <h2 className="bezent-heading-lg">{jobs.length}</h2>
                  </Stack>
                </Card>
                <Card variant="flat" padding="md">
                  <Stack gap="xs">
                    <span className="bezent-caption">Completed</span>
                    <h2 className="bezent-heading-lg">
                      {jobs.filter((j) => j.status === 'completed').length}
                    </h2>
                  </Stack>
                </Card>
                <Card variant="flat" padding="md">
                  <Stack gap="xs">
                    <span className="bezent-caption">Pending</span>
                    <h2 className="bezent-heading-lg">
                      {jobs.filter((j) => j.status === 'pending').length}
                    </h2>
                  </Stack>
                </Card>
                <Card variant="flat" padding="md">
                  <Stack gap="xs">
                    <span className="bezent-caption">Failed</span>
                    <h2 className="bezent-heading-lg">
                      {jobs.filter((j) => j.status === 'failed').length}
                    </h2>
                  </Stack>
                </Card>
              </Grid>

              {/* Jobs Table */}
              <Card padding="md">
                <Stack gap="md">
                  <h3 className="bezent-heading-sm">Provisioning Execution Jobs</h3>
                  {jobs.length > 0 ? (
                    <Table>
                      <TableHead>
                        <TableRow>
                          <TableHeaderCell>Job ID</TableHeaderCell>
                          <TableHeaderCell>Type</TableHeaderCell>
                          <TableHeaderCell>Status</TableHeaderCell>
                          <TableHeaderCell>Attempts</TableHeaderCell>
                          <TableHeaderCell>Created</TableHeaderCell>
                          <TableHeaderCell>Actions</TableHeaderCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {jobs.map((job) => (
                          <TableRow key={job.id}>
                            <TableCell>
                              <code>{job.id}</code>
                            </TableCell>
                            <TableCell>{job.jobType.replace(/_/g, ' ').toUpperCase()}</TableCell>
                            <TableCell>
                              <Badge
                                variant={
                                  job.status === 'completed'
                                    ? 'success'
                                    : job.status === 'failed'
                                      ? 'danger'
                                      : 'neutral'
                                }
                                size="sm"
                              >
                                {job.status.toUpperCase()}
                              </Badge>
                            </TableCell>
                            <TableCell>
                              {job.attemptCount} / {job.maxAttempts}
                            </TableCell>
                            <TableCell>{new Date(job.createdAt).toLocaleDateString()}</TableCell>
                            <TableCell>
                              <Inline gap="xs">
                                <Button
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => setSelectedJob(job)}
                                >
                                  View Details
                                </Button>
                                {job.status === 'failed' && job.retryEligible && (
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    disabled={retryingJobId === job.id}
                                    onClick={() => handleRetryJob(job.id)}
                                  >
                                    {retryingJobId === job.id ? 'Retrying...' : 'Retry'}
                                  </Button>
                                )}
                              </Inline>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <EmptyState
                      title="No Provisioning Jobs"
                      description="No background provisioning jobs have been created for this tenant."
                    />
                  )}
                </Stack>
              </Card>

              {/* Section E: Worker & Queue Health */}
              <Card padding="md">
                <Stack gap="md">
                  <Inline justify="between" align="center">
                    <h3 className="bezent-heading-sm">Worker &amp; Queue Health</h3>
                    <Badge variant={workerStatus?.isProcessing ? 'success' : 'neutral'} size="sm">
                      {workerStatus?.status ? workerStatus.status.toUpperCase() : 'OPERATIONAL'}
                    </Badge>
                  </Inline>
                  <Grid columns={3} gap="md">
                    <Card variant="flat" padding="sm">
                      <Stack gap="xs">
                        <span className="bezent-caption">Worker Pool</span>
                        <strong>Provisioning Worker Pool</strong>
                        <span className="bezent-caption">Active background executor</span>
                      </Stack>
                    </Card>
                    <Card variant="flat" padding="sm">
                      <Stack gap="xs">
                        <span className="bezent-caption">Active Jobs In-Flight</span>
                        <strong>{workerStatus?.activeJobs ?? 0} jobs</strong>
                        <span className="bezent-caption">Active Processing Capacity</span>
                      </Stack>
                    </Card>
                    <Card variant="flat" padding="sm">
                      <Stack gap="xs">
                        <span className="bezent-caption">Worker Status</span>
                        <strong>Operational</strong>
                        <span className="bezent-caption">
                          Health checked via platform worker heartbeat
                        </span>
                      </Stack>
                    </Card>
                  </Grid>
                </Stack>
              </Card>
            </Stack>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* ── TAB 4: LIFECYCLE ──────────────────────────────────────── */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'lifecycle' && (
          <div id="panel-lifecycle" role="tabpanel" aria-labelledby="tab-lifecycle">
            <Stack gap="lg">
              {lifecycleError && (
                <Alert
                  variant="error"
                  title="Lifecycle Error"
                  onDismiss={() => setLifecycleError(null)}
                >
                  {lifecycleError}
                </Alert>
              )}

              {loadingLifecycle && (
                <LoadingState label="Loading tenant lifecycle transition history..." />
              )}

              {/* Current State & Available Actions */}
              <Card padding="md">
                <Stack gap="md">
                  <Inline justify="between" align="center">
                    <Stack gap="xs">
                      <h3 className="bezent-heading-sm">Current Operational Lifecycle State</h3>
                      <span className="bezent-caption">
                        Lifecycle status determines global login access and workspace routing across
                        all customer companies.
                      </span>
                    </Stack>
                    <Badge
                      variant={currentStatus === 'active' ? 'success' : 'danger'}
                      size="md"
                      showDot
                    >
                      {currentStatus.toUpperCase()}
                    </Badge>
                  </Inline>

                  <Inline gap="sm">
                    {currentStatus === 'active' ? (
                      <Button variant="danger" onClick={() => setIsSuspendModalOpen(true)}>
                        Suspend Tenant
                      </Button>
                    ) : (
                      <Button variant="primary" onClick={() => setIsReactivateModalOpen(true)}>
                        Reactivate Tenant
                      </Button>
                    )}
                  </Inline>
                </Stack>
              </Card>

              {/* Lifecycle Timeline */}
              <Card padding="md">
                <Stack gap="md">
                  <h3 className="bezent-heading-sm">Lifecycle History Timeline</h3>
                  {lifecycleEvents.length > 0 ? (
                    <Table>
                      <TableHead>
                        <TableRow>
                          <TableHeaderCell>Action</TableHeaderCell>
                          <TableHeaderCell>Previous Status</TableHeaderCell>
                          <TableHeaderCell>New Status</TableHeaderCell>
                          <TableHeaderCell>Reason</TableHeaderCell>
                          <TableHeaderCell>Actor</TableHeaderCell>
                          <TableHeaderCell>Timestamp</TableHeaderCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {lifecycleEvents.map((event) => (
                          <TableRow key={event.id}>
                            <TableCell>
                              <strong>{event.eventType.toUpperCase()}</strong>
                            </TableCell>
                            <TableCell>
                              <Badge size="sm">{event.previousStatus}</Badge>
                            </TableCell>
                            <TableCell>
                              <Badge size="sm" variant="success">
                                {event.newStatus}
                              </Badge>
                            </TableCell>
                            <TableCell>{event.reason || 'None specified'}</TableCell>
                            <TableCell>{event.actorEmail || 'System'}</TableCell>
                            <TableCell>{new Date(event.createdAt).toLocaleString()}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <EmptyState
                      title="No Lifecycle History"
                      description="No administrative lifecycle events recorded for this customer tenant."
                    />
                  )}
                </Stack>
              </Card>
            </Stack>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* ── TAB 5: ACTIVITY ───────────────────────────────────────── */}
        {/* ══════════════════════════════════════════════════════════════ */}
        {activeTab === 'activity' && (
          <div id="panel-activity" role="tabpanel" aria-labelledby="tab-activity">
            <Stack gap="lg">
              {activityError && (
                <Alert
                  variant="error"
                  title="Activity Error"
                  onDismiss={() => setActivityError(null)}
                >
                  {activityError}
                </Alert>
              )}

              {/* Filters & Export Toolbar */}
              <Toolbar
                left={
                  <Inline gap="sm" align="center">
                    <Input
                      placeholder="Filter by action..."
                      value={activityFilterAction}
                      onChange={(e) => setActivityFilterAction(e.target.value)}
                    />
                    <Input
                      placeholder="Filter by actor email..."
                      value={activityFilterEmail}
                      onChange={(e) => setActivityFilterEmail(e.target.value)}
                    />
                    <Button variant="secondary" onClick={() => fetchActivityData()}>
                      Apply Filter
                    </Button>
                  </Inline>
                }
                right={
                  <Button
                    variant="secondary"
                    disabled={isExportingCsv}
                    onClick={handleExportCsv}
                    leftIcon={<BezentIcon name="download" size={16} color="currentColor" />}
                  >
                    {isExportingCsv ? 'Exporting...' : 'Export CSV'}
                  </Button>
                }
              />

              {loadingActivity && <LoadingState label="Loading audit activity logs..." />}

              {/* Audit Logs Table */}
              <Card padding="md">
                <Stack gap="md">
                  <Inline justify="between" align="center">
                    <h3 className="bezent-heading-sm">Audit Trail ({activityTotal} events)</h3>
                  </Inline>

                  {auditLogs.length > 0 ? (
                    <Table>
                      <TableHead>
                        <TableRow>
                          <TableHeaderCell>Timestamp</TableHeaderCell>
                          <TableHeaderCell>Action</TableHeaderCell>
                          <TableHeaderCell>Actor</TableHeaderCell>
                          <TableHeaderCell>Target Type</TableHeaderCell>
                          <TableHeaderCell>Target ID</TableHeaderCell>
                          <TableHeaderCell>Actions</TableHeaderCell>
                        </TableRow>
                      </TableHead>
                      <TableBody>
                        {auditLogs.map((log) => (
                          <TableRow key={log.id}>
                            <TableCell>{new Date(log.createdAt).toLocaleString()}</TableCell>
                            <TableCell>
                              <code>{log.action}</code>
                            </TableCell>
                            <TableCell>{log.actorEmail || 'System'}</TableCell>
                            <TableCell>{log.targetType}</TableCell>
                            <TableCell>
                              <code>{log.targetId}</code>
                            </TableCell>
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setSelectedAuditLog(log)}
                              >
                                Details
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  ) : (
                    <EmptyState
                      title="No Audit Activity"
                      description="No audit logs matched the specified filter criteria."
                    />
                  )}
                </Stack>
              </Card>
            </Stack>
          </div>
        )}

        {/* ══════════════════════════════════════════════════════════════ */}
        {/* ── ACTION MODALS ─────────────────────────────────────────── */}
        {/* ══════════════════════════════════════════════════════════════ */}

        {/* 1. Suspend Modal */}
        {isSuspendModalOpen && (
          <Modal
            isOpen={isSuspendModalOpen}
            onClose={() => setIsSuspendModalOpen(false)}
            title="Suspend Customer Tenant"
          >
            <Stack gap="md">
              <Alert variant="warning" title="Impact of Tenant Suspension">
                Suspending this tenant will immediately restrict login access across all companies
                and applications for this customer account.
              </Alert>
              <Input
                label="Suspension Reason *"
                placeholder="e.g. Inactive commercial agreement, compliance review"
                value={suspendReason}
                onChange={(e) => setSuspendReason(e.target.value)}
                required
              />
              <Inline justify="end" gap="sm">
                <Button variant="secondary" onClick={() => setIsSuspendModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="danger"
                  disabled={isSubmittingSuspend || !suspendReason.trim()}
                  onClick={handleConfirmSuspend}
                >
                  {isSubmittingSuspend ? 'Suspending...' : 'Confirm Suspension'}
                </Button>
              </Inline>
            </Stack>
          </Modal>
        )}

        {/* 2. Reactivate Modal */}
        {isReactivateModalOpen && (
          <Modal
            isOpen={isReactivateModalOpen}
            onClose={() => setIsReactivateModalOpen(false)}
            title="Reactivate Customer Tenant"
          >
            <Stack gap="md">
              <p>
                Reactivating this tenant restores operational eligibility and allows company members
                to authenticate into entitled applications.
              </p>
              <Input
                label="Reactivation Reason"
                placeholder="e.g. Account reinstated after review"
                value={reactivateReason}
                onChange={(e) => setReactivateReason(e.target.value)}
              />
              <Inline justify="end" gap="sm">
                <Button variant="secondary" onClick={() => setIsReactivateModalOpen(false)}>
                  Cancel
                </Button>
                <Button
                  variant="primary"
                  disabled={isSubmittingReactivate}
                  onClick={handleConfirmReactivate}
                >
                  {isSubmittingReactivate ? 'Reactivating...' : 'Confirm Reactivation'}
                </Button>
              </Inline>
            </Stack>
          </Modal>
        )}

        {/* 3. Create Override Modal */}
        {isOverrideModalOpen && (
          <Modal
            isOpen={isOverrideModalOpen}
            onClose={() => setIsOverrideModalOpen(false)}
            title="Create Entitlement Override"
          >
            <form onSubmit={handleCreateOverrideSubmit}>
              <Stack gap="md">
                <Select
                  label="Application *"
                  value={overrideApp}
                  onChange={(e) =>
                    setOverrideApp(e.target.value as 'hrms' | 'crm' | 'project_management')
                  }
                  options={[
                    { value: 'hrms', label: 'HRMS' },
                    { value: 'crm', label: 'CRM' },
                    { value: 'project_management', label: 'Project Management' },
                  ]}
                />
                <Input
                  label="Module Code *"
                  placeholder="e.g. leave, attendance, recruitment"
                  value={overrideModule}
                  onChange={(e) => setOverrideModule(e.target.value)}
                  required
                />
                <Select
                  label="Override Type *"
                  value={overrideType}
                  onChange={(e) => setOverrideType(e.target.value as 'enable' | 'disable')}
                  options={[
                    { value: 'enable', label: 'Enable Module' },
                    { value: 'disable', label: 'Disable Module' },
                  ]}
                />
                <Input
                  label="Justification Reason *"
                  placeholder="Business justification for overriding standard plan entitlement"
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  required
                />
                <Inline justify="end" gap="sm">
                  <Button variant="secondary" onClick={() => setIsOverrideModalOpen(false)}>
                    Cancel
                  </Button>
                  <Button variant="primary" type="submit" disabled={isSubmittingOverride}>
                    {isSubmittingOverride ? 'Saving...' : 'Create Override'}
                  </Button>
                </Inline>
              </Stack>
            </form>
          </Modal>
        )}

        {/* 4. Job Details Modal */}
        {selectedJob && (
          <Modal
            isOpen={Boolean(selectedJob)}
            onClose={() => setSelectedJob(null)}
            title={`Job Details: ${selectedJob.id}`}
          >
            <Stack gap="md">
              <Grid columns={2} gap="sm">
                <div>
                  <span className="bezent-caption">Job Type:</span>
                  <div>
                    <strong>{selectedJob.jobType}</strong>
                  </div>
                </div>
                <div>
                  <span className="bezent-caption">Status:</span>
                  <div>
                    <Badge size="sm">{selectedJob.status.toUpperCase()}</Badge>
                  </div>
                </div>
                <div>
                  <span className="bezent-caption">Attempts:</span>
                  <div>
                    {selectedJob.attemptCount} / {selectedJob.maxAttempts}
                  </div>
                </div>
                <div>
                  <span className="bezent-caption">Created:</span>
                  <div>{new Date(selectedJob.createdAt).toLocaleString()}</div>
                </div>
              </Grid>

              {selectedJob.lastError && (
                <Alert variant="error" title="Execution Error">
                  {selectedJob.lastError}
                </Alert>
              )}

              <div>
                <span className="bezent-caption">Step State Payload:</span>
                <pre className="bezent-code-block">
                  {JSON.stringify(selectedJob.stepState, null, 2)}
                </pre>
              </div>

              <Inline justify="end">
                <Button variant="secondary" onClick={() => setSelectedJob(null)}>
                  Close
                </Button>
              </Inline>
            </Stack>
          </Modal>
        )}

        {/* 5. Audit Log Details Modal */}
        {selectedAuditLog && (
          <Modal
            isOpen={Boolean(selectedAuditLog)}
            onClose={() => setSelectedAuditLog(null)}
            title={`Audit Event: ${selectedAuditLog.id}`}
          >
            <Stack gap="md">
              <Grid columns={2} gap="sm">
                <div>
                  <span className="bezent-caption">Action:</span>
                  <div>
                    <code>{selectedAuditLog.action}</code>
                  </div>
                </div>
                <div>
                  <span className="bezent-caption">Actor:</span>
                  <div>{selectedAuditLog.actorEmail || 'System'}</div>
                </div>
                <div>
                  <span className="bezent-caption">Target:</span>
                  <div>
                    {selectedAuditLog.targetType} ({selectedAuditLog.targetId})
                  </div>
                </div>
                <div>
                  <span className="bezent-caption">Timestamp:</span>
                  <div>{new Date(selectedAuditLog.createdAt).toLocaleString()}</div>
                </div>
              </Grid>

              {selectedAuditLog.metadata && (
                <div>
                  <span className="bezent-caption">Sanitized Metadata:</span>
                  <pre className="bezent-code-block">
                    {JSON.stringify(selectedAuditLog.metadata, null, 2)}
                  </pre>
                </div>
              )}

              <Inline justify="end">
                <Button variant="secondary" onClick={() => setSelectedAuditLog(null)}>
                  Close
                </Button>
              </Inline>
            </Stack>
          </Modal>
        )}

        {/* 6. Invite / Change Primary Administrator Email Modal */}
        <Modal
          isOpen={isPrimaryAdminModalOpen}
          onClose={() => !isSubmittingPrimaryAdmin && setIsPrimaryAdminModalOpen(false)}
          title={
            primaryAdminStatus?.pendingInvitation || overview?.primaryAdmin?.status === 'pending'
              ? 'Change Primary Administrator Email'
              : 'Invite Primary Administrator'
          }
        >
          <Stack gap="md">
            {primaryAdminStatus?.pendingInvitation && (
              <Alert variant="warning" title="Replaces Pending Invitation">
                Submitting a new email will revoke the current pending invitation for{' '}
                <strong>{primaryAdminStatus.pendingInvitation.email}</strong> and send a fresh
                72-hour Email OTP invitation.
              </Alert>
            )}
            <Input
              label="Work Email"
              type="email"
              value={newPrimaryAdminEmail}
              onChange={(e) => setNewPrimaryAdminEmail(e.target.value)}
              placeholder="admin@company.com"
              required
            />
            <Input
              label="Job Title (Optional)"
              value={newPrimaryAdminJobTitle}
              onChange={(e) => setNewPrimaryAdminJobTitle(e.target.value)}
              placeholder="e.g., Chief People Officer"
            />
            <Inline justify="end" gap="sm">
              <Button
                variant="secondary"
                onClick={() => setIsPrimaryAdminModalOpen(false)}
                disabled={isSubmittingPrimaryAdmin}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleSubmitPrimaryAdminInvite}
                disabled={isSubmittingPrimaryAdmin || !newPrimaryAdminEmail.trim()}
              >
                {isSubmittingPrimaryAdmin
                  ? 'Sending Invitation...'
                  : primaryAdminStatus?.pendingInvitation ||
                      overview?.primaryAdmin?.status === 'pending'
                    ? 'Replace & Send Invite'
                    : 'Send Invitation'}
              </Button>
            </Inline>
          </Stack>
        </Modal>
      </Stack>
    </Page>
  );
}

export default TenantDetailsPage;
