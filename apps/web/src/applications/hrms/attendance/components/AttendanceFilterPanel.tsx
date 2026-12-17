import React, { useState, useEffect, useRef, useMemo } from 'react';
import { Button, Select } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';

export interface AttendanceFilterState {
  departmentId: string;
  status: string;
  shiftRef: string;
  locationId: string;
  processingState: string;
  indicator: string;
  punchSource: string;
}

export const EMPTY_ATTENDANCE_FILTER_STATE: AttendanceFilterState = {
  departmentId: '',
  status: '',
  shiftRef: '',
  locationId: '',
  processingState: '',
  indicator: '',
  punchSource: '',
};

export function countActiveAttendanceFilters(filters: AttendanceFilterState): number {
  let count = 0;
  if (filters.departmentId) {
    count += filters.departmentId.split(',').filter(Boolean).length;
  }
  if (filters.status) {
    count += filters.status.split(',').filter(Boolean).length;
  }
  if (filters.shiftRef) {
    count += filters.shiftRef.split(',').filter(Boolean).length;
  }
  if (filters.locationId) {
    count += filters.locationId.split(',').filter(Boolean).length;
  }
  if (filters.processingState) count += 1;
  if (filters.indicator) count += 1;
  if (filters.punchSource) count += 1;
  return count;
}

interface MultiSelectOption {
  value: string;
  label: string;
}

