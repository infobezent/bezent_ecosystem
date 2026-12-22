import type { BalancePrecision } from '../../../settings/leave/types/settings.types';
import { formatBalance } from '../../../leave/components/leaveDisplay';
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import {
  Alert,
  Button,
  FormGrid,
  FormSection,
  Grid,
  IconButton,
  Inline,
  LocaleDatePicker,
  Modal,
  Select,
  Spinner,
  Stack,
  Textarea,
} from '../../../../../design-system/components';
import { BezentIcon } from '../../../../../design-system/icons';
import { useToast } from '../../../../../platform/toast';
import {
  essLeaveApi,
  type EssHalfDaySession,
  type EssLeaveAttachmentInput,
  type EssLeaveBalanceItem,
  type EssLeavePreview,
  type EssLeaveRequest,
} from '../../api/essLeaveApi';
import { findOverlappingRequest, formatRangeLabel } from './leaveUtils';
import { findLeaveSplit, type LeaveSplitPart } from './splitLeave';

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;
const ALLOWED_ATTACHMENT_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
]);

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface ApplyLeaveDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  balances: EssLeaveBalanceItem[];
  existingRequests: EssLeaveRequest[];
  holidays: Array<{ name: string; date: string; dayOfWeek: string; type: string }>;
  onSuccess: () => Promise<void> | void;
  initialDate?: string | null;
  /** Last day to prefill; defaults to the initial date. */
  initialEndDate?: string | null;
  /** Word from a leave type name to select when the drawer opens, e.g. "sick". */
  initialTypeHint?: string | null;
  precision?: BalancePrecision;
  /** The leave year the listed balances belong to. */
  cycle?: { start: string; end: string };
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
  onSuccess,
  initialDate,
  initialEndDate,
  initialTypeHint,
  precision,
  cycle,
}: ApplyLeaveDrawerProps) {
  const toast = useToast();
  const [leaveTypeId, setLeaveTypeId] = useState(balances[0]?.leaveTypeId ?? '');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [duration, setDuration] = useState<'full' | 'first_half' | 'second_half'>('full');
  const [reason, setReason] = useState('');
  const [attachment, setAttachment] = useState<
    (EssLeaveAttachmentInput & { sizeBytes: number }) | null
  >(null);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen && !leaveTypeId && balances[0]?.leaveTypeId) {
      setLeaveTypeId(balances[0].leaveTypeId);
    }
  }, [isOpen, leaveTypeId, balances]);

  useEffect(() => {
    if (!isOpen || !initialTypeHint) return;
    const hint = initialTypeHint.toLowerCase();
    const match = balances.find((b) => b.leaveTypeName.toLowerCase().includes(hint));
    if (match) setLeaveTypeId(match.leaveTypeId);
  }, [isOpen, initialTypeHint, balances]);

  useEffect(() => {
    if (isOpen && initialDate) {
      setStartDate(initialDate);
      setEndDate(initialEndDate && initialEndDate >= initialDate ? initialEndDate : initialDate);
      setSubmitError(null);
    }
  }, [isOpen, initialDate, initialEndDate]);

  const selectedBalance = useMemo(
    () => balances.find((b) => b.leaveTypeId === leaveTypeId) ?? null,
    [balances, leaveTypeId],
  );

  const isSingleDate = Boolean(startDate) && startDate === endDate;
  const halfDayAvailable = isSingleDate && Boolean(selectedBalance?.allowHalfDay);
  const effectiveSession: EssHalfDaySession | null =
    halfDayAvailable && duration !== 'full' ? duration : null;

  const invalidDateRange = Boolean(startDate && endDate && endDate < startDate);

  // The server works out the days, balance and document rule, so the form matches what submit does.
  const [preview, setPreview] = useState<EssLeavePreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  useEffect(() => {
    setPreview(null);
    setPreviewError(null);
    if (!isOpen || !leaveTypeId || !startDate || !endDate || endDate < startDate) return;
    let current = true;
    essLeaveApi
      .previewLeave({ leaveTypeId, startDate, endDate, session: effectiveSession })
      .then((result) => {
        if (current) setPreview(result);
      })
      .catch((err: unknown) => {
        if (current) {
          setPreviewError(err instanceof Error ? err.message : 'Could not check these dates');
        }
      });
    return () => {
      current = false;
    };
  }, [isOpen, leaveTypeId, startDate, endDate, effectiveSession]);

  const workingDays = preview?.totalDays ?? 0;
  const tracked = preview ? preview.isTracked : Boolean(selectedBalance?.isTracked);
  const available = preview ? preview.availableDays : (selectedBalance?.availableDays ?? null);

  const overlappingRequest = useMemo(() => {
    if (invalidDateRange) return null;
    return findOverlappingRequest(startDate, endDate, existingRequests, effectiveSession);
  }, [startDate, endDate, existingRequests, invalidDateRange, effectiveSession]);

  const exceedsBalance =
    preview !== null &&
    tracked &&
    available !== null &&
    workingDays > available + preview.negativeAllowance;

  const remainingAfter =
    tracked && available !== null ? Number((available - workingDays).toFixed(2)) : null;

  const canSubmit =
    Boolean(leaveTypeId) &&
    Boolean(startDate) &&
    Boolean(endDate) &&
    !invalidDateRange &&
    workingDays > 0 &&
    !overlappingRequest &&
    !exceedsBalance &&
    Boolean(reason.trim());

  // Listed balances are this leave year's, so they are wrong for dates in another year.
  const outsideCycle = Boolean(
    cycle && startDate && (startDate < cycle.start || startDate > cycle.end),
  );
  const balanceLabel = (b: EssLeaveBalanceItem) => {
    const left = !outsideCycle
      ? b.availableDays
      : b.leaveTypeId === leaveTypeId
        ? (preview?.availableDays ?? null)
        : null;
    return b.isTracked && left !== null
      ? `${b.leaveTypeName} (${formatBalance(left, precision)} left)`
      : b.leaveTypeName;
  };

  const unpaidType = balances.find((b) => !b.isTracked && b.leaveTypeCode === 'LOP');
  const usableDays = Math.max(0, (available ?? 0) + (preview?.negativeAllowance ?? 0));
  // A range over the yearly or per-request limit is refused outright, before any balance check.
  const refused = Boolean(previewError) && !outsideCycle;

  // When the balance runs short, work out the paid and unpaid parts so both can be sent at once.
  const [split, setSplit] = useState<LeaveSplitPart[] | null>(null);
  const unpaidTypeId = unpaidType?.leaveTypeId;
  const allowHalfDay = Boolean(selectedBalance?.allowHalfDay);
  useEffect(() => {
    setSplit(null);
    const short = exceedsBalance || (refused && tracked);
    if (!short || !unpaidTypeId || unpaidTypeId === leaveTypeId) return;
    if (overlappingRequest || effectiveSession || !startDate || !endDate) return;
    let current = true;
    findLeaveSplit({
      leaveTypeId,
      unpaidTypeId,
      startDate,
      endDate,
      usableDays,
      allowHalfDay,
      countDays: async (typeId, from, to, session) =>
        (
          await essLeaveApi.previewLeave({
            leaveTypeId: typeId,
            startDate: from,
            endDate: to,
            session: session ?? null,
          })
        ).totalDays,
    })
      .then((result) => {
        if (current) setSplit(result);
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, [
    exceedsBalance,
    refused,
    tracked,
    unpaidTypeId,
    allowHalfDay,
    overlappingRequest,
    effectiveSession,
    leaveTypeId,
    startDate,
    endDate,
    usableDays,
  ]);

  const handleClose = () => {
    if (submitting) return;
    setSubmitError(null);
    onClose();
  };

  const processSelectedFile = (file: File) => {
    if (!ALLOWED_ATTACHMENT_TYPES.has(file.type)) {
      setAttachmentError('Only PDF, PNG, JPG, or WEBP files are supported.');
      return;
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setAttachmentError('Attachment must be 5 MB or smaller.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? (result.split(',')[1] ?? '') : result;
      if (!base64) {
        setAttachmentError('Could not read the selected file.');
        return;
      }
      setAttachmentError(null);
      setAttachment({
        fileName: file.name,
        mimeType: file.type,
        dataBase64: base64,
        sizeBytes: file.size,
      });
    };
    reader.onerror = () => {
      setAttachmentError('Could not read the selected file.');
    };
    reader.readAsDataURL(file);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    processSelectedFile(file);
  };

  const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    if (!submitting) setIsDraggingFile(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDraggingFile(false);
  };

  const handleDrop = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setIsDraggingFile(false);
    if (submitting) return;
    const file = event.dataTransfer.files?.[0];
    if (file) processSelectedFile(file);
  };

  const requestFor = (
    typeId: string,
    from: string,
    to: string,
    session: EssHalfDaySession | null = effectiveSession,
  ) =>
    essLeaveApi.applyLeave({
      leaveTypeId: typeId,
      startDate: from,
      endDate: to,
      reason: reason.trim(),
      session,
      attachment: attachment
        ? {
            fileName: attachment.fileName,
            mimeType: attachment.mimeType,
            dataBase64: attachment.dataBase64,
          }
        : null,
    });

  const resetForm = () => {
    setStartDate('');
    setEndDate('');
    setDuration('full');
    setReason('');
    setAttachment(null);
    setAttachmentError(null);
  };

  const partName = (p: LeaveSplitPart) =>
    (p.paid ? selectedBalance?.leaveTypeName : unpaidType?.leaveTypeName) ?? 'Leave';
  const partDates = (p: LeaveSplitPart) =>
    p.session
      ? `${formatRangeLabel(p.startDate, p.endDate)}, ${p.session === 'first_half' ? 'first half' : 'second half'}`
      : formatRangeLabel(p.startDate, p.endDate);

  const handleSplitSubmit = async () => {
    if (!split || !reason.trim()) return;
    setSubmitting(true);
    setSubmitError(null);
    const sent: LeaveSplitPart[] = [];
    try {
      for (const p of split) {
        await requestFor(p.leaveTypeId, p.startDate, p.endDate, p.session);
        sent.push(p);
      }
      toast.success(`${sent.length} leave requests submitted.`);
      resetForm();
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to submit leave request';
      if (sent.length > 0) {
        // Some parts are already in; clear the dates so they are not sent twice.
        setStartDate('');
        setEndDate('');
        await onSuccess();
      }
      setSubmitError(
        sent.length > 0
          ? `Submitted: ${sent.map((p) => `${partName(p)} (${partDates(p)})`).join('; ')}. The rest was not sent: ${message}`
          : message,
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await requestFor(leaveTypeId, startDate, endDate);
      toast.success('Leave application submitted successfully.');
      resetForm();
      await onSuccess();
      onClose();
    } catch (err: unknown) {
      setSubmitError(err instanceof Error ? err.message : 'Failed to submit leave request');
    } finally {
      setSubmitting(false);
    }
  };

  const splitOffer = split && (
    <Stack gap="sm">
      <span>You can send this as {split.length} requests:</span>
      {split.map((p) => (
        <span key={`${p.leaveTypeId}-${p.startDate}-${p.session ?? 'full'}`}>
          {formatBalance(p.days, precision)} day(s) of {partName(p)} ({partDates(p)})
          {p.paid ? '' : ', unpaid and deducted from your salary'}
        </span>
      ))}
      <Inline gap="sm">
        <Button
          id="leave-submit-split"
          variant="primary"
          size="sm"
          onClick={handleSplitSubmit}
          loading={submitting}
          disabled={!reason.trim()}
        >
          Submit as {split.length} requests
        </Button>
      </Inline>
      {!reason.trim() && <span>Add a reason to submit.</span>}
    </Stack>
  );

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
          <IconButton
            id="leave-cancel"
            variant="ghost"
            tooltipDirection="up"
            label="Cancel"
            onClick={handleClose}
            disabled={submitting}
          >
            <BezentIcon name="close" size={18} />
          </IconButton>
          <IconButton
            id="leave-submit"
            variant="solid"
            tooltipDirection="up"
            label={submitting ? 'Submitting Leave Request...' : 'Submit Leave Request'}
            onClick={handleSubmit}
            disabled={!canSubmit || submitting}
          >
            {submitting ? <Spinner size="sm" /> : <BezentIcon name="check" size={18} />}
          </IconButton>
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

        {previewError && !overlappingRequest && (
          <Alert variant="error" title="These dates cannot be requested">
            {previewError}
            {splitOffer}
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
            {selectedBalance.leaveTypeName} balance of {formatBalance(available, precision)} day(s).
            {unpaidType &&
              !split &&
              (usableDays > 0
                ? ` Request up to ${formatBalance(usableDays, precision)} day(s) as ${selectedBalance.leaveTypeName}, and apply for the rest separately as ${unpaidType.leaveTypeName} (unpaid).`
                : ` You can apply for these days as ${unpaidType.leaveTypeName} (unpaid).`)}
            {splitOffer}
          </Alert>
        )}

        {preview && preview.payrollImpact && preview.payrollImpact !== 'paid' && (
          <Alert variant="warning" title="This leave affects your salary">
            {preview.payrollImpact === 'unpaid'
              ? `These ${workingDays} day(s) are unpaid and will be deducted from your salary.`
              : `These ${workingDays} day(s) are only partly paid.`}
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
                label: balanceLabel(b),
              }))}
            />

            {selectedBalance?.instructions && (
              <Alert variant="info" title="Policy Guidelines">
                {selectedBalance.instructions}
              </Alert>
            )}

            <Grid columns={2} gap="md">
              <LocaleDatePicker
                label="From Date"
                value={startDate}
                onChange={(next) => {
                  setStartDate(next);
                  if (!endDate || endDate < next) {
                    setEndDate(next);
                  }
                }}
                disabled={submitting}
              />
              <LocaleDatePicker
                label="To Date"
                value={endDate}
                minDate={startDate || undefined}
                onChange={(next) => setEndDate(next)}
                disabled={submitting}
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

            <div className="ess-leave-attachment-field">
              <label className="bezent-input-label" htmlFor="leave-attachment-input">
                Supporting Document{' '}
                {preview?.documentRequired ? '(Expected for this request)' : '(Optional)'}
              </label>
              <input
                ref={fileInputRef}
                id="leave-attachment-input"
                type="file"
                accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                className="ess-leave-attachment-native-input"
                onChange={handleFileChange}
                disabled={submitting}
              />

              {attachment ? (
                <div className="ess-leave-attachment-file">
                  <div className="ess-leave-attachment-file-info">
                    <span className="ess-leave-attachment-icon-badge" aria-hidden="true">
                      <BezentIcon name="documents" size={18} color="currentColor" />
                    </span>
                    <div className="ess-leave-attachment-file-meta">
                      <span className="ess-leave-attachment-file-name">{attachment.fileName}</span>
                      <span className="ess-leave-attachment-file-size">
                        {formatBytes(attachment.sizeBytes)} · Ready to attach
                      </span>
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="text"
                    size="sm"
                    onClick={() => {
                      setAttachment(null);
                      setAttachmentError(null);
                    }}
                    disabled={submitting}
                  >
                    Remove
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  className={`ess-leave-attachment-dropzone${isDraggingFile ? ' is-dragging' : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  disabled={submitting}
                >
                  <span className="ess-leave-attachment-icon-badge" aria-hidden="true">
                    <BezentIcon name="upload" size={18} color="currentColor" />
                  </span>
                  <span className="ess-leave-attachment-copy">
                    <span className="ess-leave-attachment-title">
                      <span className="ess-leave-attachment-title-accent">Click to upload</span> or
                      drag &amp; drop
                    </span>
                    <span className="ess-leave-attachment-hint">
                      PDF, PNG, JPG or WEBP · Max 5 MB
                    </span>
                  </span>
                </button>
              )}

              {attachmentError && (
                <p className="ess-leave-attachment-error" role="alert">
                  {attachmentError}
                </p>
              )}
            </div>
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
                {tracked && available !== null
                  ? `${formatBalance(available, precision)} days`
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
