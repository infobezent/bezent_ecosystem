import React from 'react';
import { BezentIcon } from '../../../../../design-system/icons';
import type { EmailSafeFontKey, TemplateBlock } from '../types';
import type { ActiveFormattingState, EditorTargetHandle } from './ChipRichEditor';
import { InsertFieldPopover } from './InsertFieldPopover';
import { SlashCommandMenu } from './SlashCommandMenu';
import { StudioIcon } from './StudioIcons';
import { EMAIL_FONT_FAMILIES, HIGHLIGHT_COLORS, INLINE_TEXT_COLORS } from './studioBrandHelpers';
import type { DynamicFieldMeta } from './templateCompiler';

interface StudioToolbarProps {
  mode: 'email' | 'letter';
  selectedBlock: TemplateBlock | null;
  selectedCount: number;
  canUndo: boolean;
  canRedo: boolean;
  activeEditorKind: 'rich' | 'plain' | null;
  fmtState: ActiveFormattingState;
  fontSizePx: number;
  showCompanyLogo: boolean;
  mergeTags?: string[];
  colorMenu: 'text' | 'highlight' | 'more' | null;
  fieldMenuMode: 'insert' | 'replace' | null;
  replaceCurrentTag?: string | null;
  slashOpen: boolean;
  inspectorOpen: boolean;
  layersOpen: boolean;
  activeEditorRef: React.RefObject<EditorTargetHandle | null>;
  onUndo: () => void;
  onRedo: () => void;
  onSetFontSizePx: (px: number) => void;
  onSetColorMenu: React.Dispatch<React.SetStateAction<'text' | 'highlight' | 'more' | null>>;
  onSetFieldMenuMode: React.Dispatch<React.SetStateAction<'insert' | 'replace' | null>>;
  onClearReplaceContext: () => void;
  onOpenLinkDialog: () => void;
  onUpdateBlock: (id: string, updated: TemplateBlock, coalesce?: boolean) => void;
  onApplyAlignment: (align: 'left' | 'center' | 'right') => void;
  onInsertImageBlock: () => void;
  onInsertField: (field: DynamicFieldMeta) => void;
  onSlashInsertBlock: (type: TemplateBlock['type']) => void;
  onSlashInsertField: (field: DynamicFieldMeta) => void;
  onCloseSlash: () => void;
  onToggleInspector: () => void;
  onToggleLayers: () => void;
}

