import React, { useState, useEffect, useRef } from 'react';
import { Button } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';

export interface RegularizationFilterState {
  approvalStatus: string;
  requestType: string;
  applicationStatus: string;
  source: string;
  assignedTo: string;
  relatedException: string;
  submittedFrom: string;
  submittedTo: string;
}

export const EMPTY_REGULARIZATION_FILTER_STATE: RegularizationFilterState = {
  approvalStatus: 'all',
  requestType: 'all',
  applicationStatus: 'all',
  source: 'all',
  assignedTo: 'all',
  relatedException: 'all',
  submittedFrom: '',
  submittedTo: '',
};

export function countActiveRegularizationFilters(filters: RegularizationFilterState): number {
  let count = 0;
  if (filters.approvalStatus !== 'all') count += 1;
  if (filters.requestType !== 'all') count += 1;
  if (filters.applicationStatus !== 'all') count += 1;
  if (filters.source !== 'all') count += 1;
  if (filters.assignedTo !== 'all') count += 1;
  if (filters.relatedException !== 'all') count += 1;
  if (filters.submittedFrom || filters.submittedTo) count += 1;
  return count;
}

interface FieldOption {
  value: string;
  label: string;
}

const APPROVAL_OPTIONS: FieldOption[] = [
  { value: 'all', label: 'All statuses' },
  { value: 'submitted', label: 'Pending Review' },
  { value: 'under_review', label: 'Under Review' },
  { value: 'awaiting_info', label: 'Awaiting Info' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
];

const TYPE_OPTIONS: FieldOption[] = [
  { value: 'all', label: 'All types' },
  { value: 'missing_in', label: 'Missing IN Punch' },
  { value: 'missing_out', label: 'Missing OUT Punch' },
  { value: 'incorrect_time', label: 'Incorrect Punch Time' },
  { value: 'status_correction', label: 'Status Correction' },
  { value: 'worked_hours', label: 'Worked Hours' },
  { value: 'both_missing', label: 'Both Punches Missing' },
  { value: 'wrong_direction', label: 'Wrong Punch Direction' },
];

const APPLICATION_OPTIONS: FieldOption[] = [
  { value: 'all', label: 'All states' },
  { value: 'not_applicable', label: 'Not Applied' },
  { value: 'pending_application', label: 'Pending' },
  { value: 'applied', label: 'Applied' },
  { value: 'failed', label: 'Failed' },
  { value: 'blocked', label: 'Blocked' },
];

const SOURCE_OPTIONS: FieldOption[] = [
  { value: 'all', label: 'All sources' },
  { value: 'web', label: 'Web HR Admin' },
  { value: 'ess', label: 'Employee Self-Service' },
  { value: 'mobile', label: 'Mobile App' },
  { value: 'biometric', label: 'Biometric Auto' },
];

const ASSIGNED_OPTIONS: FieldOption[] = [
  { value: 'all', label: 'All reviewers' },
  { value: 'unassigned', label: 'Unassigned' },
];

const EXCEPTION_OPTIONS: FieldOption[] = [
  { value: 'all', label: 'All cases' },
  { value: 'has_exception', label: 'Has linked exception' },
];

export interface RegularizationFilterChip {
  key:
    | 'approvalStatus'
    | 'requestType'
    | 'applicationStatus'
    | 'source'
    | 'assignedTo'
    | 'relatedException'
    | 'submittedDate';
  label: string;
}

const findOptionLabel = (options: FieldOption[], val: string) =>
  options.find((o) => o.value === val)?.label ?? val;

/** Builds active removable chip metadata for the applied Regularization filter state. */
export function buildRegularizationFilterChips(
  filters: RegularizationFilterState,
): RegularizationFilterChip[] {
  const chips: RegularizationFilterChip[] = [];
  if (filters.approvalStatus !== 'all') {
    chips.push({
      key: 'approvalStatus',
      label: `Approval: ${findOptionLabel(APPROVAL_OPTIONS, filters.approvalStatus)}`,
    });
  }
  if (filters.requestType !== 'all') {
    chips.push({
      key: 'requestType',
      label: `Type: ${findOptionLabel(TYPE_OPTIONS, filters.requestType)}`,
    });
  }
  if (filters.applicationStatus !== 'all') {
    chips.push({
      key: 'applicationStatus',
      label: `State: ${findOptionLabel(APPLICATION_OPTIONS, filters.applicationStatus)}`,
    });
  }
  if (filters.source !== 'all') {
    chips.push({
      key: 'source',
      label: `Source: ${findOptionLabel(SOURCE_OPTIONS, filters.source)}`,
    });
  }
  if (filters.assignedTo !== 'all') {
    chips.push({
      key: 'assignedTo',
      label: `Assigned: ${findOptionLabel(ASSIGNED_OPTIONS, filters.assignedTo)}`,
    });
  }
  if (filters.relatedException !== 'all') {
    chips.push({
      key: 'relatedException',
      label: `Exception: ${findOptionLabel(EXCEPTION_OPTIONS, filters.relatedException)}`,
    });
  }
  if (filters.submittedFrom || filters.submittedTo) {
    const rangeLabel =
      filters.submittedFrom && filters.submittedTo
        ? `${filters.submittedFrom} to ${filters.submittedTo}`
        : filters.submittedFrom
          ? `From ${filters.submittedFrom}`
          : `Until ${filters.submittedTo}`;
    chips.push({ key: 'submittedDate', label: `Submitted: ${rangeLabel}` });
  }
  return chips;
}

interface RegularizationFilterPanelProps {
  isOpen: boolean;
  onClose: () => void;
  appliedFilters: RegularizationFilterState;
  onApply: (filters: RegularizationFilterState) => void;
}

export const RegularizationFilterPanel: React.FC<RegularizationFilterPanelProps> = ({
  isOpen,
  onClose,
  appliedFilters,
  onApply,
}) => {
  const [draft, setDraft] = useState<RegularizationFilterState>(appliedFilters);
  const drawerRef = useRef<HTMLElement>(null);

  // Start from the applied filters every time the drawer opens
  useEffect(() => {
    if (isOpen) setDraft(appliedFilters);
  }, [isOpen, appliedFilters]);

  // Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeDraftCount = countActiveRegularizationFilters(draft);

  const handleApply = () => {
    onApply(draft);
    onClose();
  };

  const renderSelect = (
    id: string,
    label: string,
    hint: string,
    field: keyof RegularizationFilterState,
    options: FieldOption[],
  ) => (
    <div className="bezent-filter-form-group">
      <div className="bezent-filter-label-row">
        <label className="bezent-filter-label" htmlFor={id}>
          {label}
        </label>
        <span className="bezent-filter-label-hint">{hint}</span>
      </div>
      <div className="bezent-filter-select-wrap">
        <select
          id={id}
          className="bezent-filter-select-control"
          value={draft[field]}
          onChange={(e) => {
            const val = e.target.value;
            setDraft((prev) => ({ ...prev, [field]: val }));
          }}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
        <span className="bezent-filter-select-chevron">
          <BezentIcon name="chevronDown" size={14} />
        </span>
      </div>
    </div>
  );

  return (
    <aside
      ref={drawerRef}
      className="bezent-att-filter-drawer"
      role="dialog"
      aria-label="Filter Regularization Requests"
      data-testid="regularization-filter-drawer"
      aria-modal="false"
    >
      {/* Sticky Header */}
      <div className="bezent-att-filter-drawer__header">
        <div className="bezent-att-filter-drawer__title">
          <BezentIcon name="filter" size={16} />
          <span>Filter Requests</span>
          {activeDraftCount > 0 && (
            <span className="bezent-att-filter-drawer__badge">{activeDraftCount} Active</span>
          )}
        </div>
        <div className="bezent-att-filter-drawer__header-actions">
          <button
            type="button"
            className="bezent-att-filter-drawer__reset-btn"
            onClick={() => setDraft(EMPTY_REGULARIZATION_FILTER_STATE)}
            disabled={activeDraftCount === 0}
            title="Reset filters"
          >
            Reset
          </button>
          <button
            type="button"
            className="bezent-att-filter-drawer__close-btn"
            onClick={onClose}
            aria-label="Close filters"
            title="Close"
          >
            <BezentIcon name="close" size={14} />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="bezent-att-filter-drawer__body">
        {renderSelect(
          'reg-filter-approval',
          'Approval Status',
          'Workflow',
          'approvalStatus',
          APPROVAL_OPTIONS,
        )}
        {renderSelect('reg-filter-type', 'Request Type', 'Correction', 'requestType', TYPE_OPTIONS)}
        {renderSelect(
          'reg-filter-application',
          'Application State',
          'Ledger',
          'applicationStatus',
          APPLICATION_OPTIONS,
        )}
        {renderSelect(
          'reg-filter-source',
          'Request Source',
          'Capture Channel',
          'source',
          SOURCE_OPTIONS,
        )}
        {renderSelect(
          'reg-filter-assigned',
          'Assigned To',
          'Reviewer',
          'assignedTo',
          ASSIGNED_OPTIONS,
        )}
        {renderSelect(
          'reg-filter-exception',
          'Related Exception',
          'Linkage',
          'relatedException',
          EXCEPTION_OPTIONS,
        )}

        <div className="bezent-filter-form-group">
          <div className="bezent-filter-label-row">
            <span className="bezent-filter-label">Submitted Date</span>
            <span className="bezent-filter-label-hint">Date Range</span>
          </div>
          <div className="bezent-filter-dates-grid">
            <div className="bezent-filter-date-field">
              <span className="bezent-filter-date-icon">
                <BezentIcon name="calendar" size={14} />
              </span>
              <input
                type="date"
                className="bezent-filter-date-native-input"
                aria-label="Submitted from date"
                value={draft.submittedFrom}
                onChange={(e) => setDraft((prev) => ({ ...prev, submittedFrom: e.target.value }))}
              />
            </div>
            <div className="bezent-filter-date-field">
              <span className="bezent-filter-date-icon">
                <BezentIcon name="calendar" size={14} />
              </span>
              <input
                type="date"
                className="bezent-filter-date-native-input"
                aria-label="Submitted to date"
                value={draft.submittedTo}
                onChange={(e) => setDraft((prev) => ({ ...prev, submittedTo: e.target.value }))}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Sticky Footer */}
      <div className="bezent-att-filter-drawer__footer">
        <Button
          type="button"
          variant="outline"
          size="md"
          className="bezent-att-filter-drawer__clear-btn"
          onClick={() => setDraft(EMPTY_REGULARIZATION_FILTER_STATE)}
          disabled={activeDraftCount === 0}
        >
          Clear
        </Button>
        <Button
          type="button"
          variant="primary"
          size="md"
          className="bezent-att-filter-drawer__apply-btn"
          onClick={handleApply}
        >
          {activeDraftCount > 0 ? `Apply Filters (${activeDraftCount})` : 'Apply Filters'}
        </Button>
      </div>
    </aside>
  );
};
