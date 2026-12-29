import React, { useEffect, useRef, useState } from 'react';
import { BezentIcon } from '../../../../../design-system/icons';
import type { TemplateBlockType } from '../types';
import { getPaletteForMode } from './templateCompiler';
import { StudioIcon } from './StudioIcons';
import { BLOCK_TYPE_META } from './studioBrandHelpers';

interface AddContentMenuProps {
  mode: 'email' | 'letter';
  insertIndex: number;
  variant: 'between' | 'end' | 'empty';
  onInsert: (type: TemplateBlockType, index: number) => void;
}

export function AddContentMenu({ mode, insertIndex, variant, onInsert }: AddContentMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const palette = getPaletteForMode(mode);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onMouseDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const handleChoose = (type: TemplateBlockType) => {
    setOpen(false);
    onInsert(type, insertIndex);
  };

  return (
    <div
      ref={rootRef}
      className={`bezent-studio-inserter bezent-studio-inserter--${variant} ${open ? 'is-open' : ''}`}
      onClick={(e) => e.stopPropagation()}
    >
      {variant === 'empty' ? (
        <div className="bezent-studio-empty-state">
          <div className="bezent-studio-empty-state__title">Start writing or add a section</div>
          <p className="bezent-studio-empty-state__desc">
            Click below to insert a heading, paragraph, button, or company header.
          </p>
          <button
            type="button"
            className="bezent-studio-add-trigger bezent-studio-add-trigger--prominent"
            onClick={() => setOpen((prev) => !prev)}
          >
            <BezentIcon name="add" size={16} />
            <span>Add Content</span>
          </button>
        </div>
      ) : variant === 'end' ? (
        <button
          type="button"
          className="bezent-studio-add-trigger bezent-studio-add-trigger--end"
          onClick={() => setOpen((prev) => !prev)}
        >
          <BezentIcon name="add" size={15} />
          <span>Add Content</span>
        </button>
      ) : (
        <div className="bezent-studio-between-rail">
          <span className="bezent-studio-between-line" aria-hidden="true" />
          <button
            type="button"
            className="bezent-studio-add-trigger bezent-studio-add-trigger--between"
            onClick={() => setOpen((prev) => !prev)}
            title="Add Content here"
            aria-label="Add Content"
          >
            <BezentIcon name="add" size={14} />
            <span>Add Content</span>
          </button>
          <span className="bezent-studio-between-line" aria-hidden="true" />
        </div>
      )}

      {open && (
        <div
          className={`bezent-studio-add-menu ${variant === 'end' ? 'is-up' : ''}`}
          role="menu"
          aria-label="Choose content section"
        >
          <div className="bezent-studio-add-menu__header">Add Content</div>
          <div className="bezent-studio-add-menu__grid">
            {palette.map((item) => {
              const meta = BLOCK_TYPE_META[item.type];
              return (
                <button
                  key={item.type}
                  type="button"
                  role="menuitem"
                  className="bezent-studio-add-menu__item"
                  onClick={() => handleChoose(item.type)}
                >
                  <span className="bezent-studio-add-menu__icon">
                    <StudioIcon name={meta.icon} size={16} />
                  </span>
                  <span className="bezent-studio-add-menu__text">
                    <span className="bezent-studio-add-menu__label">{item.label}</span>
                    <span className="bezent-studio-add-menu__desc">{item.description}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