export function StudioToolbar({
  mode,
  selectedBlock,
  selectedCount,
  canUndo,
  canRedo,
  activeEditorKind,
  fmtState,
  fontSizePx,
  showCompanyLogo,
  mergeTags,
  colorMenu,
  fieldMenuMode,
  replaceCurrentTag,
  slashOpen,
  inspectorOpen,
  layersOpen,
  activeEditorRef,
  onUndo,
  onRedo,
  onSetFontSizePx,
  onSetColorMenu,
  onSetFieldMenuMode,
  onClearReplaceContext,
  onOpenLinkDialog,
  onUpdateBlock,
  onApplyAlignment,
  onInsertImageBlock,
  onInsertField,
  onSlashInsertBlock,
  onSlashInsertField,
  onCloseSlash,
  onToggleInspector,
  onToggleLayers,
}: StudioToolbarProps) {
  const activeTextStyle = !selectedBlock
    ? 'normal'
    : selectedBlock.type === 'heading'
      ? selectedBlock.level === 'h1'
        ? 'heading'
        : 'subheading'
      : 'normal';

  const handleTextStyleChange = (styleChoice: string) => {
    if (!selectedBlock) return;
    if (styleChoice === 'normal' && selectedBlock.type === 'heading') {
      onUpdateBlock(selectedBlock.id, { ...selectedBlock, type: 'text', level: undefined });
      return;
    }
    if (
      (styleChoice === 'heading' || styleChoice === 'subheading') &&
      (selectedBlock.type === 'text' || selectedBlock.type === 'heading')
    ) {
      onUpdateBlock(selectedBlock.id, {
        ...selectedBlock,
        type: 'heading',
        level: styleChoice === 'heading' ? 'h1' : 'h2',
      });
    }
  };

  return (
    <div className="bezent-studio-pill-wrap" onClick={(e) => e.stopPropagation()}>
      <div className="bezent-studio-pill-bar" role="toolbar" aria-label="Email formatting toolbar">
        {/* Group 1: Undo / Redo & Layers */}
        <div className="bezent-studio-tb-group">
          <button
            type="button"
            className="bezent-studio-tb-btn"
            disabled={!canUndo}
            onClick={onUndo}
            title="Undo (Ctrl/Cmd+Z)"
            aria-label="Undo"
          >
            <StudioIcon name="undo" />
          </button>
          <button
            type="button"
            className="bezent-studio-tb-btn"
            disabled={!canRedo}
            onClick={onRedo}
            title="Redo (Ctrl/Cmd+Shift+Z)"
            aria-label="Redo"
          >
            <StudioIcon name="redo" />
          </button>
          <button
            type="button"
            className={`bezent-studio-tb-btn ${layersOpen ? 'is-active' : ''}`}
            onClick={onToggleLayers}
            title="Toggle Layers"
            aria-label="Toggle Layers"
          >
            <StudioIcon name="layers" />
          </button>
        </div>

        <span className="bezent-studio-tb-divider" aria-hidden="true" />

        {selectedCount > 1 ? (
          <>
            <span className="bezent-studio-context-pill">{selectedCount} Selected</span>
            <div className="bezent-studio-tb-group">
              <button
                type="button"
                className="bezent-studio-tb-btn"
                title="Align left"
                aria-label="Align left"
                onClick={() => onApplyAlignment('left')}
              >
                <StudioIcon name="alignLeft" />
              </button>
              <button
                type="button"
                className="bezent-studio-tb-btn"
                title="Align center"
                aria-label="Align center"
                onClick={() => onApplyAlignment('center')}
              >
                <StudioIcon name="alignCenter" />
              </button>
              <button
                type="button"
                className="bezent-studio-tb-btn"
                title="Align right"
                aria-label="Align right"
                onClick={() => onApplyAlignment('right')}
              >
                <StudioIcon name="alignRight" />
              </button>
            </div>
          </>
        ) : selectedBlock?.type === 'image' || selectedBlock?.type === 'logo' ? (
          <>
            <span className="bezent-studio-context-pill">
              {selectedBlock.type === 'logo' ? 'Logo' : 'Image'}
            </span>
            <div className="bezent-studio-tb-group">
              <button
                type="button"
                className="bezent-studio-tb-chipbtn"
                onClick={onToggleInspector}
              >
                <BezentIcon name="upload" size={13} />
                <span>{selectedBlock.imageUrl ? 'Replace' : 'Upload / URL'}</span>
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-chipbtn ${(selectedBlock.imageFit ?? 'contain') === 'contain' ? 'is-active' : ''}`}
                onClick={() =>
                  onUpdateBlock(selectedBlock.id, { ...selectedBlock, imageFit: 'contain' })
                }
              >
                Fit
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-chipbtn ${selectedBlock.imageFit === 'cover' ? 'is-active' : ''}`}
                onClick={() =>
                  onUpdateBlock(selectedBlock.id, { ...selectedBlock, imageFit: 'cover' })
                }
              >
                Fill
              </button>
            </div>
            <span className="bezent-studio-tb-divider" aria-hidden="true" />
            <div className="bezent-studio-tb-group" role="group" aria-label="Image crop ratio">
              {(['original', '16:9', '4:3', '1:1'] as const).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  className={`bezent-studio-tb-chipbtn ${(selectedBlock.imageCrop ?? 'original') === ratio ? 'is-active' : ''}`}
                  onClick={() =>
                    onUpdateBlock(selectedBlock.id, { ...selectedBlock, imageCrop: ratio })
                  }
                >
                  {ratio === 'original' ? 'Crop: Auto' : ratio}
                </button>
              ))}
            </div>
            <span className="bezent-studio-tb-divider" aria-hidden="true" />
            <div className="bezent-studio-tb-group" role="group" aria-label="Image width">
              {[25, 50, 75, 100].map((w) => (
                <button
                  key={w}
                  type="button"
                  className={`bezent-studio-tb-chipbtn ${(selectedBlock.imageWidth ?? 100) === w ? 'is-active' : ''}`}
                  onClick={() =>
                    onUpdateBlock(selectedBlock.id, { ...selectedBlock, imageWidth: w })
                  }
                >
                  {w}%
                </button>
              ))}
            </div>
            <span className="bezent-studio-tb-divider" aria-hidden="true" />
            <div className="bezent-studio-tb-group">
              <button
                type="button"
                className={`bezent-studio-tb-btn ${(selectedBlock.align ?? 'center') === 'left' ? 'is-active' : ''}`}
                title="Align left"
                aria-label="Align left"
                onClick={() => onApplyAlignment('left')}
              >
                <StudioIcon name="alignLeft" />
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-btn ${(selectedBlock.align ?? 'center') === 'center' ? 'is-active' : ''}`}
                title="Align center"
                aria-label="Align center"
                onClick={() => onApplyAlignment('center')}
              >
                <StudioIcon name="alignCenter" />
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-btn ${(selectedBlock.align ?? 'center') === 'right' ? 'is-active' : ''}`}
                title="Align right"
                aria-label="Align right"
                onClick={() => onApplyAlignment('right')}
              >
                <StudioIcon name="alignRight" />
              </button>
            </div>
          </>
        ) : selectedBlock?.type === 'button' ? (
          <>
            <span className="bezent-studio-context-pill">Button</span>
            <div className="bezent-studio-tb-group">
              <button
                type="button"
                className={`bezent-studio-tb-chipbtn ${(selectedBlock.buttonVariant ?? 'primary') === 'primary' ? 'is-active' : ''}`}
                onClick={() =>
                  onUpdateBlock(selectedBlock.id, { ...selectedBlock, buttonVariant: 'primary' })
                }
              >
                Filled
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-chipbtn ${selectedBlock.buttonVariant === 'outline' ? 'is-active' : ''}`}
                onClick={() =>
                  onUpdateBlock(selectedBlock.id, { ...selectedBlock, buttonVariant: 'outline' })
                }
              >
                Outline
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-chipbtn ${selectedBlock.buttonWidthMode === 'full' ? 'is-active' : ''}`}
                onClick={() =>
                  onUpdateBlock(selectedBlock.id, {
                    ...selectedBlock,
                    buttonWidthMode: selectedBlock.buttonWidthMode === 'full' ? 'auto' : 'full',
                  })
                }
              >
                {selectedBlock.buttonWidthMode === 'full' ? 'Full Width' : 'Auto Width'}
              </button>
            </div>
            <span className="bezent-studio-tb-divider" aria-hidden="true" />
            <div className="bezent-studio-tb-group">
              {(['sm', 'md', 'lg'] as const).map((sz) => (
                <button
                  key={sz}
                  type="button"
                  className={`bezent-studio-tb-chipbtn ${(selectedBlock.buttonSize ?? 'md') === sz ? 'is-active' : ''}`}
                  onClick={() =>
                    onUpdateBlock(selectedBlock.id, { ...selectedBlock, buttonSize: sz })
                  }
                >
                  {sz.toUpperCase()}
                </button>
              ))}
            </div>
            <span className="bezent-studio-tb-divider" aria-hidden="true" />
            <input
              type="url"
              className="bezent-studio-tb-urlinput"
              aria-label="Button URL"
              placeholder="https://... or {{registration_link}}"
              value={selectedBlock.buttonUrl || ''}
              onChange={(e) =>
                onUpdateBlock(
                  selectedBlock.id,
                  { ...selectedBlock, buttonUrl: e.target.value },
                  true,
                )
              }
            />
            <button
              type="button"
              className="bezent-studio-tb-chipbtn"
              title="Use dynamic Registration Link field"
              onClick={() =>
                onUpdateBlock(selectedBlock.id, {
                  ...selectedBlock,
                  buttonUrl: '{{registration_link}}',
                })
              }
            >
              Use Registration Link
            </button>
          </>
        ) : selectedBlock?.type === 'columns' || selectedBlock?.type === 'container' ? (
          <>
            <span className="bezent-studio-context-pill">
              {selectedBlock.type === 'columns' ? 'Columns' : 'Container'}
            </span>
            {selectedBlock.type === 'columns' && (
              <div className="bezent-studio-tb-group">
                {([1, 2, 3] as const).map((cnt) => (
                  <button
                    key={cnt}
                    type="button"
                    className={`bezent-studio-tb-chipbtn ${(selectedBlock.columnCount ?? 2) === cnt ? 'is-active' : ''}`}
                    onClick={() =>
                      onUpdateBlock(selectedBlock.id, { ...selectedBlock, columnCount: cnt })
                    }
                  >
                    {cnt} Col
                  </button>
                ))}
                {(selectedBlock.columnCount ?? 2) === 2 && (
                  <>
                    <button
                      type="button"
                      className={`bezent-studio-tb-chipbtn ${(selectedBlock.columnDistribution ?? 'equal') === 'equal' ? 'is-active' : ''}`}
                      onClick={() =>
                        onUpdateBlock(selectedBlock.id, {
                          ...selectedBlock,
                          columnDistribution: 'equal',
                        })
                      }
                    >
                      50/50
                    </button>
                    <button
                      type="button"
                      className={`bezent-studio-tb-chipbtn ${selectedBlock.columnDistribution === 'wide-left' ? 'is-active' : ''}`}
                      onClick={() =>
                        onUpdateBlock(selectedBlock.id, {
                          ...selectedBlock,
                          columnDistribution: 'wide-left',
                        })
                      }
                    >
                      65/35
                    </button>
                    <button
                      type="button"
                      className={`bezent-studio-tb-chipbtn ${selectedBlock.columnDistribution === 'wide-right' ? 'is-active' : ''}`}
                      onClick={() =>
                        onUpdateBlock(selectedBlock.id, {
                          ...selectedBlock,
                          columnDistribution: 'wide-right',
                        })
                      }
                    >
                      35/65
                    </button>
                  </>
                )}
              </div>
            )}
            <div className="bezent-studio-tb-group">
              {(['compact', 'normal', 'spacious'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={`bezent-studio-tb-chipbtn ${(selectedBlock.padding ?? 'normal') === p ? 'is-active' : ''}`}
                  onClick={() => onUpdateBlock(selectedBlock.id, { ...selectedBlock, padding: p })}
                >
                  {p === 'normal' ? 'Regular' : p.charAt(0).toUpperCase() + p.slice(1)}
                </button>
              ))}
            </div>
          </>
        ) : selectedBlock?.type === 'header' ? (
          <>
            <span className="bezent-studio-context-pill">Header</span>
            <button
              type="button"
              className={`bezent-studio-tb-chipbtn ${(selectedBlock.showLogo ?? showCompanyLogo) ? 'is-active' : ''}`}
              onClick={() =>
                onUpdateBlock(selectedBlock.id, {
                  ...selectedBlock,
                  showLogo: !(selectedBlock.showLogo ?? showCompanyLogo),
                })
              }
            >
              <span>Logo: {(selectedBlock.showLogo ?? showCompanyLogo) ? 'On' : 'Off'}</span>
            </button>
            <div className="bezent-studio-tb-group">
              {(['left', 'center', 'right'] as const).map((a) => (
                <button
                  key={a}
                  type="button"
                  className={`bezent-studio-tb-btn ${(selectedBlock.align ?? 'left') === a ? 'is-active' : ''}`}
                  title={`Align ${a}`}
                  aria-label={`Align ${a}`}
                  onClick={() => onApplyAlignment(a)}
                >
                  <StudioIcon
                    name={
                      a === 'left' ? 'alignLeft' : a === 'center' ? 'alignCenter' : 'alignRight'
                    }
                  />
                </button>
              ))}
            </div>
          </>
        ) : selectedBlock?.type === 'spacer' ? (
          <>
            <span className="bezent-studio-context-pill">Space</span>
            <div className="bezent-studio-tb-group">
              {[12, 20, 32, 48, 64].map((h) => (
                <button
                  key={h}
                  type="button"
                  className={`bezent-studio-tb-chipbtn ${(selectedBlock.spacerHeight ?? 20) === h ? 'is-active' : ''}`}
                  onClick={() =>
                    onUpdateBlock(selectedBlock.id, { ...selectedBlock, spacerHeight: h })
                  }
                >
                  {h}px
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            {/* Text / Heading / Footer / Default Contextual Controls */}
            <div className="bezent-studio-tb-group">
              <select
                aria-label="Text style"
                title="Text style"
                className="bezent-studio-tb-select"
                value={activeTextStyle}
                disabled={
                  !selectedBlock ||
                  (selectedBlock.type !== 'text' && selectedBlock.type !== 'heading')
                }
                onChange={(e) => handleTextStyleChange(e.target.value)}
              >
                <option value="normal">Normal text</option>
                <option value="heading">Heading</option>
                <option value="subheading">Subheading</option>
              </select>

              <select
                aria-label="Font family"
                title="Font family"
                className="bezent-studio-tb-select"
                value={selectedBlock?.typography?.fontFamily ?? selectedBlock?.fontFamily ?? 'sans'}
                disabled={!selectedBlock}
                onChange={(e) => {
                  if (!selectedBlock) return;
                  const fontKey = e.target.value as EmailSafeFontKey;
                  onUpdateBlock(selectedBlock.id, {
                    ...selectedBlock,
                    fontFamily: fontKey,
                    typography: { ...(selectedBlock.typography ?? {}), fontFamily: fontKey },
                  });
                }}
              >
                {EMAIL_FONT_FAMILIES.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label.split(' ')[0]}
                  </option>
                ))}
              </select>

              <div className="bezent-studio-stepper" role="group" aria-label="Font size">
                <button
                  type="button"
                  className="bezent-studio-stepper__btn"
                  aria-label="Decrease font size"
                  disabled={activeEditorKind !== 'rich' || fontSizePx <= 11}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const next = Math.max(11, fontSizePx - 1);
                    onSetFontSizePx(next);
                    activeEditorRef.current?.applyInlineStyle({ fontSize: `${next}px` });
                  }}
                >
                  −
                </button>
                <span className="bezent-studio-stepper__val">{fontSizePx}</span>
                <button
                  type="button"
                  className="bezent-studio-stepper__btn"
                  aria-label="Increase font size"
                  disabled={activeEditorKind !== 'rich' || fontSizePx >= 36}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    const next = Math.min(36, fontSizePx + 1);
                    onSetFontSizePx(next);
                    activeEditorRef.current?.applyInlineStyle({ fontSize: `${next}px` });
                  }}
                >
                  +
                </button>
              </div>
            </div>

            <span className="bezent-studio-tb-divider" aria-hidden="true" />

            <div className="bezent-studio-tb-group">
              <button
                type="button"
                className={`bezent-studio-tb-btn ${fmtState.bold ? 'is-active' : ''}`}
                title="Bold"
                aria-label="Bold"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => activeEditorRef.current?.execFormat('bold')}
              >
                <StudioIcon name="bold" />
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-btn ${fmtState.italic ? 'is-active' : ''}`}
                title="Italic"
                aria-label="Italic"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => activeEditorRef.current?.execFormat('italic')}
              >
                <StudioIcon name="italic" />
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-btn ${fmtState.underline ? 'is-active' : ''}`}
                title="Underline"
                aria-label="Underline"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => activeEditorRef.current?.execFormat('underline')}
              >
                <StudioIcon name="underline" />
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-btn ${fmtState.strikethrough ? 'is-active' : ''}`}
                title="Strikethrough"
                aria-label="Strikethrough"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => activeEditorRef.current?.execFormat('strikeThrough')}
              >
                <StudioIcon name="strikethrough" />
              </button>

              {/* Text Colour Popover */}
              <div className="bezent-studio-tb-popwrap" onMouseDown={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className={`bezent-studio-tb-btn ${colorMenu === 'text' ? 'is-active' : ''}`}
                  title="Text colour"
                  aria-label="Text colour"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onSetColorMenu((c) => (c === 'text' ? null : 'text'))}
                >
                  <StudioIcon name="textColor" />
                </button>
                {colorMenu === 'text' && (
                  <div className="bezent-studio-color-popover" role="menu">
                    <div className="bezent-studio-color-popover__title">Text Colour</div>
                    <div className="bezent-studio-swatch-row">
                      {INLINE_TEXT_COLORS.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          title={c.label}
                          aria-label={c.label}
                          className={`bezent-studio-swatch ${c.swatchClass}`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            activeEditorRef.current?.applyInlineStyle({ color: c.value });
                            onSetColorMenu(null);
                          }}
                        />
                      ))}
                      <label className="bezent-studio-color-wheel" title="Pick custom text colour">
                        <input
                          type="color"
                          className="bezent-studio-color-wheel__input"
                          aria-label="Pick custom text colour"
                          defaultValue="#2563eb"
                          onChange={(e) =>
                            activeEditorRef.current?.applyInlineStyle({ color: e.target.value })
                          }
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Highlight Colour Popover */}
              <div className="bezent-studio-tb-popwrap" onMouseDown={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  className={`bezent-studio-tb-btn ${colorMenu === 'highlight' ? 'is-active' : ''}`}
                  title="Text background colour"
                  aria-label="Highlight colour"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onSetColorMenu((c) => (c === 'highlight' ? null : 'highlight'))}
                >
                  <StudioIcon name="highlight" />
                </button>
                {colorMenu === 'highlight' && (
                  <div className="bezent-studio-color-popover" role="menu">
                    <div className="bezent-studio-color-popover__title">Highlight</div>
                    <div className="bezent-studio-swatch-row">
                      {HIGHLIGHT_COLORS.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          title={c.label}
                          aria-label={c.label}
                          className={`bezent-studio-swatch ${c.swatchClass}`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            activeEditorRef.current?.applyInlineStyle({
                              backgroundColor: c.value,
                            });
                            onSetColorMenu(null);
                          }}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            <span className="bezent-studio-tb-divider" aria-hidden="true" />

            <div className="bezent-studio-tb-group">
              <button
                type="button"
                className={`bezent-studio-tb-btn ${(selectedBlock?.align ?? fmtState.align) === 'left' ? 'is-active' : ''}`}
                title="Align left"
                aria-label="Align left"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onApplyAlignment('left')}
              >
                <StudioIcon name="alignLeft" />
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-btn ${(selectedBlock?.align ?? fmtState.align) === 'center' ? 'is-active' : ''}`}
                title="Align center"
                aria-label="Align center"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onApplyAlignment('center')}
              >
                <StudioIcon name="alignCenter" />
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-btn ${(selectedBlock?.align ?? fmtState.align) === 'right' ? 'is-active' : ''}`}
                title="Align right"
                aria-label="Align right"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onApplyAlignment('right')}
              >
                <StudioIcon name="alignRight" />
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-btn ${fmtState.bulletList ? 'is-active' : ''}`}
                title="Bulleted list"
                aria-label="Bulleted list"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => activeEditorRef.current?.execFormat('insertUnorderedList')}
              >
                <StudioIcon name="bulletList" />
              </button>
              <button
                type="button"
                className={`bezent-studio-tb-btn ${fmtState.numberedList ? 'is-active' : ''}`}
                title="Numbered list"
                aria-label="Numbered list"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => activeEditorRef.current?.execFormat('insertOrderedList')}
              >
                <StudioIcon name="numberedList" />
              </button>
            </div>

            <span className="bezent-studio-tb-divider" aria-hidden="true" />

            <div className="bezent-studio-tb-group">
              <button
                type="button"
                className="bezent-studio-tb-btn"
                title="Insert link"
                aria-label="Insert link"
                onMouseDown={(e) => e.preventDefault()}
                onClick={onOpenLinkDialog}
              >
                <StudioIcon name="link" />
              </button>
              <button
                type="button"
                className="bezent-studio-tb-btn"
                title="Insert image"
                aria-label="Insert image"
                onClick={onInsertImageBlock}
              >
                <StudioIcon name="image" />
              </button>
              <button
                type="button"
                className="bezent-studio-tb-btn"
                title="Clear formatting"
                aria-label="Clear formatting"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => activeEditorRef.current?.clearFormatting()}
              >
                <StudioIcon name="clearFormatting" />
              </button>
            </div>
          </>
        )}

        <span className="bezent-studio-tb-divider" aria-hidden="true" />

        {/* Dynamic Field Popover */}
        <div className="bezent-studio-tb-popwrap">
          <button
            type="button"
            className={`bezent-studio-field-btn ${fieldMenuMode !== null ? 'is-active' : ''}`}
            title="Insert personalized field"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onClearReplaceContext();
              onSetFieldMenuMode((m) => (m === 'insert' ? null : 'insert'));
            }}
          >
            <StudioIcon name="field" size={14} />
            <span>Insert Field</span>
          </button>
          <InsertFieldPopover
            isOpen={fieldMenuMode !== null}
            mergeTags={mergeTags}
            currentTag={fieldMenuMode === 'replace' ? replaceCurrentTag : null}
            title={fieldMenuMode === 'replace' ? 'Replace Dynamic Field' : 'Insert Dynamic Field'}
            onClose={() => {
              onSetFieldMenuMode(null);
              onClearReplaceContext();
            }}
            onSelect={onInsertField}
          />
        </div>

        <button
          type="button"
          className={`bezent-studio-tb-btn ${inspectorOpen ? 'is-active' : ''}`}
          title="Toggle Right Inspector"
          aria-label="Toggle Inspector"
          onClick={onToggleInspector}
        >
          <StudioIcon name="inspector" size={15} />
        </button>
      </div>

      <SlashCommandMenu
        isOpen={slashOpen}
        mode={mode}
        mergeTags={mergeTags}
        onClose={onCloseSlash}
        onInsertBlock={(type) => onSlashInsertBlock(type)}
        onInsertField={onSlashInsertField}
      />
    </div>
  );
}
