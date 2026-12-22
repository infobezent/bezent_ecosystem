import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Grid,
  Inline,
  Input,
  LocaleDatePicker,
  Modal,
  Select,
  Stack,
} from '../../../../design-system/components';
import {
  reassignShiftAssignment,
  type FrontendShift,
  type FrontendShiftAssignment,
} from '../api/shiftApi';
import { addDaysIso, localTodayIso } from '../utils/assignmentDates';

export interface ReassignShiftModalProps {
  /** The assignment to move; the dialog is open while this is set. */
  assignment: FrontendShiftAssignment | null;
  shifts: FrontendShift[];
  onClose: () => void;
  onReassigned: (message: string) => void;
}

/** Moves an employee, department or location from its current shift to another one. */
export function ReassignShiftModal({
  assignment,
  shifts,
  onClose,
  onReassigned,
}: ReassignShiftModalProps) {
  const choices = useMemo(
    () => shifts.filter((s) => s.isActive && s.id !== assignment?.shiftId),
    [shifts, assignment],
  );

  const [shiftId, setShiftId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!assignment) return;
    const today = localTodayIso();
    setShiftId(choices[0]?.id ?? '');
    // From today, or from the assignment's first day when it has not started yet.
    setStartDate(assignment.effectiveStartDate > today ? assignment.effectiveStartDate : today);
    setEndDate('');
    setNotes('');
    setError(null);
    // Only when a new assignment is opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assignment]);

  if (!assignment) return null;

  const newShiftName = choices.find((s) => s.id === shiftId)?.name ?? 'the new shift';
  const startsOnFirstDay = startDate === assignment.effectiveStartDate;

  const handleSubmit = async () => {
    if (!shiftId) {
      setError('Select the new shift.');
      return;
    }
    if (!startDate) {
      setError('Effective from date is required.');
      return;
    }
    if (startDate < assignment.effectiveStartDate) {
      setError(`The new shift cannot start before ${assignment.effectiveStartDate}.`);
      return;
    }
    if (assignment.effectiveEndDate && startDate > assignment.effectiveEndDate) {
      setError(`This assignment ends on ${assignment.effectiveEndDate}. Pick an earlier date.`);
      return;
    }
    if (endDate && endDate < startDate) {
      setError('Effective to date cannot be before the effective from date.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await reassignShiftAssignment(assignment.id, {
        shiftId,
        effectiveStartDate: startDate,
        effectiveEndDate: endDate || null,
        notes: notes.trim() || undefined,
      });
      onReassigned(`${assignment.targetName} moves to ${newShiftName} from ${startDate}.`);
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to reassign the shift');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Reassign Shift"
      description={`${assignment.targetName} is on ${assignment.shiftName} (${assignment.shiftStartTime} – ${assignment.shiftEndTime}) from ${assignment.effectiveStartDate}.`}
      footer={
        <Inline justify="end" gap="sm">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleSubmit()}
            disabled={saving || choices.length === 0}
          >
            {saving ? 'Saving…' : 'Reassign Shift'}
          </Button>
        </Inline>
      }
    >
      <Stack gap="md">
        {error && <Alert variant="danger">{error}</Alert>}
        {choices.length === 0 && (
          <Alert variant="info">There is no other active shift template to move to.</Alert>
        )}

        <Select
          label="New Shift *"
          value={shiftId}
          onChange={(e) => setShiftId(e.target.value)}
          options={choices.map((s) => ({
            value: s.id,
            label: `${s.name} (${s.code}) — ${s.startTime} to ${s.endTime}`,
          }))}
        />

        <Grid columns={2} gap="sm">
          <LocaleDatePicker
            label="Effective From *"
            value={startDate}
            minDate={assignment.effectiveStartDate}
            maxDate={assignment.effectiveEndDate ?? undefined}
            onChange={(val) => setStartDate(val)}
          />
          <LocaleDatePicker
            label="Effective To (optional)"
            value={endDate}
            minDate={startDate || undefined}
            onChange={(val) => setEndDate(val)}
          />
        </Grid>

        {startDate && (
          <Alert variant="info">
            {startsOnFirstDay
              ? `${newShiftName} replaces ${assignment.shiftName} from its first day.`
              : `${assignment.shiftName} ends on ${addDaysIso(startDate, -1)}. ${newShiftName} starts on ${startDate}.`}
          </Alert>
        )}

        <Input
          label="Notes"
          placeholder="e.g. Moved to the night support roster"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Stack>
    </Modal>
  );
}
