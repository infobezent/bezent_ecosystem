import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  FormGrid,
  FormSection,
  Grid,
  Inline,
  Input,
  Modal,
  Select,
  Stack,
  Textarea,
} from '../../../../../design-system/components';
import { useToast } from '../../../../../platform/toast';
import {
  essApi,
  type EssHalfDaySession,
  type EssLeaveBalanceItem,
  type EssLeaveRequest,
} from '../../api/essApi';
import { estimateWorkingDays, findOverlappingRequest, formatRangeLabel } from './leaveUtils';

export interface ApplyLeaveDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  balances: EssLeaveBalanceItem[];
  existingRequests: EssLeaveRequest[];
  holidays: Array<{ name: string; date: string; dayOfWeek: string; type: string }>;
  onSuccess: () => Promise<void> | void;
}

const DURATION_OPTIONS = [
  { value: 'full', label: 'Full Day' },
  { value: 'first_half', label: 'First Half' },
  { value: 'second_half', label: 'Second Half' },
];

/**
 * Right-side drawer for applying for leave, with live working-day calculation,
 * overlap detection, balance validation, and responsive mobile sheet support.
 */
export function ApplyLeaveDrawer({
  isOpen,
  onClose,
  balances,
  existingRequests,
  holidays,
  onSuccess,
}: ApplyLeaveDrawerProps) {
  const toast = useToast();
  const [leaveTypeId, setLeaveTypeId] = useState(balances[0]?.leaveTypeId ?? '');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [duration, setDuration] = useState<'full' | 'first_half' | 'second_half'>('full');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && !leaveTypeId && balances[0]?.leaveTypeId) {
      setLeaveTypeId(balances[0].leaveTypeId);
    }
  }, [isOpen, leaveTypeId, balances]);

  const selectedBalance = useMemo(
    () => balances.find((b) => b.leaveTypeId === leaveTypeId) ?? null,
    [balances, leaveTypeId],
  );

  const isSingleDate = Boolean(startDate) && startDate === endDate;
  const halfDayAvailable = isSingleDate && Boolean(selectedBalance?.allowHalfDay);
  const effectiveSession: EssHalfDaySession | null =
    halfDayAvailable && duration !== 'full' ? duration : null;

  const invalidDateRange = Boolean(startDate && endDate && endDate < startDate);

  const workingDays = useMemo(() => {
    if (invalidDateRange) return 0;
    return estimateWorkingDays(startDate, endDate, effectiveSession, holidays);
  }, [startDate, endDate, effectiveSession, holidays, invalidDateRange]);

  const overlappingRequest = useMemo(() => {
    if (invalidDateRange) return null;
    return findOverlappingRequest(startDate, endDate, existingRequests);
  }, [startDate, endDate, existingRequests, invalidDateRange]);

  const exceedsBalance =
    selectedBalance !== null &&
    selectedBalance.isTracked &&
    selectedBalance.availableDays !== null &&
    workingDays > selectedBalance.availableDays;

  const remainingAfter =
    selectedBalance !== null && selectedBalance.isTracked && selectedBalance.availableDays !== null
      ? Math.max(0, Number((selectedBalance.availableDays - workingDays).toFixed(2)))
      : null;

  const canSubmit =
    Boolean(leaveTypeId) &&
    Boolean(startDate) &&
    Boolean(endDate) &&
    !invalidDateRange &&
    workingDays > 0 &&
    !overlappingRequest &&
    !exceedsBalance &&
    Boolean(reason.trim());

  const handleClose = () => {
    if (submitting) return;
    setSubmitError(null);
    onClose();
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await essApi.applyLeave({
        leaveTypeId,
        startDate,
        endDate,
        reason: reason.trim(),
        session: effectiveSession,
      });
      toast.success('Leave application submitted successfully.');
      setStartDate('');
      setEndDate('');
      setDuration('full');
      setReason('');
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit leave request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      variant="drawer"
      size="drawer"
      title="Apply for Leave"
      description="Submit a new leave request."
      footer={
        <Inline gap="sm" justify="end">
          <Button id="leave-cancel" variant="secondary" onClick={handleClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            id="leave-submit"
            variant="primary"
            onClick={handleSubmit}
            loading={submitting}
            disabled={!canSubmit}
          >
            Submit Leave Request
          </Button>
        </Inline>
      }
    >
      <Stack gap="md">
        {submitError && (
          <Alert variant="error" title="Submission failed">
            {submitError}
          </Alert>
        )}

        {invalidDateRange && (
          <Alert variant="error" title="Invalid date range">
            To Date cannot be earlier than From Date.
          </Alert>
        )}

        {overlappingRequest && (
          <Alert variant="error" title="Overlapping leave request">
            You already have a {overlappingRequest.status} {overlappingRequest.leaveTypeName}{' '}
            request covering{' '}
            {formatRangeLabel(overlappingRequest.startDate, overlappingRequest.endDate)}.
          </Alert>
        )}

        {exceedsBalance && selectedBalance && (
          <Alert variant="warning" title="Insufficient leave balance">
            Selected working days ({workingDays}) exceed your available{' '}
            {selectedBalance.leaveTypeName} balance of {selectedBalance.availableDays} day(s).
          </Alert>
        )}

        <FormSection title="Leave Details">
          <FormGrid columns={1}>
            <Select
              label="Leave Type"
              value={leaveTypeId}
              onChange={(e) => setLeaveTypeId(e.target.value)}
              options={balances.map((b) => ({
                value: b.leaveTypeId,
                label:
                  b.isTracked && b.availableDays !== null
                    ? `${b.leaveTypeName} (${b.availableDays} left)`
                    : b.leaveTypeName,
              }))}
            />

            {selectedBalance?.instructions && (
              <Alert variant="info" title="Policy Guidelines">
                {selectedBalance.instructions}
              </Alert>
            )}

            <Grid columns={2} gap="md">
              <Input
                label="From Date"
                type="date"
                value={startDate}
                onChange={(e) => {
                  const next = e.target.value;
                  setStartDate(next);
                  if (!endDate || endDate < next) {
                    setEndDate(next);
                  }
                }}
              />
              <Input
                label="To Date"
                type="date"
                value={endDate}
                min={startDate || undefined}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </Grid>

            {halfDayAvailable && (
              <Select
                label="Duration"
                value={duration}
                onChange={(e) => setDuration(e.target.value as typeof duration)}
                options={DURATION_OPTIONS}
              />
            )}

            <Textarea
              label="Reason for Leave"
              placeholder="Briefly describe the reason for your leave..."
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </FormGrid>
        </FormSection>

        <div className="ess-leave-summary-box" aria-label="Live leave summary">
          <span className="ess-leave-summary-title">Live Leave Summary</span>
          <div className="ess-leave-summary-grid">
            <div className="ess-leave-summary-metric">
              <span className="ess-leave-summary-metric-label">Selected Leave Type</span>
              <span className="ess-leave-summary-metric-value">
                {selectedBalance?.leaveTypeName ?? '—'}
              </span>
            </div>
            <div className="ess-leave-summary-metric">
              <span className="ess-leave-summary-metric-label">Total Leave Days</span>
              <span className="ess-leave-summary-metric-value">
                {workingDays} {workingDays === 1 ? 'day' : 'days'}
              </span>
            </div>
            <div className="ess-leave-summary-metric">
              <span className="ess-leave-summary-metric-label">Available Balance</span>
              <span className="ess-leave-summary-metric-value">
                {selectedBalance?.isTracked && selectedBalance.availableDays !== null
                  ? `${selectedBalance.availableDays} days`
                  : 'Unlimited'}
              </span>
            </div>
            <div className="ess-leave-summary-metric">
              <span className="ess-leave-summary-metric-label">Remaining After</span>
              <span
                className={`ess-leave-summary-metric-value${
                  exceedsBalance ? ' ess-leave-summary-metric-value--danger' : ''
                }`}
              >
                {remainingAfter !== null ? `${remainingAfter} days` : 'Unlimited'}
              </span>
            </div>
          </div>
        </div>
      </Stack>
    </Modal>
  );
}
