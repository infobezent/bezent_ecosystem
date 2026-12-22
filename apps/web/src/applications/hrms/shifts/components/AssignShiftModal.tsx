import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Checkbox,
  Grid,
  Inline,
  Input,
  LocaleDatePicker,
  Modal,
  Pane,
  Select,
  Stack,
} from '../../../../design-system/components';
import { fetchEmployees, type EmployeeRecord } from '../../employees/api/employeesApi';
import { fetchOrganizationMasters, type MasterOption } from '../../api/organizationMastersApi';
import { createShiftAssignment, type FrontendShift } from '../api/shiftApi';
import { localTodayIso } from '../utils/assignmentDates';

type Scope = 'employee' | 'department' | 'location';

interface Target {
  id: string;
  label: string;
}

interface Failure extends Target {
  message: string;
}

/** Employees who have left cannot be given a shift. */
const LEFT_STATUSES = new Set(['terminated', 'resigned']);
const SEARCH_PAGE_SIZE = 25;

function employeeLabel(e: EmployeeRecord): string {
  return [e.fullName, e.employeeNumber, e.departmentName].filter(Boolean).join(' · ');
}

export interface AssignShiftModalProps {
  isOpen: boolean;
  /** All shift templates; only active ones can be assigned. */
  shifts: FrontendShift[];
  onClose: () => void;
  /** Called once at least one assignment was created, with a summary for the user. */
  onAssigned: (message: string) => void;
}

/**
 * Assigns a shift template to one or more employees, a department or a work location
 * from a date. Employees are picked by name; each gets their own assignment.
 */
