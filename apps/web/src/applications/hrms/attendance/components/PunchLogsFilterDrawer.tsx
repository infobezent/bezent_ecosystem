import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { AttendanceMultiSelectField } from './AttendanceMultiSelectField';
import {
  EMPTY_PUNCH_LOGS_FILTERS,
  PUNCH_DIRECTION_OPTIONS,
  PUNCH_RESULT_OPTIONS,
  PUNCH_SOURCE_OPTIONS,
  countActivePunchLogsFilters,
  type PunchLogsFilterState,
} from '../utils/punchLogsFilters';

export interface PunchLogsFilterDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  appliedFilters: PunchLogsFilterState;
  onApply: (nextFilters: PunchLogsFilterState) => void;
  departments: Array<{ id: string; name: string }>;
  workLocations: Array<{ id: string; name: string }>;
  knownDevices: string[];
}

export const PunchLogsFilterDrawer: React.FC<PunchLogsFilterDrawerProps> = ({
  isOpen,
  onClose,
  appliedFilters,
  onApply,
  departments,
  workLocations,
  knownDevices,
}) => {
  const [draft, setDraft] = useState<PunchLogsFilterState>(appliedFilters);
  const drawerRef = useRef<HTMLElement>(null);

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
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const activeDraftCount = useMemo(() => countActivePunchLogsFilters(draft), [draft]);

  if (!isOpen) return null;

  const departmentOptions = departments.map((d) => ({ value: d.id, label: d.name }));
  const locationOptions = workLocations.map((l) => ({ value: l.id, label: l.name }));

  const handleApply = () => {
    onApply(draft);
    onClose();
  };

  return (
    <aside
      ref={drawerRef}
      className="bezent-att-filter-drawer"
      aria-label="Filter Punch Logs"
      data-testid="punch-logs-filter-drawer"
      role="dialog"
      aria-modal="false"
    >
      {/* Sticky Header */}
      <div className="bezent-att-filter-drawer__header">
        <div className="bezent-att-filter-drawer__title">
          <BezentIcon name="filter" size={16} />
          <span>Filter Punch Logs</span>
          {activeDraftCount > 0 && (
            <span className="bezent-att-filter-drawer__badge">{activeDraftCount} Active</span>
          )}
        </div>
        <div className="bezent-att-filter-drawer__header-actions">
          <button
            type="button"
            className="bezent-att-filter-drawer__reset-btn"
            onClick={() => setDraft(EMPTY_PUNCH_LOGS_FILTERS)}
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

      {/* Scrollable Filter Sections */}
      <div className="bezent-att-filter-drawer__body">
        <AttendanceMultiSelectField
          id="punch-filter-department"
          label="Department"
          categoryHint="Organization"
          placeholder="All departments"
          options={departmentOptions}
          selectedValues={draft.departmentIds}
          onChange={(vals) => setDraft((prev) => ({ ...prev, departmentIds: vals }))}
        />

        <AttendanceMultiSelectField
          id="punch-filter-location"
          label="Work Location"
          categoryHint="Geofence"
          placeholder="All locations"
          options={locationOptions}
          selectedValues={draft.locationIds}
          onChange={(vals) => setDraft((prev) => ({ ...prev, locationIds: vals }))}
        />

        <AttendanceMultiSelectField
          id="punch-filter-source"
          label="Source"
          categoryHint="Capture Channel"
          placeholder="All sources"
          options={PUNCH_SOURCE_OPTIONS}
          selectedValues={draft.sources}
          onChange={(vals) => setDraft((prev) => ({ ...prev, sources: vals }))}
        />

        <AttendanceMultiSelectField
          id="punch-filter-direction"
          label="Direction"
          categoryHint="Punch Type"
          placeholder="All directions"
          options={PUNCH_DIRECTION_OPTIONS}
          selectedValues={draft.directions}
          onChange={(vals) => setDraft((prev) => ({ ...prev, directions: vals }))}
        />

        <AttendanceMultiSelectField
          id="punch-filter-result"
          label="Result"
          categoryHint="Validation"
          placeholder="All results"
          options={PUNCH_RESULT_OPTIONS}
          selectedValues={draft.results}
          onChange={(vals) => setDraft((prev) => ({ ...prev, results: vals }))}
        />

        <div className="bezent-filter-form-group">
          <div className="bezent-filter-label-row">
            <label className="bezent-filter-label" htmlFor="punch-filter-device">
              Device
            </label>
            <span className="bezent-filter-label-hint">Terminal</span>
          </div>
          <div className="bezent-filter-select-wrap">
            <select
              id="punch-filter-device"
              className="bezent-filter-select-control"
              value={draft.device}
              onChange={(e) => setDraft((prev) => ({ ...prev, device: e.target.value }))}
            >
              <option value="">All Devices</option>
              {knownDevices.map((dev) => (
                <option key={dev} value={dev}>
                  {dev}
                </option>
              ))}
            </select>
            <span className="bezent-filter-select-chevron">
              <BezentIcon name="chevronDown" size={16} />
            </span>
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
          onClick={() => setDraft(EMPTY_PUNCH_LOGS_FILTERS)}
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

export default PunchLogsFilterDrawer;
