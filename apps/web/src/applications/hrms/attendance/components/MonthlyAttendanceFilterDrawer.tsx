import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Switch } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  EMPTY_MONTHLY_ATTENDANCE_FILTERS,
  MONTHLY_EMPLOYEE_TYPE_OPTIONS,
  MONTHLY_REVIEW_STATUS_OPTIONS,
  countActiveMonthlyFilters,
  type FilterOptionItem,
  type MonthlyAttendanceFilterState,
} from '../utils/monthlyAttendanceFilters';

interface MultiSelectCheckboxFieldProps {
  id: string;
  label: string;
  placeholder: string;
  options: FilterOptionItem[];
  selectedValues: string[];
  onChange: (nextValues: string[]) => void;
}

const MultiSelectCheckboxField: React.FC<MultiSelectCheckboxFieldProps> = ({
  id,
  label,
  placeholder,
  options,
  selectedValues,
  onChange,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isExpanded) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsExpanded(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isExpanded]);

  const filteredOptions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return options;
    return options.filter(
      (opt) => opt.label.toLowerCase().includes(q) || opt.value.toLowerCase().includes(q),
    );
  }, [options, searchQuery]);

  const handleToggle = (val: string) => {
    if (selectedValues.includes(val)) {
      onChange(selectedValues.filter((v) => v !== val));
    } else {
      onChange([...selectedValues, val]);
    }
  };

  const handleSelectAll = () => {
    onChange(filteredOptions.map((o) => o.value));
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
    <div className="bezent-att-multiselect" ref={containerRef}>
      <div className="bezent-att-multiselect__label-row">
        <label htmlFor={`${id}-trigger`} className="bezent-att-multiselect__label">
          {label}
        </label>
        {selectedValues.length > 0 && (
          <span className="bezent-att-multiselect__hint">{selectedValues.length} selected</span>
        )}
      </div>

      <button
        id={`${id}-trigger`}
        type="button"
        className="bezent-att-multiselect__trigger"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        aria-haspopup="listbox"
      >
        <span
          className={`bezent-att-multiselect__summary ${selectedValues.length === 0 ? 'is-placeholder' : ''}`}
        >
          {summaryText}
        </span>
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
              onClick={handleSelectAll}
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
                const isChecked = selectedValues.includes(opt.value);
                return (
                  <label key={opt.value} className="bezent-att-multiselect__item">
                    <input
                      type="checkbox"
                      className="bezent-att-multiselect__checkbox"
                      checked={isChecked}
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

export interface MonthlyAttendanceFilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  appliedFilters: MonthlyAttendanceFilterState;
  onApply: (nextFilters: MonthlyAttendanceFilterState) => void;
  onClearAll?: () => void;
  departmentOptions: FilterOptionItem[];
  shiftOptions: FilterOptionItem[];
  locationOptions: FilterOptionItem[];
  employeeTypeOptions?: FilterOptionItem[];
  selectedMonth: string;
}

export const MonthlyAttendanceFilterDrawer: React.FC<MonthlyAttendanceFilterDrawerProps> = ({
  isOpen,
  onClose,
  appliedFilters,
  onApply,
  onClearAll,
  departmentOptions,
  shiftOptions,
  locationOptions,
  employeeTypeOptions,
  selectedMonth,
}) => {
  const [draft, setDraft] = useState<MonthlyAttendanceFilterState>(appliedFilters);

  // Keep draft synchronized whenever external quick chips or removable chips update shared state
  useEffect(() => {
    setDraft(appliedFilters);
  }, [appliedFilters, isOpen]);

  const activeDraftCount = useMemo(() => countActiveMonthlyFilters(draft), [draft]);

  if (!isOpen) return null;

  const parseMinDays = (rawValue: string): number | null => {
    if (rawValue.trim() === '') return null;
    const num = Number(rawValue);
    if (!Number.isFinite(num) || num < 0) return null;
    return Math.floor(num);
  };

  const handleClear = () => {
    setDraft(EMPTY_MONTHLY_ATTENDANCE_FILTERS);
    if (onClearAll) {
      onClearAll();
    }
  };

  const handleApply = () => {
    onApply(draft);
    onClose();
  };

  const resolvedEmployeeTypeOptions =
    employeeTypeOptions && employeeTypeOptions.length > 0
      ? employeeTypeOptions
      : MONTHLY_EMPLOYEE_TYPE_OPTIONS;

  const sliderValue = draft.maxAttendancePct ?? 100;

  return (
    <aside
      className="bezent-att-filter-drawer"
      aria-label="Monthly attendance filters"
      data-testid="monthly-filter-drawer"
    >
      {/* Sticky Drawer Header */}
      <div className="bezent-att-filter-drawer__header">
        <div className="bezent-att-filter-drawer__title">
          <BezentIcon name="filter" size={16} />
          <span>Filters</span>
          {activeDraftCount > 0 && (
            <span className="bezent-att-filter-drawer__badge">{activeDraftCount}</span>
          )}
        </div>
        <div className="bezent-att-filter-drawer__header-actions">
          <button
            type="button"
            className="bezent-att-filter-drawer__close-btn"
            onClick={onClose}
            aria-label="Close filter drawer"
          >
            <BezentIcon name="close" size={14} />
          </button>
        </div>
      </div>

      {/* Scrollable Filter Sections */}
      <div className="bezent-att-filter-drawer__body">
        <MultiSelectCheckboxField
          id="monthly-filter-department"
          label="Department"
          placeholder="All departments"
          options={departmentOptions}
          selectedValues={draft.departmentIds}
          onChange={(vals) => setDraft((prev) => ({ ...prev, departmentIds: vals }))}
        />

        <MultiSelectCheckboxField
          id="monthly-filter-review-status"
          label="Review Status"
          placeholder="All review statuses"
          options={MONTHLY_REVIEW_STATUS_OPTIONS}
          selectedValues={draft.reviewStatuses}
          onChange={(vals) => setDraft((prev) => ({ ...prev, reviewStatuses: vals }))}
        />

        <MultiSelectCheckboxField
          id="monthly-filter-shift"
          label="Shift"
          placeholder="All shifts"
          options={shiftOptions}
          selectedValues={draft.shiftIds}
          onChange={(vals) => setDraft((prev) => ({ ...prev, shiftIds: vals }))}
        />

        <MultiSelectCheckboxField
          id="monthly-filter-location"
          label="Work Location"
          placeholder="All locations"
          options={locationOptions}
          selectedValues={draft.locationIds}
          onChange={(vals) => setDraft((prev) => ({ ...prev, locationIds: vals }))}
        />

        <MultiSelectCheckboxField
          id="monthly-filter-emp-type"
          label="Employee Type"
          placeholder="All employee types"
          options={resolvedEmployeeTypeOptions}
          selectedValues={draft.employmentTypes}
          onChange={(vals) => setDraft((prev) => ({ ...prev, employmentTypes: vals }))}
        />

        {/* Day Count Thresholds */}
        <div className="bezent-att-filter-section">
          <div className="bezent-att-multiselect__label-row">
            <span className="bezent-att-multiselect__label">Day Counts (Minimum)</span>
          </div>
          <div className="bezent-att-filter-daycounts-grid">
            <div className="bezent-att-filter-number-field">
              <label htmlFor="monthly-filter-absent-gte" className="bezent-att-filter-sublabel">
                Absent days &gt;=
              </label>
              <input
                id="monthly-filter-absent-gte"
                type="number"
                min={0}
                className="bezent-att-filter-number-input"
                placeholder="Any"
                value={draft.minAbsentDays ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, minAbsentDays: parseMinDays(e.target.value) }))
                }
              />
            </div>

            <div className="bezent-att-filter-number-field">
              <label htmlFor="monthly-filter-pending-gte" className="bezent-att-filter-sublabel">
                Pending days &gt;=
              </label>
              <input
                id="monthly-filter-pending-gte"
                type="number"
                min={0}
                className="bezent-att-filter-number-input"
                placeholder="Any"
                value={draft.minPendingDays ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, minPendingDays: parseMinDays(e.target.value) }))
                }
              />
            </div>

            <div className="bezent-att-filter-number-field">
              <label htmlFor="monthly-filter-late-gte" className="bezent-att-filter-sublabel">
                Late days &gt;=
              </label>
              <input
                id="monthly-filter-late-gte"
                type="number"
                min={0}
                className="bezent-att-filter-number-input"
                placeholder="Any"
                value={draft.minLateDays ?? ''}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, minLateDays: parseMinDays(e.target.value) }))
                }
              />
            </div>
          </div>
        </div>

        {/* Attendance % Below Slider */}
        <div className="bezent-att-filter-section">
          <div className="bezent-att-multiselect__label-row">
            <label
              htmlFor="monthly-filter-attendance-pct"
              className="bezent-att-multiselect__label"
            >
              Attendance % (Below)
            </label>
            <div className="bezent-att-filter-slider-meta">
              <span className="bezent-att-multiselect__hint">
                {draft.maxAttendancePct !== null && draft.maxAttendancePct < 100
                  ? `< ${draft.maxAttendancePct}%`
                  : 'All (%)'}
              </span>
              {draft.maxAttendancePct !== null && draft.maxAttendancePct < 100 && (
                <button
                  type="button"
                  className="bezent-att-multiselect__action-link"
                  onClick={() => setDraft((prev) => ({ ...prev, maxAttendancePct: null }))}
                >
                  Reset
                </button>
              )}
            </div>
          </div>
          <div className="bezent-att-filter-slider-box">
            <input
              id="monthly-filter-attendance-pct"
              type="range"
              min={0}
              max={100}
              step={1}
              className="bezent-att-filter-range-input"
              value={sliderValue}
              onChange={(e) => {
                const nextVal = Number(e.target.value);
                setDraft((prev) => ({
                  ...prev,
                  maxAttendancePct: nextVal >= 100 ? null : nextVal,
                }));
              }}
              aria-label="Attendance percentage below threshold"
            />
            <div className="bezent-att-filter-range-scale" aria-hidden="true">
              <span>0%</span>
              <span>50%</span>
              <span>100% (All)</span>
            </div>
          </div>
        </div>

        {/* Has Missed Punch Toggle */}
        <div className="bezent-att-filter-section">
          <div className="bezent-att-filter-toggle-row">
            <Switch
              id="monthly-filter-missed-punch"
              label="Has Missed Punch"
              size="compact"
              checked={draft.hasMissedPunch}
              onChange={(e) => setDraft((prev) => ({ ...prev, hasMissedPunch: e.target.checked }))}
            />
          </div>
        </div>

        {/* Highlight Dates Range (Columns only, no row filtering) */}
        <div className="bezent-att-filter-section">
          <div className="bezent-att-multiselect__label-row">
            <span className="bezent-att-multiselect__label">Highlight Dates</span>
            {(draft.highlightDateFrom || draft.highlightDateTo) && (
              <button
                type="button"
                className="bezent-att-multiselect__action-link"
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    highlightDateFrom: '',
                    highlightDateTo: '',
                  }))
                }
              >
                Clear
              </button>
            )}
          </div>
          <div className="bezent-att-filter-date-range-grid">
            <div className="bezent-att-filter-number-field">
              <label htmlFor="monthly-filter-hl-from" className="bezent-att-filter-sublabel">
                From
              </label>
              <input
                id="monthly-filter-hl-from"
                type="date"
                className="bezent-att-filter-date-input"
                value={draft.highlightDateFrom}
                placeholder={`${selectedMonth}-01`}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, highlightDateFrom: e.target.value }))
                }
              />
            </div>
            <div className="bezent-att-filter-number-field">
              <label htmlFor="monthly-filter-hl-to" className="bezent-att-filter-sublabel">
                To
              </label>
              <input
                id="monthly-filter-hl-to"
                type="date"
                className="bezent-att-filter-date-input"
                value={draft.highlightDateTo}
                placeholder={`${selectedMonth}-28`}
                onChange={(e) => setDraft((prev) => ({ ...prev, highlightDateTo: e.target.value }))}
              />
            </div>
          </div>
          <p className="bezent-att-filter-helper-text">
            Highlights matching grid columns only without filtering rows.
          </p>
        </div>
      </div>

      {/* Sticky Drawer Footer */}
      <div className="bezent-att-filter-drawer__footer">
        <Button
          type="button"
          variant="outline"
          size="md"
          className="bezent-att-filter-drawer__clear-btn"
          onClick={handleClear}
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
          {`Apply (${activeDraftCount})`}
        </Button>
      </div>
    </aside>
  );
};

export default MonthlyAttendanceFilterDrawer;
