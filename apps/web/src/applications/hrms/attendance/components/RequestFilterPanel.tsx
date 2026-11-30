import React, { useState, useEffect, useRef } from 'react';
import { Button } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';

export type RequestFilterValues = Record<string, string>;

export interface RequestFilterField {
  key: string;
  label: string;
  hint?: string;
  options: Array<{ value: string; label: string }>;
}

export interface RequestFilterDateRange {
  label: string;
  fromKey: string;
  toKey: string;
}

export interface RequestFilterChip {
  key: string;
  label: string;
  isDateRange?: boolean;
}

/** Number of filters that differ from their empty/default value (a date range counts once). */
export function countActiveRequestFilters(
  values: RequestFilterValues,
  defaults: RequestFilterValues,
  dateRange?: RequestFilterDateRange,
): number {
  let count = 0;
  for (const key of Object.keys(defaults)) {
    if (dateRange && (key === dateRange.fromKey || key === dateRange.toKey)) continue;
    if ((values[key] ?? defaults[key]) !== defaults[key]) count += 1;
  }
  if (dateRange && (values[dateRange.fromKey] || values[dateRange.toKey])) count += 1;
  return count;
}

/** Builds active removable chip metadata for the shared RequestFilterPanel state. */
export function buildRequestFilterChips(
  fields: RequestFilterField[],
  values: RequestFilterValues,
  defaults: RequestFilterValues,
  dateRange?: RequestFilterDateRange,
): RequestFilterChip[] {
  const chips: RequestFilterChip[] = [];
  for (const field of fields) {
    const val = values[field.key] ?? defaults[field.key];
    if (val && val !== defaults[field.key]) {
      const optLabel = field.options.find((o) => o.value === val)?.label ?? val;
      chips.push({ key: field.key, label: `${field.label}: ${optLabel}` });
    }
  }
  if (dateRange) {
    const fromVal = values[dateRange.fromKey];
    const toVal = values[dateRange.toKey];
    if (fromVal || toVal) {
      const rangeLabel =
        fromVal && toVal
          ? `${fromVal} to ${toVal}`
          : fromVal
            ? `From ${fromVal}`
            : `Until ${toVal}`;
      chips.push({
        key: dateRange.fromKey,
        label: `${dateRange.label}: ${rangeLabel}`,
        isDateRange: true,
      });
    }
  }
  return chips;
}

interface RequestFilterPanelProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  fields: RequestFilterField[];
  dateRange?: RequestFilterDateRange;
  appliedValues: RequestFilterValues;
  defaults: RequestFilterValues;
  onApply: (values: RequestFilterValues) => void;
}

/**
 * Right-side push filter drawer shared by Attendance request pages (Daily/Monthly/Punch Logs pattern).
 */
export const RequestFilterPanel: React.FC<RequestFilterPanelProps> = ({
  isOpen,
  onClose,
  title,
  fields,
  dateRange,
  appliedValues,
  defaults,
  onApply,
}) => {
  const [draft, setDraft] = useState<RequestFilterValues>(appliedValues);
  const drawerRef = useRef<HTMLElement>(null);

  // Start from the applied filters every time the drawer opens
  useEffect(() => {
    if (isOpen) setDraft(appliedValues);
  }, [isOpen, appliedValues]);

  // Escape key closes the drawer
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeCount = countActiveRequestFilters(draft, defaults, dateRange);

  const handleApply = () => {
    onApply(draft);
    onClose();
  };

  return (
    <aside
      ref={drawerRef}
      className="bezent-att-filter-drawer"
      aria-label={title}
      data-testid="request-filter-drawer"
      role="dialog"
      aria-modal="false"
    >
      {/* Sticky Header */}
      <div className="bezent-att-filter-drawer__header">
        <div className="bezent-att-filter-drawer__title">
          <BezentIcon name="filter" size={16} />
          <span>{title}</span>
          {activeCount > 0 && (
            <span className="bezent-att-filter-drawer__badge">{activeCount} Active</span>
          )}
        </div>
        <div className="bezent-att-filter-drawer__header-actions">
          <button
            type="button"
            className="bezent-att-filter-drawer__reset-btn"
            onClick={() => setDraft({ ...defaults })}
            disabled={activeCount === 0}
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
        {fields.map((field) => (
          <div className="bezent-filter-form-group" key={field.key}>
            <div className="bezent-filter-label-row">
              <label className="bezent-filter-label" htmlFor={`req-filter-${field.key}`}>
                {field.label}
              </label>
              {field.hint && <span className="bezent-filter-label-hint">{field.hint}</span>}
            </div>
            <div className="bezent-filter-select-wrap">
              <select
                id={`req-filter-${field.key}`}
                className="bezent-filter-select-control"
                value={draft[field.key] ?? defaults[field.key]}
                onChange={(e) => {
                  const val = e.target.value;
                  setDraft((prev) => ({ ...prev, [field.key]: val }));
                }}
              >
                {field.options.map((o) => (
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
        ))}

        {dateRange && (
          <div className="bezent-filter-form-group">
            <div className="bezent-filter-label-row">
              <span className="bezent-filter-label">{dateRange.label}</span>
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
                  aria-label={`${dateRange.label} from`}
                  value={draft[dateRange.fromKey] ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraft((prev) => ({ ...prev, [dateRange.fromKey]: val }));
                  }}
                />
              </div>
              <div className="bezent-filter-date-field">
                <span className="bezent-filter-date-icon">
                  <BezentIcon name="calendar" size={14} />
                </span>
                <input
                  type="date"
                  className="bezent-filter-date-native-input"
                  aria-label={`${dateRange.label} to`}
                  value={draft[dateRange.toKey] ?? ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setDraft((prev) => ({ ...prev, [dateRange.toKey]: val }));
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Sticky Footer */}
      <div className="bezent-att-filter-drawer__footer">
        <Button
          type="button"
          variant="outline"
          size="md"
          className="bezent-att-filter-drawer__clear-btn"
          onClick={() => setDraft({ ...defaults })}
          disabled={activeCount === 0}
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
          {activeCount > 0 ? `Apply Filters (${activeCount})` : 'Apply Filters'}
        </Button>
      </div>
    </aside>
  );
};
