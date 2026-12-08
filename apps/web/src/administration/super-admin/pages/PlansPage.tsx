import { useState, useEffect, useCallback, useMemo, type FormEvent } from 'react';
import {
  Page,
  PageHeader,
  Card,
  Grid,
  Stack,
  Inline,
  StatStrip,
  Toolbar,
  SearchInput,
  Select,
  Input,
  Switch,
  Modal,
  Button,
  Badge,
  Alert,
  EmptyState,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  TableSkeleton,
} from '../../../design-system/components';
import { BezentIcon } from '../../../design-system/icons';
import { useToast } from '../../../platform/toast';
import { superAdminApi, type PlanRecord } from '../api/superAdminApi';

export function PlansPage() {
  const toast = useToast();
  const [plans, setPlans] = useState<PlanRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState<string>('');
  const [appFilter, setAppFilter] = useState<string>('all');
  const [tierFilter, setTierFilter] = useState<string>('all');

  // Add Plan Modal State
  const [isAddOpen, setIsAddOpen] = useState<boolean>(false);
  const [planApp, setPlanApp] = useState<'hrms' | 'crm' | 'project_management'>('hrms');
  const [planName, setPlanName] = useState<string>('');
  const [planCode, setPlanCode] = useState<string>('');
  const [planTier, setPlanTier] = useState<string>('growth');
  const [planPriceAmount, setPlanPriceAmount] = useState<string>('0');
  const [planBillingCycle, setPlanBillingCycle] = useState<'monthly' | 'quarterly' | 'annual'>(
    'monthly',
  );
  const [planDefaultSeats, setPlanDefaultSeats] = useState<string>('25');
  const [planTrialEligible, setPlanTrialEligible] = useState<boolean>(true);
  const [planTrialDays, setPlanTrialDays] = useState<string>('14');
  const [creatingPlan, setCreatingPlan] = useState<boolean>(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const fetchPlans = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await superAdminApi.listPlans();
      setPlans(data || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load subscription plans');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPlans();
  }, [fetchPlans]);

  const filteredPlans = useMemo(() => {
    const q = search.trim().toLowerCase();
    return plans.filter((p) => {
      if (appFilter !== 'all' && p.applicationCode !== appFilter) return false;
      if (tierFilter !== 'all' && p.tier.toLowerCase() !== tierFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.applicationCode.toLowerCase().includes(q)
      );
    });
  }, [plans, search, appFilter, tierFilter]);

  const activeCount = useMemo(() => plans.filter((p) => p.status === 'active').length, [plans]);
  const trialCount = useMemo(() => plans.filter((p) => p.trialEligible).length, [plans]);
  const appCount = useMemo(() => new Set(plans.map((p) => p.applicationCode)).size, [plans]);

  const hasFilters = Boolean(search.trim()) || appFilter !== 'all' || tierFilter !== 'all';

  const resetAddForm = () => {
    setPlanApp('hrms');
    setPlanName('');
    setPlanCode('');
    setPlanTier('growth');
    setPlanPriceAmount('0');
    setPlanBillingCycle('monthly');
    setPlanDefaultSeats('25');
    setPlanTrialEligible(true);
    setPlanTrialDays('14');
    setCreateError(null);
  };

  const handleCreatePlan = async (e: FormEvent) => {
    e.preventDefault();
    if (creatingPlan) return;
    if (!planName.trim() || !planCode.trim()) {
      setCreateError('Plan Name and Plan Code are required.');
      return;
    }

    setCreatingPlan(true);
    setCreateError(null);
    try {
      const amount = Number(planPriceAmount) || 0;
      await superAdminApi.createPlan({
        applicationCode: planApp,
        name: planName.trim(),
        code: planCode.trim().toLowerCase(),
        tier: planTier,
        status: 'active',
        defaultSeats: Math.max(1, Number(planDefaultSeats) || 10),
        trialEligible: planTrialEligible,
        trialDurationDays: planTrialEligible ? Math.max(1, Number(planTrialDays) || 14) : 0,
        initialPrices:
          amount > 0
            ? [
                {
                  currency: 'USD',
                  amount,
                  billingCycle: planBillingCycle,
                  status: 'active',
                },
              ]
            : undefined,
      });
      toast.success(`Subscription plan '${planName.trim()}' created.`);
      setIsAddOpen(false);
      resetAddForm();
      await fetchPlans();
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create subscription plan');
    } finally {
      setCreatingPlan(false);
    }
  };

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          title="Subscription Plans"
          actions={
            <Inline gap="sm" align="center">
              <Button
                variant="secondary"
                size="sm"
                onClick={fetchPlans}
                leftIcon={<BezentIcon name="refresh" size={14} color="currentColor" />}
              >
                Refresh
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  resetAddForm();
                  setIsAddOpen(true);
                }}
                leftIcon={<BezentIcon name="plus" size={14} color="currentColor" />}
              >
                Add Plan
              </Button>
            </Inline>
          }
        />

        <StatStrip
          columns={4}
          loading={loading}
          aria-label="Subscription plans summary"
          items={[
            {
              key: 'total-plans',
              label: 'Total Plans',
              tone: 'neutral',
              value: plans.length,
            },
            {
              key: 'active-plans',
              label: 'Active Plans',
              tone: 'success',
              value: activeCount,
            },
            {
              key: 'trial-eligible',
              label: 'Trial Eligible',
              tone: 'warning',
              value: trialCount,
            },
            {
              key: 'apps-covered',
              label: 'Applications',
              tone: 'blue',
              value: appCount,
            },
          ]}
        />

        <Toolbar
          left={
            <Inline gap="sm" align="center">
              <SearchInput
                placeholder="Search plans by name or code..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                aria-label="Search plans"
              />
              <Select
                aria-label="Filter by application"
                value={appFilter}
                onChange={(e) => setAppFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Applications' },
                  { value: 'hrms', label: 'HRMS' },
                  { value: 'crm', label: 'CRM' },
                  { value: 'project_management', label: 'Project Management' },
                ]}
              />
              <Select
                aria-label="Filter by tier"
                value={tierFilter}
                onChange={(e) => setTierFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Tiers' },
                  { value: 'starter', label: 'Starter' },
                  { value: 'standard', label: 'Standard' },
                  { value: 'growth', label: 'Growth' },
                  { value: 'enterprise', label: 'Enterprise' },
                ]}
              />
              {hasFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setAppFilter('all');
                    setTierFilter('all');
                  }}
                >
                  Clear
                </Button>
              )}
            </Inline>
          }
          right={
            <Badge variant="neutral" size="md">
              {filteredPlans.length} Records
            </Badge>
          }
        />

        {error && (
          <Alert variant="error" title="Failed to load plans" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Card>
          <Table compact hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Plan</TableHeaderCell>
                <TableHeaderCell>Application</TableHeaderCell>
                <TableHeaderCell>Tier</TableHeaderCell>
                <TableHeaderCell>Trial</TableHeaderCell>
                <TableHeaderCell>Pricing</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton rows={6} columns={6} label="Loading subscription plans..." />
            ) : filteredPlans.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={6}>
                    <EmptyState
                      title="No subscription plans configured"
                      description="Commercial subscription plans, pricing tiers, and entitlement packages will appear here once defined."
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {filteredPlans.map((plan) => {
                  const monthlyPrice = plan.prices?.find((pr) => pr.billingCycle === 'monthly');
                  const primaryPrice = monthlyPrice || plan.prices?.[0];
                  return (
                    <TableRow key={plan.id}>
                      <TableCell>
                        <Stack gap="none">
                          <strong>{plan.name}</strong>
                          <span className="bezent-caption">{plan.code}</span>
                        </Stack>
                      </TableCell>
                      <TableCell>
                        <Badge variant="info" size="sm">
                          {plan.applicationCode === 'project_management'
                            ? 'PM'
                            : plan.applicationCode.toUpperCase()}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="neutral" size="sm">
                          {plan.tier}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {plan.trialEligible ? (
                          <Badge variant="warning" size="sm">
                            {plan.trialDurationDays}d Trial
                          </Badge>
                        ) : (
                          <span className="bezent-caption">Paid only</span>
                        )}
                      </TableCell>
                      <TableCell>
                        {primaryPrice && primaryPrice.amount > 0 ? (
                          <span>
                            {primaryPrice.currency} {primaryPrice.amount} /{' '}
                            {primaryPrice.billingCycle}
                          </span>
                        ) : (
                          <span className="bezent-caption">Custom agreement</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            plan.status === 'active'
                              ? 'success'
                              : plan.status === 'draft'
                                ? 'warning'
                                : 'neutral'
                          }
                          size="sm"
                          showDot
                        >
                          {plan.status}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            )}
          </Table>
        </Card>

        {/* Add Plan Modal */}
        <Modal
          isOpen={isAddOpen}
          onClose={() => setIsAddOpen(false)}
          title="Add Subscription Plan"
          footer={
            <Inline gap="sm" justify="end">
              <Button variant="secondary" onClick={() => setIsAddOpen(false)}>
                Cancel
              </Button>
              <Button
                variant="primary"
                disabled={creatingPlan || !planName.trim() || !planCode.trim()}
                onClick={handleCreatePlan}
              >
                {creatingPlan ? 'Creating...' : 'Create Plan'}
              </Button>
            </Inline>
          }
        >
          <form onSubmit={handleCreatePlan}>
            <Stack gap="md">
              {createError && (
                <Alert variant="error" title="Error">
                  {createError}
                </Alert>
              )}

              <Grid columns={2} gap="sm">
                <Select
                  label="Application *"
                  value={planApp}
                  onChange={(e) =>
                    setPlanApp(e.target.value as 'hrms' | 'crm' | 'project_management')
                  }
                  options={[
                    { value: 'hrms', label: 'HRMS' },
                    { value: 'crm', label: 'CRM' },
                    { value: 'project_management', label: 'Project Management' },
                  ]}
                />
                <Select
                  label="Tier *"
                  value={planTier}
                  onChange={(e) => setPlanTier(e.target.value)}
                  options={[
                    { value: 'starter', label: 'Starter' },
                    { value: 'standard', label: 'Standard' },
                    { value: 'growth', label: 'Growth' },
                    { value: 'enterprise', label: 'Enterprise' },
                  ]}
                />
                <Input
                  label="Plan Name *"
                  value={planName}
                  onChange={(e) => setPlanName(e.target.value)}
                  required
                />
                <Input
                  label="Plan Code *"
                  value={planCode}
                  onChange={(e) => setPlanCode(e.target.value)}
                  required
                />
                <Input
                  label="Price (USD)"
                  type="number"
                  min={0}
                  value={planPriceAmount}
                  onChange={(e) => setPlanPriceAmount(e.target.value)}
                />
                <Select
                  label="Billing Cycle"
                  value={planBillingCycle}
                  onChange={(e) =>
                    setPlanBillingCycle(e.target.value as 'monthly' | 'quarterly' | 'annual')
                  }
                  options={[
                    { value: 'monthly', label: 'Monthly' },
                    { value: 'quarterly', label: 'Quarterly' },
                    { value: 'annual', label: 'Annual' },
                  ]}
                />
                <Input
                  label="Default Seats"
                  type="number"
                  min={1}
                  value={planDefaultSeats}
                  onChange={(e) => setPlanDefaultSeats(e.target.value)}
                />
                <Input
                  label="Trial Days"
                  type="number"
                  min={0}
                  disabled={!planTrialEligible}
                  value={planTrialDays}
                  onChange={(e) => setPlanTrialDays(e.target.value)}
                />
              </Grid>

              <Inline gap="sm" align="center">
                <Switch
                  checked={planTrialEligible}
                  onChange={(e) => setPlanTrialEligible(e.target.checked)}
                />
                <span>Trial Eligible</span>
              </Inline>
            </Stack>
          </form>
        </Modal>
      </Stack>
    </Page>
  );
}
