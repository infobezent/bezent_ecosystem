import React, { useState, useEffect, useRef } from 'react';
import { LocaleDatePicker } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import type { OrganizationMasters, EmploymentType, OnboardingStatus } from '../api/onboardingApi';

export interface OnboardingFilterState {
  departmentId: string;
  departmentIds: string[];
  locationId: string;
  locationIds: string[];
  employmentType: string;
  status: string;
  joiningDateFrom: string;
  joiningDateTo: string;
  assignedHr: string;
}

export const EMPTY_ONBOARDING_FILTER_STATE: OnboardingFilterState = {
  departmentId: '',
  departmentIds: [],
  locationId: '',
  locationIds: [],
  employmentType: '',
  status: '',
  joiningDateFrom: '',
  joiningDateTo: '',
  assignedHr: '',
};

export function countActiveOnboardingFilters(filters: OnboardingFilterState): number {
  let count = 0;
  if (filters.departmentId || filters.departmentIds.length > 0) count += 1;
  if (filters.locationId || filters.locationIds.length > 0) count += 1;
  if (filters.employmentType) count += 1;
  if (filters.status) count += 1;
  if (filters.joiningDateFrom || filters.joiningDateTo) count += 1;
  if (filters.assignedHr) count += 1;
  return count;
}

interface OnboardingFilterPanelProps {
  isOpen: boolean;
  onClose: () => void;
  appliedFilters: OnboardingFilterState;
  onApply: (filters: OnboardingFilterState) => void;
  masters: OrganizationMasters | null;
}

