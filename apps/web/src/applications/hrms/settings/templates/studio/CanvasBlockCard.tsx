import React, { useEffect, useRef, useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { BezentIcon } from '../../../../../design-system/icons';
import type { DropLocation } from './templateCompiler';
import type { TemplateBlock, TemplateBlockType } from '../types';
import { ChipRichEditor } from './ChipRichEditor';
import { StudioIcon } from './StudioIcons';
import {
  BLOCK_TYPE_META,
  BRAND_CLASS_MAP,
  getButtonTextClass,
  getEmailFontStack,
  getFontFamilyClass,
  getImageWidthClass,
  getSectionBgClass,
  getSpacerHeightClass,
  useDynamicCssVars,
} from './studioBrandHelpers';
import {
  canNestInside,
  ensureColumnsInitialized,
  getPaletteForMode,
  nextBlockId,
} from './templateCompiler';

export interface CanvasBlockCardProps {
  block: TemplateBlock;
  mode: 'email' | 'letter';
  brandColor: string;
  companyName: string;
  companyLogoUrl?: string | null;
  showCompanyLogo: boolean;
  selectedIds: string[];
  justCreatedId?: string | null;
  location: DropLocation;
  isFirst: boolean;
  isLast: boolean;
  hasClipboard: boolean;
  onSelect: (blockId: string, additive?: boolean) => void;
  onOpenSettings: (blockId: string) => void;
  onInsertBlockAt: (
    type: TemplateBlockType,
    loc: DropLocation,
    overrides?: Record<string, unknown>,
  ) => void;
  onInsertBuiltAt: (built: TemplateBlock, loc: DropLocation) => void;
  onMoveBlockTo: (sourceId: string, loc: DropLocation) => void;
  onDropFiles?: (files: FileList, loc: DropLocation, replaceTargetBlock?: TemplateBlock) => void;
  onEnterSplit?: (loc: DropLocation) => void;
  onEmptyBackspace?: (blockId: string) => void;
  onChangeBlock: (blockId: string, updated: TemplateBlock, coalesce?: boolean) => void;
  onMoveStep: (blockId: string, delta: -1 | 1) => void;
  onDuplicate: (blockId: string) => void;
  onCopy: (blockId: string) => void;
  onPasteBelow: (loc: DropLocation) => void;
  onToggleLock: (blockId: string) => void;
  onSaveReusable: (block: TemplateBlock) => void;
  onDelete: (blockId: string) => void;
}

export function CanvasBlockCard({
  block,
  mode,
  brandColor,
  companyName,
  companyLogoUrl,
  showCompanyLogo,
  selectedIds,
  justCreatedId,
  location,
  isFirst,
  isLast,
  hasClipboard,
  onSelect,
  onOpenSettings,
  onInsertBlockAt,
  onInsertBuiltAt,
  onMoveBlockTo,
  onDropFiles,
  onEnterSplit,
  onEmptyBackspace,
  onChangeBlock,
  onMoveStep,
  onDuplicate,
  onCopy,
  onPasteBelow,
  onToggleLock,
  onSaveReusable,
  onDelete,
}: CanvasBlockCardProps) {
  const isSelected = selectedIds.includes(block.id);
  const autoFocusOnMount = justCreatedId === block.id;
  const isNested = Boolean(location.parentId);

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: block.id,
    disabled: Boolean(block.locked) || isNested,
  });

  const blockNodeRef = useRef<HTMLDivElement | null>(null);
  const dropFileInputRef = useRef<HTMLInputElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const [dropPos, setDropPos] = useState<'before' | 'after' | null>(null);
  const [gutterMenu, setGutterMenu] = useState<'actions' | 'add' | null>(null);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);

  const dragClass = isDragging
    ? 'is-dragging'
    : transform && (transform.y !== 0 || transform.x !== 0)
      ? 'is-reordering'
      : '';

  useEffect(() => {
    const el = blockNodeRef.current;
    if (!el) return;
    if (transform && !isNested) {
      el.style.transform = `translate3d(${Math.round(transform.x)}px, ${Math.round(transform.y)}px, 0)`;
      el.style.transition = transition ?? '';
    } else {
      el.style.transform = '';
      el.style.transition = '';
    }
  }, [transform, transition, isNested]);

  const headerColor = block.headerColor || brandColor;
  const buttonColor = block.buttonColor || brandColor;
  const typo = block.typography;
  const sp = block.spacing;
  const br = block.border;

  useDynamicCssVars(blockNodeRef, {
    '--studio-custom-header': headerColor,
    '--studio-custom-brand': brandColor,
    '--studio-custom-btn': buttonColor,
    '--studio-custom-banner': block.bannerColor || brandColor,
    '--studio-icon-bg': block.iconColor || brandColor,
    '--studio-blk-bg': block.backgroundColor || undefined,
    '--studio-blk-color': typo?.color || block.textColor || undefined,
    '--studio-blk-font': typo?.fontFamily ? getEmailFontStack(typo.fontFamily) : undefined,
    '--studio-blk-size': typo?.fontSize ? `${typo.fontSize}px` : undefined,
    '--studio-blk-weight': typo?.fontWeight || undefined,
    '--studio-blk-lh': typo?.lineHeight ? String(typo.lineHeight) : undefined,
    '--studio-blk-ls': typo?.letterSpacing !== undefined ? `${typo.letterSpacing}px` : undefined,
    '--studio-blk-pt': sp?.paddingTop !== undefined ? `${sp.paddingTop}px` : undefined,
    '--studio-blk-pr': sp?.paddingRight !== undefined ? `${sp.paddingRight}px` : undefined,
    '--studio-blk-pb': sp?.paddingBottom !== undefined ? `${sp.paddingBottom}px` : undefined,
    '--studio-blk-pl': sp?.paddingLeft !== undefined ? `${sp.paddingLeft}px` : undefined,
    '--studio-blk-mt': sp?.marginTop !== undefined ? `${sp.marginTop}px` : undefined,
    '--studio-blk-mb': sp?.marginBottom !== undefined ? `${sp.marginBottom}px` : undefined,
    '--studio-blk-bw': br?.style && br.style !== 'none' && br.width ? `${br.width}px` : undefined,
    '--studio-blk-bs': br?.style && br.style !== 'none' ? br.style : undefined,
    '--studio-blk-bc': br?.color || undefined,
    '--studio-blk-rad': br?.radius !== undefined ? `${br.radius}px` : undefined,
    '--studio-blk-w': block.widthPercent ? `${block.widthPercent}%` : undefined,
    '--studio-img-w': block.imageWidth ? `${block.imageWidth}%` : undefined,
    '--studio-img-h': block.imageHeight ? `${block.imageHeight}px` : undefined,
    '--studio-img-fit': block.imageFit || undefined,
    '--studio-img-rad': block.imageRadius !== undefined ? `${block.imageRadius}px` : undefined,
    '--studio-spacer-h': block.spacerHeight ? `${block.spacerHeight}px` : undefined,
  });

  useEffect(() => {
    if (!gutterMenu && !contextMenuOpen) return;
    const onDocDown = (e: MouseEvent) => {
      if (gutterRef.current && !gutterRef.current.contains(e.target as Node)) {
        setGutterMenu(null);
      }
      setContextMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [gutterMenu, contextMenuOpen]);

  const handleDirectImageFile = (file?: File | null) => {
    if (!file) return;
    if (onDropFiles && typeof DataTransfer !== 'undefined') {
      const dt = new DataTransfer();
      dt.items.add(file);
      onDropFiles(dt.files, location, block);
      return;
    }
    if (!file.type.startsWith('image/') || file.size > 2 * 1024 * 1024) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        onChangeBlock(block.id, {
          ...block,
          imageUrl: reader.result,
          imageAlt: block.imageAlt || file.name.replace(/\.[^.]+$/, ''),
        });
      }
    };
    reader.readAsDataURL(file);
  };

  const focusInlineEditor = () => {
    if (block.locked) return;
    const editable = blockNodeRef.current?.querySelector(
      '[contenteditable="true"]',
    ) as HTMLElement | null;
    if (editable) {
      editable.focus();
      onSelect(block.id);
    } else {
      onOpenSettings(block.id);
    }
  };

  const startHorizontalResize = (e: React.MouseEvent, field: 'imageWidth' | 'widthPercent') => {
    if (block.locked) return;
    e.preventDefault();
    e.stopPropagation();
    const containerEl = blockNodeRef.current?.parentElement;
    const parentWidth = containerEl?.getBoundingClientRect().width || 560;
    const startX = e.clientX;
    const startPct =
      field === 'imageWidth'
        ? (block.imageWidth ?? (block.type === 'logo' ? 28 : 100))
        : (block.widthPercent ?? 100);
    const minPct = field === 'imageWidth' ? 15 : 35;

    const onMove = (ev: MouseEvent) => {
      const deltaPct = ((ev.clientX - startX) / parentWidth) * 100;
      const snapped = Math.max(minPct, Math.min(100, Math.round(startPct + deltaPct)));
      onChangeBlock(block.id, { ...block, [field]: snapped }, true);
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const handleDropDataOnLoc = (e: React.DragEvent, targetLoc: DropLocation) => {
    const moveId = e.dataTransfer.getData('application/x-bezent-move-id');
    if (moveId) {
      e.preventDefault();
      e.stopPropagation();
      onMoveBlockTo(moveId, targetLoc);
      return true;
    }
    const builtRaw = e.dataTransfer.getData('application/x-bezent-built');
    if (builtRaw) {
      try {
        const built = JSON.parse(builtRaw) as TemplateBlock;
        if (canNestInside(built.type, targetLoc.parentId)) {
          e.preventDefault();
          e.stopPropagation();
          onInsertBuiltAt(built, targetLoc);
        }
        return true;
      } catch {
        return false;
      }
    }
    const droppedType = e.dataTransfer.getData('application/x-bezent-block') as
      TemplateBlockType | '';
    if (droppedType) {
      if (!canNestInside(droppedType, targetLoc.parentId)) return true;
      e.preventDefault();
      e.stopPropagation();
      let overrides: Record<string, unknown> | undefined;
      const rawOverrides = e.dataTransfer.getData('application/x-bezent-overrides');
      if (rawOverrides) {
        try {
          overrides = JSON.parse(rawOverrides) as Record<string, unknown>;
        } catch {
          overrides = undefined;
        }
      }
      onInsertBlockAt(droppedType, targetLoc, overrides);
      return true;
    }
    return false;
  };

  const headerBrandClass = BRAND_CLASS_MAP[headerColor] ?? 'is-brand-custom';
  const brandClass = BRAND_CLASS_MAP[brandColor] ?? 'is-brand-custom';
  const buttonBrandClass = BRAND_CLASS_MAP[buttonColor] ?? 'is-brand-custom';
  const buttonTextClass = getButtonTextClass(block.buttonTextColor);

  const padClass = `is-pad-${block.padding ?? 'normal'}`;
  const alignClass = `is-align-${block.align ?? 'left'}`;
  const secBgClass = getSectionBgClass(block.backgroundColor);
  const fontClass = getFontFamilyClass(block.fontFamily);
  const textSizeClass = `is-size-${block.textSize ?? 'md'}`;
  const blockMeta = BLOCK_TYPE_META[block.type];
  const palette = getPaletteForMode(mode);

  const belowLoc: DropLocation = {
    parentId: location.parentId,
    colIndex: location.colIndex,
    index: location.index + 1,
  };

  const renderMenuItems = () => (
    <>
      <div className="bezent-studio-gutter-menu__title">
        {block.layerName?.trim() || blockMeta.label}
      </div>
      <button
        type="button"
        role="menuitem"
        className="bezent-studio-gutter-menu__item"
        disabled={Boolean(block.locked)}
        onClick={() => {
          setGutterMenu(null);
          setContextMenuOpen(false);
          focusInlineEditor();
        }}
      >
        <BezentIcon name="edit" size={14} />
        <span>Edit inline</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="bezent-studio-gutter-menu__item"
        onClick={() => {
          setGutterMenu(null);
          setContextMenuOpen(false);
          onOpenSettings(block.id);
        }}
      >
        <BezentIcon name="settings" size={14} />
        <span>Inspector settings</span>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={isFirst || Boolean(block.locked)}
        className="bezent-studio-gutter-menu__item"
        onClick={() => {
          setGutterMenu(null);
          setContextMenuOpen(false);
          onMoveStep(block.id, -1);
        }}
      >
        <BezentIcon name="chevronUp" size={14} />
        <span>Move up</span>
      </button>
      <button
        type="button"
        role="menuitem"
        disabled={isLast || Boolean(block.locked)}
        className="bezent-studio-gutter-menu__item"
        onClick={() => {
          setGutterMenu(null);
          setContextMenuOpen(false);
          onMoveStep(block.id, 1);
        }}
      >
        <BezentIcon name="chevronDown" size={14} />
        <span>Move down</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="bezent-studio-gutter-menu__item"
        onClick={() => {
          setGutterMenu(null);
          setContextMenuOpen(false);
          onCopy(block.id);
        }}
      >
        <StudioIcon name="copy" size={14} />
        <span>Copy</span>
      </button>
      {hasClipboard && (
        <button
          type="button"
          role="menuitem"
          className="bezent-studio-gutter-menu__item"
          onClick={() => {
            setGutterMenu(null);
            setContextMenuOpen(false);
            onPasteBelow(belowLoc);
          }}
        >
          <BezentIcon name="add" size={14} />
          <span>Paste below</span>
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        className="bezent-studio-gutter-menu__item"
        onClick={() => {
          setGutterMenu(null);
          setContextMenuOpen(false);
          onDuplicate(block.id);
        }}
      >
        <BezentIcon name="plus" size={14} />
        <span>Duplicate</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="bezent-studio-gutter-menu__item"
        onClick={() => {
          setGutterMenu(null);
          setContextMenuOpen(false);
          onToggleLock(block.id);
        }}
      >
        <StudioIcon name={block.locked ? 'unlock' : 'lock'} size={14} />
        <span>{block.locked ? 'Unlock' : 'Lock'}</span>
      </button>
      <button
        type="button"
        role="menuitem"
        className="bezent-studio-gutter-menu__item"
        onClick={() => {
          setGutterMenu(null);
          setContextMenuOpen(false);
          onSaveReusable(block);
        }}
      >
        <StudioIcon name="template" size={14} />
        <span>Save reusable block</span>
      </button>
      <div className="bezent-studio-gutter-menu__sep" />
      <button
        type="button"
        role="menuitem"
        disabled={Boolean(block.locked)}
        className="bezent-studio-gutter-menu__item is-danger"
        onClick={() => {
          setGutterMenu(null);
          setContextMenuOpen(false);
          onDelete(block.id);
        }}
      >
        <BezentIcon name="delete" size={14} />
        <span>Delete</span>
      </button>
    </>
  );

  const renderCanvaGutter = () => (
    <div
      ref={gutterRef}
      className={`bezent-studio-gutter-pill ${gutterMenu ? 'is-open' : ''}`.trim()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="bezent-studio-gutter-pill__btn bezent-studio-gutter-pill__drag"
        draggable={isNested && !block.locked}
        onDragStart={(e) => {
          if (!isNested || block.locked) return;
          e.dataTransfer.setData('application/x-bezent-move-id', block.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        title={block.locked ? `${blockMeta.label} is locked` : `Drag ${blockMeta.label}`}
        aria-label={`Drag ${blockMeta.label}`}
        disabled={Boolean(block.locked)}
        {...(!isNested ? attributes : {})}
        {...(!isNested ? listeners : {})}
      >
        <BezentIcon name="drag" size={14} />
      </button>
      <button
        type="button"
        className="bezent-studio-gutter-pill__btn"
        title="Add content below"
        aria-label="Add content below"
        onClick={() => setGutterMenu((m) => (m === 'add' ? null : 'add'))}
      >
        <BezentIcon name="add" size={14} />
      </button>
      <button
        type="button"
        className="bezent-studio-gutter-pill__btn"
        title={`Edit or configure ${blockMeta.label}`}
        aria-label={`Edit ${blockMeta.label}`}
        onClick={() => setGutterMenu((m) => (m === 'actions' ? null : 'actions'))}
      >
        <BezentIcon name="edit" size={13} />
      </button>

      {gutterMenu === 'actions' && (
        <div className="bezent-studio-gutter-menu" role="menu" aria-label="Section actions">
          {renderMenuItems()}
        </div>
      )}

      {gutterMenu === 'add' && (
        <div
          className="bezent-studio-gutter-menu bezent-studio-gutter-menu--add"
          role="menu"
          aria-label="Add content below"
        >
          <div className="bezent-studio-gutter-menu__title">Add Below</div>
          <div className="bezent-studio-flyout-grid">
            {palette
              .filter((item) => canNestInside(item.type, location.parentId))
              .slice(0, 10)
              .map((item) => {
                const meta = BLOCK_TYPE_META[item.type];
                return (
                  <button
                    key={item.type}
                    type="button"
                    role="menuitem"
                    className="bezent-studio-gutter-menu__item"
                    onClick={() => {
                      setGutterMenu(null);
                      onInsertBlockAt(item.type, belowLoc);
                    }}
                  >
                    <StudioIcon name={meta.icon} size={14} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
          </div>
        </div>
      )}
    </div>
  );

  const renderFloatingToolbar = () => {
    if (!isSelected) return null;
    return (
      <div
        className="bezent-studio-floating-actions"
        role="toolbar"
        aria-label="Element quick actions"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          className="bezent-studio-float-btn"
          title="Drag block into another column or container"
          aria-label="Move block across containers"
          draggable={!block.locked}
          onDragStart={(e) => {
            if (block.locked) return;
            e.dataTransfer.setData('application/x-bezent-move-id', block.id);
            e.dataTransfer.effectAllowed = 'move';
          }}
        >
          <BezentIcon name="drag" size={12} />
        </button>
        <button
          type="button"
          className="bezent-studio-float-btn"
          disabled={isFirst || Boolean(block.locked)}
          title="Move up"
          aria-label="Move up"
          onClick={() => onMoveStep(block.id, -1)}
        >
          <BezentIcon name="chevronUp" size={12} />
        </button>
        <button
          type="button"
          className="bezent-studio-float-btn"
          disabled={isLast || Boolean(block.locked)}
          title="Move down"
          aria-label="Move down"
          onClick={() => onMoveStep(block.id, 1)}
        >
          <BezentIcon name="chevronDown" size={12} />
        </button>
        <button
          type="button"
          className="bezent-studio-float-btn"
          title="Duplicate (Ctrl/Cmd+D)"
          aria-label="Duplicate"
          onClick={() => onDuplicate(block.id)}
        >
          <BezentIcon name="plus" size={12} />
        </button>
        <button
          type="button"
          className="bezent-studio-float-btn"
          title="Copy (Ctrl/Cmd+C)"
          aria-label="Copy"
          onClick={() => onCopy(block.id)}
        >
          <StudioIcon name="copy" size={12} />
        </button>
        <button
          type="button"
          className={`bezent-studio-float-btn ${block.locked ? 'is-locked' : ''}`}
          title={block.locked ? 'Unlock' : 'Lock'}
          aria-label={block.locked ? 'Unlock' : 'Lock'}
          onClick={() => onToggleLock(block.id)}
        >
          <StudioIcon name={block.locked ? 'unlock' : 'lock'} size={12} />
        </button>
        <button
          type="button"
          className="bezent-studio-float-btn"
          title="Inspector settings"
          aria-label="Settings"
          onClick={() => onOpenSettings(block.id)}
        >
          <BezentIcon name="settings" size={12} />
        </button>
        <button
          type="button"
          className="bezent-studio-float-btn is-danger"
          disabled={Boolean(block.locked)}
          title="Delete"
          aria-label="Delete"
          onClick={() => onDelete(block.id)}
        >
          <BezentIcon name="delete" size={12} />
        </button>
      </div>
    );
  };

  const renderNestedList = (items: TemplateBlock[], locBase: Omit<DropLocation, 'index'>) => {
    const emptySlotLoc: DropLocation = { ...locBase, index: 0 };
    return (
      <div
        className="bezent-studio-nest-zone"
        onDragOver={(e) => {
          if (
            e.dataTransfer.types.includes('application/x-bezent-block') ||
            e.dataTransfer.types.includes('application/x-bezent-built') ||
            e.dataTransfer.types.includes('application/x-bezent-move-id') ||
            e.dataTransfer.types.includes('Files')
          ) {
            e.preventDefault();
            e.stopPropagation();
          }
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && onDropFiles) {
            e.preventDefault();
            e.stopPropagation();
            onDropFiles(e.dataTransfer.files, { ...locBase, index: items.length });
            return;
          }
          handleDropDataOnLoc(e, { ...locBase, index: items.length });
        }}
      >
        {items.length === 0 ? (
          <div className="bezent-studio-nest-empty">
            <span>Drop elements here or</span>
            <button
              type="button"
              className="bezent-studio-nest-addbtn"
              onClick={(e) => {
                e.stopPropagation();
                onInsertBlockAt('text', emptySlotLoc);
              }}
            >
              + Add Text
            </button>
          </div>
        ) : (
          items.map((child, ci) => (
            <CanvasBlockCard
              key={child.id}
              block={child}
              mode={mode}
              brandColor={brandColor}
              companyName={companyName}
              companyLogoUrl={companyLogoUrl}
              showCompanyLogo={showCompanyLogo}
              selectedIds={selectedIds}
              justCreatedId={justCreatedId}
              location={{ ...locBase, index: ci }}
              isFirst={ci === 0}
              isLast={ci === items.length - 1}
              hasClipboard={hasClipboard}
              onSelect={onSelect}
              onOpenSettings={onOpenSettings}
              onInsertBlockAt={onInsertBlockAt}
              onInsertBuiltAt={onInsertBuiltAt}
              onMoveBlockTo={onMoveBlockTo}
              onDropFiles={onDropFiles}
              onEnterSplit={onEnterSplit}
              onEmptyBackspace={onEmptyBackspace}
              onChangeBlock={onChangeBlock}
              onMoveStep={onMoveStep}
              onDuplicate={onDuplicate}
              onCopy={onCopy}
              onPasteBelow={onPasteBelow}
              onToggleLock={onToggleLock}
              onSaveReusable={onSaveReusable}
              onDelete={onDelete}
            />
          ))
        )}
      </div>
    );
  };

  const renderBody = () => {
    const readOnly = Boolean(block.locked);
    switch (block.type) {
      case 'header':
        return (
          <div
            className={`bezent-studio-header-preview ${headerBrandClass} ${alignClass} ${fontClass}`.trim()}
          >
            {(block.showLogo ?? showCompanyLogo) && (
              <div className="bezent-studio-header-preview__logo">
                {companyLogoUrl ? (
                  <img src={companyLogoUrl} alt={companyName} />
                ) : (
                  <span className="bezent-studio-logo-badge">{companyName.slice(0, 2)}</span>
                )}
              </div>
            )}
            <div className="bezent-studio-header-preview__brand">
              <ChipRichEditor
                editorId={`${block.id}-hdr-title`}
                blockId={block.id}
                value={block.title || '{{company_name}}'}
                mode="plain"
                readOnly={readOnly}
                placeholder="Company Name"
                className="bezent-studio-wysiwyg--inverse"
                ariaLabel="Header Title"
                onActivate={() => onSelect(block.id)}
                onChange={(val) => onChangeBlock(block.id, { ...block, title: val })}
              />
            </div>
            <div className="bezent-studio-header-preview__sub">
              <ChipRichEditor
                editorId={`${block.id}-hdr-sub`}
                blockId={block.id}
                value={block.subtitle || ''}
                mode="plain"
                readOnly={readOnly}
                placeholder="Add subtitle (optional)"
                className="bezent-studio-wysiwyg--inverse-sub"
                ariaLabel="Header Subtitle"
                onActivate={() => onSelect(block.id)}
                onChange={(val) => onChangeBlock(block.id, { ...block, subtitle: val })}
              />
            </div>
          </div>
        );

      case 'heading':
        return (
          <div
            className={`bezent-studio-block__body bezent-studio-custom-style ${padClass} ${alignClass} ${secBgClass} ${fontClass}`.trim()}
          >
            <div className="bezent-studio-width-wrap">
              <ChipRichEditor
                editorId={`${block.id}-heading`}
                blockId={block.id}
                value={block.content || ''}
                mode="rich"
                readOnly={readOnly}
                supportsBlockStyle
                enableSlash
                autoFocusOnMount={autoFocusOnMount}
                placeholder="Heading (double-click to edit)..."
                className={`bezent-studio-heading bezent-studio-heading--${block.level ?? 'h2'}`.trim()}
                ariaLabel="Heading"
                onActivate={() => onSelect(block.id)}
                onEnterSplit={() => onEnterSplit?.(belowLoc)}
                onEmptyBackspace={() => onEmptyBackspace?.(block.id)}
                onChange={(val) => onChangeBlock(block.id, { ...block, content: val }, true)}
              />
            </div>
            {isSelected && !readOnly && (
              <button
                type="button"
                className="bezent-studio-resize-handle bezent-studio-resize-handle--right"
                title="Drag horizontally to adjust heading container width"
                aria-label="Resize heading width"
                onMouseDown={(e) => startHorizontalResize(e, 'widthPercent')}
              />
            )}
          </div>
        );

      case 'text':
        return (
          <div
            className={`bezent-studio-block__body bezent-studio-custom-style ${padClass} ${alignClass} ${secBgClass} ${fontClass}`.trim()}
          >
            <div className="bezent-studio-width-wrap">
              <ChipRichEditor
                editorId={`${block.id}-text`}
                blockId={block.id}
                value={block.content || ''}
                mode="rich"
                readOnly={readOnly}
                supportsBlockStyle
                enableSlash
                autoFocusOnMount={autoFocusOnMount}
                placeholder="Start typing or press / to insert blocks & fields..."
                className={`bezent-studio-paragraph ${textSizeClass}`.trim()}
                ariaLabel="Paragraph"
                onActivate={() => onSelect(block.id)}
                onEmptyBackspace={() => onEmptyBackspace?.(block.id)}
                onChange={(val) => onChangeBlock(block.id, { ...block, content: val }, true)}
              />
            </div>
            {isSelected && !readOnly && (
              <button
                type="button"
                className="bezent-studio-resize-handle bezent-studio-resize-handle--right"
                title="Drag horizontally to adjust text width"
                aria-label="Resize text width"
                onMouseDown={(e) => startHorizontalResize(e, 'widthPercent')}
              />
            )}
          </div>
        );

      case 'info_card':
        return (
          <div
            className={`bezent-studio-block__body bezent-studio-custom-style ${padClass} ${secBgClass} ${fontClass}`.trim()}
          >
            <div className="bezent-studio-infocard">
              <div className={`bezent-studio-infocard__title ${brandClass}`.trim()}>
                <ChipRichEditor
                  editorId={`${block.id}-card-title`}
                  blockId={block.id}
                  value={block.cardTitle || ''}
                  mode="plain"
                  readOnly={readOnly}
                  placeholder="Card Title (optional)"
                  ariaLabel="Information Card Title"
                  onActivate={() => onSelect(block.id)}
                  onChange={(val) => onChangeBlock(block.id, { ...block, cardTitle: val })}
                />
              </div>
              {(block.rows ?? []).map((row) => (
                <div key={row.id} className="bezent-studio-infocard__row">
                  <div className="bezent-studio-infocard__label">
                    <ChipRichEditor
                      editorId={`${block.id}-row-lbl-${row.id}`}
                      blockId={block.id}
                      value={row.label}
                      mode="plain"
                      readOnly={readOnly}
                      placeholder="Label"
                      ariaLabel="Row Label"
                      onActivate={() => onSelect(block.id)}
                      onChange={(val) =>
                        onChangeBlock(block.id, {
                          ...block,
                          rows: (block.rows ?? []).map((r) =>
                            r.id === row.id ? { ...r, label: val } : r,
                          ),
                        })
                      }
                    />
                  </div>
                  <div className="bezent-studio-infocard__value bezent-studio-infocard__value--row">
                    <ChipRichEditor
                      editorId={`${block.id}-row-val-${row.id}`}
                      blockId={block.id}
                      value={row.value}
                      mode="plain"
                      readOnly={readOnly}
                      placeholder="Value or field"
                      ariaLabel="Row Value"
                      onActivate={() => onSelect(block.id)}
                      onChange={(val) =>
                        onChangeBlock(block.id, {
                          ...block,
                          rows: (block.rows ?? []).map((r) =>
                            r.id === row.id ? { ...r, value: val } : r,
                          ),
                        })
                      }
                    />
                    {isSelected && !readOnly && (block.rows ?? []).length > 1 && (
                      <button
                        type="button"
                        className="bezent-studio-infocard__row-del"
                        aria-label="Remove row"
                        onClick={(e) => {
                          e.stopPropagation();
                          onChangeBlock(block.id, {
                            ...block,
                            rows: (block.rows ?? []).filter((r) => r.id !== row.id),
                          });
                        }}
                      >
                        <BezentIcon name="close" size={12} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {isSelected && !readOnly && (
                <div className="bezent-studio-infocard__actions">
                  <button
                    type="button"
                    className="bezent-studio-infocard__addrow"
                    onClick={(e) => {
                      e.stopPropagation();
                      onChangeBlock(block.id, {
                        ...block,
                        rows: [
                          ...(block.rows ?? []),
                          { id: nextBlockId('row'), label: 'Label', value: '{{employee_name}}' },
                        ],
                      });
                    }}
                  >
                    <BezentIcon name="add" size={13} />
                    <span>Add Row</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        );

      case 'button': {
        const isOutline = block.buttonVariant === 'outline';
        const btnSzClass = `is-btn-sz-${block.buttonSize ?? 'md'}`;
        const btnRadClass = `is-btn-rad-${block.buttonRadius ?? 'md'}`;
        return (
          <div
            className={`bezent-studio-block__body bezent-studio-custom-style ${padClass} ${alignClass} ${secBgClass} ${fontClass}`.trim()}
          >
            <div
              className={`bezent-studio-cta-wrap ${block.buttonWidthMode === 'full' ? 'is-full' : ''}`}
            >
              <div
                className={`bezent-studio-cta ${buttonBrandClass} ${isOutline ? 'is-outline' : ''} ${buttonTextClass} ${btnSzClass} ${btnRadClass} ${block.buttonWidthMode === 'full' ? 'is-full' : ''}`.trim()}
              >
                <ChipRichEditor
                  editorId={`${block.id}-btn-label`}
                  blockId={block.id}
                  value={block.buttonLabel || ''}
                  mode="plain"
                  readOnly={readOnly}
                  placeholder="Button text"
                  className="bezent-studio-wysiwyg--button"
                  ariaLabel="Button Label"
                  onActivate={() => onSelect(block.id)}
                  onChange={(val) => onChangeBlock(block.id, { ...block, buttonLabel: val })}
                />
              </div>
              {isSelected && (
                <button
                  type="button"
                  className="bezent-studio-inline-hint-btn"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenSettings(block.id);
                  }}
                >
                  <BezentIcon name="link" size={12} />
                  <span>{block.buttonUrl || 'Connect destination link'}</span>
                </button>
              )}
            </div>
          </div>
        );
      }

      case 'columns': {
        const cols = ensureColumnsInitialized(block);
        const distClass =
          cols.length === 1
            ? 'is-cols-1'
            : cols.length === 3
              ? 'is-cols-3'
              : block.columnDistribution === 'wide-left'
                ? 'is-cols-65-35'
                : block.columnDistribution === 'wide-right'
                  ? 'is-cols-35-65'
                  : 'is-cols-2';
        return (
          <div
            className={`bezent-studio-block__body bezent-studio-custom-style ${padClass} ${secBgClass} ${fontClass}`.trim()}
          >
            <div className={`bezent-studio-columns ${distClass}`}>
              {cols.map((colBlocks, colIdx) => (
                <div key={`${block.id}-col-${colIdx}`} className="bezent-studio-col-box">
                  {renderNestedList(colBlocks, { parentId: block.id, colIndex: colIdx })}
                </div>
              ))}
            </div>
          </div>
        );
      }

      case 'container':
        return (
          <div className={`bezent-studio-block__body ${padClass}`.trim()}>
            <div className="bezent-studio-container-box bezent-studio-custom-style">
              {renderNestedList(block.children ?? [], { parentId: block.id })}
              {isSelected && !readOnly && (
                <button
                  type="button"
                  className="bezent-studio-resize-handle bezent-studio-resize-handle--right"
                  title="Resize container width"
                  aria-label="Resize container width"
                  onMouseDown={(e) => startHorizontalResize(e, 'widthPercent')}
                />
              )}
            </div>
          </div>
        );

      case 'image':
      case 'logo': {
        const imgSrc =
          block.type === 'logo' && !block.imageUrl ? companyLogoUrl || '' : block.imageUrl || '';
        const cropClass =
          block.imageCrop && block.imageCrop !== 'original'
            ? `is-crop-${block.imageCrop.replace(':', '-')}`
            : '';
        return (
          <div
            className={`bezent-studio-block__body ${padClass} ${alignClass} ${secBgClass}`.trim()}
          >
            {imgSrc ? (
              <div
                className="bezent-studio-img-frame"
                onDragOver={(e) => {
                  if (e.dataTransfer.types.includes('Files') && !readOnly) {
                    e.preventDefault();
                    e.stopPropagation();
                  }
                }}
                onDrop={(e) => {
                  if (e.dataTransfer.files?.length > 0 && !readOnly && onDropFiles) {
                    e.preventDefault();
                    e.stopPropagation();
                    setDropPos(null);
                    onDropFiles(e.dataTransfer.files, location, block);
                  }
                }}
              >
                <img
                  src={imgSrc}
                  alt={block.imageAlt || companyName}
                  className={`bezent-studio-img-preview ${getImageWidthClass(block.imageWidth)} ${cropClass} ${block.imageFit === 'cover' ? 'is-fit-cover' : ''}`.trim()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(block.id);
                  }}
                />
                {isSelected && !readOnly && (
                  <>
                    <button
                      type="button"
                      className="bezent-studio-resize-handle bezent-studio-resize-handle--corner"
                      title="Drag to resize image width"
                      aria-label="Resize image"
                      onMouseDown={(e) => startHorizontalResize(e, 'imageWidth')}
                    />
                    <button
                      type="button"
                      className="bezent-studio-img-replace-pill"
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenSettings(block.id);
                      }}
                    >
                      Replace / Fit
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div
                className="bezent-studio-image-dropzone"
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  onSelect(block.id);
                  handleDirectImageFile(e.dataTransfer.files?.[0]);
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelect(block.id);
                  dropFileInputRef.current?.click();
                }}
              >
                <input
                  ref={dropFileInputRef}
                  type="file"
                  accept="image/*"
                  className="bezent-sr-only"
                  onChange={(e) => {
                    handleDirectImageFile(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
                <BezentIcon name="upload" size={20} />
                <span className="bezent-studio-image-dropzone__title">
                  {block.type === 'logo'
                    ? 'Company Logo (click to upload custom logo)'
                    : 'Click to upload or drag an image here'}
                </span>
              </div>
            )}
          </div>
        );
      }

      case 'icon':
        return (
          <div
            className={`bezent-studio-block__body bezent-studio-custom-style ${padClass} ${alignClass} ${secBgClass} ${fontClass}`.trim()}
          >
            <div className="bezent-studio-icon-badge">
              <span className="bezent-studio-icon-badge__circle">{block.iconSymbol || '✓'}</span>
              <ChipRichEditor
                editorId={`${block.id}-icon-lbl`}
                blockId={block.id}
                value={block.iconLabel || ''}
                mode="plain"
                readOnly={readOnly}
                placeholder="Milestone label"
                ariaLabel="Icon Badge Label"
                onActivate={() => onSelect(block.id)}
                onChange={(val) => onChangeBlock(block.id, { ...block, iconLabel: val })}
              />
            </div>
          </div>
        );

      case 'banner':
        return (
          <div className={`bezent-studio-block__body ${padClass}`.trim()}>
            <div className={`bezent-studio-banner-card ${alignClass} ${fontClass}`.trim()}>
              {block.bannerBadge && (
                <div className="bezent-studio-banner-card__badge">{block.bannerBadge}</div>
              )}
              <div className="bezent-studio-banner-card__title">
                <ChipRichEditor
                  editorId={`${block.id}-ban-title`}
                  blockId={block.id}
                  value={block.bannerTitle || ''}
                  mode="plain"
                  readOnly={readOnly}
                  className="bezent-studio-wysiwyg--inverse"
                  placeholder="Banner headline..."
                  ariaLabel="Banner Headline"
                  onActivate={() => onSelect(block.id)}
                  onChange={(val) => onChangeBlock(block.id, { ...block, bannerTitle: val })}
                />
              </div>
              <div className="bezent-studio-banner-card__sub">
                <ChipRichEditor
                  editorId={`${block.id}-ban-sub`}
                  blockId={block.id}
                  value={block.bannerSubtitle || ''}
                  mode="plain"
                  readOnly={readOnly}
                  className="bezent-studio-wysiwyg--inverse-sub"
                  placeholder="Banner subheadline..."
                  ariaLabel="Banner Subtitle"
                  onActivate={() => onSelect(block.id)}
                  onChange={(val) => onChangeBlock(block.id, { ...block, bannerSubtitle: val })}
                />
              </div>
              {block.bannerCtaLabel && (
                <span className="bezent-studio-banner-card__cta">{block.bannerCtaLabel}</span>
              )}
            </div>
          </div>
        );

      case 'alert':
        return (
          <div className={`bezent-studio-block__body ${padClass}`.trim()}>
            <div
              className={`bezent-studio-alert-card is-tone-${block.alertTone ?? 'info'} ${fontClass}`.trim()}
            >
              <ChipRichEditor
                editorId={`${block.id}-alert-title`}
                blockId={block.id}
                value={block.alertTitle || ''}
                mode="plain"
                readOnly={readOnly}
                className="bezent-studio-alert-card__title"
                placeholder="Alert heading"
                ariaLabel="Alert Title"
                onActivate={() => onSelect(block.id)}
                onChange={(val) => onChangeBlock(block.id, { ...block, alertTitle: val })}
              />
              <ChipRichEditor
                editorId={`${block.id}-alert-body`}
                blockId={block.id}
                value={block.alertContent || ''}
                mode="rich"
                readOnly={readOnly}
                placeholder="Notice details..."
                ariaLabel="Alert Content"
                onActivate={() => onSelect(block.id)}
                onChange={(val) => onChangeBlock(block.id, { ...block, alertContent: val }, true)}
              />
            </div>
          </div>
        );

      case 'social':
        return (
          <div
            className={`bezent-studio-block__body ${padClass} ${alignClass} ${secBgClass}`.trim()}
          >
            <div className="bezent-studio-social-row">
              {(block.socialLinks ?? []).map((item) => (
                <span key={item.id} className="bezent-studio-social-pill">
                  {item.label}
                </span>
              ))}
            </div>
          </div>
        );

      case 'contact':
        return (
          <div className={`bezent-studio-block__body ${padClass}`.trim()}>
            <div className={`bezent-studio-contact-card ${secBgClass} ${fontClass}`.trim()}>
              {block.contactTitle && (
                <div className="bezent-studio-contact-card__title">{block.contactTitle}</div>
              )}
              {block.contactEmail && <div>Email: {block.contactEmail}</div>}
              {block.contactPhone && <div>Phone: {block.contactPhone}</div>}
              {block.contactAddress && <div>Address: {block.contactAddress}</div>}
              {block.contactHours && (
                <div className="bezent-studio-contact-card__hours">{block.contactHours}</div>
              )}
            </div>
          </div>
        );

      case 'table': {
        const tbl = block.tableData ?? { headers: [], rows: [] };
        return (
          <div className={`bezent-studio-block__body ${padClass} ${fontClass}`.trim()}>
            <div className="bezent-studio-table-wrap">
              <table className="bezent-studio-email-table">
                <thead>
                  <tr>
                    {tbl.headers.map((h, ci) => (
                      <th key={`th-${ci}`}>
                        <ChipRichEditor
                          editorId={`${block.id}-th-${ci}`}
                          blockId={block.id}
                          value={h}
                          mode="plain"
                          readOnly={readOnly}
                          className="bezent-studio-wysiwyg--inverse"
                          ariaLabel={`Column ${ci + 1} Header`}
                          onActivate={() => onSelect(block.id)}
                          onChange={(val) => {
                            const nextHeaders = [...tbl.headers];
                            nextHeaders[ci] = val;
                            onChangeBlock(block.id, {
                              ...block,
                              tableData: { ...tbl, headers: nextHeaders },
                            });
                          }}
                        />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tbl.rows.map((r, ri) => (
                    <tr key={`tr-${ri}`}>
                      {r.map((cell, ci) => (
                        <td key={`td-${ri}-${ci}`}>
                          <ChipRichEditor
                            editorId={`${block.id}-td-${ri}-${ci}`}
                            blockId={block.id}
                            value={cell}
                            mode="plain"
                            readOnly={readOnly}
                            ariaLabel={`Row ${ri + 1} Column ${ci + 1}`}
                            onActivate={() => onSelect(block.id)}
                            onChange={(val) => {
                              const nextRows = tbl.rows.map((rowArr, rIndex) =>
                                rIndex === ri
                                  ? rowArr.map((c, cIndex) => (cIndex === ci ? val : c))
                                  : rowArr,
                              );
                              onChangeBlock(block.id, {
                                ...block,
                                tableData: { ...tbl, rows: nextRows },
                              });
                            }}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      }

      case 'divider':
        return (
          <div className={`bezent-studio-block__body ${padClass} ${secBgClass}`.trim()}>
            <hr className="bezent-studio-divider" />
          </div>
        );

      case 'spacer':
        return (
          <div className={`bezent-studio-spacer ${getSpacerHeightClass(block.spacerHeight)}`}>
            <span className="bezent-studio-spacer__label">
              Space ({block.spacerHeight ?? 20}px)
            </span>
            {isSelected && !readOnly && (
              <button
                type="button"
                className="bezent-studio-spacer-grip"
                aria-label="Drag vertically to resize space"
                title="Drag up or down to resize space"
                onMouseDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const startY = e.clientY;
                  const startH = block.spacerHeight ?? 20;
                  const onMove = (ev: MouseEvent) => {
                    const raw = startH + (ev.clientY - startY);
                    const snapped = Math.max(8, Math.min(120, Math.round(raw / 4) * 4));
                    onChangeBlock(block.id, { ...block, spacerHeight: snapped }, true);
                  };
                  const onUp = () => {
                    document.removeEventListener('mousemove', onMove);
                    document.removeEventListener('mouseup', onUp);
                  };
                  document.addEventListener('mousemove', onMove);
                  document.addEventListener('mouseup', onUp);
                }}
              />
            )}
          </div>
        );

      case 'footer':
        return (
          <div
            className={`bezent-studio-footer-preview bezent-studio-custom-style ${alignClass} ${secBgClass} ${fontClass}`.trim()}
          >
            <ChipRichEditor
              editorId={`${block.id}-footer`}
              blockId={block.id}
              value={block.content || ''}
              mode="rich"
              readOnly={readOnly}
              supportsBlockStyle
              placeholder="Write your closing sign-off or footer..."
              ariaLabel="Footer"
              onActivate={() => onSelect(block.id)}
              onChange={(val) => onChangeBlock(block.id, { ...block, content: val }, true)}
            />
          </div>
        );

      default:
        return null;
    }
  };

  return (
    <div
      ref={(el) => {
        blockNodeRef.current = el;
        if (!isNested) setNodeRef(el);
      }}
      className={`bezent-studio-block ${isSelected ? 'is-selected' : ''} ${block.locked ? 'is-locked' : ''} ${dragClass} ${dropPos === 'before' ? 'is-drop-before' : ''} ${dropPos === 'after' ? 'is-drop-after' : ''}`.trim()}
      onDragOver={(e) => {
        if (
          e.dataTransfer.types.includes('application/x-bezent-block') ||
          e.dataTransfer.types.includes('application/x-bezent-built') ||
          e.dataTransfer.types.includes('application/x-bezent-move-id') ||
          e.dataTransfer.types.includes('Files')
        ) {
          e.preventDefault();
          e.stopPropagation();
          const rect = e.currentTarget.getBoundingClientRect();
          const upper = e.clientY - rect.top < rect.height * 0.4;
          setDropPos(upper ? 'before' : 'after');
        }
      }}
      onDragLeave={() => setDropPos(null)}
      onDrop={(e) => {
        const targetIndex = dropPos === 'before' ? location.index : location.index + 1;
        setDropPos(null);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0 && onDropFiles) {
          e.preventDefault();
          e.stopPropagation();
          onDropFiles(e.dataTransfer.files, {
            parentId: location.parentId,
            colIndex: location.colIndex,
            index: targetIndex,
          });
          return;
        }
        handleDropDataOnLoc(e, {
          parentId: location.parentId,
          colIndex: location.colIndex,
          index: targetIndex,
        });
      }}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(block.id, e.shiftKey);
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        focusInlineEditor();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSelect(block.id);
        setContextMenuOpen((o) => !o);
      }}
    >
      {renderCanvaGutter()}
      {renderFloatingToolbar()}

      {block.locked && (
        <span className="bezent-studio-locked-pill" title="Element is locked">
          <StudioIcon name="lock" size={11} /> Locked
        </span>
      )}

      {contextMenuOpen && (
        <div
          className="bezent-studio-context-menu"
          role="menu"
          aria-label="Block context menu"
          onClick={(e) => e.stopPropagation()}
        >
          {renderMenuItems()}
        </div>
      )}

      {renderBody()}
    </div>
  );
}
