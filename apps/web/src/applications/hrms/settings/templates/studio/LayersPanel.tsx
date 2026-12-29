import React, { useState } from 'react';
import { BezentIcon } from '../../../../../design-system/icons';
import type { TemplateBlock } from '../types';
import { StudioIcon } from './StudioIcons';
import { BLOCK_TYPE_META } from './studioBrandHelpers';
import { ensureColumnsInitialized } from './templateCompiler';

interface LayersPanelProps {
  blocks: TemplateBlock[];
  selectedIds: string[];
  onSelect: (blockId: string | null, additive?: boolean) => void;
  onRenameLayer: (blockId: string, name: string) => void;
  onToggleLock: (blockId: string) => void;
  onDuplicate: (blockId: string) => void;
  onDelete: (blockId: string) => void;
  onMoveBlockStep: (blockId: string, delta: -1 | 1) => void;
}

export function LayersPanel({
  blocks,
  selectedIds,
  onSelect,
  onRenameLayer,
  onToggleLock,
  onDuplicate,
  onDelete,
  onMoveBlockStep,
}: LayersPanelProps) {
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const getDisplayName = (block: TemplateBlock): string => {
    if (block.layerName?.trim()) return block.layerName.trim();
    const base = BLOCK_TYPE_META[block.type]?.label ?? block.type;
    if (block.type === 'heading' && block.content) {
      const clean = block.content.replace(/<[^>]+>/g, '').trim();
      if (clean) return clean.slice(0, 22);
    }
    if (block.type === 'banner' && block.bannerTitle) {
      return block.bannerTitle.slice(0, 22);
    }
    if (block.type === 'button' && block.buttonLabel) {
      return block.buttonLabel.slice(0, 22);
    }
    return base;
  };

  const startRename = (block: TemplateBlock) => {
    setEditingId(block.id);
    setDraftName(getDisplayName(block));
  };

  const commitRename = (blockId: string) => {
    if (editingId === blockId) {
      onRenameLayer(blockId, draftName.trim());
      setEditingId(null);
    }
  };

  const renderLayerNode = (block: TemplateBlock, index: number, total: number, depth: number) => {
    const meta = BLOCK_TYPE_META[block.type];
    const isSelected = selectedIds.includes(block.id);
    const hasContainerChildren = block.type === 'container' && (block.children?.length ?? 0) > 0;
    const cols = block.type === 'columns' ? ensureColumnsInitialized(block) : null;
    const hasChildren = hasContainerChildren || Boolean(cols);
    const isCollapsed = Boolean(collapsedIds[block.id]);

    return (
      <div key={block.id} className="bezent-studio-layer-group">
        <div
          className={`bezent-studio-layer-row ${isSelected ? 'is-selected' : ''} ${block.locked ? 'is-locked' : ''} is-depth-${Math.min(3, depth)}`.trim()}
          onClick={(e) => onSelect(block.id, e.shiftKey)}
          onDoubleClick={() => startRename(block)}
        >
          <div className="bezent-studio-layer-row__main">
            {hasChildren ? (
              <button
                type="button"
                className="bezent-studio-layer-row__caret"
                aria-label={isCollapsed ? 'Expand container' : 'Collapse container'}
                onClick={(e) => {
                  e.stopPropagation();
                  toggleCollapse(block.id);
                }}
              >
                <BezentIcon name={isCollapsed ? 'chevronRight' : 'chevronDown'} size={12} />
              </button>
            ) : (
              <span className="bezent-studio-layer-row__spacer" aria-hidden="true" />
            )}

            <span className="bezent-studio-layer-row__icon">
              <StudioIcon name={meta.icon} size={13} />
            </span>

            {editingId === block.id ? (
              <input
                type="text"
                autoFocus
                className="bezent-studio-layer-row__input"
                aria-label="Layer name"
                value={draftName}
                onClick={(e) => e.stopPropagation()}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={() => commitRename(block.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') commitRename(block.id);
                  if (e.key === 'Escape') setEditingId(null);
                }}
              />
            ) : (
              <span className="bezent-studio-layer-row__name" title="Double-click to rename">
                {getDisplayName(block)}
              </span>
            )}
          </div>

          <div className="bezent-studio-layer-row__actions" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              className="bezent-studio-layer-act"
              title="Move up"
              aria-label="Move layer up"
              disabled={index === 0 || Boolean(block.locked)}
              onClick={() => onMoveBlockStep(block.id, -1)}
            >
              <BezentIcon name="chevronUp" size={12} />
            </button>
            <button
              type="button"
              className="bezent-studio-layer-act"
              title="Move down"
              aria-label="Move layer down"
              disabled={index >= total - 1 || Boolean(block.locked)}
              onClick={() => onMoveBlockStep(block.id, 1)}
            >
              <BezentIcon name="chevronDown" size={12} />
            </button>
            <button
              type="button"
              className={`bezent-studio-layer-act ${block.locked ? 'is-active' : ''}`}
              title={block.locked ? 'Unlock layer' : 'Lock layer'}
              aria-label={block.locked ? 'Unlock layer' : 'Lock layer'}
              onClick={() => onToggleLock(block.id)}
            >
              <StudioIcon name={block.locked ? 'lock' : 'unlock'} size={12} />
            </button>
            <button
              type="button"
              className="bezent-studio-layer-act"
              title="Duplicate layer"
              aria-label="Duplicate layer"
              onClick={() => onDuplicate(block.id)}
            >
              <StudioIcon name="copy" size={12} />
            </button>
            <button
              type="button"
              className="bezent-studio-layer-act is-danger"
              title="Delete layer"
              aria-label="Delete layer"
              disabled={Boolean(block.locked)}
              onClick={() => onDelete(block.id)}
            >
              <BezentIcon name="delete" size={12} />
            </button>
          </div>
        </div>

        {!isCollapsed && hasContainerChildren && block.children && (
          <div className="bezent-studio-layer-children">
            {block.children.map((child, ci) =>
              renderLayerNode(child, ci, block.children!.length, depth + 1),
            )}
          </div>
        )}

        {!isCollapsed && cols && (
          <div className="bezent-studio-layer-children">
            {cols.map((colBlocks, colIdx) => (
              <div key={`${block.id}-col-${colIdx}`} className="bezent-studio-layer-col">
                <div className="bezent-studio-layer-col__title">Column {colIdx + 1}</div>
                {colBlocks.map((child, ci) =>
                  renderLayerNode(child, ci, colBlocks.length, depth + 2),
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="bezent-studio-layers">
      <div
        className={`bezent-studio-layer-root ${selectedIds.length === 0 ? 'is-selected' : ''}`}
        onClick={() => onSelect(null)}
      >
        <StudioIcon name="layers" size={14} />
        <span>Email Document</span>
        <span className="bezent-studio-layer-root__hint">Global Styles</span>
      </div>

      {blocks.length === 0 ? (
        <div className="bezent-studio-layers-empty">
          No sections yet. Drag elements onto canvas.
        </div>
      ) : (
        <div className="bezent-studio-layers-tree">
          {blocks.map((block, idx) => renderLayerNode(block, idx, blocks.length, 0))}
        </div>
      )}
    </div>
  );
}
