import React, { useMemo, useRef, useState } from 'react';
import { Button } from '../../../../../design-system/components/Button/Button';
import { FormField } from '../../../../../design-system/components/FormField/FormField';
import { IconButton } from '../../../../../design-system/components/IconButton/IconButton';
import { Select } from '../../../../../design-system/components/Select/Select';
import { Switch } from '../../../../../design-system/components/Switch/Switch';
import { BezentIcon } from '../../../../../design-system/icons';
import type {
  EmailDesignSettings,
  EmailSafeFontKey,
  SavedReusableBlock,
  TemplateBlock,
  TemplateBlockType,
  UploadedStudioAsset,
} from '../types';
import { LayersPanel } from './LayersPanel';
import { StudioColorPicker } from './StudioColorPicker';
import { StudioIcon, type StudioIconName } from './StudioIcons';
import { readDroppedTemplateFiles } from './studioStorage';
import {
  BLOCK_TYPE_META,
  BRAND_CLASS_MAP,
  EMAIL_FONT_FAMILIES,
  SWATCH_CLASS_MAP,
} from './studioBrandHelpers';
import {
  LAYOUT_PRESETS,
  SECTION_TEMPLATE_PRESETS,
  STUDIO_BRAND_COLORS,
  TEXT_PRESETS,
  cloneBlockWithNewIds,
  getPaletteForMode,
  getPresetsForMode,
  listDynamicFields,
  type DynamicFieldMeta,
  type StudioPreset,
} from './templateCompiler';

export type CanvaRailTab =
  'templates' | 'text' | 'elements' | 'layouts' | 'brand' | 'uploads' | 'fields' | 'layers';

interface CanvaLeftRailProps {
  activeTab: CanvaRailTab | null;
  mode: 'email' | 'letter';
  blocks: TemplateBlock[];
  selectedIds: string[];
  brandColor: string;
  showCompanyLogo: boolean;
  companyLogoUrl?: string | null;
  companyName?: string;
  designSettings: EmailDesignSettings;
  mergeTags?: string[];
  uploadedAssets: UploadedStudioAsset[];
  savedBlocks: SavedReusableBlock[];
  onSelectTab: (tab: CanvaRailTab | null) => void;
  onInsertBlock: (type: TemplateBlockType, presetOverrides?: Record<string, unknown>) => void;
  onInsertBuiltBlock: (block: TemplateBlock) => void;
  onInsertImageAsset: (url: string, alt: string) => void;
  onAddUploadedAsset: (asset: UploadedStudioAsset) => void;
  onDeleteUploadedAsset: (assetId: string) => void;
  onDeleteSavedBlock: (savedId: string) => void;
  onInsertField: (field: DynamicFieldMeta) => void;
  onApplyPreset: (preset: StudioPreset) => void;
  onChangeBrandColor: (color: string) => void;
  onChangeShowLogo: (show: boolean) => void;
  onChangeDesignSettings: (patch: Partial<EmailDesignSettings>) => void;
  onSelectLayer: (blockId: string | null, additive?: boolean) => void;
  onRenameLayer: (blockId: string, name: string) => void;
  onToggleLock: (blockId: string) => void;
  onDuplicateLayer: (blockId: string) => void;
  onDeleteLayer: (blockId: string) => void;
  onMoveLayerStep: (blockId: string, delta: -1 | 1) => void;
}

const RAIL_ITEMS: readonly { id: CanvaRailTab; label: string; icon: StudioIconName }[] = [
  { id: 'templates', label: 'Templates', icon: 'template' },
  { id: 'text', label: 'Text', icon: 'heading' },
  { id: 'elements', label: 'Elements', icon: 'elements' },
  { id: 'layouts', label: 'Layouts', icon: 'layouts' },
  { id: 'brand', label: 'Brand', icon: 'palette' },
  { id: 'uploads', label: 'Uploads', icon: 'upload' },
  { id: 'fields', label: 'Fields', icon: 'field' },
  { id: 'layers', label: 'Layers', icon: 'layers' },
];

