import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable';
import {
  Alert,
  Badge,
  Button,
  FormField,
  Inline,
  Input,
  Stack,
  Switch,
  Textarea,
} from '../../../../../design-system/components';
import { useOptionalAuth } from '../../../../../platform/auth';
import { sendTestEmail } from '../../api/notificationSettingsApi';
import type {
  EmailTemplateItem,
  LetterFormatItem,
  TemplateBlock,
  TemplateBlockType,
} from '../types';
import {
  SAMPLE_STUDIO_VARS,
  STUDIO_BRAND_COLORS,
  compileBlocksToHtml,
  compileBlocksToText,
  createBlock,
  getPaletteForMode,
  getPresetsForMode,
  interpolateTemplateVars,
  legacyBodyToBlocks,
  nextBlockId,
} from './templateCompiler';
import { CanvasBlockCard } from './CanvasBlockCard';
import { BlockInspector } from './BlockInspector';

export type StudioTarget =
  { kind: 'email'; item: EmailTemplateItem } | { kind: 'letter'; item: LetterFormatItem };

export interface TemplateStudioModalProps {
  isOpen: boolean;
  target: StudioTarget | null;
  onClose: () => void;
  onSaveEmail?: (updated: EmailTemplateItem) => void;
  onSaveLetter?: (updated: LetterFormatItem) => void;
}

const BRAND_CLASS_MAP: Record<string, string> = {
  '#2563eb': '',
  '#1e3a8a': 'is-brand-navy',
  '#4f46e5': 'is-brand-indigo',
  '#7c3aed': 'is-brand-purple',
  '#0f766e': 'is-brand-teal',
  '#059669': 'is-brand-emerald',
  '#d97706': 'is-brand-amber',
  '#ea580c': 'is-brand-coral',
  '#e11d48': 'is-brand-rose',
  '#1e293b': 'is-brand-slate',
};

