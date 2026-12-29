import React, { useEffect, useMemo, useRef, createContext, useContext } from 'react';
import {
  editorDomToPlainContent,
  editorDomToRichContent,
  getDynamicFieldMeta,
  plainTextToChipEditorHtml,
  richContentToEditorHtml,
} from './templateCompiler';

export interface ActiveFormattingState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  strikethrough: boolean;
  bulletList: boolean;
  numberedList: boolean;
  align: 'left' | 'center' | 'right';
}

export interface EditorTargetHandle {
  id: string;
  blockId?: string;
  mode: 'rich' | 'plain';
  supportsBlockStyle?: boolean;
  getElement: () => HTMLElement | null;
  saveSelection: () => void;
  restoreSelection: () => boolean;
  execFormat: (cmd: string, value?: string) => void;
  applyInlineStyle: (styles: {
    fontFamily?: string;
    fontSize?: string;
    fontWeight?: string;
    lineHeight?: string;
    letterSpacing?: string;
    color?: string;
    backgroundColor?: string;
  }) => void;
  insertLink: (url: string, label?: string) => void;
  clearFormatting: () => void;
  insertFieldTag: (tag: string) => void;
  readFormattingState: () => ActiveFormattingState;
}

export interface EditorCoordinatorValue {
  registerActiveEditor: (handle: EditorTargetHandle) => void;
  updateActiveState: () => void;
  requestReplaceChip: (
    currentTag: string,
    anchorRect: DOMRect,
    onReplace: (newTag: string) => void,
  ) => void;
  requestSlashMenu?: (onComplete: (action: { insertFieldTag?: string }) => void) => void;
}

export const EditorCoordinatorContext = createContext<EditorCoordinatorValue | null>(null);

export function useEditorCoordinator(): EditorCoordinatorValue | null {
  return useContext(EditorCoordinatorContext);
}

interface ChipRichEditorProps {
  editorId: string;
  blockId?: string;
  value: string;
  mode?: 'rich' | 'plain';
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  readOnly?: boolean;
  supportsBlockStyle?: boolean;
  enableSlash?: boolean;
  autoFocusOnMount?: boolean;
  onChange: (nextValue: string) => void;
  onActivate?: () => void;
  onEnterSplit?: () => void;
  onEmptyBackspace?: () => void;
}

function createChipElement(doc: Document, tag: string): HTMLSpanElement {
  const meta = getDynamicFieldMeta(tag);
  const chip = doc.createElement('span');
  chip.className = 'bezent-studio-var-chip';
  chip.setAttribute('contenteditable', 'false');
  chip.setAttribute('data-var-tag', meta.tag);
  chip.setAttribute('title', meta.description);
  chip.textContent = meta.label;
  return chip;
}

function toEditorHtml(raw: string, mode: 'rich' | 'plain'): string {
  return mode === 'plain' ? plainTextToChipEditorHtml(raw) : richContentToEditorHtml(raw);
}

