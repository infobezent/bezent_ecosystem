import React, { useMemo, useState, useEffect, useRef } from 'react';
import { listDynamicFields, type DynamicFieldMeta } from './templateCompiler';

interface InsertFieldPopoverProps {
  isOpen: boolean;
  mergeTags?: string[];
  currentTag?: string | null;
  title?: string;
  onSelect: (field: DynamicFieldMeta) => void;
  onClose: () => void;
}

const CATEGORY_ORDER: readonly DynamicFieldMeta['category'][] = [
  'Recipient',
  'Role & Dates',
  'Company',
  'Links & Docs',
];

export function InsertFieldPopover({
  isOpen,
  mergeTags,
  currentTag,
  title = 'Insert Dynamic Field',
  onSelect,
  onClose,
}: InsertFieldPopoverProps) {
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const allFields = useMemo(() => listDynamicFields(mergeTags), [mergeTags]);

  const filteredGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = q
      ? allFields.filter(
          (f) =>
            f.label.toLowerCase().includes(q) ||
            f.description.toLowerCase().includes(q) ||
            f.key.toLowerCase().includes(q) ||
            f.sampleValue.toLowerCase().includes(q),
        )
      : allFields;

    return CATEGORY_ORDER.map((category) => ({
      category,
      items: matches.filter((m) => m.category === category),
    })).filter((g) => g.items.length > 0);
  }, [allFields, query]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      ref={rootRef}
      className="bezent-studio-field-popover"
      role="dialog"
      aria-label={title}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="bezent-studio-field-popover__head">
        <span className="bezent-studio-field-popover__title">{title}</span>
        <input
          ref={inputRef}
          type="search"
          className="bezent-studio-field-popover__search"
          placeholder="Search fields (e.g. name, date, link)..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="bezent-studio-field-popover__list">
        {filteredGroups.length === 0 ? (
          <div className="bezent-studio-field-popover__empty">
            No matching fields found for “{query}”.
          </div>
        ) : (
          filteredGroups.map((group) => (
            <div key={group.category} className="bezent-studio-field-popover__group">
              <div className="bezent-studio-field-popover__cat">{group.category}</div>
              {group.items.map((field) => {
                const isCurrent = currentTag === field.tag;
                return (
                  <button
                    key={field.key}
                    type="button"
                    className={`bezent-studio-field-popover__item ${isCurrent ? 'is-current' : ''}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => onSelect(field)}
                  >
                    <div className="bezent-studio-field-popover__item-top">
                      <span className="bezent-studio-field-popover__pill">{field.label}</span>
                      <span className="bezent-studio-field-popover__sample">
                        e.g. {field.sampleValue}
                      </span>
                    </div>
                    <div className="bezent-studio-field-popover__desc">{field.description}</div>
                  </button>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