export function CanvaLeftRail({
  activeTab,
  mode,
  blocks,
  selectedIds,
  brandColor,
  showCompanyLogo,
  companyLogoUrl,
  companyName,
  designSettings,
  mergeTags,
  uploadedAssets,
  savedBlocks,
  onSelectTab,
  onInsertBlock,
  onInsertBuiltBlock,
  onInsertImageAsset,
  onAddUploadedAsset,
  onDeleteUploadedAsset,
  onDeleteSavedBlock,
  onInsertField,
  onApplyPreset,
  onChangeBrandColor,
  onChangeShowLogo,
  onChangeDesignSettings,
  onSelectLayer,
  onRenameLayer,
  onToggleLock,
  onDuplicateLayer,
  onDeleteLayer,
  onMoveLayerStep,
}: CanvaLeftRailProps) {
  const [confirmPreset, setConfirmPreset] = useState<StudioPreset | null>(null);
  const [fieldQuery, setFieldQuery] = useState('');
  const [assetQuery, setAssetQuery] = useState('');
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadDragOver, setUploadDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const palette = useMemo(() => getPaletteForMode(mode), [mode]);
  const presets = useMemo(() => getPresetsForMode(mode), [mode]);

  const fields = useMemo(() => {
    const all = listDynamicFields(mergeTags);
    const q = fieldQuery.trim().toLowerCase();
    if (!q) return all;
    return all.filter(
      (f) =>
        f.label.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.sampleValue.toLowerCase().includes(q),
    );
  }, [mergeTags, fieldQuery]);

  const filteredAssets = useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    return uploadedAssets.filter((a) => !q || a.name.toLowerCase().includes(q));
  }, [uploadedAssets, assetQuery]);

  const usedImageUrls = useMemo(() => {
    const urls = new Set<string>();
    const walk = (items: TemplateBlock[]) => {
      for (const b of items) {
        if (b.imageUrl) urls.add(b.imageUrl);
        if (b.children) walk(b.children);
        if (b.columnsData) b.columnsData.forEach(walk);
      }
    };
    walk(blocks);
    return urls;
  }, [blocks]);

  const brandClass = BRAND_CLASS_MAP[brandColor] ?? '';

  const processIncomingFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError(null);
    const { items, errors } = await readDroppedTemplateFiles(fileList);
    if (errors.length > 0) {
      setUploadError(errors[0] ?? 'Some files could not be uploaded.');
    }
    for (const item of items) {
      if (item.kind === 'image') {
        onAddUploadedAsset({
          id: `ast_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
          name: item.name,
          dataUrl: item.dataUrl,
          uploadedAt: new Date().toISOString(),
          sizeBytes: item.sizeBytes,
        });
        onInsertImageAsset(item.dataUrl, item.name);
      } else {
        onInsertBlock('text', { content: item.content });
      }
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    void processIncomingFiles(e.target.files);
    e.target.value = '';
  };

  return (
    <div className="bezent-studio-canva-rail-wrap" onClick={(e) => e.stopPropagation()}>
      <nav className="bezent-studio-rail-slim" aria-label="Studio tools">
        {RAIL_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`bezent-studio-rail-slim__btn ${active ? 'is-active' : ''}`}
              aria-pressed={active}
              title={
                item.id === 'templates'
                  ? 'Choose Template'
                  : item.id === 'brand'
                    ? 'Brand Settings'
                    : item.label
              }
              onClick={() => onSelectTab(active ? null : item.id)}
            >
              <span className="bezent-studio-rail-slim__icon">
                <StudioIcon name={item.icon} size={18} />
              </span>
              <span className="bezent-studio-rail-slim__label">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {activeTab && (
        <aside className="bezent-studio-rail-flyout" aria-label={`${activeTab} panel`}>
          <div className="bezent-studio-rail-flyout__header">
            <h3 className="bezent-studio-rail-flyout__title">
              {activeTab === 'templates'
                ? 'Choose Template'
                : activeTab === 'brand'
                  ? 'Brand Settings'
                  : activeTab === 'fields'
                    ? 'Dynamic Fields'
                    : activeTab === 'uploads'
                      ? 'Images & Uploads'
                      : activeTab === 'text'
                        ? 'Text Styles'
                        : activeTab === 'layouts'
                          ? 'Layouts'
                          : activeTab === 'layers'
                            ? 'Layers'
                            : 'Elements'}
            </h3>
            <IconButton variant="ghost" label="Close panel" onClick={() => onSelectTab(null)}>
              <BezentIcon name="close" size={15} />
            </IconButton>
          </div>

          <div className="bezent-studio-rail-flyout__body">
            {activeTab === 'elements' && (
              <div className="bezent-studio-flyout-stack">
                <span className="bezent-studio-flyout-hint">
                  Drag onto canvas or click to insert
                </span>
                <div className="bezent-studio-flyout-grid">
                  {palette.map((item) => {
                    const meta = BLOCK_TYPE_META[item.type];
                    return (
                      <button
                        key={item.type}
                        type="button"
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData('application/x-bezent-block', item.type);
                          e.dataTransfer.effectAllowed = 'copy';
                        }}
                        className="bezent-studio-flyout-tile"
                        onClick={() => onInsertBlock(item.type)}
                      >
                        <span className="bezent-studio-flyout-tile__icon">
                          <StudioIcon name={meta.icon} size={17} />
                        </span>
                        <span className="bezent-studio-flyout-tile__label">{item.label}</span>
                        <span className="bezent-studio-flyout-tile__desc">{item.description}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'layouts' && (
              <div className="bezent-studio-flyout-stack">
                <span className="bezent-studio-flyout-hint">
                  Email-safe rows &amp; multi-column layouts
                </span>
                {LAYOUT_PRESETS.map((layout) => (
                  <button
                    key={layout.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      const built = layout.build();
                      e.dataTransfer.setData('application/x-bezent-built', JSON.stringify(built));
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    className="bezent-studio-preset-card"
                    onClick={() => onInsertBuiltBlock(layout.build())}
                  >
                    <div className="bezent-studio-preset-card__title">{layout.label}</div>
                    <div className="bezent-studio-preset-card__desc">{layout.description}</div>
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'text' && (
              <div className="bezent-studio-flyout-stack">
                <span className="bezent-studio-flyout-hint">Drag or click a text preset</span>
                {TEXT_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData('application/x-bezent-block', preset.type);
                      e.dataTransfer.setData(
                        'application/x-bezent-overrides',
                        JSON.stringify(preset.overrides),
                      );
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    className={`bezent-studio-text-preset ${preset.previewClass}`.trim()}
                    onClick={() =>
                      onInsertBlock(preset.type, preset.overrides as Record<string, unknown>)
                    }
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}

            {activeTab === 'brand' && (
              <div className="bezent-studio-flyout-stack">
                <div className="bezent-studio-scope-note">
                  {companyName ? <strong>{companyName}</strong> : 'Company branding'} updates the
                  header, accents, and buttons live.
                </div>
                <FormField label="Primary Brand Colour">
                  <StudioColorPicker
                    value={brandColor}
                    customLabel="Pick custom brand colour"
                    swatches={STUDIO_BRAND_COLORS.map((c) => ({
                      label: c.label,
                      value: c.value,
                      swatchClass: SWATCH_CLASS_MAP[c.value] ?? '',
                    }))}
                    onChange={onChangeBrandColor}
                  />
                </FormField>
                <FormField label="Secondary Colour">
                  <StudioColorPicker
                    value={designSettings.secondaryColor}
                    customLabel="Pick secondary brand colour"
                    swatches={STUDIO_BRAND_COLORS.map((c) => ({
                      label: c.label,
                      value: c.value,
                      swatchClass: SWATCH_CLASS_MAP[c.value] ?? '',
                    }))}
                    onChange={(c) => onChangeDesignSettings({ secondaryColor: c })}
                  />
                </FormField>
                <FormField label="Default Brand Font">
                  <Select
                    value={designSettings.defaultFont}
                    onChange={(e) =>
                      onChangeDesignSettings({ defaultFont: e.target.value as EmailSafeFontKey })
                    }
                  >
                    {EMAIL_FONT_FAMILIES.map((f) => (
                      <option key={f.key} value={f.key}>
                        {f.label}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <div className="bezent-studio-drawer-row-switch">
                  <span>Show Company Logo</span>
                  <Switch
                    checked={showCompanyLogo}
                    onChange={(e) => onChangeShowLogo(e.target.checked)}
                    aria-label="Show Company Logo in Header"
                  />
                </div>
                {companyLogoUrl && (
                  <div className="bezent-studio-drawer-logo-card">
                    <img
                      src={companyLogoUrl}
                      alt="Company logo"
                      className="bezent-studio-drawer-logo-img"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onInsertBlock('logo')}
                    >
                      Insert Logo
                    </Button>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'templates' && (
              <div className="bezent-studio-flyout-stack">
                {confirmPreset && (
                  <div className="bezent-studio-preset-confirm" role="alert">
                    <span>Replace entire email with {confirmPreset.name}?</span>
                    <div className="bezent-studio-preset-confirm__actions">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setConfirmPreset(null)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        size="sm"
                        onClick={() => {
                          onApplyPreset(confirmPreset);
                          setConfirmPreset(null);
                        }}
                      >
                        Replace
                      </Button>
                    </div>
                  </div>
                )}

                <span className="bezent-studio-flyout-cat">Full Layouts</span>
                {presets.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="bezent-studio-preset-card"
                    onClick={() => setConfirmPreset(preset)}
                  >
                    <div
                      className={`bezent-studio-preset-thumb ${brandClass}`.trim()}
                      aria-hidden="true"
                    >
                      <div className="bezent-studio-preset-thumb__banner" />
                      <div className="bezent-studio-preset-thumb__line is-short" />
                      <div className="bezent-studio-preset-thumb__line" />
                    </div>
                    <div className="bezent-studio-preset-card__title">{preset.name}</div>
                    <div className="bezent-studio-preset-card__desc">{preset.description}</div>
                  </button>
                ))}

                <span className="bezent-studio-flyout-cat">Reusable Section Blocks</span>
                {SECTION_TEMPLATE_PRESETS.map((sec) => (
                  <button
                    key={sec.id}
                    type="button"
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.setData(
                        'application/x-bezent-built',
                        JSON.stringify(sec.build()),
                      );
                      e.dataTransfer.effectAllowed = 'copy';
                    }}
                    className="bezent-studio-preset-card"
                    onClick={() => onInsertBuiltBlock(sec.build())}
                  >
                    <div className="bezent-studio-preset-card__title">
                      [{sec.category}] {sec.name}
                    </div>
                    <div className="bezent-studio-preset-card__desc">{sec.description}</div>
                  </button>
                ))}

                {savedBlocks.length > 0 && (
                  <>
                    <span className="bezent-studio-flyout-cat">My Saved Sections</span>
                    {savedBlocks.map((saved) => (
                      <div key={saved.id} className="bezent-studio-saved-row">
                        <button
                          type="button"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData(
                              'application/x-bezent-built',
                              JSON.stringify(cloneBlockWithNewIds(saved.block)),
                            );
                            e.dataTransfer.effectAllowed = 'copy';
                          }}
                          className="bezent-studio-preset-card bezent-studio-saved-row__btn"
                          onClick={() => onInsertBuiltBlock(cloneBlockWithNewIds(saved.block))}
                        >
                          <div className="bezent-studio-preset-card__title">{saved.name}</div>
                          <div className="bezent-studio-preset-card__desc">
                            {BLOCK_TYPE_META[saved.block.type]?.label ?? saved.block.type}
                          </div>
                        </button>
                        <IconButton
                          variant="ghost"
                          label={`Delete ${saved.name}`}
                          onClick={() => onDeleteSavedBlock(saved.id)}
                        >
                          <BezentIcon name="delete" size={13} />
                        </IconButton>
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}

            {activeTab === 'uploads' && (
              <div className="bezent-studio-flyout-stack">
                <input
                  ref={fileInputRef}
                  type="file"
                  multiple
                  accept="image/*,.txt,.md,text/plain,text/markdown"
                  className="bezent-sr-only"
                  onChange={handleFileChange}
                />
                <div
                  role="button"
                  tabIndex={0}
                  aria-label="Drop image or text files here, or click to upload"
                  className={`bezent-studio-upload-dropzone ${uploadDragOver ? 'is-drag-over' : ''}`}
                  onClick={() => fileInputRef.current?.click()}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      fileInputRef.current?.click();
                    }
                  }}
                  onDragOver={(e) => {
                    if (e.dataTransfer.types.includes('Files')) {
                      e.preventDefault();
                      e.stopPropagation();
                      setUploadDragOver(true);
                    }
                  }}
                  onDragLeave={() => setUploadDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setUploadDragOver(false);
                    void processIncomingFiles(e.dataTransfer.files);
                  }}
                >
                  <BezentIcon name="upload" size={20} />
                  <span className="bezent-studio-upload-dropzone__title">
                    Drop files here or click to browse
                  </span>
                  <span className="bezent-studio-upload-dropzone__sub">
                    PNG, JPG, SVG, WebP (2 MB) or TXT/MD
                  </span>
                </div>
                {uploadError && <p className="bezent-studio-error-text">{uploadError}</p>}

                <input
                  type="search"
                  className="bezent-studio-field-popover__search"
                  placeholder="Search uploaded assets..."
                  value={assetQuery}
                  onChange={(e) => setAssetQuery(e.target.value)}
                />

                {filteredAssets.length > 0 && (
                  <div className="bezent-studio-asset-grid">
                    {filteredAssets.map((asset) => {
                      const inUse = usedImageUrls.has(asset.dataUrl);
                      return (
                        <div key={asset.id} className="bezent-studio-asset-card">
                          <button
                            type="button"
                            draggable
                            onDragStart={(e) => {
                              e.dataTransfer.setData('application/x-bezent-block', 'image');
                              e.dataTransfer.setData(
                                'application/x-bezent-overrides',
                                JSON.stringify({
                                  imageUrl: asset.dataUrl,
                                  imageAlt: asset.name,
                                }),
                              );
                              e.dataTransfer.effectAllowed = 'copy';
                            }}
                            className="bezent-studio-asset-card__thumb"
                            title="Drag onto canvas or click to insert"
                            onClick={() => onInsertImageAsset(asset.dataUrl, asset.name)}
                          >
                            <img src={asset.dataUrl} alt={asset.name} />
                          </button>
                          <div className="bezent-studio-asset-card__foot">
                            <span className="bezent-studio-asset-card__name" title={asset.name}>
                              {asset.name}
                            </span>
                            {!inUse && (
                              <button
                                type="button"
                                className="bezent-studio-layer-act is-danger"
                                title="Remove unused asset"
                                aria-label={`Delete ${asset.name}`}
                                onClick={() => onDeleteUploadedAsset(asset.id)}
                              >
                                <BezentIcon name="delete" size={12} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData('application/x-bezent-block', 'image');
                    e.dataTransfer.effectAllowed = 'copy';
                  }}
                  onClick={() => onInsertBlock('image')}
                >
                  Insert Empty Image Box
                </Button>
              </div>
            )}

            {activeTab === 'fields' && (
              <div className="bezent-studio-flyout-stack">
                <input
                  type="search"
                  className="bezent-studio-field-popover__search"
                  placeholder="Search dynamic fields..."
                  value={fieldQuery}
                  onChange={(e) => setFieldQuery(e.target.value)}
                />
                <div className="bezent-studio-flyout-fields">
                  {fields.map((field) => (
                    <button
                      key={field.key}
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData('application/x-bezent-field', field.tag);
                        e.dataTransfer.setData('text/plain', field.tag);
                        e.dataTransfer.effectAllowed = 'copy';
                      }}
                      className="bezent-studio-field-popover__item"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => onInsertField(field)}
                    >
                      <div className="bezent-studio-field-popover__item-top">
                        <span className="bezent-studio-field-popover__pill">{field.label}</span>
                        <span className="bezent-studio-field-popover__sample">
                          {field.sampleValue}
                        </span>
                      </div>
                      <div className="bezent-studio-field-popover__desc">{field.description}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'layers' && (
              <LayersPanel
                blocks={blocks}
                selectedIds={selectedIds}
                onSelect={onSelectLayer}
                onRenameLayer={onRenameLayer}
                onToggleLock={onToggleLock}
                onDuplicate={onDuplicateLayer}
                onDelete={onDeleteLayer}
                onMoveBlockStep={onMoveLayerStep}
              />
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