const SWATCH_CLASS_MAP: Record<string, string> = {
  '#2563eb': 'bezent-studio-swatch--blue',
  '#1e3a8a': 'bezent-studio-swatch--navy',
  '#4f46e5': 'bezent-studio-swatch--indigo',
  '#7c3aed': 'bezent-studio-swatch--purple',
  '#0f766e': 'bezent-studio-swatch--teal',
  '#059669': 'bezent-studio-swatch--emerald',
  '#d97706': 'bezent-studio-swatch--amber',
  '#ea580c': 'bezent-studio-swatch--coral',
  '#e11d48': 'bezent-studio-swatch--rose',
  '#1e293b': 'bezent-studio-swatch--slate',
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
  onSaveEmail?: (updated: EmailTemplateItem) => void;
  onSaveLetter?: (updated: LetterFormatItem) => void;
}) {
  const auth = useOptionalAuth();
  const activeCompany = auth?.activeCompany;
  const companyName = activeCompany?.companyName || 'BEZENT';
  const companyLogoUrl = activeCompany?.logoUrl;

  const isEmail = target.kind === 'email';
  const initialBlocks = useMemo<TemplateBlock[]>(() => {
    if (Array.isArray(target.item.blocks) && target.item.blocks.length > 0) {
      return target.item.blocks;
    }
    const rawBody = isEmail ? target.item.body : target.item.bodyContent;
    return legacyBodyToBlocks(rawBody, {
      title: isEmail ? '{{company_name}}' : target.item.name,
      showLogo: target.item.showCompanyLogo,
    });
  }, [isEmail, target]);

  const [blocks, setBlocks] = useState<TemplateBlock[]>(initialBlocks);
  const initialBrand = target.item.brandColor || '#2563eb';
  const [brandColor, setBrandColor] = useState(initialBrand);
  const [history, setHistory] = useState<{ blocks: TemplateBlock[]; brandColor: string }[]>([
    { blocks: initialBlocks, brandColor: initialBrand },
  ]);
  const [historyIdx, setHistoryIdx] = useState(0);

  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(
    initialBlocks[0]?.id ?? null,
  );
  const [leftTab, setLeftTab] = useState<'blocks' | 'presets' | 'brand'>('blocks');
  const [mobilePreview, setMobilePreview] = useState(false);
  const [sampleMode, setSampleMode] = useState(true);

  const [subject, setSubject] = useState(isEmail ? target.item.subject : target.item.name);
  const [showCompanyLogo, setShowCompanyLogo] = useState(target.item.showCompanyLogo);
  const [isActive, setIsActive] = useState(target.item.status === 'published');
  const [isDirty, setIsDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [pendingPresetId, setPendingPresetId] = useState<string | null>(null);
  const subjectRef = useRef<HTMLTextAreaElement>(null);

  const insertSubjectTag = (tag: string) => {
    const el = subjectRef.current;
    if (!el) {
      setSubject((prev) => (prev ? `${prev} ${tag}` : tag));
      setIsDirty(true);
      return;
    }
    const start = el.selectionStart ?? subject.length;
    const end = el.selectionEnd ?? subject.length;
    const next = subject.slice(0, start) + tag + subject.slice(end);
    setSubject(next);
    setIsDirty(true);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + tag.length, start + tag.length);
    });
  };

  const [showTestBar, setShowTestBar] = useState(false);
  const [testEmail, setTestEmail] = useState('');
  const [testSending, setTestSending] = useState(false);
  const [testFeedback, setTestFeedback] = useState<{
    type: 'success' | 'error';
    msg: string;
  } | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const commitState = useCallback(
    (nextBlocks: TemplateBlock[], nextBrandColor = brandColor) => {
      setBlocks(nextBlocks);
      setBrandColor(nextBrandColor);
      setIsDirty(true);
      setHistory((prev) =>
        [
          ...prev.slice(0, historyIdx + 1),
          { blocks: nextBlocks, brandColor: nextBrandColor },
        ].slice(-30),
      );
      setHistoryIdx((prev) => Math.min(prev + 1, 29));
    },
    [brandColor, historyIdx],
  );

  const commitBlocks = useCallback(
    (next: TemplateBlock[]) => {
      commitState(next, brandColor);
    },
    [brandColor, commitState],
  );

  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  const handleUndo = useCallback(() => {
    if (!canUndo) return;
    const nextIdx = historyIdx - 1;
    const snap = history[nextIdx]!;
    setHistoryIdx(nextIdx);
    setBlocks(snap.blocks);
    setBrandColor(snap.brandColor);
    setIsDirty(nextIdx > 0);
  }, [canUndo, history, historyIdx]);

  const handleRedo = useCallback(() => {
    if (!canRedo) return;
    const nextIdx = historyIdx + 1;
    const snap = history[nextIdx]!;
    setHistoryIdx(nextIdx);
    setBlocks(snap.blocks);
    setBrandColor(snap.brandColor);
    setIsDirty(true);
  }, [canRedo, history, historyIdx]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo]);

  const handleAddBlock = (type: TemplateBlockType) => {
    const block = createBlock(type);
    const selIdx = blocks.findIndex((b) => b.id === selectedBlockId);
    const next =
      selIdx >= 0
        ? [...blocks.slice(0, selIdx + 1), block, ...blocks.slice(selIdx + 1)]
        : [...blocks, block];
    commitBlocks(next);
    setSelectedBlockId(block.id);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIdx = blocks.findIndex((b) => b.id === active.id);
    const newIdx = blocks.findIndex((b) => b.id === over.id);
    if (oldIdx < 0 || newIdx < 0) return;
    commitBlocks(arrayMove(blocks, oldIdx, newIdx));
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= blocks.length) return;
    commitBlocks(arrayMove(blocks, index, targetIdx));
  };

  const handleDuplicate = (index: number) => {
    const src = blocks[index];
    if (!src) return;
    const clone: TemplateBlock = {
      ...JSON.parse(JSON.stringify(src)),
      id: nextBlockId(),
    };
    const next = [...blocks.slice(0, index + 1), clone, ...blocks.slice(index + 1)];
    commitBlocks(next);
    setSelectedBlockId(clone.id);
  };

  const handleDeleteBlock = (id: string) => {
    const next = blocks.filter((b) => b.id !== id);
    commitBlocks(next);
    if (selectedBlockId === id) {
      setSelectedBlockId(next[0]?.id ?? null);
    }
  };

  const handleUpdateBlock = (updated: TemplateBlock) => {
    commitBlocks(blocks.map((b) => (b.id === updated.id ? updated : b)));
  };

  const handleSave = () => {
    const compiledText = compileBlocksToText(blocks);
    const compiledHtml = compileBlocksToHtml(blocks, {
      brandColor,
      companyName: '{{company_name}}',
      companyLogoUrl,
      showCompanyLogo,
      mode: isEmail ? 'email' : 'letter',
    });

    if (target.kind === 'email' && onSaveEmail) {
      onSaveEmail({
        ...target.item,
        subject: subject.trim() || target.item.subject,
        body: compiledText || target.item.body,
        htmlBody: compiledHtml,
        blocks,
        brandColor,
        showCompanyLogo,
        status: isActive ? 'published' : 'draft',
      });
    } else if (target.kind === 'letter' && onSaveLetter) {
      onSaveLetter({
        ...target.item,
        bodyContent: compiledText || target.item.bodyContent,
        blocks,
        brandColor,
        showCompanyLogo,
        status: isActive ? 'published' : 'draft',
      });
    }
    onClose();
  };

  const handleSendTest = async () => {
    const recipient = testEmail.trim();
    if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
      setTestFeedback({ type: 'error', msg: 'Please enter a valid recipient email address.' });
      return;
    }
    setTestSending(true);
    setTestFeedback(null);
    try {
      const compiledHtml = compileBlocksToHtml(blocks, {
        brandColor,
        companyName: '{{company_name}}',
        companyLogoUrl,
        showCompanyLogo,
        mode: isEmail ? 'email' : 'letter',
      });
      await sendTestEmail({
        templateId: target.item.id,
        recipientEmail: recipient,
        htmlBody: compiledHtml,
        sampleVariables: {
          ...SAMPLE_STUDIO_VARS,
          company_name: companyName,
        },
      });
      setTestFeedback({ type: 'success', msg: `Test email dispatched to ${recipient}.` });
    } catch (err) {
      setTestFeedback({
        type: 'error',
        msg: err instanceof Error ? err.message : 'Failed to dispatch test email.',
      });
    } finally {
      setTestSending(false);
    }
  };

  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) ?? null;
  const brandColorClass = BRAND_CLASS_MAP[brandColor] ?? '';
  const displayedSubject = sampleMode ? interpolateTemplateVars(subject, companyName) : subject;
  const studioMode = isEmail ? 'email' : 'letter';
  const paletteItems = useMemo(() => getPaletteForMode(studioMode), [studioMode]);
  const presetItems = useMemo(() => getPresetsForMode(studioMode), [studioMode]);

  const handleRequestClose = () => {
    if (isDirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
  };

  return (
    <div className="bezent-studio-overlay" role="dialog" aria-label="Visual Template Studio">
      {/* Top Studio Bar */}
      <header className="bezent-studio-topbar">
        <div className="bezent-studio-topbar__left">
          <Button size="sm" variant="secondary" type="button" onClick={handleRequestClose}>
            ← Back
          </Button>
          <Stack gap="xs">
            <Inline gap="xs" align="center">
              <h2 className="bezent-studio-title">{target.item.name}</h2>
              <Badge variant={isActive ? 'success' : 'neutral'}>
                {isActive ? 'Active' : 'Paused'}
              </Badge>
              {isDirty && <Badge variant="warning">Unsaved</Badge>}
            </Inline>
            <span className="bezent-studio-subtitle">
              {isEmail
                ? `${target.item.triggerEvent} · Visual Email Studio`
                : 'A4 Letter Format Studio'}
            </span>
          </Stack>
        </div>

        <div className="bezent-studio-topbar__center">
          <Button
            size="sm"
            variant="outline"
            type="button"
            disabled={!canUndo}
            onClick={handleUndo}
          >
            Undo
          </Button>
          <Button
            size="sm"
            variant="outline"
            type="button"
            disabled={!canRedo}
            onClick={handleRedo}
          >
            Redo
          </Button>
          {isEmail && (
            <div className="bezent-studio-seg" role="group" aria-label="Preview width">
              <button
                type="button"
                className={`bezent-studio-seg__btn ${!mobilePreview ? 'is-active' : ''}`}
                onClick={() => setMobilePreview(false)}
              >
                Desktop
              </button>
              <button
                type="button"
                className={`bezent-studio-seg__btn ${mobilePreview ? 'is-active' : ''}`}
                onClick={() => setMobilePreview(true)}
              >
                Mobile
              </button>
            </div>
          )}
          <Button
            size="sm"
            variant={sampleMode ? 'secondary' : 'outline'}
            type="button"
            onClick={() => setSampleMode((s) => !s)}
          >
            {sampleMode ? 'Sample Data: ON' : 'Sample Data: OFF'}
          </Button>
        </div>

        <div className="bezent-studio-topbar__right">
          {isEmail && (
            <Button
              size="sm"
              variant={showTestBar ? 'secondary' : 'outline'}
              type="button"
              onClick={() => {
                setShowTestBar((p) => !p);
                setTestFeedback(null);
              }}
            >
              Send Test
            </Button>
          )}
          <Button size="sm" variant="primary" type="button" onClick={handleSave}>
            Save &amp; Publish
          </Button>
        </div>
      </header>

      {confirmDiscard && (
        <div className="bezent-studio-confirmbar">
          <span>You have unsaved template changes. Discard and exit?</span>
          <Inline gap="xs">
            <Button
              size="sm"
              variant="outline"
              type="button"
              onClick={() => setConfirmDiscard(false)}
            >
              Keep Editing
            </Button>
            <Button size="sm" variant="primary" type="button" onClick={onClose}>
              Discard Changes
            </Button>
          </Inline>
        </div>
      )}

      {showTestBar && (
        <div className="bezent-studio-testbar">
          <div className="bezent-studio-testbar__inner">
            <Input
              type="email"
              placeholder="Recipient email for test..."
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
            />
            <Button
              size="sm"
              variant="primary"
              type="button"
              disabled={testSending}
              onClick={() => {
                void handleSendTest();
              }}
            >
              {testSending ? 'Sending...' : 'Dispatch Test'}
            </Button>
            <Button size="sm" variant="ghost" type="button" onClick={() => setShowTestBar(false)}>
              ×
            </Button>
          </div>
          {testFeedback && (
            <Alert variant={testFeedback.type === 'success' ? 'success' : 'error'}>
              {testFeedback.msg}
            </Alert>
          )}
        </div>
      )}

      {/* 3-Pane Studio Workspace */}
      <div className="bezent-studio-workspace">
        {/* Left Rail: Elements, Presets, Brand */}
        <aside className="bezent-studio-rail" aria-label="Template Elements">
          <nav className="bezent-studio-tabs" aria-label="Studio Library">
            <button
              type="button"
              className={`bezent-studio-tabs__btn ${leftTab === 'blocks' ? 'is-active' : ''}`}
              onClick={() => setLeftTab('blocks')}
            >
              Blocks
            </button>
            <button
              type="button"
              className={`bezent-studio-tabs__btn ${leftTab === 'presets' ? 'is-active' : ''}`}
              onClick={() => setLeftTab('presets')}
            >
              Presets
            </button>
            <button
              type="button"
              className={`bezent-studio-tabs__btn ${leftTab === 'brand' ? 'is-active' : ''}`}
              onClick={() => setLeftTab('brand')}
            >
              Brand
            </button>
          </nav>

          {leftTab === 'blocks' && (
            <Stack gap="sm">
              {(['layout', 'content'] as const).map((cat) => {
                const group = paletteItems.filter((item) => item.category === cat);
                if (group.length === 0) return null;
                return (
                  <div key={cat}>
                    <h3 className="bezent-studio-rail-heading">
                      {cat === 'layout' ? 'Layout' : 'Content'}
                    </h3>
                    <div className="bezent-studio-palette-grid">
                      {group.map((item) => (
                        <button
                          key={item.type}
                          type="button"
                          className="bezent-studio-tile"
                          onClick={() => handleAddBlock(item.type)}
                        >
                          <span className="bezent-studio-tile__glyph" aria-hidden="true">
                            {item.glyph}
                          </span>
                          <span className="bezent-studio-tile__label">{item.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </Stack>
          )}

          {leftTab === 'presets' && (
            <Stack gap="sm">
              <span className="bezent-card__desc">Apply a starter layout (Undo anytime):</span>
              {presetItems.map((preset) => (
                <div key={preset.id} className="bezent-studio-preset-wrap">
                  <button
                    type="button"
                    className="bezent-studio-palette-item"
                    onClick={() => {
                      if (blocks.length > 0) {
                        setPendingPresetId(preset.id);
                      } else {
                        const next = preset.blocks();
                        commitBlocks(next);
                        setSelectedBlockId(next[0]?.id ?? null);
                      }
                    }}
                  >
                    <span className="bezent-studio-palette-item__label">{preset.name}</span>
                    <span className="bezent-studio-palette-item__desc">{preset.description}</span>
                  </button>
                  {pendingPresetId === preset.id && (
                    <div className="bezent-studio-preset-confirm">
                      <span>Replace current blocks?</span>
                      <Inline gap="xs">
                        <Button
                          size="sm"
                          variant="outline"
                          type="button"
                          onClick={() => setPendingPresetId(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          type="button"
                          onClick={() => {
                            const next = preset.blocks();
                            commitBlocks(next);
                            setSelectedBlockId(next[0]?.id ?? null);
                            setPendingPresetId(null);
                          }}
                        >
                          Apply
                        </Button>
                      </Inline>
                    </div>
                  )}
                </div>
              ))}
            </Stack>
          )}

          {leftTab === 'brand' && (
            <Stack gap="md">
              {isEmail && (
                <Stack gap="xs">
                  <FormField label="Email Subject Line">
                    <Textarea
                      ref={subjectRef}
                      rows={2}
                      value={subject}
                      onChange={(e) => {
                        setSubject(e.target.value);
                        setIsDirty(true);
                      }}
                      placeholder="Enter subject..."
                    />
                  </FormField>
                  {target.item.mergeTags.length > 0 && (
                    <Inline gap="xs" wrap>
                      {target.item.mergeTags.map((tag) => (
                        <Button
                          key={tag}
                          size="sm"
                          variant="outline"
                          type="button"
                          onClick={() => insertSubjectTag(tag)}
                        >
                          {tag}
                        </Button>
                      ))}
                    </Inline>
                  )}
                </Stack>
              )}

              <FormField label="Accent Brand Color">
                <div className="bezent-studio-swatch-row">
                  {STUDIO_BRAND_COLORS.map((c) => (
                    <button
                      key={c.value}
                      type="button"
                      title={c.label}
                      aria-label={c.label}
                      className={`bezent-studio-swatch ${SWATCH_CLASS_MAP[c.value] ?? ''} ${
                        brandColor === c.value ? 'is-active' : ''
                      }`}
                      onClick={() => commitState(blocks, c.value)}
                    />
                  ))}
                </div>
              </FormField>

              <Inline justify="between" align="center">
                <span>Template Active</span>
                <Switch
                  checked={isActive}
                  onChange={(e) => {
                    setIsActive(e.target.checked);
                    setIsDirty(true);
                  }}
                  aria-label="Template Active"
                />
              </Inline>

              <Inline justify="between" align="center">
                <span>Show Company Logo</span>
                <Switch
                  checked={showCompanyLogo}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setShowCompanyLogo(checked);
                    commitBlocks(
                      blocks.map((b) => (b.type === 'header' ? { ...b, showLogo: checked } : b)),
                    );
                  }}
                  aria-label="Show Company Logo"
                />
              </Inline>
            </Stack>
          )}
        </aside>

        {/* Center Canvas */}
        <main className="bezent-studio-canvas-scroll">
          {isEmail && (
            <div className={`bezent-studio-subject-bar ${mobilePreview ? 'is-mobile' : ''}`}>
              <span className="bezent-studio-subject-bar__label">Subject</span>
              <span className="bezent-studio-subject-bar__value">{displayedSubject}</span>
            </div>
          )}

          <div
            className={`bezent-studio-paper ${mobilePreview ? 'is-mobile' : ''} ${
              !isEmail ? 'is-letter' : ''
            }`}
          >
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragEnd={handleDragEnd}
            >
              <SortableContext
                items={blocks.map((b) => b.id)}
                strategy={verticalListSortingStrategy}
              >
                {blocks.map((block, index) => (
                  <CanvasBlockCard
                    key={block.id}
                    block={block}
                    index={index}
                    total={blocks.length}
                    isSelected={block.id === selectedBlockId}
                    sampleMode={sampleMode}
                    companyName={companyName}
                    companyLogoUrl={companyLogoUrl}
                    showCompanyLogo={showCompanyLogo}
                    brandColorClass={brandColorClass}
                    onSelect={setSelectedBlockId}
                    onChangeBlock={handleUpdateBlock}
                    onMoveUp={(i) => handleMove(i, -1)}
                    onMoveDown={(i) => handleMove(i, 1)}
                    onDuplicate={handleDuplicate}
                    onDelete={handleDeleteBlock}
                  />
                ))}
              </SortableContext>
            </DndContext>
          </div>
        </main>

        {/* Right Rail: Context-Sensitive Block Inspector */}
        <aside className="bezent-studio-inspector" aria-label="Block Properties">
          <BlockInspector
            block={selectedBlock}
            mergeTags={target.item.mergeTags}
            onChange={handleUpdateBlock}
            onDuplicate={() => {
              const idx = blocks.findIndex((b) => b.id === selectedBlockId);
              if (idx >= 0) handleDuplicate(idx);
            }}
            onDelete={() => {
              if (selectedBlockId) handleDeleteBlock(selectedBlockId);
            }}
          />
        </aside>
      </div>
    </div>
  );
}