export function ChipRichEditor({
  editorId,
  blockId,
  value,
  mode = 'rich',
  placeholder,
  className = '',
  ariaLabel,
  readOnly = false,
  supportsBlockStyle = false,
  enableSlash = false,
  autoFocusOnMount = false,
  onChange,
  onActivate,
  onEnterSplit,
  onEmptyBackspace,
}: ChipRichEditorProps) {
  const coordinator = useEditorCoordinator();
  const ref = useRef<HTMLDivElement>(null);
  const lastCommittedRef = useRef<string>(value);
  const savedRangeRef = useRef<Range | null>(null);
  const latestOnChangeRef = useRef(onChange);
  latestOnChangeRef.current = onChange;

  useEffect(() => {
    if (!autoFocusOnMount || readOnly) return;
    const el = ref.current;
    if (!el) return;
    const timer = window.setTimeout(() => {
      el.focus();
      const sel = window.getSelection();
      if (sel) {
        const range = el.ownerDocument.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
        savedRangeRef.current = range.cloneRange();
      }
    }, 15);
    return () => window.clearTimeout(timer);
  }, [autoFocusOnMount, readOnly]);

  // Frozen initial HTML object ensures immediate SSR/first-paint rendering without React overwriting live DOM during typing
  const initialValueRef = useRef(value);
  const initialModeRef = useRef(mode);
  const initialMountHtml = useMemo(
    () => ({ __html: toEditorHtml(initialValueRef.current, initialModeRef.current) }),
    [],
  );

  // Sync external updates (undo, redo, preset apply, inspector change, target switch)
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (value !== lastCommittedRef.current) {
      const nextHtml = toEditorHtml(value, mode);
      if (el.innerHTML !== nextHtml) {
        el.innerHTML = nextHtml;
      }
      lastCommittedRef.current = value;
    }
  }, [value, mode]);

  const emitChangeFromDom = () => {
    const el = ref.current;
    if (!el) return;
    const serialized = mode === 'plain' ? editorDomToPlainContent(el) : editorDomToRichContent(el);
    lastCommittedRef.current = serialized;
    latestOnChangeRef.current(serialized);
  };

  const saveSelection = () => {
    const el = ref.current;
    if (!el) return;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const range = sel.getRangeAt(0);
    if (el.contains(range.commonAncestorContainer)) {
      savedRangeRef.current = range.cloneRange();
    }
  };

  const restoreSelection = (): boolean => {
    const el = ref.current;
    if (!el) return false;
    el.focus();
    const sel = window.getSelection();
    if (!sel) return false;
    if (savedRangeRef.current && el.contains(savedRangeRef.current.commonAncestorContainer)) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
      return true;
    }
    // Move caret to end if no range saved yet
    const range = el.ownerDocument.createRange();
    range.selectNodeContents(el);
    range.collapse(false);
    sel.removeAllRanges();
    sel.addRange(range);
    savedRangeRef.current = range.cloneRange();
    return true;
  };

  const registerSelf = () => {
    if (!coordinator || readOnly) return;
    const handle: EditorTargetHandle = {
      id: editorId,
      blockId,
      mode,
      supportsBlockStyle,
      getElement: () => ref.current,
      saveSelection,
      restoreSelection,
      execFormat: (cmd: string, cmdValue?: string) => {
        if (!restoreSelection()) return;
        if (mode === 'plain') return;
        try {
          document.execCommand('styleWithCSS', false, 'true');
        } catch {
          // Ignore browsers without styleWithCSS support
        }
        document.execCommand(cmd, false, cmdValue);
        saveSelection();
        emitChangeFromDom();
        coordinator.updateActiveState();
      },
      applyInlineStyle: (styles) => {
        if (mode === 'plain' || !restoreSelection()) return;
        const el = ref.current;
        const sel = window.getSelection();
        if (!el || !sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        // If caret has no selection, apply formatting cleanly to the entire editable block
        if (range.collapsed) {
          const allRange = el.ownerDocument.createRange();
          allRange.selectNodeContents(el);
          if (allRange.toString().length === 0 && !el.querySelector('[data-var-tag]')) return;
          const span = el.ownerDocument.createElement('span');
          if (styles.fontFamily) span.style.fontFamily = styles.fontFamily;
          if (styles.fontSize) span.style.fontSize = styles.fontSize;
          if (styles.fontWeight) span.style.fontWeight = styles.fontWeight;
          if (styles.lineHeight) span.style.lineHeight = styles.lineHeight;
          if (styles.letterSpacing) span.style.letterSpacing = styles.letterSpacing;
          if (styles.color) span.style.color = styles.color;
          if (styles.backgroundColor) span.style.backgroundColor = styles.backgroundColor;
          span.appendChild(allRange.extractContents());
          el.appendChild(span);
          const caretEnd = el.ownerDocument.createRange();
          caretEnd.selectNodeContents(el);
          caretEnd.collapse(false);
          sel.removeAllRanges();
          sel.addRange(caretEnd);
          savedRangeRef.current = caretEnd.cloneRange();
          emitChangeFromDom();
          coordinator.updateActiveState();
          return;
        }

        const span = el.ownerDocument.createElement('span');
        if (styles.fontFamily) span.style.fontFamily = styles.fontFamily;
        if (styles.fontSize) span.style.fontSize = styles.fontSize;
        if (styles.fontWeight) span.style.fontWeight = styles.fontWeight;
        if (styles.lineHeight) span.style.lineHeight = styles.lineHeight;
        if (styles.letterSpacing) span.style.letterSpacing = styles.letterSpacing;
        if (styles.color) span.style.color = styles.color;
        if (styles.backgroundColor) span.style.backgroundColor = styles.backgroundColor;

        const fragment = range.extractContents();
        span.appendChild(fragment);
        range.insertNode(span);

        const nextRange = el.ownerDocument.createRange();
        nextRange.selectNodeContents(span);
        sel.removeAllRanges();
        sel.addRange(nextRange);
        savedRangeRef.current = nextRange.cloneRange();
        emitChangeFromDom();
        coordinator.updateActiveState();
      },
      insertLink: (url: string, label?: string) => {
        if (mode === 'plain' || !restoreSelection()) return;
        const el = ref.current;
        const sel = window.getSelection();
        if (!el || !sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        const anchor = el.ownerDocument.createElement('a');
        anchor.href = url;
        anchor.target = '_blank';
        anchor.rel = 'noopener noreferrer';
        if (range.collapsed) {
          anchor.textContent = label?.trim() || url;
          range.insertNode(anchor);
          range.setStartAfter(anchor);
          range.collapse(true);
        } else {
          anchor.appendChild(range.extractContents());
          range.insertNode(anchor);
          range.setStartAfter(anchor);
          range.collapse(true);
        }
        sel.removeAllRanges();
        sel.addRange(range);
        savedRangeRef.current = range.cloneRange();
        emitChangeFromDom();
        coordinator.updateActiveState();
      },
      clearFormatting: () => {
        if (mode === 'plain' || !restoreSelection()) return;
        document.execCommand('removeFormat');
        saveSelection();
        emitChangeFromDom();
        coordinator.updateActiveState();
      },
      insertFieldTag: (tag: string) => {
        if (!restoreSelection()) return;
        const el = ref.current;
        const sel = window.getSelection();
        if (!el || !sel || sel.rangeCount === 0) return;
        const range = sel.getRangeAt(0);
        range.deleteContents();
        const chip = createChipElement(el.ownerDocument, tag);
        const afterText = range.endContainer.textContent?.slice(range.endOffset) || '';
        const needsSpace = afterText.length === 0 || !/^[\s.,!?;:)]/.test(afterText);
        if (needsSpace) {
          const spacer = el.ownerDocument.createTextNode(' ');
          range.insertNode(spacer);
          range.insertNode(chip);
          range.setStartAfter(spacer);
        } else {
          range.insertNode(chip);
          range.setStartAfter(chip);
        }
        range.collapse(true);
        sel.removeAllRanges();
        sel.addRange(range);
        savedRangeRef.current = range.cloneRange();
        emitChangeFromDom();
      },
      readFormattingState: (): ActiveFormattingState => {
        if (mode === 'plain' || typeof document === 'undefined' || !document.queryCommandState) {
          return {
            bold: false,
            italic: false,
            underline: false,
            strikethrough: false,
            bulletList: false,
            numberedList: false,
            align: 'left',
          };
        }
        try {
          const align: 'left' | 'center' | 'right' = document.queryCommandState('justifyCenter')
            ? 'center'
            : document.queryCommandState('justifyRight')
              ? 'right'
              : 'left';
          return {
            bold: Boolean(document.queryCommandState('bold')),
            italic: Boolean(document.queryCommandState('italic')),
            underline: Boolean(document.queryCommandState('underline')),
            strikethrough: Boolean(document.queryCommandState('strikeThrough')),
            bulletList: Boolean(document.queryCommandState('insertUnorderedList')),
            numberedList: Boolean(document.queryCommandState('insertOrderedList')),
            align,
          };
        } catch {
          return {
            bold: false,
            italic: false,
            underline: false,
            strikethrough: false,
            bulletList: false,
            numberedList: false,
            align: 'left',
          };
        }
      },
    };
    coordinator.registerActiveEditor(handle);
  };

  return (
    <div
      ref={ref}
      contentEditable={!readOnly}
      suppressContentEditableWarning
      dangerouslySetInnerHTML={initialMountHtml}
      role="textbox"
      aria-multiline={mode === 'rich'}
      aria-label={ariaLabel || placeholder || 'Editable text'}
      data-placeholder={placeholder}
      className={`bezent-studio-wysiwyg ${mode === 'plain' ? 'is-single-line' : 'is-multiline'} ${className}`.trim()}
      onFocus={() => {
        onActivate?.();
        registerSelf();
        saveSelection();
        coordinator?.updateActiveState();
      }}
      onMouseUp={() => {
        saveSelection();
        registerSelf();
        coordinator?.updateActiveState();
      }}
      onKeyUp={() => {
        saveSelection();
        coordinator?.updateActiveState();
      }}
      onKeyDown={(e) => {
        if (mode === 'plain' && e.key === 'Enter') {
          e.preventDefault();
          return;
        }
        if (e.key === 'Enter' && !e.shiftKey && onEnterSplit) {
          e.preventDefault();
          onEnterSplit();
          return;
        }
        if (e.key === 'Backspace' && onEmptyBackspace) {
          const el = ref.current;
          const hasChips = Boolean(el?.querySelector('[data-var-tag]'));
          const textLen = (el?.textContent || '').replace(/\u00a0/g, '').trim().length;
          if (!hasChips && textLen === 0) {
            e.preventDefault();
            onEmptyBackspace();
            return;
          }
        }
        if (
          enableSlash &&
          e.key === '/' &&
          !e.metaKey &&
          !e.ctrlKey &&
          !e.altKey &&
          coordinator?.requestSlashMenu
        ) {
          const el = ref.current;
          const sel = window.getSelection();
          if (el && sel && sel.rangeCount > 0) {
            const r = sel.getRangeAt(0);
            const prefix = r.startContainer.textContent?.slice(0, r.startOffset) || '';
            if (prefix.length === 0 || /\s$/.test(prefix)) {
              e.preventDefault();
              saveSelection();
              coordinator.requestSlashMenu((action) => {
                if (action.insertFieldTag) {
                  restoreSelection();
                  const s = window.getSelection();
                  if (s && s.rangeCount > 0) {
                    const rng = s.getRangeAt(0);
                    rng.deleteContents();
                    const chip = createChipElement(el.ownerDocument, action.insertFieldTag);
                    const sp = el.ownerDocument.createTextNode(' ');
                    rng.insertNode(sp);
                    rng.insertNode(chip);
                    rng.setStartAfter(sp);
                    rng.collapse(true);
                    s.removeAllRanges();
                    s.addRange(rng);
                    savedRangeRef.current = rng.cloneRange();
                    emitChangeFromDom();
                  }
                }
              });
              return;
            }
          }
        }
        if ((e.metaKey || e.ctrlKey) && mode === 'rich') {
          const lower = e.key.toLowerCase();
          if (lower === 'b' || lower === 'i' || lower === 'u') {
            window.setTimeout(() => {
              emitChangeFromDom();
              coordinator?.updateActiveState();
            }, 0);
          }
        }
      }}
      onInput={() => {
        saveSelection();
        emitChangeFromDom();
      }}
      onPaste={(e) => {
        if (readOnly) return;
        e.preventDefault();
        const text = e.clipboardData.getData('text/plain');
        if (!text) return;
        const clean = mode === 'plain' ? text.replace(/\r?\n/g, ' ') : text;
        document.execCommand('insertText', false, clean);
        saveSelection();
        emitChangeFromDom();
      }}
      onClick={(e) => {
        const target = e.target as HTMLElement | null;
        const chipEl = target?.closest?.('.bezent-studio-var-chip') as HTMLElement | null;
        if (!chipEl || readOnly || !coordinator) return;
        e.stopPropagation();
        const currentTag = chipEl.getAttribute('data-var-tag') || '';
        const rect = chipEl.getBoundingClientRect();
        coordinator.requestReplaceChip(currentTag, rect, (newTag) => {
          const el = ref.current;
          if (!el) return;
          const nextChip = createChipElement(el.ownerDocument, newTag);
          chipEl.parentNode?.replaceChild(nextChip, chipEl);
          emitChangeFromDom();
        });
      }}
      onBlur={() => {
        emitChangeFromDom();
      }}
    />
  );
}
