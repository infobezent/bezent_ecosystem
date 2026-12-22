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
  createShiftAssignment,
  fetchShiftAssignments,
  fetchShifts,
  reassignShiftAssignment,
  type FrontendShift,
  type FrontendShiftAssignment,
} from '../api/shiftApi';
import { addDaysIso, localTodayIso } from '../utils/assignmentDates';

export interface ChangeShiftModalProps {
  isOpen: boolean;
  employeeId: string;
  employeeName: string;
  onClose: () => void;
  /** Called after the change is saved, with a message for the user. */
  onChanged: (message: string) => void;
}

/** The employee's own assignment that covers `date`, if any. */
function coveringAssignment(
  assignments: FrontendShiftAssignment[],
  date: string,
): FrontendShiftAssignment | undefined {
  return assignments.find(
    (a) =>
      a.isActive &&
      a.effectiveStartDate <= date &&
      (!a.effectiveEndDate || a.effectiveEndDate >= date),
  );
}

/**
 * Changes one employee's shift from a date, from their profile. When the employee already
 * has a shift on that date it is reassigned (the old one ends the day before); otherwise a
 * new assignment is created.
 */
export function ChangeShiftModal({
  isOpen,
  employeeId,
  employeeName,
  onClose,
  onChanged,
}: ChangeShiftModalProps) {
  const [shifts, setShifts] = useState<FrontendShift[]>([]);
  const [assignments, setAssignments] = useState<FrontendShiftAssignment[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [shiftId, setShiftId] = useState('');
  const [startDate, setStartDate] = useState(localTodayIso());
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setShiftId('');
    setStartDate(localTodayIso());
    setEndDate('');
    setNotes('');
    setError(null);
    setLoadError(null);
    setLoading(true);
    let active = true;
    Promise.all([
      fetchShifts({ status: 'active', limit: 100 }),
      fetchShiftAssignments({ scope: 'employee', employeeId, status: 'active', limit: 100 }),
    ])
      .then(([shiftList, assignmentList]) => {
        if (!active) return;
        setShifts(shiftList.items.filter((s) => s.isActive));
        setAssignments(assignmentList.items.filter((a) => a.employeeId === employeeId));
      })
      .catch((err: unknown) => {
        if (active) {
          setLoadError(err instanceof Error ? err.message : 'Failed to load shifts');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen, employeeId]);

  const current = useMemo(() => coveringAssignment(assignments, localTodayIso()), [assignments]);
  const onStartDate = useMemo(
    () => (startDate ? coveringAssignment(assignments, startDate) : undefined),
    [assignments, startDate],
  );
  const shiftName = shifts.find((s) => s.id === shiftId)?.name;

  const handleSubmit = async () => {
    if (!shiftId) {
      setError('Select a shift.');
      return;
    }
    if (!startDate) {
      setError('Effective from date is required.');
      return;
    }
    if (endDate && endDate < startDate) {
      setError('Effective to date cannot be before the effective from date.');
      return;
    }
    if (onStartDate?.shiftId === shiftId) {
      setError(`${employeeName} is already on ${shiftName} on ${startDate}.`);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (onStartDate) {
        await reassignShiftAssignment(onStartDate.id, {
          shiftId,
          effectiveStartDate: startDate,
          effectiveEndDate: endDate || null,
          notes: notes.trim() || undefined,
        });
      } else {
        await createShiftAssignment({
          shiftId,
          assignmentScope: 'employee',
          targetId: employeeId,
          effectiveStartDate: startDate,
          effectiveEndDate: endDate || null,
          notes: notes.trim() || undefined,
        });
      }
      onChanged(
        startDate <= localTodayIso()
          ? `${employeeName} is now on ${shiftName}. Working hours are updated.`
          : `${employeeName} moves to ${shiftName} on ${startDate}. Working hours change on that day.`,
      );
      onClose();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to change the shift');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Change Shift"
      description={`Set the shift ${employeeName} works from a date.`}
      footer={
        <Inline justify="end" gap="sm">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => void handleSubmit()}
            disabled={saving || loading || Boolean(loadError) || shifts.length === 0}
          >
            {saving ? 'Saving…' : 'Change Shift'}
          </Button>
        </Inline>
      }
    >
      <Stack gap="md">
        {loadError && <Alert variant="danger">{loadError}</Alert>}
        {error && <Alert variant="danger">{error}</Alert>}
        {!loading && !loadError && (
          <Alert variant="info">
            {current
              ? `Current shift: ${current.shiftName} (${current.shiftStartTime} – ${current.shiftEndTime}) from ${current.effectiveStartDate}.`
              : 'No shift is assigned to this employee directly. Their hours come from their department, location or the default shift.'}
          </Alert>
        )}
        {!loading && !loadError && shifts.length === 0 && (
          <Alert variant="warning">There is no active shift template. Create one first.</Alert>
        )}

        <Select
          label="Shift *"
          value={shiftId}
          placeholder={loading ? 'Loading shifts…' : 'Select a shift'}
          disabled={loading}
          onChange={(e) => setShiftId(e.target.value)}
          options={shifts.map((s) => ({
            value: s.id,
            label: `${s.name} (${s.code}) — ${s.startTime} to ${s.endTime}`,
          }))}
        />

        <Grid columns={2} gap="sm">
          <LocaleDatePicker
            label="Effective From *"
            value={startDate}
            onChange={(val) => setStartDate(val)}
          />
          <LocaleDatePicker
            label="Effective To (optional)"
            value={endDate}
            minDate={startDate || undefined}
            onChange={(val) => setEndDate(val)}
          />
        </Grid>

        {shiftId && startDate && onStartDate && onStartDate.shiftId !== shiftId && (
          <Alert variant="info">
            {onStartDate.effectiveStartDate === startDate
              ? `${shiftName} replaces ${onStartDate.shiftName} from ${startDate}.`
              : `${onStartDate.shiftName} ends on ${addDaysIso(startDate, -1)}. ${shiftName} starts on ${startDate}.`}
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
