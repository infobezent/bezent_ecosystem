import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Grid,
  Inline,
  LocaleDatePicker,
  Select,
  Spinner,
  Stack,
  Textarea,
} from '../../../../../design-system/components';
import { formatBalance } from '../../../leave/components/leaveDisplay';
import {
  ESS_LEAVE_CHANGED_EVENT,
  essLeaveApi,
  type EssHalfDaySession,
  type EssLeaveBalanceItem,
  type EssLeavePreview,
} from '../../api/essLeaveApi';
import { formatDaysLabel, formatRangeLabel } from './leaveUtils';

const DURATION_OPTIONS = [
  { value: 'full', label: 'Full day' },
  { value: 'first_half', label: 'First half' },
  { value: 'second_half', label: 'Second half' },
];

const errorText = (err: unknown, fallback: string) =>
  err instanceof Error ? err.message : fallback;

export interface LeaveRequestChatCardProps {
  from: string;
  to: string;
  /** Word from a leave type name to select, e.g. "sick". */
  typeHint?: string;
  session?: EssHalfDaySession;
  /** Opens an app page; the host owns routing. */
  onNavigate: (path: string) => void;
}

/**
 * A short leave request inside BEZENT AI (ADR-030). It runs the same server
 * checks and submission as the Apply Leave form, and sends nothing until the
 * person clicks Submit. Documents and split requests stay in the full form.
 */