interface MultiSelectCheckboxFieldProps {
  id: string;
  label: string;
  categoryHint?: string;
  placeholder?: string;
  options: MultiSelectOption[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
}

const MultiSelectCheckboxField: React.FC<MultiSelectCheckboxFieldProps> = ({
  id,
  label,
  categoryHint,
  placeholder = 'All',
  options,
  selectedValues,
  onChange,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredOptions = useMemo(() => {
    if (!searchQuery.trim()) return options;
    const q = searchQuery.toLowerCase().trim();
    return options.filter((opt) => opt.label.toLowerCase().includes(q));
  }, [options, searchQuery]);

  const handleToggle = (val: string) => {
    if (selectedValues.includes(val)) {
      onChange(selectedValues.filter((v) => v !== val));
    } else {
      onChange([...selectedValues, val]);
    }
  };

  const handleSelectAllFiltered = () => {
    const allFilteredVals = filteredOptions.map((o) => o.value);
    const combined = Array.from(new Set([...selectedValues, ...allFilteredVals]));
    onChange(combined);
  };

  const handleClear = () => {
    onChange([]);
  };

  const summaryText =
    selectedValues.length === 0
      ? placeholder
      : selectedValues.length === 1
        ? options.find((o) => o.value === selectedValues[0])?.label || '1 selected'
        : `${selectedValues.length} selected`;

  return (
    <div className="bezent-att-multiselect" id={`field-${id}`}>
      <div className="bezent-att-multiselect__label-row">
        <label className="bezent-att-multiselect__label" htmlFor={`trigger-${id}`}>
          {label}
        </label>
        {categoryHint && <span className="bezent-att-multiselect__hint">{categoryHint}</span>}
      </div>

      <button
        type="button"
        id={`trigger-${id}`}
        className="bezent-att-multiselect__trigger"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        aria-label={`${label}: ${summaryText}`}
      >
        <span className="bezent-att-multiselect__summary">{summaryText}</span>
        {selectedValues.length > 0 && (
          <span className="bezent-att-multiselect__badge">{selectedValues.length}</span>
        )}
        <BezentIcon name={isExpanded ? 'chevronUp' : 'chevronDown'} size={14} />
      </button>

      {isExpanded && (
        <div className="bezent-att-multiselect__panel">
          <div className="bezent-att-multiselect__search-box">
            <BezentIcon name="search" size={13} />
            <input
              type="text"
              className="bezent-att-multiselect__search-input"
              placeholder={`Search ${label.toLowerCase()}...`}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              aria-label={`Search ${label}`}
            />
            {searchQuery && (
              <button
                type="button"
                className="bezent-att-multiselect__search-clear"
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
          </div>

          <div className="bezent-att-multiselect__actions-row">
            <button
              type="button"
              className="bezent-att-multiselect__action-link"
              onClick={handleSelectAllFiltered}
            >
              Select all
            </button>
            <button
              type="button"
              className="bezent-att-multiselect__action-link"
              onClick={handleClear}
            >
              Clear
            </button>
          </div>

          <div
            className="bezent-att-multiselect__list"
            role="group"
            aria-label={`${label} options`}
          >
            {filteredOptions.length === 0 ? (
              <div className="bezent-att-multiselect__empty">No matching {label.toLowerCase()}</div>
            ) : (
              filteredOptions.map((opt) => {
                const checked = selectedValues.includes(opt.value);
                return (
                  <label key={opt.value} className="bezent-att-multiselect__item">
                    <input
                      type="checkbox"
                      className="bezent-att-multiselect__checkbox"
                      checked={checked}
                      onChange={() => handleToggle(opt.value)}
                    />
                    <span className="bezent-att-multiselect__item-label">{opt.label}</span>
                  </label>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const STATUS_OPTIONS: MultiSelectOption[] = [
  { value: 'present', label: 'Present' },
  { value: 'absent', label: 'Absent' },
  { value: 'half_day', label: 'Half Day' },
  { value: 'weekly_off', label: 'Weekly Off' },
  { value: 'holiday', label: 'Holiday' },
  { value: 'on_leave', label: 'On Leave' },
  { value: 'work_from_home', label: 'Work From Home' },
  { value: 'on_duty', label: 'On Duty' },
  { value: 'comp_off', label: 'Comp Off' },
  { value: 'missing_punch', label: 'Missed Punch' },
  { value: 'pending', label: 'Pending' },
];

const SHIFT_OPTIONS: MultiSelectOption[] = [
  { value: 'General', label: 'General' },
  { value: 'Morning', label: 'Morning' },
  { value: 'Night', label: 'Night' },
];

interface AttendanceFilterPanelProps {
  isOpen: boolean;
  onClose: () => void;
  appliedFilters: AttendanceFilterState;
  onApply: (filters: AttendanceFilterState) => void;
  departments: Array<{ id: string; name: string }>;
  workLocations: Array<{ id: string; name: string }>;
}

export const AttendanceFilterPanel: React.FC<AttendanceFilterPanelProps> = ({
  isOpen,
  onClose,
  appliedFilters,
  onApply,
  departments,
  workLocations,
}) => {
  const [draft, setDraft] = useState<AttendanceFilterState>(appliedFilters);
  const panelRef = useRef<HTMLElement>(null);

  // Synchronize draft filters with appliedFilters whenever panel opens
  useEffect(() => {
    if (isOpen) {
      setDraft(appliedFilters);
    }
  }, [isOpen, appliedFilters]);

  // Escape key closes the drawer cleanly (Requirement 7)
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleApply = () => {
    onApply(draft);
    onClose();
  };

  const handleClearDraft = () => {
    setDraft(EMPTY_ATTENDANCE_FILTER_STATE);
  };

  const activeDraftCount = countActiveAttendanceFilters(draft);

  // Helper getters for multi-select array states
  const selectedDepartments = draft.departmentId
    ? draft.departmentId.split(',').filter(Boolean)
    : [];
  const selectedStatuses = draft.status ? draft.status.split(',').filter(Boolean) : [];
  const selectedShifts = draft.shiftRef ? draft.shiftRef.split(',').filter(Boolean) : [];
  const selectedLocations = draft.locationId ? draft.locationId.split(',').filter(Boolean) : [];

  const departmentOptions: MultiSelectOption[] = departments.map((d) => ({
    value: d.id,
    label: d.name,
  }));

  const workLocationOptions: MultiSelectOption[] = workLocations.map((l) => ({
    value: l.id,
    label: l.name,
  }));

  return (
    <aside
      ref={panelRef}
      className="bezent-att-filter-drawer"
      aria-label="Filter Attendance"
      role="dialog"
      aria-modal="false"
    >
      {/* ── Sticky Header (Title, Reset link, close X) ── */}
      <div className="bezent-att-filter-drawer__header">
        <div className="bezent-att-filter-drawer__title">
          <BezentIcon name="filter" size={16} />
          <span>Filter Attendance</span>
          {activeDraftCount > 0 && (
            <span className="bezent-att-filter-drawer__badge">{activeDraftCount} Active</span>
          )}
        </div>
        <div className="bezent-att-filter-drawer__header-actions">
          <button
            type="button"
            className="bezent-att-filter-drawer__reset-btn"
            onClick={handleClearDraft}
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

      {/* ── Scrollable Body (Max-height: calc(100vh - header), overflow-y auto) ── */}
      <div className="bezent-att-filter-drawer__body">
        {/* 1. Department (Multi-Select with Search) */}
        <MultiSelectCheckboxField
          id="department"
          label="Department"
          categoryHint="Organization"
          placeholder="All Departments"
          options={departmentOptions}
          selectedValues={selectedDepartments}
          onChange={(vals) => setDraft((prev) => ({ ...prev, departmentId: vals.join(',') }))}
        />

        {/* 2. Status (Multi-Select with Search) */}
        <MultiSelectCheckboxField
          id="status"
          label="Status"
          categoryHint="Attendance"
          placeholder="All Statuses"
          options={STATUS_OPTIONS}
          selectedValues={selectedStatuses}
          onChange={(vals) => setDraft((prev) => ({ ...prev, status: vals.join(',') }))}
        />

        {/* 3. Shift (Multi-Select with Search) */}
        <MultiSelectCheckboxField
          id="shift"
          label="Shift"
          categoryHint="Roster"
          placeholder="All Shifts"
          options={SHIFT_OPTIONS}
          selectedValues={selectedShifts}
          onChange={(vals) => setDraft((prev) => ({ ...prev, shiftRef: vals.join(',') }))}
        />

        {/* 4. Work Location (Multi-Select with Search) */}
        <MultiSelectCheckboxField
          id="work-location"
          label="Work Location"
          categoryHint="Premises"
          placeholder="All Work Locations"
          options={workLocationOptions}
          selectedValues={selectedLocations}
          onChange={(vals) => setDraft((prev) => ({ ...prev, locationId: vals.join(',') }))}
        />

        {/* 5. Processing State (Single Select) */}
        <div className="bezent-filter-form-group">
          <div className="bezent-filter-label-row">
            <label className="bezent-filter-label" htmlFor="filter-processing-state">
              Processing State
            </label>
            <span className="bezent-filter-label-hint">Audit Cycle</span>
          </div>
          <Select
            id="filter-processing-state"
            aria-label="Processing State"
            size="sm"
            value={draft.processingState}
            onChange={(e) => {
              const val = e.target.value;
              setDraft((prev) => ({ ...prev, processingState: val }));
            }}
            options={[
              { value: '', label: 'All Processing States' },
              { value: 'provisional', label: 'Provisional' },
              { value: 'pending_processing', label: 'Pending Processing' },
              { value: 'incomplete', label: 'Incomplete' },
              { value: 'pending_review', label: 'Pending Review' },
              { value: 'finalized', label: 'Finalized' },
              { value: 'locked', label: 'Locked' },
            ]}
          />
        </div>

        {/* 6. Indicator (Single Select) */}
        <div className="bezent-filter-form-group">
          <div className="bezent-filter-label-row">
            <label className="bezent-filter-label" htmlFor="filter-indicator">
              Indicator
            </label>
            <span className="bezent-filter-label-hint">Exceptions</span>
          </div>
          <Select
            id="filter-indicator"
            aria-label="Indicator"
            size="sm"
            value={draft.indicator}
            onChange={(e) => {
              const val = e.target.value;
              setDraft((prev) => ({ ...prev, indicator: val }));
            }}
            options={[
              { value: '', label: 'All Indicators' },
              { value: 'late', label: 'Late Arrival' },
              { value: 'early_exit', label: 'Early Exit' },
              { value: 'missing_punch_in', label: 'Missed Punch In' },
              { value: 'missing_punch_out', label: 'Missed Punch Out' },
              { value: 'insufficient_hours', label: 'Short Hours' },
              { value: 'regularized', label: 'Adjusted / Regularized' },
              { value: 'device_sync_pending', label: 'Device Sync Pending' },
            ]}
          />
        </div>

        {/* 7. Punch Source (Single Select) */}
        <div className="bezent-filter-form-group">
          <div className="bezent-filter-label-row">
            <label className="bezent-filter-label" htmlFor="filter-punch-source">
              Punch Source
            </label>
            <span className="bezent-filter-label-hint">Capture Device</span>
          </div>
          <Select
            id="filter-punch-source"
            aria-label="Punch Source"
            size="sm"
            value={draft.punchSource}
            onChange={(e) => {
              const val = e.target.value;
              setDraft((prev) => ({ ...prev, punchSource: val }));
            }}
            options={[
              { value: '', label: 'All Punch Sources' },
              { value: 'biometric', label: 'Biometric Device' },
              { value: 'web', label: 'Web Portal' },
              { value: 'mobile', label: 'Mobile App' },
              { value: 'manual', label: 'Manual Entry' },
              { value: 'api', label: 'API / Import' },
            ]}
          />
        </div>
      </div>

      {/* ── Sticky Footer (Full-width row: [Clear] secondary + [Apply Filters (n)] primary) ── */}
      <div className="bezent-att-filter-drawer__footer">
        <Button
          type="button"
          variant="outline"
          size="md"
          className="bezent-att-filter-drawer__clear-btn"
          onClick={handleClearDraft}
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
