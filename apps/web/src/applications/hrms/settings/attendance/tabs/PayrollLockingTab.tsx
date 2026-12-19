import { useState, useEffect, useCallback } from 'react';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  Input,
  Switch,
  Stack,
  Inline,
  Button,
  Badge,
  Alert,
  Table,
  TableHead,
  TableBody,
  TableSkeleton,
  TableRow,
  TableHeaderCell,
  TableCell,
  Modal,
  Divider,
  Actions,
} from '../../../../../design-system/components';
import {
  SettingsFieldset,
  SettingsSelect,
  type AttendanceSettingsTabProps,
} from '../components/SettingsFieldset';
import { SettingsRow } from '../components/SettingsRow';
import {
  fetchPayrollSettings,
  updatePayrollSettings,
  fetchAttendancePeriods,
  checkPeriodLockReadiness,
  lockAttendancePeriod,
  unlockAttendancePeriod,
  fetchPayrollHandoverBatches,
  generatePayrollHandover,
} from '../../../attendance/api/attendanceApi';
import type {
  AttendancePeriod,
  AttendancePayrollHandoverBatch,
  PeriodLockReadiness,
} from '../../../attendance/types/attendance.types';
import { useSettingsChanges } from '../components/SettingsChanges';
import { useToast } from '../../../../../platform/toast';