export function LeaveRequestChatCard({
  from,
  to,
  typeHint,
  session,
  onNavigate,
}: LeaveRequestChatCardProps) {
  const [balances, setBalances] = useState<EssLeaveBalanceItem[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState(from);
  const [endDate, setEndDate] = useState(to);
  const [duration, setDuration] = useState<string>(session ?? 'full');
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<EssLeavePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const sending = useRef(false);

  useEffect(() => {
    let current = true;
    essLeaveApi
      .getLeave()
      .then((workspace) => {
        if (!current) return;
        const hint = typeHint?.toLowerCase();
        const match = hint
          ? workspace.balances.find((b) => b.leaveTypeName.toLowerCase().includes(hint))
          : undefined;
        const only = workspace.balances.length === 1 ? workspace.balances[0] : undefined;
        setBalances(workspace.balances);
        setLeaveTypeId((match ?? only)?.leaveTypeId ?? '');
      })
      .catch((err: unknown) => {
        if (current) setLoadError(errorText(err, 'Your leave types could not be loaded.'));
      });
    return () => {
      current = false;
    };
  }, [typeHint]);

  const type = balances?.find((b) => b.leaveTypeId === leaveTypeId) ?? null;
  const halfDayAvailable = startDate === endDate && Boolean(type?.allowHalfDay);
  const chosenSession =
    halfDayAvailable && duration !== 'full' ? (duration as EssHalfDaySession) : null;

  useEffect(() => {
    setPreview(null);
    setError(null);
    if (!leaveTypeId || !startDate || !endDate || endDate < startDate) return;
    let current = true;
    essLeaveApi
      .previewLeave({ leaveTypeId, startDate, endDate, session: chosenSession })
      .then((result) => {
        if (current) setPreview(result);
      })
      .catch((err: unknown) => {
        if (current) setError(errorText(err, 'These dates could not be checked.'));
      });
    return () => {
      current = false;
    };
  }, [leaveTypeId, startDate, endDate, chosenSession]);

  const openFullForm = () => {
    const params = new URLSearchParams({ apply: '1', from: startDate, to: endDate });
    const name = type?.leaveTypeName ?? typeHint;
    if (name) params.set('type', name.toLowerCase());
    onNavigate(`/ess/leave?${params.toString()}`);
  };
  const fullFormButton = (
    <Button type="button" size="sm" variant="ghost" disabled={submitting} onClick={openFullForm}>
      Open full form
    </Button>
  );

  if (done) {
    return (
      <Stack gap="sm">
        <Alert variant="success">{done}</Alert>
        <Inline>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onNavigate('/ess/leave')}
          >
            Open my leave
          </Button>
        </Inline>
      </Stack>
    );
  }
  if (loadError) {
    return (
      <Stack gap="sm">
        <Alert variant="error">{loadError}</Alert>
        <Inline>{fullFormButton}</Inline>
      </Stack>
    );
  }
  if (!balances) return <Spinner size="sm" label="Loading your leave types…" />;
  if (balances.length === 0) {
    return <Alert variant="info">No leave types are set up for you yet. Ask your HR team.</Alert>;
  }

  const left = preview?.isTracked ? preview.availableDays : null;
  const short =
    preview !== null && left !== null && preview.totalDays > left + preview.negativeAllowance;
  const blocked = short
    ? 'You do not have enough leave for these days. Use the full form to split the request.'
    : preview?.documentRequired
      ? 'This request needs a document. Use the full form to attach it.'
      : null;
  const canSubmit =
    preview !== null && preview.totalDays > 0 && !blocked && Boolean(reason.trim()) && !submitting;

  const submit = async () => {
    // State updates late, so a quick second click is stopped here.
    if (!canSubmit || !type || sending.current) return;
    sending.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const saved = await essLeaveApi.applyLeave({
        leaveTypeId,
        startDate,
        endDate,
        reason: reason.trim(),
        session: chosenSession,
      });
      setDone(
        `${type.leaveTypeName}, ${formatRangeLabel(startDate, endDate)} (${formatDaysLabel(Number(saved.totalDays), chosenSession)}): ${
          saved.status === 'approved' ? 'approved.' : 'submitted and waiting for approval.'
        }`,
      );
      window.dispatchEvent(new Event(ESS_LEAVE_CHANGED_EVENT));
    } catch (err: unknown) {
      setError(errorText(err, 'The request could not be submitted.'));
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  };

  return (
    <Stack gap="sm" role="group" aria-label="Leave request">
      <Select
        label="Leave type"
        placeholder="Choose a leave type"
        value={leaveTypeId}
        disabled={submitting}
        onChange={(e) => setLeaveTypeId(e.target.value)}
        options={balances.map((b) => ({ value: b.leaveTypeId, label: b.leaveTypeName }))}
      />
      <Grid columns={2} gap="sm">
        <LocaleDatePicker
          label="From"
          value={startDate}
          disabled={submitting}
          onChange={(next) => {
            setStartDate(next);
            if (endDate < next) setEndDate(next);
          }}
        />
        <LocaleDatePicker
          label="To"
          value={endDate}
          minDate={startDate || undefined}
          disabled={submitting}
          onChange={setEndDate}
        />
      </Grid>
      {halfDayAvailable && (
        <Select
          label="Duration"
          value={duration}
          disabled={submitting}
          onChange={(e) => setDuration(e.target.value)}
          options={DURATION_OPTIONS}
        />
      )}
      <Textarea
        label="Reason"
        rows={2}
        maxLength={500}
        value={reason}
        disabled={submitting}
        onChange={(e) => setReason(e.target.value)}
      />
      {preview && !blocked && (
        <span>
          {formatDaysLabel(preview.totalDays, chosenSession)}
          {left !== null &&
            ` · ${formatBalance(Math.round((left - preview.totalDays) * 100) / 100)} days left after this`}
        </span>
      )}
      {preview?.payrollImpact && preview.payrollImpact !== 'paid' && (
        <Alert variant="warning">
          {preview.payrollImpact === 'unpaid'
            ? 'These days are unpaid and will be deducted from your salary.'
            : 'These days are only partly paid.'}
        </Alert>
      )}
      {preview?.warnings.map((warning) => (
        <Alert key={warning} variant="warning">
          {warning}
        </Alert>
      ))}
      {blocked && <Alert variant="warning">{blocked}</Alert>}
      {error && <Alert variant="error">{error}</Alert>}
      <Inline gap="xs" wrap>
        <Button
          type="button"
          size="sm"
          variant="primary"
          disabled={!canSubmit}
          loading={submitting}
          onClick={() => void submit()}
        >
          Submit
        </Button>
        {fullFormButton}
      </Inline>
    </Stack>
  );
}
