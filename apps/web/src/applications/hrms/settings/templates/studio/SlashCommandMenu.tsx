import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { TemplateBlockType } from '../types';
import { StudioIcon } from './StudioIcons';
import { BLOCK_TYPE_META } from './studioBrandHelpers';
import { getPaletteForMode, listDynamicFields, type DynamicFieldMeta } from './templateCompiler';

interface SlashCommandMenuProps {
  isOpen: boolean;
  mode: 'email' | 'letter';
  mergeTags?: string[];
  onInsertBlock: (type: TemplateBlockType) => void;
  onInsertField: (field: DynamicFieldMeta) => void;
  onClose: () => void;
}

type SlashItem =
  | { kind: 'block'; type: TemplateBlockType; label: string; desc: string }
  | { kind: 'field'; field: DynamicFieldMeta };

export function SlashCommandMenu({
  isOpen,
  mode,
  mergeTags,
  onInsertBlock,
  onInsertField,
  onClose,
}: SlashCommandMenuProps) {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const items = useMemo<SlashItem[]>(() => {
    const q = query.trim().toLowerCase();
    const blockItems: SlashItem[] = getPaletteForMode(mode)
      .filter(
        (b) => !q || b.label.toLowerCase().includes(q) || b.description.toLowerCase().includes(q),
      )
      .map((b) => ({
        kind: 'block',
        type: b.type,
        label: b.label,
        desc: b.description,
      }));

    const fieldItems: SlashItem[] = listDynamicFields(mergeTags)
      .filter(
        (f) =>
          !q ||
          f.label.toLowerCase().includes(q) ||
          f.description.toLowerCase().includes(q) ||
          f.sampleValue.toLowerCase().includes(q),
      )
      .slice(0, q ? 12 : 6)
      .map((field) => ({ kind: 'field', field }));

    return [...blockItems, ...fieldItems];
  }, [mode, mergeTags, query]);

  useEffect(() => {
    if (!isOpen) {
      setQuery('');
      setActiveIdx(0);
      return;
    }
    const timer = window.setTimeout(() => inputRef.current?.focus(), 10);
    const onDocDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('mousedown', onDocDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!isOpen) return null;

  const choose = (item: SlashItem) => {
    if (item.kind === 'block') {
      onInsertBlock(item.type);
    } else {
      onInsertField(item.field);
    }
  };

  return (
    <div
      ref={rootRef}
      className="bezent-studio-slash-menu"
      role="dialog"
      aria-label="Quick insert menu"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="bezent-studio-slash-menu__head">
        <span className="bezent-studio-slash-menu__badge">/</span>
        <input
          ref={inputRef}
          type="text"
          className="bezent-studio-slash-menu__input"
          placeholder="Type to filter blocks or dynamic fields..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              onClose();
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActiveIdx((i) => (items.length ? (i + 1) % items.length : 0));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActiveIdx((i) => (items.length ? (i - 1 + items.length) % items.length : 0));
            } else if (e.key === 'Enter' && items[activeIdx]) {
              e.preventDefault();
              choose(items[activeIdx]);
            }
          }}
        />
      </div>

      <div className="bezent-studio-slash-menu__list">
        {items.length === 0 ? (
          <div className="bezent-studio-field-popover__empty">
            No matching blocks or fields for “{query}”.
          </div>
        ) : (
          items.map((item, idx) => {
            const selected = idx === activeIdx;
            if (item.kind === 'block') {
              const meta = BLOCK_TYPE_META[item.type];
              return (
                <button
                  key={`blk-${item.type}`}
                  type="button"
                  className={`bezent-studio-slash-menu__item ${selected ? 'is-active' : ''}`}
                  onMouseEnter={() => setActiveIdx(idx)}
                  onClick={() => choose(item)}
                >
                  <span className="bezent-studio-add-menu__icon">
                    <StudioIcon name={meta.icon} size={15} />
                  </span>
                  <span className="bezent-studio-slash-menu__text">
                    <span className="bezent-studio-add-menu__label">{item.label}</span>
                    <span className="bezent-studio-add-menu__desc">{item.desc}</span>
                  </span>
                </button>
              );
            }
            return (
              <button
                key={`fld-${item.field.key}`}
                type="button"
                className={`bezent-studio-slash-menu__item ${selected ? 'is-active' : ''}`}
                onMouseEnter={() => setActiveIdx(idx)}
                onClick={() => choose(item)}
              >
                <span className="bezent-studio-add-menu__icon">
                  <StudioIcon name="field" size={14} />
                </span>
                <span className="bezent-studio-slash-menu__text">
                  <span className="bezent-studio-add-menu__label">Field: {item.field.label}</span>
                  <span className="bezent-studio-add-menu__desc">
                    Sample: {item.field.sampleValue}
                  </span>
                </span>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
