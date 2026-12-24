import { useEffect, useState } from 'react';
import {
  Actions,
  Alert,
  Badge,
  Button,
  Checkbox,
  FormGrid,
  Inline,
  Input,
  LocaleDatePicker,
  Modal,
  ProgressBar,
  Select,
  Stack,
} from '../../../../design-system/components';
import {
  fetchOnboardingCaseHistory,
  updateOnboardingCase,
  type EmploymentType,
  type OnboardingCaseHistoryItem,
  type OnboardingCaseItem,
  type OnboardingTableColumnConfig,
  type OrganizationMasters,
} from '../api/onboardingApi';
import { employmentTypeLabel } from '../../employees/model/employeeModel';

export interface OnboardingEditModalProps {
  item: OnboardingCaseItem | null;
  masters: OrganizationMasters | null;
  columns?: OnboardingTableColumnConfig[];
  onClose: () => void;
  onSaved: () => void;
}

export function OnboardingEditModal({
  item,
  masters,
  columns = [],
  onClose,
  onSaved,
}: OnboardingEditModalProps) {
  const [departmentId, setDepartmentId] = useState(item?.departmentId || '');
  const [designationId, setDesignationId] = useState(item?.designationId || '');
  const [locationId, setLocationId] = useState(item?.locationId || '');
  const [joiningDate, setJoiningDate] = useState(item?.joiningDate || '');
  const [employmentType, setEmploymentType] = useState<EmploymentType>(
    item?.employmentType || 'full_time',
  );
  const [assignedHrName, setAssignedHrName] = useState(item?.assignedHrName || '');
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const customColumns = columns.filter((col) => col.kind !== 'default');

  useEffect(() => {
    if (!item) return;
    setDepartmentId(item.departmentId || '');
    setDesignationId(item.designationId || '');
    setLocationId(item.locationId || '');
    setJoiningDate(item.joiningDate || '');
    setEmploymentType(item.employmentType || 'full_time');
    setAssignedHrName(item.assignedHrName || '');
    const existingCustom =
      item.draftPayload &&
      typeof item.draftPayload.customColumns === 'object' &&
      item.draftPayload.customColumns !== null
        ? (item.draftPayload.customColumns as Record<string, unknown>)
        : {};
    const initialCustom: Record<string, unknown> = { ...existingCustom };
    for (const col of columns) {
      if (col.kind === 'default') continue;
      if (initialCustom[col.key] === undefined) {
        if (col.dataType === 'checkbox') {
          initialCustom[col.key] = col.defaultValue === true || col.defaultValue === 'true';
        } else {
          initialCustom[col.key] = col.defaultValue ?? '';
        }
      }
    }
    setCustomValues(initialCustom);
    setError(null);
  }, [item, columns]);

  if (!item) return null;

  const handleSave = async () => {
    for (const col of customColumns) {
      const val = customValues[col.key];
      if (col.required) {
        if (col.dataType === 'checkbox') {
          if (val !== true) {
            setError(`${col.label} is required.`);
            return;
          }
        } else if (val === undefined || val === null || String(val).trim() === '') {
          setError(`${col.label} is required.`);
          return;
        }
      }
      if (
        col.dataType === 'number' &&
        val !== undefined &&
        val !== null &&
        String(val).trim() !== ''
      ) {
        if (Number.isNaN(Number(val))) {
          setError(`${col.label} must be a valid number.`);
          return;
        }
      }
    }

    setSaving(true);
    setError(null);
    try {
      const existingCustom =
        item.draftPayload &&
        typeof item.draftPayload.customColumns === 'object' &&
        item.draftPayload.customColumns !== null
          ? (item.draftPayload.customColumns as Record<string, unknown>)
          : {};
      await updateOnboardingCase(item.id, {
        departmentId: departmentId || undefined,
        designationId: designationId || undefined,
        locationId: locationId || undefined,
        joiningDate: joiningDate || undefined,
        employmentType,
        draftPayload: {
          ...(item.draftPayload ?? {}),
          assignedHrName: assignedHrName.trim() || null,
          customColumns: {
            ...existingCustom,
            ...customValues,
          },
        },
        version: item.version ?? 1,
      });
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update onboarding record');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={Boolean(item)}
      onClose={onClose}
      title={`Edit Onboarding Details: ${item.fullName}`}
      description={item.candidateCode ? `Candidate ID: ${item.candidateCode}` : undefined}
      size="md"
      footer={
        <Actions align="end" gap="sm">
          <Button variant="secondary" type="button" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="button"
            disabled={saving}
            onClick={() => {
              void handleSave();
            }}
          >
            {saving ? 'Saving…' : 'Save Changes'}
          </Button>
        </Actions>
      }
    >
      <Stack gap="md">
        {error && <Alert variant="danger">{error}</Alert>}
        <FormGrid columns={2} gap="md">
          <Select
            label="Department"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
            options={[
              { value: '', label: 'Select department' },
              ...(masters?.departments ?? []).map((d) => ({ value: d.id, label: d.name })),
            ]}
          />
          <Select
            label="Designation"
            value={designationId}
            onChange={(e) => setDesignationId(e.target.value)}
            options={[
              { value: '', label: 'Select designation' },
              ...(masters?.designations ?? []).map((d) => ({ value: d.id, label: d.name })),
            ]}
          />
          <Select
            label="Work Location"
            value={locationId}
            onChange={(e) => setLocationId(e.target.value)}
            options={[
              { value: '', label: 'Select location' },
              ...(masters?.locations ?? []).map((l) => ({ value: l.id, label: l.name })),
            ]}
          />
          <Select
            label="Employment Type"
            value={employmentType}
            onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
            options={[
              { value: 'full_time', label: 'Full Time' },
              { value: 'part_time', label: 'Part Time' },
              { value: 'contract', label: 'Contract' },
              { value: 'intern', label: 'Intern' },
            ]}
          />
          <LocaleDatePicker
            label="Date of Joining"
            value={joiningDate}
            onChange={(val) => setJoiningDate(val)}
          />
          <Input
            label="Assigned HR"
            value={assignedHrName}
            onChange={(e) => setAssignedHrName(e.target.value)}
            placeholder="e.g. Meera Nair"
          />
          {customColumns.map((col) => {
            const labelText = col.required ? `${col.label} *` : col.label;
            const currentVal = customValues[col.key];
            if (col.dataType === 'checkbox') {
              return (
                <Checkbox
                  key={col.key}
                  label={labelText}
                  checked={Boolean(currentVal)}
                  onChange={(e) =>
                    setCustomValues((prev) => ({ ...prev, [col.key]: e.target.checked }))
                  }
                />
              );
            }
            if (col.dataType === 'date') {
              return (
                <LocaleDatePicker
                  key={col.key}
                  label={labelText}
                  value={typeof currentVal === 'string' ? currentVal : ''}
                  onChange={(val) => setCustomValues((prev) => ({ ...prev, [col.key]: val }))}
                />
              );
            }
            if (col.dataType === 'dropdown') {
              return (
                <Select
                  key={col.key}
                  label={labelText}
                  value={typeof currentVal === 'string' ? currentVal : String(currentVal ?? '')}
                  onChange={(e) =>
                    setCustomValues((prev) => ({ ...prev, [col.key]: e.target.value }))
                  }
                  options={[
                    { value: '', label: 'Select option' },
                    ...(col.options ?? []).map((opt) => ({ value: opt, label: opt })),
                  ]}
                />
              );
            }
            return (
              <Input
                key={col.key}
                type={col.dataType === 'number' ? 'number' : 'text'}
                label={labelText}
                value={currentVal === undefined || currentVal === null ? '' : String(currentVal)}
                onChange={(e) =>
                  setCustomValues((prev) => ({ ...prev, [col.key]: e.target.value }))
                }
                placeholder={
                  col.defaultValue !== undefined && col.defaultValue !== null
                    ? String(col.defaultValue)
                    : `Enter ${col.label.toLowerCase()}`
                }
              />
            );
          })}
        </FormGrid>
      </Stack>
    </Modal>
  );
}

export interface OnboardingDetailsModalProps {
  item: OnboardingCaseItem | null;
  onClose: () => void;
  onContinueRegistration: (item: OnboardingCaseItem) => void;
  onTransitionStage: (item: OnboardingCaseItem) => void;
}

export function OnboardingDetailsModal({
  item,
  onClose,
  onContinueRegistration,
  onTransitionStage,
}: OnboardingDetailsModalProps) {
  const [history, setHistory] = useState<OnboardingCaseHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  useEffect(() => {
    if (!item) return;
    let active = true;
    setLoadingHistory(true);
    fetchOnboardingCaseHistory(item.id)
      .then((rows) => {
        if (active) setHistory(rows);
      })
      .catch(() => {
        if (active) setHistory([]);
      })
      .finally(() => {
        if (active) setLoadingHistory(false);
      });
    return () => {
      active = false;
    };
  }, [item]);

  if (!item) return null;

  const pct = item.progress?.percentage ?? 0;

  return (
    <Modal
      isOpen={Boolean(item)}
      onClose={onClose}
      title={item.fullName}
      description={`${item.candidateCode || item.id} · ${item.email || 'No email'}`}
      size="lg"
      footer={
        <Actions align="end" gap="sm">
          <Button variant="secondary" type="button" onClick={onClose}>
            Close
          </Button>
          {item.status === 'active' && item.stage !== 'completed' && (
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                onClose();
                onTransitionStage(item);
              }}
            >
              Transition Stage
            </Button>
          )}
          {item.status !== 'withdrawn' && (
            <Button
              variant="primary"
              type="button"
              onClick={() => {
                onClose();
                onContinueRegistration(item);
              }}
            >
              {item.stage === 'completed' ? 'View Registration' : 'Continue Onboarding'}
            </Button>
          )}
        </Actions>
      }
    >
      <Stack gap="md">
        <div className="onb-details-grid">
          <div className="onb-details-kv">
            <span className="onb-details-label">Department</span>
            <span className="onb-details-val">{item.departmentName || '—'}</span>
          </div>
          <div className="onb-details-kv">
            <span className="onb-details-label">Designation</span>
            <span className="onb-details-val">{item.designationName || '—'}</span>
          </div>
          <div className="onb-details-kv">
            <span className="onb-details-label">Work Location</span>
            <span className="onb-details-val">{item.locationName || '—'}</span>
          </div>
          <div className="onb-details-kv">
            <span className="onb-details-label">Employment Type</span>
            <span className="onb-details-val">{employmentTypeLabel(item.employmentType)}</span>
          </div>
          <div className="onb-details-kv">
            <span className="onb-details-label">Date of Joining</span>
            <span className="onb-details-val">{item.joiningDate || '—'}</span>
          </div>
          <div className="onb-details-kv">
            <span className="onb-details-label">Assigned HR</span>
            <span className="onb-details-val">{item.assignedHrName || 'Unassigned'}</span>
          </div>
        </div>

        <div className="onb-progress-detail-card">
          <Inline justify="between" align="center">
            <span className="onb-details-label">Onboarding Progress</span>
            <Badge variant={pct === 100 ? 'success' : 'info'} size="sm">
              {pct}% Complete
            </Badge>
          </Inline>
          <ProgressBar value={pct} size="sm" variant={pct === 100 ? 'success' : 'primary'} />
          <Inline gap="sm" wrap>
            <Badge variant="neutral" size="sm">
              Tasks: {item.progress?.completedCount ?? 0}/{item.progress?.totalCount ?? 0}
            </Badge>
            {(item.progress?.pendingDocumentsCount ?? 0) > 0 && (
              <Badge variant="warning" size="sm">
                {item.progress?.pendingDocumentsCount} Pending Document(s)
              </Badge>
            )}
            {(item.progress?.overdueTasksCount ?? 0) > 0 && (
              <Badge variant="danger" size="sm">
                {item.progress?.overdueTasksCount} Overdue Task(s)
              </Badge>
            )}
          </Inline>
        </div>

        <Stack gap="xs">
          <span className="onb-details-label">Stage Transition History</span>
          {loadingHistory ? (
            <span className="bezent-table-meta-subtitle">Loading history…</span>
          ) : history.length === 0 ? (
            <span className="bezent-table-meta-subtitle">No stage transitions recorded yet.</span>
          ) : (
            <div className="onb-history-list">
              {history.map((h) => (
                <div key={h.id} className="onb-history-item">
                  <span>
                    <strong>{h.fromStage || 'New'}</strong> → <strong>{h.toStage}</strong> (
                    {h.action}){h.notes ? ` — ${h.notes}` : ''}
                  </span>
                  <span className="bezent-table-meta-dim">
                    {new Date(h.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </Stack>
      </Stack>
    </Modal>
  );
}
