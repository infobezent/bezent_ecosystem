import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Page,
  PageHeader,
  Card,
  Stack,
  Inline,
  StatStrip,
  Toolbar,
  SearchInput,
  Select,
  Button,
  IconButton,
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
import { superAdminApi, type ProvisioningJobRecord } from '../api/superAdminApi';

export function ProvisioningJobsPage() {
  const toast = useToast();
  const [jobs, setJobs] = useState<ProvisioningJobRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const fetchJobs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await superAdminApi.listProvisioningJobs({ limit: 50 });
      setJobs(res.items || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load provisioning jobs');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchJobs();
  }, [fetchJobs]);

  const handleRetry = async (jobId: string) => {
    setRetryingId(jobId);
    try {
      await superAdminApi.retryProvisioningJob(jobId);
      toast.success('Provisioning job queued for retry.');
      await fetchJobs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to retry job');
    } finally {
      setRetryingId(null);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return jobs.filter((j) => {
      if (statusFilter !== 'all' && j.status !== statusFilter) return false;
      if (!q) return true;
      return (
        j.jobType.toLowerCase().includes(q) ||
        j.tenantId.toLowerCase().includes(q) ||
        j.id.toLowerCase().includes(q)
      );
    });
  }, [jobs, search, statusFilter]);

  const completedCount = useMemo(() => jobs.filter((j) => j.status === 'completed').length, [jobs]);
  const pendingCount = useMemo(
    () => jobs.filter((j) => j.status === 'pending' || j.status === 'in_progress').length,
    [jobs],
  );
  const failedCount = useMemo(() => jobs.filter((j) => j.status === 'failed').length, [jobs]);
  const hasFilters = Boolean(search.trim()) || statusFilter !== 'all';

  return (
    <Page>
      <Stack gap="lg">
        <PageHeader
          title="Provisioning Jobs"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onClick={fetchJobs}
              leftIcon={<BezentIcon name="refresh" size={14} color="currentColor" />}
            >
              Refresh
            </Button>
          }
        />

        <StatStrip
          columns={4}
          loading={loading}
          aria-label="Provisioning jobs summary"
          items={[
            {
              key: 'total-jobs',
              label: 'Total Jobs',
              tone: 'neutral',
              value: jobs.length,
            },
            {
              key: 'completed-jobs',
              label: 'Completed',
              tone: 'success',
              value: completedCount,
            },
            {
              key: 'pending-jobs',
              label: 'Pending / Running',
              tone: 'warning',
              value: pendingCount,
            },
            {
              key: 'failed-jobs',
              label: 'Failed',
              tone: 'danger',
              value: failedCount,
            },
          ]}
        />

        <Toolbar
          left={
            <Inline gap="sm" align="center">
              <SearchInput
                placeholder="Search by job type or tenant ID..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onClear={() => setSearch('')}
                aria-label="Search provisioning jobs"
              />
              <Select
                aria-label="Filter by job status"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { value: 'all', label: 'All Statuses' },
                  { value: 'pending', label: 'Pending' },
                  { value: 'in_progress', label: 'In Progress' },
                  { value: 'completed', label: 'Completed' },
                  { value: 'failed', label: 'Failed' },
                ]}
              />
              {hasFilters && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSearch('');
                    setStatusFilter('all');
                  }}
                >
                  Clear
                </Button>
              )}
            </Inline>
          }
          right={
            <Badge variant="neutral" size="md">
              {filtered.length} Records
            </Badge>
          }
        />

        {error && (
          <Alert variant="error" title="Failed to load jobs" onDismiss={() => setError(null)}>
            {error}
          </Alert>
        )}

        <Card>
          <Table compact hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Job</TableHeaderCell>
                <TableHeaderCell>Tenant ID</TableHeaderCell>
                <TableHeaderCell>Attempts</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Created</TableHeaderCell>
                <TableHeaderCell align="right">Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton rows={6} columns={6} label="Loading provisioning jobs..." />
            ) : filtered.length === 0 ? (
              <TableBody>
                <TableRow>
                  <TableCell colSpan={6}>
                    <EmptyState
                      title="Provisioning Jobs Queue"
                      description="Tenant provisioning background tasks, status executions, and worker event history."
                    />
                  </TableCell>
                </TableRow>
              </TableBody>
            ) : (
              <TableBody>
                {filtered.map((job) => (
                  <TableRow key={job.id}>
                    <TableCell>
                      <Stack gap="none">
                        <strong>{job.jobType}</strong>
                        <span className="bezent-caption">{job.id}</span>
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <code>{job.tenantId}</code>
                    </TableCell>
                    <TableCell>
                      {job.attemptCount} / {job.maxAttempts}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          job.status === 'completed'
                            ? 'success'
                            : job.status === 'failed'
                              ? 'danger'
                              : 'warning'
                        }
                        size="sm"
                        showDot
                      >
                        {job.status}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <span className="bezent-caption">
                        {new Date(job.createdAt).toLocaleDateString()}
                      </span>
                    </TableCell>
                    <TableCell align="right">
                      {job.retryEligible && (
                        <IconButton
                          label="Retry Job"
                          disabled={retryingId === job.id}
                          onClick={() => handleRetry(job.id)}
                        >
                          <BezentIcon name="refresh" size={16} color="currentColor" />
                        </IconButton>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            )}
          </Table>
        </Card>
      </Stack>
    </Page>
  );
}
