import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { Alert } from '../../../../../design-system/components/Alert/Alert';
import { Badge } from '../../../../../design-system/components/Badge/Badge';
import { Button } from '../../../../../design-system/components/Button/Button';
import { Input } from '../../../../../design-system/components/Input/Input';
import { Switch } from '../../../../../design-system/components/Switch/Switch';
import { BezentIcon } from '../../../../../design-system/icons';
import { useOptionalAuth } from '../../../../../platform/auth';
import { sendTestEmail } from '../../api/notificationSettingsApi';
import type {
  EmailDesignSettings,
  EmailTemplateItem,
  LetterFormatItem,
  SavedReusableBlock,
  TemplateBlock,
  TemplateBlockType,
  UploadedStudioAsset,
} from '../types';
import { AddContentMenu } from './AddContentMenu';
import { CanvasBlockCard } from './CanvasBlockCard';
import { CanvaLeftRail, type CanvaRailTab } from './CanvaLeftRail';
import {
  ChipRichEditor,
  EditorCoordinatorContext,
  type ActiveFormattingState,
  type EditorCoordinatorValue,
  type EditorTargetHandle,
} from './ChipRichEditor';
import { ContextualSettingsDrawer } from './ContextualSettingsDrawer';
import { InsertLinkDialog } from './StudioDialogs';
import { StudioIcon } from './StudioIcons';
import { StudioToolbar } from './StudioToolbar';
import { getEmailFontStack, useDynamicCssVars } from './studioBrandHelpers';
import {
  deleteSavedReusableBlock,
  deleteStudioAsset,
  loadSavedReusableBlocks,
  loadStudioAssets,
  readDroppedTemplateFiles,
  saveReusableBlock,
  saveStudioAsset,
} from './studioStorage';
import {
  DEFAULT_DESIGN_SETTINGS,
  cloneBlockWithNewIds,
  compileBlocksToHtml,
  compileBlocksToText,
  createBlock,
  deleteBlockInTree,
  extractDesignSettings,
  findBlockInTree,
  insertBlockInTree,
  interpolateTemplateVars,
  legacyBodyToBlocks,
  moveBlockInTree,
  packBlocksWithDesignSettings,
  renderFriendlyTokensHtml,
  sanitizeRichTextHtml,
  updateBlockInTree,
  type DropLocation,
  type StudioPreset,
} from './templateCompiler';

export type StudioTarget =
  { kind: 'email'; item: EmailTemplateItem } | { kind: 'letter'; item: LetterFormatItem };

export interface TemplateStudioModalProps {
  isOpen: boolean;
  target: StudioTarget | null;
  onClose: () => void;
  onSaveEmail?: (updated: EmailTemplateItem) => void | Promise<void>;
  onSaveLetter?: (updated: LetterFormatItem) => void | Promise<void>;
}

interface StudioSnapshot {
  blocks: TemplateBlock[];
  subject: string;
  designSettings: EmailDesignSettings;
  brandColor: string;
  showCompanyLogo: boolean;
}

const DEFAULT_FMT_STATE: ActiveFormattingState = {
  bold: false,
  italic: false,
  underline: false,
  strikethrough: false,
  bulletList: false,
  numberedList: false,
  align: 'left',
};

export function TemplateStudioModal({
  isOpen,
  target,
  onClose,
  onSaveEmail,
  onSaveLetter,
}: TemplateStudioModalProps) {
  if (!isOpen || !target) return null;
  return (
    <TemplateStudioInner
      key={`${target.kind}-${target.item.id}`}
      target={target}
      onClose={onClose}
      onSaveEmail={onSaveEmail}
      onSaveLetter={onSaveLetter}
    />
  );
}