export function AssignShiftModal({ isOpen, shifts, onClose, onAssigned }: AssignShiftModalProps) {
  const activeShifts = useMemo(() => shifts.filter((s) => s.isActive), [shifts]);

  const [shiftId, setShiftId] = useState('');
  const [scope, setScope] = useState<Scope>('employee');
  const [startDate, setStartDate] = useState(localTodayIso());
  const [endDate, setEndDate] = useState('');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [failures, setFailures] = useState<Failure[]>([]);
  const [saving, setSaving] = useState(false);

  // Employees
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<EmployeeRecord[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Map<string, Target>>(new Map());

  // Departments and work locations
  const [departments, setDepartments] = useState<MasterOption[]>([]);
  const [locations, setLocations] = useState<MasterOption[]>([]);
  const [mastersError, setMastersError] = useState<string | null>(null);
  const [departmentId, setDepartmentId] = useState('');
  const [locationId, setLocationId] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setShiftId(activeShifts[0]?.id ?? '');
    setScope('employee');
    setStartDate(localTodayIso());
    setEndDate('');
    setNotes('');
    setError(null);
    setFailures([]);
    setSearch('');
    setSelected(new Map());
    setDepartmentId('');
    setLocationId('');
    // Only when the dialog opens: the shift list refreshing must not reset the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    fetchOrganizationMasters()
      .then((masters) => {
        if (!active) return;
        setDepartments(masters.departments);
        setLocations(masters.locations);
        setMastersError(null);
      })
      .catch((err: unknown) => {
        if (active) {
          setMastersError(err instanceof Error ? err.message : 'Failed to load departments');
        }
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || scope !== 'employee') return;
    let active = true;
    const timer = setTimeout(() => {
      setSearching(true);
      fetchEmployees({ search: search.trim() || undefined, pageSize: SEARCH_PAGE_SIZE })
        .then((res) => {
          if (!active) return;
          setResults(res.data.filter((e) => !LEFT_STATUSES.has(e.employmentStatus)));
          setSearchError(null);
        })
        .catch((err: unknown) => {
          if (active) setSearchError(err instanceof Error ? err.message : 'Search failed');
        })
        .finally(() => {
          if (active) setSearching(false);
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [isOpen, scope, search]);

  const toggleEmployee = (employee: EmployeeRecord) => {
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(employee.id)) next.delete(employee.id);
      else next.set(employee.id, { id: employee.id, label: employeeLabel(employee) });
      return next;
    });
  };

  const targets = (): Target[] => {
    if (scope === 'employee') return [...selected.values()];
    const options = scope === 'department' ? departments : locations;
    const id = scope === 'department' ? departmentId : locationId;
    const option = options.find((o) => o.id === id);
    return option ? [{ id: option.id, label: option.name }] : [];
  };

  const handleSubmit = async () => {
    const chosen = targets();
    if (!shiftId) {
      setError('Select a shift.');
      return;
    }
    if (chosen.length === 0) {
      setError(
        scope === 'employee'
          ? 'Select at least one employee.'
          : `Select a ${scope === 'department' ? 'department' : 'work location'}.`,
      );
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

    setSaving(true);
    setError(null);
    setFailures([]);
    const failed: Failure[] = [];
    let created = 0;
    for (const target of chosen) {
      try {
        await createShiftAssignment({
          shiftId,
          assignmentScope: scope,
          targetId: target.id,
          effectiveStartDate: startDate,
          effectiveEndDate: endDate || null,
          notes: notes.trim() || undefined,
        });
        created += 1;
      } catch (err: unknown) {
        failed.push({
          ...target,
          message: err instanceof Error ? err.message : 'Failed to assign the shift',
        });
      }
    }
    setSaving(false);

    if (created > 0) {
      const shiftName = activeShifts.find((s) => s.id === shiftId)?.name ?? 'Shift';
      const who =
        scope === 'employee'
          ? `${created} employee${created === 1 ? '' : 's'}`
          : (chosen[0]?.label ?? scope);
      onAssigned(`${shiftName} assigned to ${who}.`);
    }
    if (failed.length === 0) {
      onClose();
      return;
    }
    setFailures(failed);
    if (scope === 'employee') {
      // Keep only the employees that still need a shift selected.
      setSelected(new Map(failed.map((f) => [f.id, { id: f.id, label: f.label }])));
    }
  };

  const canSubmit = !saving && activeShifts.length > 0;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Assign Shift"
      description="Give a shift template to employees, a department or a work location from a date."
      size="lg"
      footer={
        <Inline justify="end" gap="sm">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => void handleSubmit()} disabled={!canSubmit}>
            {saving ? 'Assigning…' : 'Assign Shift'}
          </Button>
        </Inline>
      }
    >
      <Stack gap="md">
        {error && <Alert variant="danger">{error}</Alert>}
        {failures.length > 0 && (
          <Alert variant="warning" title="Some assignments were not created">
            <Stack gap="xs">
              {failures.map((f) => (
                <span key={f.id}>
                  {f.label}: {f.message}
                </span>
              ))}
            </Stack>
          </Alert>
        )}
        {activeShifts.length === 0 && (
          <Alert variant="info">Create or activate a shift template first.</Alert>
        )}

        <Select
          label="Shift *"
          value={shiftId}
          onChange={(e) => setShiftId(e.target.value)}
          options={activeShifts.map((s) => ({
            value: s.id,
            label: `${s.name} (${s.code}) — ${s.startTime} to ${s.endTime}`,
          }))}
        />

        <Select
          label="Assign to *"
          value={scope}
          onChange={(e) => {
            setScope(e.target.value as Scope);
            setError(null);
            setFailures([]);
          }}
          options={[
            { value: 'employee', label: 'Employees' },
            { value: 'department', label: 'Department' },
            { value: 'location', label: 'Work Location' },
          ]}
        />

        {scope === 'employee' && (
          <Stack gap="xs">
            <Input
              label="Employees *"
              placeholder="Search by name or employee number"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              helperText={`${selected.size} selected`}
            />
            {searchError && <Alert variant="danger">{searchError}</Alert>}
            <Pane scroll="y" maxHeight="sm" border="all" aria-label="Employee search results">
              <Stack gap="xs">
                {searching && results.length === 0 ? (
                  <span className="bezent-text-secondary">Searching…</span>
                ) : results.length === 0 ? (
                  <span className="bezent-text-secondary">No employees found.</span>
                ) : (
                  results.map((employee) => (
                    <Checkbox
                      key={employee.id}
                      label={employeeLabel(employee)}
                      checked={selected.has(employee.id)}
                      onChange={() => toggleEmployee(employee)}
                    />
                  ))
                )}
              </Stack>
            </Pane>
            {[...selected.values()].some((t) => !results.some((r) => r.id === t.id)) && (
              <span className="bezent-text-secondary">
                Also selected:{' '}
                {[...selected.values()]
                  .filter((t) => !results.some((r) => r.id === t.id))
                  .map((t) => t.label)
                  .join(', ')}
              </span>
            )}
          </Stack>
        )}

        {scope === 'department' && (
          <Select
            label="Department *"
            value={departmentId}
            placeholder="Select a department"
            onChange={(e) => setDepartmentId(e.target.value)}
            options={departments.map((d) => ({ value: d.id, label: d.name }))}
            error={mastersError ?? undefined}
          />
        )}

        {scope === 'location' && (
          <Select
            label="Work Location *"
            value={locationId}
            placeholder="Select a work location"
            onChange={(e) => setLocationId(e.target.value)}
            options={locations.map((l) => ({ value: l.id, label: l.name }))}
            error={mastersError ?? undefined}
          />
        )}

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

        <Input
          label="Notes"
          placeholder="e.g. Q1 night support roster"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
        />
      </Stack>
    </Modal>
  );
}
