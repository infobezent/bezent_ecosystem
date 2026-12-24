import React, { useEffect, useRef, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { Input } from '../../../../../design-system/components';
import type { TemplateBlock } from '../types';
import { interpolateTemplateVars, sanitizeRichTextHtml } from './templateCompiler';

const BLOCK_TAG_LABELS: Record<TemplateBlock['type'], string> = {
  header: 'Header',
  heading: 'Heading',
  text: 'Paragraph',
  info_card: 'Info Card',
  button: 'Button',
  columns: 'Two Columns',
  image: 'Image',
  divider: 'Divider',
  spacer: 'Spacer',
  footer: 'Footer',
};

export interface CanvasBlockCardProps {
  block: TemplateBlock;
  index: number;
  total: number;
  isSelected: boolean;
  sampleMode: boolean;
  companyName: string;
  companyLogoUrl?: string | null;
  showCompanyLogo: boolean;
  brandColorClass: string;
  onSelect: (id: string) => void;
  onChangeBlock?: (updated: TemplateBlock) => void;
  onMoveUp: (index: number) => void;
  onMoveDown: (index: number) => void;
  onDuplicate: (index: number) => void;
  onDelete: (id: string) => void;
}

export function CanvasBlockCard({
  block,
  index,
  total,
  isSelected,
  sampleMode,
  companyName,
  companyLogoUrl,
  showCompanyLogo,
  brandColorClass,
  onSelect,
  onChangeBlock,
  onMoveUp,
  onMoveDown,
  onDuplicate,
  onDelete,
}: CanvasBlockCardProps) {
  const { attributes, listeners, setNodeRef } = useSortable({ id: block.id });
  const [inlineEditing, setInlineEditing] = useState(false);
  const [draftText, setDraftText] = useState('');
  const [richFocused, setRichFocused] = useState(false);
  const richRef = useRef<HTMLDivElement>(null);

  const isRichBlock = block.type === 'text' || block.type === 'footer';

  useEffect(() => {
    if (!isRichBlock || richFocused || !richRef.current) return;
    const raw = block.content || '';
    const display = sampleMode ? interpolateTemplateVars(raw, companyName) : raw;
    const html = sanitizeRichTextHtml(display) || (block.type === 'text' ? 'Click to type...' : '');
    if (richRef.current.innerHTML !== html) {
      richRef.current.innerHTML = html;
    }
  }, [block.content, block.type, companyName, isRichBlock, richFocused, sampleMode]);

  const handleRichFocus = () => {
    setRichFocused(true);
    onSelect(block.id);
    if (richRef.current) {
      richRef.current.innerHTML = sanitizeRichTextHtml(block.content || '');
    }
  };

  const handleRichBlur = () => {
    setRichFocused(false);
    if (!richRef.current || !onChangeBlock) return;
    const cleaned = sanitizeRichTextHtml(richRef.current.innerHTML);
    if (cleaned !== sanitizeRichTextHtml(block.content || '')) {
      onChangeBlock({ ...block, content: cleaned });
    }
  };

  const applyRichCommand = (command: 'bold' | 'italic' | 'underline' | 'strikeThrough') => {
    if (!richRef.current) return;
    if (document.activeElement !== richRef.current) {
      richRef.current.focus();
    }
    document.execCommand(command, false);
    if (onChangeBlock) {
      const cleaned = sanitizeRichTextHtml(richRef.current.innerHTML);
      onChangeBlock({ ...block, content: cleaned });
    }
  };

  const startInlineEdit = () => {
    if (!onChangeBlock || block.type !== 'heading') return;
    setDraftText(block.content || '');
    setInlineEditing(true);
  };

  const commitInlineEdit = () => {
    setInlineEditing(false);
    if (onChangeBlock && draftText !== (block.content || '')) {
      onChangeBlock({ ...block, content: draftText });
    }
  };

  const renderText = (raw?: string) => {
    if (!raw) return '';
    return sampleMode ? interpolateTemplateVars(raw, companyName) : raw;
  };

  const padClass =
    block.padding === 'compact'
      ? 'is-pad-compact'
      : block.padding === 'spacious'
        ? 'is-pad-spacious'
        : '';
  const alignClass =
    block.align === 'center'
      ? 'is-align-center'
      : block.align === 'right'
        ? 'is-align-right'
        : 'is-align-left';
  const sizeClass =
    block.textSize === 'sm' ? 'is-size-sm' : block.textSize === 'lg' ? 'is-size-lg' : '';
  const colorClass =
    block.textColor === '#13233d'
      ? 'is-color-navy'
      : block.textColor === '#1b5cc4'
        ? 'is-color-blue'
        : block.textColor === '#64748b'
          ? 'is-color-muted'
          : '';

  const renderContent = () => {
    switch (block.type) {
      case 'header': {
        const displayLogo = (block.showLogo ?? showCompanyLogo) && companyLogoUrl;
        return (
          <div className={`bezent-studio-header-preview ${brandColorClass} ${alignClass}`}>
            {displayLogo && (
              <div className="bezent-studio-header-preview__logo-wrap">
                <img
                  src={companyLogoUrl}
                  alt={companyName}
                  className="bezent-studio-header-preview__logo"
                />
              </div>
            )}
            <div className="bezent-studio-header-preview__title">
              {renderText(block.title || '{{company_name}}')}
            </div>
            {block.subtitle && (
              <div className="bezent-studio-header-preview__sub">{renderText(block.subtitle)}</div>
            )}
          </div>
        );
      }

      case 'heading': {
        const headingClass =
          block.level === 'h1'
            ? 'bezent-studio-heading--h1'
            : block.level === 'h3'
              ? 'bezent-studio-heading--h3'
              : 'bezent-studio-heading--h2';
        return (
          <div className={`bezent-studio-block__body ${padClass} ${alignClass}`}>
            {inlineEditing ? (
              <Input
                autoFocus
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                onBlur={commitInlineEdit}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitInlineEdit();
                  if (e.key === 'Escape') setInlineEditing(false);
                }}
              />
            ) : (
              <div className={headingClass}>{renderText(block.content) || 'Heading'}</div>
            )}
          </div>
        );
      }

      case 'text':
        return (
          <div className={`bezent-studio-block__body ${padClass} ${alignClass}`}>
            <div
              ref={richRef}
              contentEditable={Boolean(onChangeBlock)}
              suppressContentEditableWarning
              className={`bezent-studio-paragraph bezent-studio-wysiwyg ${sizeClass} ${colorClass}`}
              onFocus={handleRichFocus}
              onBlur={handleRichBlur}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(block.id);
              }}
            />
          </div>
        );

      case 'info_card':
        return (
          <div className={`bezent-studio-block__body ${padClass}`}>
            <div className="bezent-studio-infocard">
              {block.cardTitle && (
                <div className={`bezent-studio-infocard__title ${brandColorClass}`}>
                  {renderText(block.cardTitle)}
                </div>
              )}
              {(block.rows ?? []).map((row) => (
                <div key={row.id} className="bezent-studio-infocard__row">
                  <span className="bezent-studio-infocard__label">{renderText(row.label)}</span>
                  <span className="bezent-studio-infocard__value">{renderText(row.value)}</span>
                </div>
              ))}
            </div>
          </div>
        );

      case 'button':
        return (
          <div className={`bezent-studio-block__body ${padClass} ${alignClass}`}>
            <span
              className={`bezent-studio-cta ${brandColorClass} ${
                block.buttonVariant === 'outline' ? 'is-outline' : ''
              }`}
            >
              {renderText(block.buttonLabel || 'Open Portal')}
            </span>
          </div>
        );

      case 'columns':
        return (
          <div className={`bezent-studio-block__body ${padClass}`}>
            <div className="bezent-studio-columns">
              <div className="bezent-studio-col-box">{renderText(block.leftContent)}</div>
              <div className="bezent-studio-col-box">{renderText(block.rightContent)}</div>
            </div>
          </div>
        );

      case 'image':
        return (
          <div className={`bezent-studio-block__body ${padClass} ${alignClass}`}>
            {block.imageUrl ? (
              <img
                src={block.imageUrl}
                alt={block.imageAlt || 'Template banner'}
                className="bezent-email-brand-logo"
              />
            ) : (
              <div className="bezent-studio-spacer">Image block — add URL in right inspector</div>
            )}
          </div>
        );

      case 'divider':
        return (
          <div className={`bezent-studio-block__body ${padClass}`}>
            <hr className="bezent-studio-divider" />
          </div>
        );

      case 'spacer':
        return (
          <div className="bezent-studio-block__body is-pad-compact">
            <div className="bezent-studio-spacer">{`Spacer (${block.spacerHeight ?? 20}px)`}</div>
          </div>
        );

      case 'footer':
        return (
          <div className={`bezent-studio-footer-preview ${padClass} ${alignClass}`}>
            <div
              ref={richRef}
              contentEditable={Boolean(onChangeBlock)}
              suppressContentEditableWarning
              className="bezent-studio-wysiwyg"
              onFocus={handleRichFocus}
              onBlur={handleRichBlur}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(block.id);
              }}
            />
          </div>
        );
    }
  };

  return (
    <div
      ref={setNodeRef}
      className={`bezent-studio-block ${isSelected ? 'is-selected' : ''}`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(block.id);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onSelect(block.id);
        startInlineEdit();
      }}
      role="region"
      aria-label={`${block.type} block`}
    >
      {isSelected && (
        <div className="bezent-studio-block__toolbar">
          <span className="bezent-studio-block__tag">{BLOCK_TAG_LABELS[block.type]}</span>
          <span className="bezent-studio-block__toolspacer" aria-hidden="true" />
          {isRichBlock && (
            <>
              <button
                type="button"
                className="bezent-studio-block__toolbtn bezent-studio-block__toolbtn--fmt"
                title="Bold (Ctrl+B)"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  applyRichCommand('bold');
                }}
              >
                <strong>B</strong>
              </button>
              <button
                type="button"
                className="bezent-studio-block__toolbtn bezent-studio-block__toolbtn--fmt"
                title="Italic (Ctrl+I)"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  applyRichCommand('italic');
                }}
              >
                <em>I</em>
              </button>
              <button
                type="button"
                className="bezent-studio-block__toolbtn bezent-studio-block__toolbtn--fmt"
                title="Underline (Ctrl+U)"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  applyRichCommand('underline');
                }}
              >
                <u>U</u>
              </button>
              <button
                type="button"
                className="bezent-studio-block__toolbtn bezent-studio-block__toolbtn--fmt"
                title="Strikethrough"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  applyRichCommand('strikeThrough');
                }}
              >
                <s>S</s>
              </button>
              <span className="bezent-studio-block__toolsep" aria-hidden="true" />
            </>
          )}
          <button
            type="button"
            className="bezent-studio-block__toolbtn"
            aria-label="Drag block"
            {...attributes}
            {...listeners}
          >
            ⋮⋮
          </button>
          <button
            type="button"
            className="bezent-studio-block__toolbtn"
            disabled={index === 0}
            onClick={(e) => {
              e.stopPropagation();
              onMoveUp(index);
            }}
          >
            ↑
          </button>
          <button
            type="button"
            className="bezent-studio-block__toolbtn"
            disabled={index === total - 1}
            onClick={(e) => {
              e.stopPropagation();
              onMoveDown(index);
            }}
          >
            ↓
          </button>
          <button
            type="button"
            className="bezent-studio-block__toolbtn"
            onClick={(e) => {
              e.stopPropagation();
              onDuplicate(index);
            }}
          >
            Duplicate
          </button>
          <button
            type="button"
            className="bezent-studio-block__toolbtn"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(block.id);
            }}
          >
            Delete
          </button>
        </div>
      )}
      {renderContent()}
    </div>
  );
}