function TemplateStudioInner({
  target,
  onClose,
  onSaveEmail,
  onSaveLetter,
}: {
  target: StudioTarget;
  onClose: () => void;
  onSaveEmail?: (updated: EmailTemplateItem) => void | Promise<void>;
  onSaveLetter?: (updated: LetterFormatItem) => void | Promise<void>;
}) {
  const activeCompany = useOptionalAuth()?.activeCompany;
  const companyLogoUrl = activeCompany?.logoUrl ?? null;
  const companyName = activeCompany?.companyName || '';
  const isEmail = target.kind === 'email';
  const mode: 'email' | 'letter' = isEmail ? 'email' : 'letter';

  const initialExtracted = useMemo(() => {
    const raw =
      target.item.blocks && target.item.blocks.length > 0
        ? target.item.blocks
        : legacyBodyToBlocks(target.kind === 'email' ? target.item.body : target.item.bodyContent, {
            title: isEmail ? '{{company_name}}' : target.item.name,
            showLogo: target.item.showCompanyLogo ?? true,
          });
    const { contentBlocks, designSettings } = extractDesignSettings(raw);
    return {
      blocks: contentBlocks,
      designSettings: {
        ...DEFAULT_DESIGN_SETTINGS,
        ...designSettings,
        ...(target.item.brandColor ? { primaryColor: target.item.brandColor } : {}),
        ...(mode === 'letter' ? { contentWidth: 760 } : {}),
      },
    };
  }, [target, isEmail, mode]);

  const [blocks, setBlocks] = useState<TemplateBlock[]>(initialExtracted.blocks);
  const [designSettings, setDesignSettings] = useState<EmailDesignSettings>(
    initialExtracted.designSettings,
  );
  const [templateName, setTemplateName] = useState(target.item.name);
  const [subject, setSubject] = useState(isEmail ? target.item.subject : '');
  const [isActive, setIsActive] = useState(isEmail ? target.item.status === 'published' : true);
  const [brandColor, setBrandColor] = useState(target.item.brandColor || '#2563eb');
  const [showCompanyLogo, setShowCompanyLogo] = useState(target.item.showCompanyLogo ?? true);

  const [history, setHistory] = useState<StudioSnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<StudioSnapshot[]>([]);
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>(
    initialExtracted.blocks[0] ? [initialExtracted.blocks[0].id] : [],
  );
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [activeRailTab, setActiveRailTab] = useState<CanvaRailTab | null>(null);
  const [clipboardBlocks, setClipboardBlocks] = useState<TemplateBlock[]>([]);

  const [studioMode, setStudioMode] = useState<'edit' | 'preview'>('edit');
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'mobile'>('desktop');
  const [useSampleData, setUseSampleData] = useState(true);
  const [canvasZoom, setCanvasZoom] = useState(100);
  const [isDraggingAny, setIsDraggingAny] = useState(false);
  const [isFileDragOver, setIsFileDragOver] = useState(false);
  const [fileDropError, setFileDropError] = useState<string | null>(null);

  const [uploadedAssets, setUploadedAssets] = useState<UploadedStudioAsset[]>(() =>
    loadStudioAssets(),
  );
  const [savedBlocks, setSavedBlocks] = useState<SavedReusableBlock[]>(() =>
    loadSavedReusableBlocks(),
  );

  const [saveStatus, setSaveStatus] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [saveErrorText, setSaveErrorText] = useState<string | null>(null);
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false);

  // Popovers & dialogs
  const [fieldMenuMode, setFieldMenuMode] = useState<'insert' | 'replace' | null>(null);
  const [replaceChipContext, setReplaceChipContext] = useState<{
    currentTag: string;
    onReplace: (newTag: string) => void;
  } | null>(null);
  const [colorMenu, setColorMenu] = useState<'text' | 'highlight' | 'more' | null>(null);
  const [linkDialogOpen, setLinkDialogOpen] = useState(false);
  const [fontSizePx, setFontSizePx] = useState(14);
  const [justCreatedId, setJustCreatedId] = useState<string | null>(null);
  const [slashOpen, setSlashOpen] = useState(false);
  const slashCallbackRef = useRef<((action: { insertFieldTag?: string }) => void) | null>(null);

  // Test email state
  const [testEmailOpen, setTestEmailOpen] = useState(false);
  const [testEmailAddress, setTestEmailAddress] = useState('');
  const [testSending, setTestSending] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const activeEditorRef = useRef<EditorTargetHandle | null>(null);
  const subjectEditorRef = useRef<EditorTargetHandle | null>(null);
  const canvasScrollRef = useRef<HTMLDivElement>(null);
  const paperScaleRef = useRef<HTMLDivElement>(null);
  const [fmtState, setFmtState] = useState<ActiveFormattingState>(DEFAULT_FMT_STATE);
  const [activeEditorKind, setActiveEditorKind] = useState<'rich' | 'plain' | null>(null);

  const primarySelectedId = selectedIds[0] ?? null;
  const selectedBlock = useMemo(
    () => (primarySelectedId ? findBlockInTree(blocks, primarySelectedId) : null),
    [blocks, primarySelectedId],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  useDynamicCssVars(canvasScrollRef, {
    '--studio-canvas-bg': designSettings.emailBackground || undefined,
  });

  useDynamicCssVars(paperScaleRef, {
    '--studio-zoom': String(canvasZoom / 100),
    '--studio-paper-bg': designSettings.contentBackground || '#ffffff',
    '--studio-paper-max-w':
      previewDevice === 'mobile' && studioMode === 'edit'
        ? '390px'
        : isEmail
          ? `${designSettings.contentWidth || 600}px`
          : '760px',
    '--studio-base-font': getEmailFontStack(designSettings.defaultFont),
  });

  const snapshotRef = useRef<StudioSnapshot>({
    blocks,
    subject,
    designSettings,
    brandColor,
    showCompanyLogo,
  });
  snapshotRef.current = {
    blocks,
    subject,
    designSettings,
    brandColor,
    showCompanyLogo,
  };

  const pushSnapshot = useCallback((coalesceKey?: string) => {
    const now = Date.now();
    const prev = lastCoalesceRef.current;
    const coalesce =
      Boolean(coalesceKey) && prev !== null && prev.key === coalesceKey && now - prev.at < 650;
    lastCoalesceRef.current = coalesceKey ? { key: coalesceKey, at: now } : null;
    if (!coalesce) {
      const snap = snapshotRef.current;
      setHistory((h) => [...h.slice(-39), snap]);
    }
    setRedoStack([]);
    setSaveStatus('dirty');
    setSaveErrorText(null);
  }, []);

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    if (!prev) return;
    setHistory((h) => h.slice(0, -1));
    setRedoStack((r) => [snapshotRef.current, ...r.slice(0, 39)]);
    setBlocks(prev.blocks);
    setSubject(prev.subject);
    setDesignSettings(prev.designSettings);
    setBrandColor(prev.brandColor);
    setShowCompanyLogo(prev.showCompanyLogo);
    setSaveStatus('dirty');
  }, [history]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const next = redoStack[0];
    if (!next) return;
    setRedoStack((r) => r.slice(1));
    setHistory((h) => [...h.slice(-39), snapshotRef.current]);
    setBlocks(next.blocks);
    setSubject(next.subject);
    setDesignSettings(next.designSettings);
    setBrandColor(next.brandColor);
    setShowCompanyLogo(next.showCompanyLogo);
    setSaveStatus('dirty');
  }, [redoStack]);

  const coordinatorValue = useMemo<EditorCoordinatorValue>(
    () => ({
      registerActiveEditor: (handle) => {
        activeEditorRef.current = handle;
        if (handle.id === 'studio-email-subject') {
          subjectEditorRef.current = handle;
        }
        setActiveEditorKind(handle.mode);
      },
      updateActiveState: () => {
        if (activeEditorRef.current) {
          setFmtState(activeEditorRef.current.readFormattingState());
        }
      },
      requestReplaceChip: (currentTag, _rect, onReplace) => {
        setReplaceChipContext({ currentTag, onReplace });
        setFieldMenuMode('replace');
      },
      requestSlashMenu: (onComplete) => {
        slashCallbackRef.current = onComplete;
        setSlashOpen(true);
      },
    }),
    [],
  );

  const handleSelectBlock = useCallback((blockId: string | null, additive = false) => {
    if (!blockId) {
      setSelectedIds([]);
      return;
    }
    setSelectedIds((prev) => {
      if (!additive) return [blockId];
      return prev.includes(blockId) ? prev.filter((id) => id !== blockId) : [...prev, blockId];
    });
  }, []);

  const handleUpdateBlock = useCallback(
    (id: string, updated: TemplateBlock, coalesce = false) => {
      pushSnapshot(coalesce ? `edit-${id}` : undefined);
      setBlocks((prev) => updateBlockInTree(prev, id, () => updated));
    },
    [pushSnapshot],
  );

  const handleInsertBlockAt = useCallback(
    (type: TemplateBlockType, loc: DropLocation | number, overrides?: Record<string, unknown>) => {
      const normalizedLoc: DropLocation = typeof loc === 'number' ? { index: loc } : loc;
      const fresh: TemplateBlock = {
        ...createBlock(type),
        ...(overrides as Partial<TemplateBlock>),
      };
      pushSnapshot();
      setBlocks((prev) => insertBlockInTree(prev, fresh, normalizedLoc));
      setSelectedIds([fresh.id]);
      if (type === 'text' || type === 'heading') {
        setJustCreatedId(fresh.id);
      }
      if (type === 'button' || type === 'image' || type === 'table') {
        setInspectorOpen(true);
      }
    },
    [pushSnapshot],
  );

  const handleInsertBuiltAt = useCallback(
    (built: TemplateBlock, loc: DropLocation) => {
      const fresh = cloneBlockWithNewIds(built);
      pushSnapshot();
      setBlocks((prev) => insertBlockInTree(prev, fresh, loc));
      setSelectedIds([fresh.id]);
    },
    [pushSnapshot],
  );

  const handleMoveBlockTo = useCallback(
    (sourceId: string, loc: DropLocation) => {
      pushSnapshot();
      setBlocks((prev) => moveBlockInTree(prev, sourceId, loc));
    },
    [pushSnapshot],
  );

  const handleMoveBlockStep = useCallback(
    (blockId: string, delta: -1 | 1) => {
      const idx = blocks.findIndex((b) => b.id === blockId);
      if (idx !== -1) {
        const target = idx + delta;
        if (target < 0 || target >= blocks.length) return;
        pushSnapshot();
        setBlocks((prev) => arrayMove(prev, idx, target));
        return;
      }
      // Also support stepping within a container or column
      pushSnapshot();
      setBlocks((prev) =>
        prev.map((parent) => {
          if (parent.type === 'container' && parent.children) {
            const ci = parent.children.findIndex((c) => c.id === blockId);
            if (ci !== -1 && ci + delta >= 0 && ci + delta < parent.children.length) {
              return { ...parent, children: arrayMove(parent.children, ci, ci + delta) };
            }
          }
          if (parent.type === 'columns' && parent.columnsData) {
            return {
              ...parent,
              columnsData: parent.columnsData.map((col) => {
                const ci = col.findIndex((c) => c.id === blockId);
                if (ci !== -1 && ci + delta >= 0 && ci + delta < col.length) {
                  return arrayMove(col, ci, ci + delta);
                }
                return col;
              }),
            };
          }
          return parent;
        }),
      );
    },
    [blocks, pushSnapshot],
  );

  const handleDuplicateById = useCallback(
    (blockId: string) => {
      const targetBlock = findBlockInTree(blocks, blockId);
      if (!targetBlock) return;
      const clone = cloneBlockWithNewIds(targetBlock);
      const rootIdx = blocks.findIndex((b) => b.id === blockId);
      pushSnapshot();
      if (rootIdx !== -1) {
        setBlocks((prev) => insertBlockInTree(prev, clone, { index: rootIdx + 1 }));
      } else {
        setBlocks((prev) =>
          prev.map((p) => {
            if (p.type === 'container' && p.children) {
              const ci = p.children.findIndex((c) => c.id === blockId);
              if (ci !== -1) {
                const nextChildren = [...p.children];
                nextChildren.splice(ci + 1, 0, clone);
                return { ...p, children: nextChildren };
              }
            }
            if (p.type === 'columns' && p.columnsData) {
              return {
                ...p,
                columnsData: p.columnsData.map((col) => {
                  const ci = col.findIndex((c) => c.id === blockId);
                  if (ci === -1) return col;
                  const nextCol = [...col];
                  nextCol.splice(ci + 1, 0, clone);
                  return nextCol;
                }),
              };
            }
            return p;
          }),
        );
      }
      setSelectedIds([clone.id]);
    },
    [blocks, pushSnapshot],
  );

  const handleDeleteById = useCallback(
    (id: string) => {
      const found = findBlockInTree(blocks, id);
      if (found?.locked) return;
      pushSnapshot();
      setBlocks((prev) => deleteBlockInTree(prev, id));
      setSelectedIds((prev) => prev.filter((item) => item !== id));
    },
    [blocks, pushSnapshot],
  );

  const handleToggleLock = useCallback(
    (id: string) => {
      pushSnapshot();
      setBlocks((prev) => updateBlockInTree(prev, id, (b) => ({ ...b, locked: !b.locked })));
    },
    [pushSnapshot],
  );

  const handleCopyById = useCallback(
    (id?: string) => {
      const ids = id ? [id] : selectedIds;
      const picked = ids
        .map((bid) => findBlockInTree(blocks, bid))
        .filter((b): b is TemplateBlock => Boolean(b));
      if (picked.length > 0) {
        setClipboardBlocks(picked.map(cloneBlockWithNewIds));
      }
    },
    [blocks, selectedIds],
  );

  const handlePasteAt = useCallback(
    (loc?: DropLocation) => {
      if (clipboardBlocks.length === 0) return;
      pushSnapshot();
      const selIdx = primarySelectedId
        ? blocks.findIndex((b) => b.id === primarySelectedId)
        : blocks.length - 1;
      let targetLoc: DropLocation = loc ?? { index: selIdx === -1 ? blocks.length : selIdx + 1 };
      const clones = clipboardBlocks.map(cloneBlockWithNewIds);
      setBlocks((prev) => {
        let next = prev;
        for (const item of clones) {
          next = insertBlockInTree(next, item, targetLoc);
          targetLoc = { ...targetLoc, index: targetLoc.index + 1 };
        }
        return next;
      });
      setSelectedIds(clones.map((c) => c.id));
    },
    [clipboardBlocks, primarySelectedId, blocks, pushSnapshot],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      setIsDraggingAny(false);
      const { active, over } = event;
      if (!over || active.id === over.id) return;
      const oldIdx = blocks.findIndex((b) => b.id === active.id);
      const newIdx = blocks.findIndex((b) => b.id === over.id);
      if (oldIdx !== -1 && newIdx !== -1) {
        pushSnapshot();
        setBlocks((prev) => arrayMove(prev, oldIdx, newIdx));
      }
    },
    [blocks, pushSnapshot],
  );

  const handleSavePublish = useCallback(async () => {
    setSaveStatus('saving');
    setSaveErrorText(null);
    const body = compileBlocksToText(blocks);
    const persistedBlocks = packBlocksWithDesignSettings(blocks, {
      ...designSettings,
      primaryColor: brandColor,
    });
    const htmlBody = compileBlocksToHtml(persistedBlocks, {
      brandColor,
      companyName: companyName || '{{company_name}}',
      companyLogoUrl,
      showCompanyLogo,
      mode,
    });

    try {
      if (isEmail && onSaveEmail) {
        await Promise.resolve(
          onSaveEmail({
            ...(target.item as EmailTemplateItem),
            name: templateName.trim() || target.item.name,
            subject,
            status: isActive ? 'published' : 'draft',
            body,
            htmlBody,
            blocks: persistedBlocks,
            showCompanyLogo,
            brandColor,
          }),
        );
      } else if (!isEmail && onSaveLetter) {
        await Promise.resolve(
          onSaveLetter({
            ...(target.item as LetterFormatItem),
            name: templateName.trim() || target.item.name,
            bodyContent: body,
            blocks: persistedBlocks,
            showCompanyLogo,
            brandColor,
          }),
        );
      }
      setSaveStatus('saved');
    } catch (err) {
      setSaveStatus('error');
      setSaveErrorText(err instanceof Error ? err.message : 'Unable to save template');
    }
  }, [
    blocks,
    designSettings,
    brandColor,
    companyName,
    companyLogoUrl,
    showCompanyLogo,
    mode,
    isEmail,
    onSaveEmail,
    onSaveLetter,
    target.item,
    templateName,
    subject,
    isActive,
  ]);

  const handleCloseAttempt = useCallback(() => {
    if (saveStatus === 'dirty' || saveStatus === 'error') {
      setConfirmLeaveOpen(true);
      return;
    }
    onClose();
  }, [saveStatus, onClose]);

  const handleSendTest = async () => {
    if (!isEmail || !testEmailAddress.trim()) return;
    setTestSending(true);
    setTestFeedback(null);
    const htmlBody = compileBlocksToHtml(packBlocksWithDesignSettings(blocks, designSettings), {
      brandColor,
      companyName: companyName || 'BEZENT Technologies',
      companyLogoUrl,
      showCompanyLogo,
      mode: 'email',
    });
    try {
      const res = await sendTestEmail({
        templateId: target.item.id,
        recipientEmail: testEmailAddress.trim(),
        htmlBody,
      });
      setTestFeedback({
        type: res.success ? 'success' : 'error',
        message: res.message,
      });
    } catch (err) {
      setTestFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to send test email.',
      });
    } finally {
      setTestSending(false);
    }
  };

  // Global keyboard shortcuts (preserving native text editing inside inputs/contenteditable)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const activeEl = document.activeElement as HTMLElement | null;
      const activeTag = activeEl?.tagName;
      const inEditable =
        activeEl?.getAttribute('contenteditable') === 'true' ||
        activeTag === 'INPUT' ||
        activeTag === 'TEXTAREA' ||
        activeTag === 'SELECT';

      if (e.key === 'Escape') {
        if (inEditable && activeEl) {
          activeEl.blur();
          return;
        }
        setColorMenu(null);
        setFieldMenuMode(null);
        setSlashOpen(false);
        setSelectedIds([]);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleSavePublish();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (!inEditable) {
          e.preventDefault();
          if (e.shiftKey) {
            handleRedo();
          } else {
            handleUndo();
          }
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && !inEditable) {
        if (selectedIds.length > 0) {
          e.preventDefault();
          handleCopyById();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'v' && !inEditable) {
        if (clipboardBlocks.length > 0) {
          e.preventDefault();
          handlePasteAt();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'd' && !inEditable) {
        if (primarySelectedId) {
          e.preventDefault();
          handleDuplicateById(primarySelectedId);
        }
        return;
      }

      if ((e.key === 'Delete' || e.key === 'Backspace') && !inEditable && selectedIds.length > 0) {
        e.preventDefault();
        for (const id of selectedIds) {
          handleDeleteById(id);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleSavePublish,
    handleUndo,
    handleRedo,
    handleCopyById,
    handlePasteAt,
    handleDuplicateById,
    handleDeleteById,
    selectedIds,
    primarySelectedId,
    clipboardBlocks.length,
  ]);

  useEffect(() => {
    if (!colorMenu) return;
    const onDocDown = () => setColorMenu(null);
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, [colorMenu]);

  // Smooth auto-scroll when dragging near top or bottom of canvas scroll viewport
  const handleCanvasDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    const scroller = canvasScrollRef.current;
    if (!scroller) return;
    const rect = scroller.getBoundingClientRect();
    if (e.clientY < rect.top + 64) {
      scroller.scrollTop -= 14;
    } else if (e.clientY > rect.bottom - 64) {
      scroller.scrollTop += 14;
    }
  };

  const compiledPreviewHtml = useMemo(() => {
    const packed = packBlocksWithDesignSettings(blocks, {
      ...designSettings,
      primaryColor: brandColor,
    });
    const rawHtml = compileBlocksToHtml(packed, {
      brandColor,
      companyName: useSampleData ? companyName || 'BEZENT Technologies' : '{{company_name}}',
      companyLogoUrl,
      showCompanyLogo,
      mode,
    });
    if (useSampleData) {
      return interpolateTemplateVars(rawHtml, companyName || 'BEZENT Technologies');
    }
    return renderFriendlyTokensHtml(rawHtml);
  }, [
    blocks,
    designSettings,
    brandColor,
    companyName,
    companyLogoUrl,
    showCompanyLogo,
    mode,
    useSampleData,
  ]);

  const previewSubjectHtml = useMemo(() => {
    const raw = subject || '(No subject)';
    if (useSampleData) {
      return interpolateTemplateVars(raw, companyName || 'BEZENT Technologies');
    }
    return renderFriendlyTokensHtml(raw);
  }, [subject, useSampleData, companyName]);

  const applyAlignment = (align: 'left' | 'center' | 'right') => {
    const ed = activeEditorRef.current;
    if (ed && ed.mode === 'rich') {
      const cmd =
        align === 'center' ? 'justifyCenter' : align === 'right' ? 'justifyRight' : 'justifyLeft';
      ed.execFormat(cmd);
    }
    if (selectedIds.length > 0) {
      pushSnapshot();
      setBlocks((prev) => {
        let next = prev;
        for (const id of selectedIds) {
          next = updateBlockInTree(next, id, (b) => ({ ...b, align }));
        }
        return next;
      });
    }
  };

  const handleInsertFieldResolved = (fieldTag: string) => {
    if (fieldMenuMode === 'replace' && replaceChipContext) {
      replaceChipContext.onReplace(fieldTag);
      return;
    }
    if (activeEditorRef.current) {
      activeEditorRef.current.insertFieldTag(fieldTag);
      return;
    }
    if (selectedBlock?.type === 'button') {
      handleUpdateBlock(selectedBlock.id, { ...selectedBlock, buttonUrl: fieldTag });
      return;
    }
    if (
      selectedBlock &&
      (selectedBlock.type === 'text' ||
        selectedBlock.type === 'heading' ||
        selectedBlock.type === 'footer')
    ) {
      handleUpdateBlock(selectedBlock.id, {
        ...selectedBlock,
        content: `${selectedBlock.content || ''} ${fieldTag}`.trim(),
      });
      return;
    }
    pushSnapshot('subject');
    setSubject((prev) => `${prev}${prev ? ' ' : ''}${fieldTag}`);
  };

  const rawTrigger = isEmail ? (target.item as EmailTemplateItem).triggerEvent : '';
  const cleanTriggerLabel = rawTrigger
    ? rawTrigger.replace(/^(triggered\s+on|sent\s+on)\s+/i, '').trim()
    : '';

  const renderSaveIndicator = () => {
    if (saveStatus === 'saving') {
      return <span className="bezent-studio-savestate is-saving">Saving...</span>;
    }
    if (saveStatus === 'dirty') {
      return <span className="bezent-studio-savestate is-dirty">Unsaved changes</span>;
    }
    if (saveStatus === 'error') {
      return (
        <span className="bezent-studio-savestate is-error" title={saveErrorText || undefined}>
          Save failed
        </span>
      );
    }
    return <span className="bezent-studio-savestate is-saved">All changes saved</span>;
  };

  const handleDropExternalFiles = useCallback(
    async (fileList: FileList, loc: DropLocation, replaceTargetBlock?: TemplateBlock) => {
      setFileDropError(null);
      const { items, errors } = await readDroppedTemplateFiles(fileList);
      if (errors.length > 0) {
        setFileDropError(errors[0] ?? 'Unsupported or oversized file.');
      }
      if (items.length === 0) return;

      let cursorLoc = { ...loc };
      items.forEach((item, idx) => {
        if (item.kind === 'image') {
          setUploadedAssets(
            saveStudioAsset({
              id: `ast_${Date.now().toString(36)}_${idx}`,
              name: item.name,
              dataUrl: item.dataUrl,
              uploadedAt: new Date().toISOString(),
              sizeBytes: item.sizeBytes,
            }),
          );
          if (idx === 0 && replaceTargetBlock && !replaceTargetBlock.locked) {
            handleUpdateBlock(replaceTargetBlock.id, {
              ...replaceTargetBlock,
              imageUrl: item.dataUrl,
              imageAlt: replaceTargetBlock.imageAlt || item.name,
            });
            return;
          }
          handleInsertBlockAt('image', cursorLoc, {
            imageUrl: item.dataUrl,
            imageAlt: item.name,
          });
          cursorLoc = { ...cursorLoc, index: cursorLoc.index + 1 };
        } else {
          handleInsertBlockAt('text', cursorLoc, {
            content: sanitizeRichTextHtml(item.content),
          });
          cursorLoc = { ...cursorLoc, index: cursorLoc.index + 1 };
        }
      });
    },
    [handleInsertBlockAt, handleUpdateBlock],
  );

  const handleDropOnPaper = (e: React.DragEvent<HTMLDivElement>) => {
    setIsFileDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      void handleDropExternalFiles(e.dataTransfer.files, { index: blocks.length });
      return;
    }
    const builtRaw = e.dataTransfer.getData('application/x-bezent-built');
    if (builtRaw) {
      try {
        e.preventDefault();
        e.stopPropagation();
        handleInsertBuiltAt(JSON.parse(builtRaw) as TemplateBlock, { index: blocks.length });
        return;
      } catch {
        // Ignore invalid payload
      }
    }
    const moveId = e.dataTransfer.getData('application/x-bezent-move-id');
    if (moveId) {
      e.preventDefault();
      e.stopPropagation();
      handleMoveBlockTo(moveId, { index: blocks.length });
      return;
    }
    const blockType = e.dataTransfer.getData('application/x-bezent-block') as
      TemplateBlockType | '';
    if (!blockType) return;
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
    handleInsertBlockAt(blockType, { index: blocks.length }, overrides);
  };

  return (
    <EditorCoordinatorContext.Provider value={coordinatorValue}>
      <div
        className="bezent-studio-overlay"
        role="dialog"
        aria-modal="true"
        aria-label={isEmail ? 'Visual Email Studio' : 'Letter Format Studio'}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes('Files')) {
            e.preventDefault();
          }
        }}
        onDrop={(e) => {
          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            e.preventDefault();
            setIsFileDragOver(false);
          }
        }}
      >
        {/* 1. Top Application Header */}
        <header className="bezent-studio-topbar">
          <div className="bezent-studio-topbar__left">
            <Button type="button" variant="outline" size="sm" onClick={handleCloseAttempt}>
              <BezentIcon name="arrowLeft" size={14} /> Back
            </Button>
            <span className="bezent-studio-topbar__sep" aria-hidden="true" />
            <div className="bezent-studio-titlegroup">
              <div className="bezent-studio-titleline">
                <input
                  type="text"
                  className="bezent-studio-name-input"
                  value={templateName}
                  size={Math.max(8, Math.min(38, templateName.length || 12))}
                  aria-label="Template Name"
                  onChange={(e) => {
                    setTemplateName(e.target.value);
                    setSaveStatus('dirty');
                  }}
                />
                {isEmail && (
                  <button
                    type="button"
                    className="bezent-studio-status-btn"
                    onClick={() => {
                      setIsActive((prev) => !prev);
                      setSaveStatus('dirty');
                    }}
                    title="Click to toggle Published / Draft status"
                  >
                    <Badge variant={isActive ? 'success' : 'neutral'}>
                      {isActive ? 'Published' : 'Draft'}
                    </Badge>
                  </button>
                )}
              </div>
              <div className="bezent-studio-meta-line">
                <span className="bezent-studio-subtitle">
                  {isEmail ? 'Visual Email Studio' : 'Letter Format Studio'}
                </span>
                {cleanTriggerLabel && (
                  <span className="bezent-studio-trigger-note">· Sent on {cleanTriggerLabel}</span>
                )}
                {renderSaveIndicator()}
              </div>
            </div>
          </div>

          <div className="bezent-studio-topbar__right">
            <div className="bezent-studio-seg" role="tablist" aria-label="Editor Mode">
              <button
                type="button"
                role="tab"
                aria-selected={studioMode === 'edit'}
                className={`bezent-studio-seg__btn ${studioMode === 'edit' ? 'is-active' : ''}`}
                onClick={() => setStudioMode('edit')}
              >
                Edit
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={studioMode === 'preview'}
                className={`bezent-studio-seg__btn ${studioMode === 'preview' ? 'is-active' : ''}`}
                onClick={() => setStudioMode('preview')}
              >
                <BezentIcon name="eye" size={14} /> Preview
              </button>
            </div>

            <span className="bezent-studio-topbar__sep" aria-hidden="true" />

            {isEmail && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setTestFeedback(null);
                  setTestEmailOpen((v) => !v);
                }}
              >
                <BezentIcon name="send" size={14} /> Send Test
              </Button>
            )}

            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={saveStatus === 'saving'}
              onClick={() => void handleSavePublish()}
            >
              <BezentIcon name="check" size={14} /> Save &amp; Publish
            </Button>
          </div>
        </header>

        {/* Confirm Unsaved Exit */}
        {confirmLeaveOpen && (
          <div className="bezent-studio-confirmbar" role="alert">
            <span>You have unsaved changes. Leave without publishing?</span>
            <div className="bezent-studio-topbar__right">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmLeaveOpen(false)}
              >
                Keep Editing
              </Button>
              <Button type="button" variant="primary" size="sm" onClick={onClose}>
                Discard &amp; Leave
              </Button>
            </div>
          </div>
        )}

        {/* Save Failure Inline Banner */}
        {saveStatus === 'error' && saveErrorText && (
          <Alert variant="error" title="Could not save template">
            {saveErrorText}
          </Alert>
        )}

        {/* File Drop Validation Feedback */}
        {fileDropError && (
          <Alert variant="error" title="File could not be added">
            <div className="bezent-studio-topbar__right">
              <span>{fileDropError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setFileDropError(null)}
              >
                Dismiss
              </Button>
            </div>
          </Alert>
        )}

        {/* Send Test Email Drawer Bar */}
        {testEmailOpen && (
          <div className="bezent-studio-testbar">
            <div className="bezent-studio-testbar__inner">
              <Input
                type="email"
                value={testEmailAddress}
                placeholder="recipient@company.com"
                onChange={(e) => setTestEmailAddress(e.target.value)}
              />
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={testSending}
                disabled={!testEmailAddress.trim()}
                onClick={() => void handleSendTest()}
              >
                Send
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTestEmailOpen(false)}
              >
                Close
              </Button>
            </div>
            {testFeedback && (
              <Alert
                variant={testFeedback.type === 'success' ? 'success' : 'error'}
                title={testFeedback.type === 'success' ? 'Test Sent' : 'Test Delivery Failed'}
              >
                {testFeedback.message}
              </Alert>
            )}
          </div>
        )}

        {/* Preview Toolbar */}
        {studioMode === 'preview' && (
          <div className="bezent-studio-toolbar-wrap">
            <div className="bezent-studio-previewbar">
              <div className="bezent-studio-seg" role="group" aria-label="Preview Device Width">
                <button
                  type="button"
                  className={`bezent-studio-seg__btn ${previewDevice === 'desktop' ? 'is-active' : ''}`}
                  onClick={() => setPreviewDevice('desktop')}
                >
                  <StudioIcon name="desktop" size={14} /> Desktop
                </button>
                <button
                  type="button"
                  className={`bezent-studio-seg__btn ${previewDevice === 'mobile' ? 'is-active' : ''}`}
                  onClick={() => setPreviewDevice('mobile')}
                >
                  <StudioIcon name="mobile" size={14} /> Mobile
                </button>
              </div>

              <label className="bezent-studio-preview-toggle">
                <Switch
                  checked={useSampleData}
                  onChange={(e) => setUseSampleData(e.target.checked)}
                  aria-label="Preview with Sample Information"
                />
                <span>Preview with Sample Information</span>
              </label>
            </div>
          </div>
        )}

        {/* 5-Area Workspace */}
        <div
          className={`bezent-studio-workspace ${studioMode === 'edit' && inspectorOpen ? 'has-drawer' : ''}`.trim()}
          onClick={() => {
            if (studioMode === 'edit') {
              setSelectedIds([]);
            }
          }}
        >
          {/* Area 3: Left Asset & Element Library */}
          {studioMode === 'edit' && (
            <CanvaLeftRail
              activeTab={activeRailTab}
              mode={mode}
              blocks={blocks}
              selectedIds={selectedIds}
              brandColor={brandColor}
              showCompanyLogo={showCompanyLogo}
              companyLogoUrl={companyLogoUrl}
              companyName={companyName}
              designSettings={designSettings}
              mergeTags={target.item.mergeTags}
              uploadedAssets={uploadedAssets}
              savedBlocks={savedBlocks}
              onSelectTab={(tab) => setActiveRailTab(tab)}
              onInsertBlock={(type, presetOverrides) => {
                const selIdx = primarySelectedId
                  ? blocks.findIndex((b) => b.id === primarySelectedId)
                  : blocks.length - 1;
                handleInsertBlockAt(
                  type,
                  { index: selIdx === -1 ? blocks.length : selIdx + 1 },
                  presetOverrides,
                );
              }}
              onInsertBuiltBlock={(built) => {
                const selIdx = primarySelectedId
                  ? blocks.findIndex((b) => b.id === primarySelectedId)
                  : blocks.length - 1;
                handleInsertBuiltAt(built, { index: selIdx === -1 ? blocks.length : selIdx + 1 });
              }}
              onInsertImageAsset={(url, alt) => {
                if (
                  selectedBlock &&
                  (selectedBlock.type === 'image' || selectedBlock.type === 'logo')
                ) {
                  handleUpdateBlock(selectedBlock.id, {
                    ...selectedBlock,
                    imageUrl: url,
                    imageAlt: alt,
                  });
                } else {
                  const selIdx = primarySelectedId
                    ? blocks.findIndex((b) => b.id === primarySelectedId)
                    : blocks.length - 1;
                  handleInsertBlockAt(
                    'image',
                    { index: selIdx === -1 ? blocks.length : selIdx + 1 },
                    { imageUrl: url, imageAlt: alt },
                  );
                }
              }}
              onAddUploadedAsset={(asset) => setUploadedAssets(saveStudioAsset(asset))}
              onDeleteUploadedAsset={(id) => setUploadedAssets(deleteStudioAsset(id))}
              onDeleteSavedBlock={(id) => setSavedBlocks(deleteSavedReusableBlock(id))}
              onInsertField={(field) => handleInsertFieldResolved(field.tag)}
              onApplyPreset={(preset: StudioPreset) => {
                pushSnapshot();
                const next = preset.blocks();
                setBlocks(next);
                setSelectedIds(next[0] ? [next[0].id] : []);
              }}
              onChangeBrandColor={(c) => {
                pushSnapshot('brand');
                setBrandColor(c);
                setDesignSettings((d) => ({ ...d, primaryColor: c }));
              }}
              onChangeShowLogo={(val) => {
                pushSnapshot('logo');
                setShowCompanyLogo(val);
                setBlocks((prev) =>
                  prev.map((b) => (b.type === 'header' ? { ...b, showLogo: val } : b)),
                );
              }}
              onChangeDesignSettings={(patch) => {
                pushSnapshot('design');
                setDesignSettings((d) => ({ ...d, ...patch }));
              }}
              onSelectLayer={(id, additive) => {
                handleSelectBlock(id, additive);
                setInspectorOpen(true);
              }}
              onRenameLayer={(id, name) => {
                pushSnapshot();
                setBlocks((prev) =>
                  updateBlockInTree(prev, id, (b) => ({ ...b, layerName: name || undefined })),
                );
              }}
              onToggleLock={handleToggleLock}
              onDuplicateLayer={handleDuplicateById}
              onDeleteLayer={handleDeleteById}
              onMoveLayerStep={handleMoveBlockStep}
            />
          )}

          {/* Area 4: Central Interactive Canvas (or Compiled Preview) */}
          {studioMode === 'edit' ? (
            <main
              ref={canvasScrollRef}
              className="bezent-studio-canvas-scroll"
              onDragOver={handleCanvasDragOver}
            >
              {/* Area 2: Context-Sensitive Editing Toolbar */}
              <StudioToolbar
                mode={mode}
                selectedBlock={selectedBlock}
                selectedCount={selectedIds.length}
                canUndo={history.length > 0}
                canRedo={redoStack.length > 0}
                activeEditorKind={activeEditorKind}
                fmtState={fmtState}
                fontSizePx={fontSizePx}
                showCompanyLogo={showCompanyLogo}
                mergeTags={target.item.mergeTags}
                colorMenu={colorMenu}
                fieldMenuMode={fieldMenuMode}
                replaceCurrentTag={replaceChipContext?.currentTag}
                slashOpen={slashOpen}
                inspectorOpen={inspectorOpen}
                layersOpen={activeRailTab === 'layers'}
                activeEditorRef={activeEditorRef}
                onUndo={handleUndo}
                onRedo={handleRedo}
                onSetFontSizePx={setFontSizePx}
                onSetColorMenu={setColorMenu}
                onSetFieldMenuMode={setFieldMenuMode}
                onClearReplaceContext={() => setReplaceChipContext(null)}
                onOpenLinkDialog={() => setLinkDialogOpen(true)}
                onUpdateBlock={handleUpdateBlock}
                onApplyAlignment={applyAlignment}
                onInsertImageBlock={() => {
                  const selIdx = primarySelectedId
                    ? blocks.findIndex((b) => b.id === primarySelectedId)
                    : blocks.length - 1;
                  handleInsertBlockAt('image', {
                    index: selIdx === -1 ? blocks.length : selIdx + 1,
                  });
                }}
                onInsertField={(field) => {
                  handleInsertFieldResolved(field.tag);
                  setFieldMenuMode(null);
                  setReplaceChipContext(null);
                }}
                onSlashInsertBlock={(type) => {
                  const selIdx = primarySelectedId
                    ? blocks.findIndex((b) => b.id === primarySelectedId)
                    : blocks.length - 1;
                  handleInsertBlockAt(type, { index: selIdx === -1 ? blocks.length : selIdx + 1 });
                  setSlashOpen(false);
                  slashCallbackRef.current = null;
                }}
                onSlashInsertField={(field) => {
                  slashCallbackRef.current?.({ insertFieldTag: field.tag });
                  setSlashOpen(false);
                  slashCallbackRef.current = null;
                }}
                onCloseSlash={() => {
                  setSlashOpen(false);
                  slashCallbackRef.current = null;
                }}
                onToggleInspector={() => setInspectorOpen((v) => !v)}
                onToggleLayers={() => setActiveRailTab((t) => (t === 'layers' ? null : 'layers'))}
              />

              {/* Email Subject Line Editor */}
              {isEmail && (
                <div className="bezent-studio-subject-bar" onClick={(e) => e.stopPropagation()}>
                  <span className="bezent-studio-subject-bar__label">Subject:</span>
                  <div className="bezent-studio-subject-bar__editor">
                    <ChipRichEditor
                      editorId="studio-email-subject"
                      value={subject}
                      mode="plain"
                      placeholder="Write a clear email subject..."
                      className="bezent-studio-subject-bar__value"
                      ariaLabel="Email Subject"
                      onChange={(nextSubj) => {
                        pushSnapshot('subject');
                        setSubject(nextSubj);
                      }}
                    />
                  </div>
                  <div className="bezent-studio-subject-bar__meta">
                    <span className="bezent-studio-subject-bar__count">{subject.length} chars</span>
                    <button
                      type="button"
                      className="bezent-studio-tb-chipbtn"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (subjectEditorRef.current) {
                          activeEditorRef.current = subjectEditorRef.current;
                        }
                        setReplaceChipContext(null);
                        setFieldMenuMode('insert');
                      }}
                    >
                      <StudioIcon name="field" size={12} />
                      <span>Field</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Focused Interactive Email / Letter Paper (scaled strictly in editor viewport) */}
              <div
                ref={paperScaleRef}
                className={`bezent-studio-paper bezent-studio-paper--custom ${!isEmail ? 'is-letter' : ''} ${previewDevice === 'mobile' ? 'is-mobile-canvas' : ''} ${isDraggingAny ? 'is-dragging-active' : ''} ${isFileDragOver ? 'is-file-dragover' : ''}`.trim()}
                onClick={(e) => e.stopPropagation()}
                onDragOver={(e) => {
                  if (
                    e.dataTransfer.types.includes('application/x-bezent-block') ||
                    e.dataTransfer.types.includes('application/x-bezent-built') ||
                    e.dataTransfer.types.includes('application/x-bezent-move-id') ||
                    e.dataTransfer.types.includes('Files')
                  ) {
                    e.preventDefault();
                    if (e.dataTransfer.types.includes('Files')) {
                      setIsFileDragOver(true);
                    }
                  }
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setIsFileDragOver(false);
                  }
                }}
                onDrop={handleDropOnPaper}
              >
                {isFileDragOver && (
                  <div className="bezent-studio-file-overlay" aria-hidden="true">
                    <span>Drop image or text file to add to template</span>
                  </div>
                )}
                {isDraggingAny && <div className="bezent-studio-snap-guide" aria-hidden="true" />}

                {blocks.length === 0 ? (
                  <AddContentMenu
                    mode={mode}
                    insertIndex={0}
                    variant="empty"
                    onInsert={(type, index) => handleInsertBlockAt(type, { index })}
                  />
                ) : (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragStart={() => setIsDraggingAny(true)}
                    onDragCancel={() => setIsDraggingAny(false)}
                    onDragEnd={handleDragEnd}
                  >
                    <SortableContext
                      items={blocks.map((b) => b.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      {blocks.map((block, idx) => (
                        <React.Fragment key={block.id}>
                          {idx > 0 && (
                            <AddContentMenu
                              mode={mode}
                              insertIndex={idx}
                              variant="between"
                              onInsert={(type, index) => handleInsertBlockAt(type, { index })}
                            />
                          )}
                          <CanvasBlockCard
                            block={block}
                            mode={mode}
                            brandColor={brandColor}
                            companyName={companyName || 'Company Name'}
                            companyLogoUrl={companyLogoUrl}
                            showCompanyLogo={showCompanyLogo}
                            selectedIds={selectedIds}
                            justCreatedId={justCreatedId}
                            location={{ index: idx }}
                            isFirst={idx === 0}
                            isLast={idx === blocks.length - 1}
                            hasClipboard={clipboardBlocks.length > 0}
                            onSelect={handleSelectBlock}
                            onOpenSettings={(id) => {
                              setSelectedIds([id]);
                              setInspectorOpen(true);
                            }}
                            onInsertBlockAt={handleInsertBlockAt}
                            onInsertBuiltAt={handleInsertBuiltAt}
                            onMoveBlockTo={handleMoveBlockTo}
                            onDropFiles={(files, loc, replaceTarget) => {
                              setIsFileDragOver(false);
                              void handleDropExternalFiles(files, loc, replaceTarget);
                            }}
                            onEnterSplit={(loc) => handleInsertBlockAt('text', loc)}
                            onEmptyBackspace={(id) => {
                              if (blocks.length > 1) {
                                handleDeleteById(id);
                              }
                            }}
                            onChangeBlock={handleUpdateBlock}
                            onMoveStep={handleMoveBlockStep}
                            onDuplicate={handleDuplicateById}
                            onCopy={handleCopyById}
                            onPasteBelow={handlePasteAt}
                            onToggleLock={handleToggleLock}
                            onSaveReusable={(b) =>
                              setSavedBlocks(saveReusableBlock(b.layerName || b.type, b, 'custom'))
                            }
                            onDelete={handleDeleteById}
                          />
                        </React.Fragment>
                      ))}
                    </SortableContext>
                  </DndContext>
                )}

                {blocks.length > 0 && (
                  <AddContentMenu
                    mode={mode}
                    insertIndex={blocks.length}
                    variant="end"
                    onInsert={(type, index) => handleInsertBlockAt(type, { index })}
                  />
                )}
              </div>
            </main>
          ) : (
            <main className="bezent-studio-canvas-scroll bezent-studio-canvas-scroll--preview">
              {isEmail && (
                <div
                  className={`bezent-studio-subject-bar ${previewDevice === 'mobile' ? 'is-mobile' : ''}`}
                >
                  <span className="bezent-studio-subject-bar__label">Subject:</span>
                  <span
                    className="bezent-studio-subject-bar__value"
                    dangerouslySetInnerHTML={{ __html: previewSubjectHtml }}
                  />
                </div>
              )}

              <div
                className={`bezent-studio-preview-sheet ${previewDevice === 'mobile' ? 'is-mobile' : ''} ${!isEmail ? 'is-letter' : ''}`.trim()}
              >
                <iframe
                  title={isEmail ? 'Compiled Email Preview' : 'Compiled Letter Preview'}
                  className="bezent-studio-preview-iframe"
                  sandbox="allow-same-origin"
                  srcDoc={compiledPreviewHtml}
                />
              </div>
            </main>
          )}

          {/* Area 5: Right-Side Properties Inspector */}
          {studioMode === 'edit' && (
            <ContextualSettingsDrawer
              isOpen={inspectorOpen}
              block={selectedBlock}
              mode={mode}
              brandColor={brandColor}
              companyLogoUrl={companyLogoUrl}
              showCompanyLogo={showCompanyLogo}
              designSettings={designSettings}
              onChangeBlock={(updated) => handleUpdateBlock(updated.id, updated)}
              onChangeBrandColor={(c) => {
                pushSnapshot('brand');
                setBrandColor(c);
                setDesignSettings((d) => ({ ...d, primaryColor: c }));
              }}
              onChangeShowLogo={(val) => {
                pushSnapshot('logo');
                setShowCompanyLogo(val);
                setBlocks((prev) =>
                  prev.map((b) => (b.type === 'header' ? { ...b, showLogo: val } : b)),
                );
              }}
              onChangeDesignSettings={(patch) => {
                pushSnapshot('design');
                setDesignSettings((d) => ({ ...d, ...patch }));
              }}
              onToggleLock={handleToggleLock}
              onSaveReusable={(b, name) => setSavedBlocks(saveReusableBlock(name, b, 'custom'))}
              onUploadAsset={(name, dataUrl, sizeBytes) =>
                setUploadedAssets(
                  saveStudioAsset({
                    id: `ast_${Date.now().toString(36)}`,
                    name,
                    dataUrl,
                    uploadedAt: new Date().toISOString(),
                    sizeBytes,
                  }),
                )
              }
              onClose={() => setInspectorOpen(false)}
              onDelete={() => {
                if (selectedBlock) handleDeleteById(selectedBlock.id);
              }}
            />
          )}
        </div>

        {/* Bottom Workspace Controls: Zoom, Responsive Width, Status */}
        <footer className="bezent-studio-bottom-bar">
          <div className="bezent-studio-bottom-bar__left">
            <div className="bezent-studio-seg" role="group" aria-label="Canvas Viewport Width">
              <button
                type="button"
                className={`bezent-studio-seg__btn ${previewDevice === 'desktop' ? 'is-active' : ''}`}
                onClick={() => setPreviewDevice('desktop')}
                title="Desktop width"
              >
                <StudioIcon name="desktop" size={13} /> Desktop
              </button>
              <button
                type="button"
                className={`bezent-studio-seg__btn ${previewDevice === 'mobile' ? 'is-active' : ''}`}
                onClick={() => setPreviewDevice('mobile')}
                title="Mobile width"
              >
                <StudioIcon name="mobile" size={13} /> Mobile
              </button>
            </div>
            <span aria-hidden="true">·</span>
            <span>
              {blocks.length} {blocks.length === 1 ? 'section' : 'sections'}
            </span>
          </div>

          <div className="bezent-studio-bottom-bar__right" aria-label="Canvas zoom controls">
            <button
              type="button"
              className="bezent-studio-zoom-btn"
              title="Zoom out"
              aria-label="Zoom out"
              disabled={canvasZoom <= 50}
              onClick={() => setCanvasZoom((z) => Math.max(50, z - 10))}
            >
              <StudioIcon name="zoomOut" size={13} />
            </button>
            <select
              aria-label="Zoom percentage"
              className="bezent-studio-zoom-select"
              value={canvasZoom}
              onChange={(e) => setCanvasZoom(Number(e.target.value))}
            >
              {[50, 75, 90, 100, 110, 125, 150].map((pct) => (
                <option key={pct} value={pct}>
                  {pct}%
                </option>
              ))}
            </select>
            <button
              type="button"
              className="bezent-studio-zoom-btn"
              title="Zoom in"
              aria-label="Zoom in"
              disabled={canvasZoom >= 150}
              onClick={() => setCanvasZoom((z) => Math.min(150, z + 10))}
            >
              <StudioIcon name="zoomIn" size={13} />
            </button>
            <button
              type="button"
              className="bezent-studio-zoom-textbtn"
              onClick={() => setCanvasZoom(90)}
              title="Fit canvas to workspace"
            >
              Fit
            </button>
            <button
              type="button"
              className="bezent-studio-zoom-textbtn"
              onClick={() => setCanvasZoom(100)}
              title="Reset zoom to 100%"
            >
              Reset
            </button>
          </div>
        </footer>

        <InsertLinkDialog
          isOpen={linkDialogOpen}
          onInsert={(url, label) => activeEditorRef.current?.insertLink(url, label)}
          onClose={() => setLinkDialogOpen(false)}
        />
      </div>
    </EditorCoordinatorContext.Provider>
  );
}