export const OnboardingFilterPanel: React.FC<OnboardingFilterPanelProps> = ({
  isOpen,
  onClose,
  appliedFilters,
  onApply,
  masters,
}) => {
  const [draft, setDraft] = useState<OnboardingFilterState>(appliedFilters);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft(appliedFilters);
    }
  }, [isOpen, appliedFilters]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      // Ignore clicks inside portaled datepicker popups
      if (target.closest('.bezent-datepicker-popup')) return;
      // Ignore clicks on the filter anchor button itself (handled by its toggle)
      if (target.closest('.bezent-filter-anchor')) return;
      onClose();
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleApply = () => {
    if (
      draft.joiningDateFrom &&
      draft.joiningDateTo &&
      draft.joiningDateFrom > draft.joiningDateTo
    ) {
      alert('Joining date "From date" cannot be after "To date".');
      return;
    }
    onApply(draft);
    onClose();
  };

  const handleClearDraft = () => {
    setDraft(EMPTY_ONBOARDING_FILTER_STATE);
  };

  const departments = masters?.departments ?? [];
  const locations = masters?.locations ?? [];

  return (
    <div
      ref={panelRef}
      className="bezent-filter-panel onb-filter-popover"
      role="dialog"
      aria-label="Filter New Hires"
    >
      {/* 1. Panel Header */}
      <div className="bezent-filter-panel__header">
        <div className="bezent-filter-panel__title-group">
          <BezentIcon name="filter" size={16} />
          <h3 className="bezent-filter-panel__title">Filter New Hires</h3>
        </div>
        <button
          type="button"
          className="bezent-filter-panel__close-btn"
          aria-label="Close filter panel"
          onClick={onClose}
        >
          <BezentIcon name="close" size={18} />
        </button>
      </div>

      {/* 2. Compact 2-Column Form Body */}
      <div className="bezent-filter-panel__body-compact">
        {/* Row 1: Department | Location */}
        <div className="bezent-filter-form-grid">
          <div className="bezent-filter-form-group">
            <label className="bezent-filter-label" htmlFor="filter-department">
              Department
            </label>
            <div className="bezent-filter-select-wrap">
              <select
                id="filter-department"
                className="bezent-filter-select-control"
                value={draft.departmentId}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft((prev) => ({
                    ...prev,
                    departmentId: val,
                    departmentIds: val ? [val] : [],
                  }));
                }}
              >
                <option value="">All departments</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
              <span className="bezent-filter-select-chevron">
                <BezentIcon name="chevronDown" size={16} />
              </span>
            </div>
          </div>

          <div className="bezent-filter-form-group">
            <label className="bezent-filter-label" htmlFor="filter-location">
              Location
            </label>
            <div className="bezent-filter-select-wrap">
              <select
                id="filter-location"
                className="bezent-filter-select-control"
                value={draft.locationId}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft((prev) => ({
                    ...prev,
                    locationId: val,
                    locationIds: val ? [val] : [],
                  }));
                }}
              >
                <option value="">All locations</option>
                {locations.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <span className="bezent-filter-select-chevron">
                <BezentIcon name="chevronDown" size={16} />
              </span>
            </div>
          </div>
        </div>

        {/* Row 2: Employment Type | Status */}
        <div className="bezent-filter-form-grid">
          <div className="bezent-filter-form-group">
            <label className="bezent-filter-label" htmlFor="filter-employment-type">
              Employment Type
            </label>
            <div className="bezent-filter-select-wrap">
              <select
                id="filter-employment-type"
                className="bezent-filter-select-control"
                value={draft.employmentType}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    employmentType: e.target.value as EmploymentType,
                  }))
                }
              >
                <option value="">All types</option>
                <option value="full_time">Full Time</option>
                <option value="part_time">Part Time</option>
                <option value="contract">Contract</option>
                <option value="intern">Intern</option>
              </select>
              <span className="bezent-filter-select-chevron">
                <BezentIcon name="chevronDown" size={16} />
              </span>
            </div>
          </div>

          <div className="bezent-filter-form-group">
            <label className="bezent-filter-label" htmlFor="filter-status">
              Case Status
            </label>
            <div className="bezent-filter-select-wrap">
              <select
                id="filter-status"
                className="bezent-filter-select-control"
                value={draft.status}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    status: e.target.value as OnboardingStatus,
                  }))
                }
              >
                <option value="">All statuses</option>
                <option value="active">Active</option>
                <option value="draft">Draft</option>
                <option value="withdrawn">Withdrawn</option>
                <option value="completed">Completed</option>
              </select>
              <span className="bezent-filter-select-chevron">
                <BezentIcon name="chevronDown" size={16} />
              </span>
            </div>
          </div>
        </div>

        {/* Row 3: Joining Date From | Joining Date To */}
        <div className="bezent-filter-dates-grid">
          <div className="bezent-filter-form-group">
            <label className="bezent-filter-label">Joining Date From</label>
            <LocaleDatePicker
              ariaLabel="Joining Date From"
              placeholder="From date"
              value={draft.joiningDateFrom}
              onChange={(val) => setDraft((prev) => ({ ...prev, joiningDateFrom: val }))}
            />
          </div>
          <div className="bezent-filter-form-group">
            <label className="bezent-filter-label">Joining Date To</label>
            <LocaleDatePicker
              ariaLabel="Joining Date To"
              placeholder="To date"
              value={draft.joiningDateTo}
              onChange={(val) => setDraft((prev) => ({ ...prev, joiningDateTo: val }))}
            />
          </div>
        </div>

        {/* Row 4: Assigned HR (full width) */}
        <div className="bezent-filter-form-group--full">
          <label className="bezent-filter-label" htmlFor="filter-assigned-hr">
            Assigned HR
          </label>
          <input
            id="filter-assigned-hr"
            type="text"
            className="bezent-filter-select-control"
            placeholder="Filter by HR representative name..."
            value={draft.assignedHr}
            onChange={(e) => setDraft((prev) => ({ ...prev, assignedHr: e.target.value }))}
          />
        </div>
      </div>

      {/* 3. Footer Actions */}
      <div className="bezent-filter-panel__footer-compact">
        <button type="button" className="bezent-filter-panel__clear-btn" onClick={handleClearDraft}>
          Reset
        </button>
        <div className="bezent-filter-panel__footer-actions">
          <button
            type="button"
            className="bezent-btn bezent-btn--outline bezent-btn--pill bezent-btn--md"
            onClick={onClose}
          >
            Close
          </button>
          <button
            type="button"
            className="bezent-btn bezent-btn--primary bezent-btn--pill bezent-btn--md"
            onClick={handleApply}
          >
            Apply Filters
          </button>
        </div>
      </div>
    </div>
  );
};