export function PayrollLockingTab({ readOnly = false }: AttendanceSettingsTabProps) {
  const toast = useToast();
  const { markSaved } = useSettingsChanges();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Settings
  const [cycleType, setCycleType] = useState<'calendar_month' | 'custom_cutoff'>('calendar_month');
  const [cutoffDayInput, setCutoffDayInput] = useState('25');
  const [requireApprovalBeforeLock, setRequireApprovalBeforeLock] = useState(true);
  const [autoLockOnCutoff, setAutoLockOnCutoff] = useState(false);
  const [blockingSeverity, setBlockingSeverity] = useState<'hard_block' | 'warning_only'>(
    'hard_block',
  );

  // Periods & Handover
  const HANDOVER_PAGE_SIZE = 10;
  const [periods, setPeriods] = useState<AttendancePeriod[]>([]);
  const [handoverBatches, setHandoverBatches] = useState<AttendancePayrollHandoverBatch[]>([]);
  const [handoverPage, setHandoverPage] = useState(1);

  // Readiness Modal
  const [readinessModalOpen, setReadinessModalOpen] = useState(false);
  const [selectedPeriodCode, setSelectedPeriodCode] = useState<string | null>(null);
  const [readinessData, setReadinessData] = useState<PeriodLockReadiness | null>(null);
  const [checkingReadiness, setCheckingReadiness] = useState(false);

  // Unlock Modal
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockReason, setUnlockReason] = useState('');
  const [unlocking, setUnlocking] = useState(false);

  // Export state
  const [generatingHandover, setGeneratingHandover] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [settingsRes, periodsRes, batchesRes] = await Promise.all([
        fetchPayrollSettings(),
        fetchAttendancePeriods(),
        fetchPayrollHandoverBatches(),
      ]);

      setCycleType(settingsRes.cycleType || 'calendar_month');
      setCutoffDayInput(String(settingsRes.cutoffDay ?? 25));
      setRequireApprovalBeforeLock(Boolean(settingsRes.requireApprovalBeforeLock));
      setAutoLockOnCutoff(Boolean(settingsRes.autoLockOnCutoff));
      setBlockingSeverity(settingsRes.blockingSeverity || 'hard_block');

      setPeriods(periodsRes);
      setHandoverBatches(batchesRes);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load payroll & locking data');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaveSettings = async () => {
    const parsedCutoff = Number(cutoffDayInput);
    if (
      !cutoffDayInput.trim() ||
      Number.isNaN(parsedCutoff) ||
      parsedCutoff < 1 ||
      parsedCutoff > 31
    ) {
      setError('Monthly cutoff day must be between 1 and 31.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await updatePayrollSettings({
        cycleType,
        cutoffDay: parsedCutoff,
        requireApprovalBeforeLock,
        autoLockOnCutoff,
        blockingSeverity,
      });
      toast.success('Attendance payroll & locking rules saved.');
      markSaved();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  const handleCheckReadiness = async (periodCode: string) => {
    setSelectedPeriodCode(periodCode);
    setCheckingReadiness(true);
    setError(null);
    try {
      const res = await checkPeriodLockReadiness(periodCode);
      setReadinessData(res);
      setReadinessModalOpen(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to check lock readiness');
    } finally {
      setCheckingReadiness(false);
    }
  };

  const handleExecuteLock = async (periodCode: string) => {
    setSaving(true);
    setError(null);
    try {
      await lockAttendancePeriod(periodCode);
      toast.success(`Period ${periodCode} locked successfully.`);
      setReadinessModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to lock period');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenUnlockModal = (periodCode: string) => {
    setSelectedPeriodCode(periodCode);
    setUnlockReason('');
    setUnlockModalOpen(true);
  };

  const handleExecuteUnlock = async () => {
    if (!selectedPeriodCode || unlockReason.trim().length < 5) {
      setError('A comprehensive reason (at least 5 characters) is required to unlock a period');
      return;
    }
    setUnlocking(true);
    setError(null);
    try {
      await unlockAttendancePeriod(selectedPeriodCode, unlockReason);
      toast.success(`Period ${selectedPeriodCode} reopened for adjustment.`);
      setUnlockModalOpen(false);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to unlock period');
    } finally {
      setUnlocking(false);
    }
  };

  const handleGenerateHandover = async (periodCode: string) => {
    setGeneratingHandover(true);
    setError(null);
    try {
      const res = await generatePayrollHandover({
        periodCode,
        format: 'csv',
      });

      const blob = new Blob([res.exportData], { type: 'text/csv' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `payroll_handover_${periodCode}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);

      toast.success(`Payroll handover batch ${res.batch.batchNumber} generated and downloaded.`);
      await loadData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to generate payroll handover');
    } finally {
      setGeneratingHandover(false);
    }
  };

  return (
    <Stack gap="lg">
      {error && <Alert variant="error">{error}</Alert>}

      {/* Cycle Rules */}
      <SettingsFieldset disabled={readOnly}>
        <Card variant="flat" padding="lg">
          <CardHeader>
            <div>
              <CardTitle>Attendance Cycle &amp; Locking Rules</CardTitle>
              <CardDescription>
                Define monthly cutoff schedules, readiness enforcement, and automated period
                locking.
              </CardDescription>
            </div>
          </CardHeader>
          <Divider spacing="md" />
          <Stack gap="md">
            {/* Cycle Type */}
            <SettingsRow
              label="Attendance Cycle Type"
              icon="schedule"
              info="Calendar Month (1st to last day) or Custom Cutoff day."
            >
              <SettingsSelect
                value={cycleType}
                onChange={(e) => setCycleType(e.target.value as 'calendar_month' | 'custom_cutoff')}
                aria-label="Attendance Cycle Type"
                options={[
                  { value: 'calendar_month', label: 'Calendar Month' },
                  { value: 'custom_cutoff', label: 'Custom Cutoff Day' },
                ]}
              />
            </SettingsRow>

            <Divider spacing="sm" />

            {/* Monthly Cutoff Day */}
            <SettingsRow
              label="Monthly Cutoff Day"
              icon="calendar"
              info="Day of month when attendance locking window opens."
            >
              <Input
                type="number"
                min={1}
                max={31}
                value={cutoffDayInput}
                onChange={(e) => setCutoffDayInput(e.target.value)}
                aria-label="Monthly Cutoff Day"
              />
            </SettingsRow>

            <Divider spacing="sm" />

            {/* Locking Readiness Policy */}
            <SettingsRow
              label="Locking Readiness Policy"
              icon="security"
              info="Enforce hard block on unresolved exceptions or allow warning with authorized override."
            >
              <SettingsSelect
                value={blockingSeverity}
                onChange={(e) =>
                  setBlockingSeverity(e.target.value as 'hard_block' | 'warning_only')
                }
                aria-label="Locking Readiness Policy"
                options={[
                  { value: 'hard_block', label: 'Hard Block (Unresolved exceptions block lock)' },
                  { value: 'warning_only', label: 'Warning Only (Authorized override permitted)' },
                ]}
              />
            </SettingsRow>

            <Divider spacing="sm" />

            {/* Require reviewed monthly summaries before lock (audit ATT-38) */}
            <SettingsRow
              label="Require Reviewed Monthly Summaries Before Lock"
              icon="task_alt"
              info="The period cannot be locked until every monthly attendance summary in it is marked reviewed."
            >
              <Switch
                checked={requireApprovalBeforeLock}
                onChange={(e) => setRequireApprovalBeforeLock(e.target.checked)}
                aria-label="Require Reviewed Monthly Summaries Before Lock"
              />
            </SettingsRow>

            <Divider spacing="sm" />

            {/* Auto-Lock on Cutoff Date */}
            <SettingsRow
              label="Auto-Lock on Cutoff Date"
              icon="lock"
              info="Automatically lock period at midnight on cutoff day."
            >
              <Switch
                checked={autoLockOnCutoff}
                onChange={(e) => setAutoLockOnCutoff(e.target.checked)}
                aria-label="Auto-Lock on Cutoff Date"
              />
            </SettingsRow>

            <Divider spacing="sm" />

            <Actions align="end">
              <Button variant="primary" onClick={handleSaveSettings} disabled={saving}>
                {saving ? 'Saving...' : 'Save Cycle Rules'}
              </Button>
            </Actions>
          </Stack>
        </Card>
      </SettingsFieldset>

      {/* Attendance Periods Table */}
      <Card variant="flat" padding="lg">
        <Stack gap="md">
          <Inline justify="between" align="center">
            <span className="bezent-label">Attendance Periods & Closure Status</span>
            <Badge variant="neutral">
              {periods.length} {periods.length === 1 ? 'Period' : 'Periods'}
            </Badge>
          </Inline>

          <Table hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Period Code</TableHeaderCell>
                <TableHeaderCell>Duration</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Closure Audit</TableHeaderCell>
                <TableHeaderCell>Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton
                rows={3}
                columns={5}
                hasAvatarFirstCol={false}
                label="Loading attendance periods..."
              />
            ) : (
              <TableBody>
                {periods.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell>
                      <strong>{p.periodCode}</strong>
                    </TableCell>
                    <TableCell>
                      {p.startDate} &rarr; {p.endDate}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          p.status === 'locked'
                            ? 'danger'
                            : p.status === 'reopened' || (p.status === 'open' && p.lockedAt)
                              ? 'warning'
                              : 'success'
                        }
                      >
                        {p.status === 'open' && p.lockedAt ? 'REOPENED' : p.status.toUpperCase()}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {p.lockedAt ? (
                        <div className="bezent-text-hint">
                          Locked: {new Date(p.lockedAt).toLocaleDateString()}
                        </div>
                      ) : p.reopenReason ? (
                        <div className="bezent-text-hint">
                          Reopened: &ldquo;{p.reopenReason}&rdquo;
                        </div>
                      ) : (
                        'Cycle Active'
                      )}
                    </TableCell>
                    <TableCell>
                      <Inline gap="xs">
                        {p.status !== 'locked' ? (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleCheckReadiness(p.periodCode)}
                              disabled={checkingReadiness}
                            >
                              Readiness
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => handleExecuteLock(p.periodCode)}
                              disabled={readOnly}
                            >
                              Lock Period
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => handleOpenUnlockModal(p.periodCode)}
                              disabled={readOnly}
                            >
                              Reopen
                            </Button>
                            <Button
                              variant="primary"
                              size="sm"
                              onClick={() => handleGenerateHandover(p.periodCode)}
                              disabled={readOnly || generatingHandover}
                            >
                              {generatingHandover ? 'Exporting...' : 'Export Handover'}
                            </Button>
                          </>
                        )}
                      </Inline>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            )}
          </Table>
        </Stack>
      </Card>

      {/* Handover Batches Table */}
      <Card variant="flat" padding="lg">
        <Stack gap="md">
          <Inline justify="between" align="center">
            <span className="bezent-label">Payroll Handover Batches</span>
            <Badge variant="neutral">{handoverBatches.length} Batches</Badge>
          </Inline>

          <Table hoverable>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Batch Number</TableHeaderCell>
                <TableHeaderCell>Employees</TableHeaderCell>
                <TableHeaderCell>Eligible Days</TableHeaderCell>
                <TableHeaderCell>Deduction Units</TableHeaderCell>
                <TableHeaderCell>Format</TableHeaderCell>
                <TableHeaderCell>Generated</TableHeaderCell>
              </TableRow>
            </TableHead>
            {loading ? (
              <TableSkeleton
                rows={3}
                columns={6}
                hasAvatarFirstCol={false}
                label="Loading payroll handover batches..."
              />
            ) : (
              <TableBody>
                {handoverBatches.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6}>
                      <div className="bezent-text-center bezent-text-secondary">
                        No payroll handover batches generated yet. Lock a period to export.
                      </div>
                    </TableCell>
                  </TableRow>
                ) : (
                  handoverBatches
                    .slice(
                      (handoverPage - 1) * HANDOVER_PAGE_SIZE,
                      handoverPage * HANDOVER_PAGE_SIZE,
                    )
                    .map((b) => (
                      <TableRow key={b.id}>
                        <TableCell>
                          <code>{b.batchNumber}</code>
                        </TableCell>
                        <TableCell>{b.totalEmployees}</TableCell>
                        <TableCell>
                          <strong>{b.totalPayableDays}</strong>
                        </TableCell>
                        <TableCell>{b.totalDeductionUnits}</TableCell>
                        <TableCell>
                          <Badge variant="neutral" size="sm">
                            {b.exportedFormat.toUpperCase()}
                          </Badge>
                        </TableCell>
                        <TableCell>{new Date(b.createdAt).toLocaleDateString()}</TableCell>
                      </TableRow>
                    ))
                )}
              </TableBody>
            )}
          </Table>

          {!loading && handoverBatches.length > HANDOVER_PAGE_SIZE && (
            <Inline justify="between" align="center">
              <span className="bezent-text-secondary">
                Showing {(handoverPage - 1) * HANDOVER_PAGE_SIZE + 1}–
                {Math.min(handoverPage * HANDOVER_PAGE_SIZE, handoverBatches.length)} of{' '}
                {handoverBatches.length} batches
              </span>
              <Inline gap="sm" align="center">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setHandoverPage((p) => Math.max(1, p - 1))}
                  disabled={handoverPage === 1}
                  aria-label="Previous handover batches page"
                >
                  Previous
                </Button>
                <span className="bezent-text-secondary">
                  Page {handoverPage} of {Math.ceil(handoverBatches.length / HANDOVER_PAGE_SIZE)}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setHandoverPage((p) =>
                      Math.min(Math.ceil(handoverBatches.length / HANDOVER_PAGE_SIZE), p + 1),
                    )
                  }
                  disabled={handoverPage >= Math.ceil(handoverBatches.length / HANDOVER_PAGE_SIZE)}
                  aria-label="Next handover batches page"
                >
                  Next
                </Button>
              </Inline>
            </Inline>
          )}
        </Stack>
      </Card>

      {/* Readiness Check Modal */}
      <Modal
        isOpen={readinessModalOpen}
        onClose={() => setReadinessModalOpen(false)}
        title={`Lock Readiness Inspection — ${selectedPeriodCode}`}
        size="md"
        footer={
          <Inline justify="end" gap="sm">
            <Button onClick={() => setReadinessModalOpen(false)}>Close</Button>
            {readinessData?.canLock && selectedPeriodCode && !readOnly && (
              <Button variant="primary" onClick={() => handleExecuteLock(selectedPeriodCode)}>
                Proceed with Lock
              </Button>
            )}
          </Inline>
        }
      >
        {readinessData && (
          <Stack gap="md">
            <Inline justify="between" align="center">
              <span>Overall Readiness:</span>
              <Badge variant={readinessData.canLock ? 'success' : 'danger'}>
                {readinessData.canLock ? 'READY TO LOCK' : 'BLOCKED'}
              </Badge>
            </Inline>
            <Table compact>
              <TableBody>
                <TableRow>
                  <TableCell>Unresolved Missing Punches</TableCell>
                  <TableCell>{readinessData.unresolvedMissingPunches}</TableCell>
                </TableRow>
                <TableRow>
                  <TableCell>Pending Regularizations</TableCell>
                  <TableCell>{readinessData.pendingRegularizations}</TableCell>
                </TableRow>
              </TableBody>
            </Table>
            {readinessData.warnings && readinessData.warnings.length > 0 && (
              <Alert variant={readinessData.canLock ? 'warning' : 'error'}>
                <strong>
                  {readinessData.canLock ? 'Notices & Warnings:' : 'Blocking Issues:'}
                </strong>
                <ul>
                  {readinessData.warnings.map((r: string, i: number) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </Alert>
            )}
          </Stack>
        )}
      </Modal>

      {/* Unlock / Reopen Modal */}
      <Modal
        isOpen={unlockModalOpen}
        onClose={() => setUnlockModalOpen(false)}
        title={`Authorize Period Reopening — ${selectedPeriodCode}`}
        size="md"
        footer={
          <Inline justify="end" gap="sm">
            <Button onClick={() => setUnlockModalOpen(false)}>Cancel</Button>
            <Button
              variant="primary"
              onClick={handleExecuteUnlock}
              disabled={unlocking || unlockReason.trim().length < 5}
            >
              {unlocking ? 'Authorizing...' : 'Authorize Reopening'}
            </Button>
          </Inline>
        }
      >
        <Stack gap="md">
          <Alert variant="warning">
            Reopening a period unlocks historical attendance for retroactive adjustments. A formal
            audit reason is mandatory.
          </Alert>
          <Input
            label="Mandatory Business Reopening Reason"
            value={unlockReason}
            onChange={(e) => setUnlockReason(e.target.value)}
            placeholder="e.g. Audit correction authorized by HR Operations"
          />
        </Stack>
      </Modal>
    </Stack>
  );
}

export default PayrollLockingTab;
