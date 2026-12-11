import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BezentIcon } from '../../../../design-system/icons';

export interface MultiSelectCheckboxOption {
  value: string;
  label: string;
}

export interface AttendanceMultiSelectFieldProps {
  id: string;
  label: string;
  categoryHint?: string;
  placeholder?: string;
  options: MultiSelectCheckboxOption[];
  selectedValues: string[];
  onChange: (nextValues: string[]) => void;
}

export const AttendanceMultiSelectField: React.FC<AttendanceMultiSelectFieldProps> = ({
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

  const handleSelectAllFiltered = () => {
    const allFiltered = filteredOptions.map((o) => o.value);
    onChange(Array.from(new Set([...selectedValues, ...allFiltered])));
  };

  const summaryText =
    selectedValues.length === 0
      ? placeholder
      : selectedValues.length === 1
        ? options.find((o) => o.value === selectedValues[0])?.label || '1 selected'
        : `${selectedValues.length} selected`;

  return (
    <div className="bezent-att-multiselect" id={`field-${id}`} ref={containerRef}>
      <div className="bezent-att-multiselect__label-row">
        <label htmlFor={`trigger-${id}`} className="bezent-att-multiselect__label">
          {label}
        </label>
        {categoryHint && <span className="bezent-att-multiselect__hint">{categoryHint}</span>}
      </div>

      <button
        id={`trigger-${id}`}
        type="button"
        className="bezent-att-multiselect__trigger"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        aria-haspopup="listbox"
        aria-label={`${label}: ${summaryText}`}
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
              onClick={handleSelectAllFiltered}
            >
              Select all
            </button>
            <button
              type="button"
              className="bezent-att-multiselect__action-link"
              onClick={() => onChange([])}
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

export default AttendanceMultiSelectField;
