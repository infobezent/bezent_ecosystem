import React, { useRef, useState } from 'react';
import { Button } from '../../../../../design-system/components/Button/Button';
import { FormField } from '../../../../../design-system/components/FormField/FormField';
import { IconButton } from '../../../../../design-system/components/IconButton/IconButton';
import { Input } from '../../../../../design-system/components/Input/Input';
import { Select } from '../../../../../design-system/components/Select/Select';
import { Stack } from '../../../../../design-system/components/Stack/Stack';
import { Switch } from '../../../../../design-system/components/Switch/Switch';
import { BezentIcon } from '../../../../../design-system/icons';
import type { EmailDesignSettings, EmailSafeFontKey, TemplateBlock } from '../types';
import { StudioColorPicker } from './StudioColorPicker';
import { StudioIcon } from './StudioIcons';
import { readDroppedTemplateFiles } from './studioStorage';
import {
  BLOCK_TYPE_META,
  BUTTON_TEXT_COLORS,
  EMAIL_FONT_FAMILIES,
  ICON_BADGE_SYMBOLS,
  SECTION_BG_COLORS,
  SWATCH_CLASS_MAP,
} from './studioBrandHelpers';
import { STUDIO_BRAND_COLORS, nextBlockId } from './templateCompiler';

interface ContextualSettingsDrawerProps {
  isOpen: boolean;
  block: TemplateBlock | null;
  mode: 'email' | 'letter';
  brandColor: string;
  companyLogoUrl?: string | null;
  showCompanyLogo: boolean;
  designSettings: EmailDesignSettings;
  onChangeBlock: (updated: TemplateBlock) => void;
  onChangeBrandColor: (color: string) => void;
  onChangeShowLogo: (show: boolean) => void;
  onChangeDesignSettings: (patch: Partial<EmailDesignSettings>) => void;
  onToggleLock: (id: string) => void;
  onSaveReusable: (block: TemplateBlock, customName: string) => void;
  onUploadAsset?: (name: string, dataUrl: string, sizeBytes: number) => void;
  onClose: () => void;
  onDelete: () => void;
}

function CollapsibleGroup({
  title,
  defaultOpen = true,
  children,
}: {
  title: string;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="bezent-studio-acc-group">
      <button
        type="button"
        className="bezent-studio-acc-trigger"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span>{title}</span>
        <BezentIcon name={open ? 'chevronDown' : 'chevronRight'} size={13} />
      </button>
      {open && <div className="bezent-studio-acc-body">{children}</div>}
    </div>
  );
}

export function ContextualSettingsDrawer({
  isOpen,
  block,
  mode,
  brandColor,
  companyLogoUrl,
  showCompanyLogo,
  designSettings,
  onChangeBlock,
  onChangeBrandColor,
  onChangeShowLogo,
  onChangeDesignSettings,
  onToggleLock,
  onSaveReusable,
  onUploadAsset,
  onClose,
  onDelete,
}: ContextualSettingsDrawerProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [inspectorDragOver, setInspectorDragOver] = useState(false);
  const [savePromptOpen, setSavePromptOpen] = useState(false);
  const [reusableName, setReusableName] = useState('');

  if (!isOpen) return null;

  const processInspectorImageFiles = async (files: FileList | null) => {
    if (!block || !files || files.length === 0) return;
    setUploadError(null);
    const { items, errors } = await readDroppedTemplateFiles(files);
    const imgItem = items.find((item) => item.kind === 'image');
    if (errors.length > 0 && !imgItem) {
      setUploadError(errors[0] ?? 'Please select a valid image file.');
      return;
    }
    if (!imgItem || imgItem.kind !== 'image') {
      setUploadError('Please drop or pick a PNG, JPG, SVG, or WebP image file.');
      return;
    }
    onUploadAsset?.(imgItem.name, imgItem.dataUrl, imgItem.sizeBytes);
    onChangeBlock({
      ...block,
      imageUrl: imgItem.dataUrl,
      imageAlt: block.imageAlt || imgItem.name,
    });
  };

  const handleImageFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    void processInspectorImageFiles(e.target.files);
    e.target.value = '';
  };

  if (!block) {
    return (
      <aside
        className="bezent-studio-drawer"
        aria-label="Document Inspector"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bezent-studio-drawer__header">
          <div>
            <h3 className="bezent-studio-drawer__title">Inspector</h3>
            <p className="bezent-studio-drawer__sub">Global Email Design Settings</p>
          </div>
          <IconButton variant="ghost" label="Close Inspector" onClick={onClose}>
            <BezentIcon name="close" size={16} />
          </IconButton>
        </div>

        <div className="bezent-studio-drawer__body">
          <CollapsibleGroup title="Layout & Surface" defaultOpen>
            <Stack gap="sm">
              <FormField label={`Content Width (${designSettings.contentWidth}px)`}>
                <div className="bezent-studio-slider-row">
                  <input
                    type="range"
                    min={480}
                    max={760}
                    step={20}
                    value={designSettings.contentWidth}
                    disabled={mode === 'letter'}
                    onChange={(e) =>
                      onChangeDesignSettings({ contentWidth: Number(e.target.value) })
                    }
                    className="bezent-studio-range"
                  />
                  <input
                    type="number"
                    min={480}
                    max={760}
                    step={10}
                    aria-label="Email content width pixels"
                    className="bezent-studio-num-input"
                    value={designSettings.contentWidth}
                    disabled={mode === 'letter'}
                    onChange={(e) =>
                      onChangeDesignSettings({
                        contentWidth: Math.max(480, Math.min(760, Number(e.target.value) || 600)),
                      })
                    }
                  />
                </div>
              </FormField>

              <FormField label="Outer Canvas Background">
                <StudioColorPicker
                  value={designSettings.emailBackground}
                  swatches={[
                    { label: 'Cool Slate', value: '#f1f5f9', swatchClass: 'is-sec-bg-slate' },
                    { label: 'Soft Gray', value: '#f8fafc', swatchClass: 'is-sec-bg-gray' },
                    { label: 'White', value: '#ffffff', swatchClass: 'is-sec-bg-white' },
                    { label: 'Soft Blue', value: '#eff6ff', swatchClass: 'is-sec-bg-blue' },
                  ]}
                  onChange={(c) => onChangeDesignSettings({ emailBackground: c })}
                />
              </FormField>

              <FormField label="Content Card Background">
                <StudioColorPicker
                  value={designSettings.contentBackground}
                  swatches={[
                    { label: 'White', value: '#ffffff', swatchClass: 'is-sec-bg-white' },
                    { label: 'Soft Gray', value: '#f8fafc', swatchClass: 'is-sec-bg-gray' },
                    { label: 'Warm Cream', value: '#fefce8', swatchClass: 'is-sec-bg-cream' },
                  ]}
                  onChange={(c) => onChangeDesignSettings({ contentBackground: c })}
                />
              </FormField>
            </Stack>
          </CollapsibleGroup>

          <CollapsibleGroup title="Brand & Palette" defaultOpen>
            <Stack gap="sm">
              <FormField label="Primary Brand Colour">
                <StudioColorPicker
                  value={brandColor}
                  swatches={STUDIO_BRAND_COLORS.map((c) => ({
                    label: c.label,
                    value: c.value,
                    swatchClass: SWATCH_CLASS_MAP[c.value] ?? '',
                  }))}
                  onChange={(c) => {
                    onChangeBrandColor(c);
                    onChangeDesignSettings({ primaryColor: c });
                  }}
                />
              </FormField>
              <FormField label="Secondary Accent Colour">
                <StudioColorPicker
                  value={designSettings.secondaryColor}
                  swatches={STUDIO_BRAND_COLORS.map((c) => ({
                    label: c.label,
                    value: c.value,
                    swatchClass: SWATCH_CLASS_MAP[c.value] ?? '',
                  }))}
                  onChange={(c) => onChangeDesignSettings({ secondaryColor: c })}
                />
              </FormField>
              <div className="bezent-studio-drawer-row-switch">
                <span>Show Company Logo</span>
                <Switch
                  checked={showCompanyLogo}
                  onChange={(e) => onChangeShowLogo(e.target.checked)}
                  aria-label="Show Company Logo in Header"
                />
              </div>
            </Stack>
          </CollapsibleGroup>

          <CollapsibleGroup title="Default Typography" defaultOpen={false}>
            <Stack gap="sm">
              <FormField label="Default Font Family">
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
              <FormField label="Default Text Colour">
                <StudioColorPicker
                  value={designSettings.defaultTextColor}
                  swatches={STUDIO_BRAND_COLORS.slice(0, 4).map((c) => ({
                    label: c.label,
                    value: c.value,
                    swatchClass: SWATCH_CLASS_MAP[c.value] ?? '',
                  }))}
                  onChange={(c) => onChangeDesignSettings({ defaultTextColor: c })}
                />
              </FormField>
              <FormField label="Default Link Colour">
                <StudioColorPicker
                  value={designSettings.defaultLinkColor}
                  swatches={STUDIO_BRAND_COLORS.slice(0, 4).map((c) => ({
                    label: c.label,
                    value: c.value,
                    swatchClass: SWATCH_CLASS_MAP[c.value] ?? '',
                  }))}
                  onChange={(c) => onChangeDesignSettings({ defaultLinkColor: c })}
                />
              </FormField>
            </Stack>
          </CollapsibleGroup>

          <CollapsibleGroup title="Default Buttons & Spacing" defaultOpen={false}>
            <Stack gap="sm">
              <FormField
                label={`Default Section Spacing (${designSettings.defaultSectionSpacing}px)`}
              >
                <input
                  type="range"
                  min={8}
                  max={32}
                  step={2}
                  value={designSettings.defaultSectionSpacing}
                  onChange={(e) =>
                    onChangeDesignSettings({ defaultSectionSpacing: Number(e.target.value) })
                  }
                  className="bezent-studio-range"
                />
              </FormField>
              <FormField label="Default Button Style">
                <div className="bezent-studio-seg bezent-studio-seg--full">
                  <button
                    type="button"
                    className={`bezent-studio-seg__btn ${designSettings.defaultButtonVariant === 'primary' ? 'is-active' : ''}`}
                    onClick={() => onChangeDesignSettings({ defaultButtonVariant: 'primary' })}
                  >
                    Filled
                  </button>
                  <button
                    type="button"
                    className={`bezent-studio-seg__btn ${designSettings.defaultButtonVariant === 'outline' ? 'is-active' : ''}`}
                    onClick={() => onChangeDesignSettings({ defaultButtonVariant: 'outline' })}
                  >
                    Outline
                  </button>
                </div>
              </FormField>
            </Stack>
          </CollapsibleGroup>
        </div>
      </aside>
    );
  }

  const meta = BLOCK_TYPE_META[block.type];
  const sp = block.spacing ?? {};
  const br = block.border ?? {};
  const typo = block.typography ?? {};
  const linkedPadding = sp.linkedPadding ?? true;
  const ptVal = sp.paddingTop ?? 16;
  const prVal = sp.paddingRight ?? 24;
  const pbVal = sp.paddingBottom ?? 16;
  const plVal = sp.paddingLeft ?? 24;

  const updatePaddingAll = (val: number) => {
    onChangeBlock({
      ...block,
      spacing: {
        ...sp,
        linkedPadding: true,
        paddingTop: val,
        paddingRight: val,
        paddingBottom: val,
        paddingLeft: val,
      },
    });
  };

  return (
    <aside
      className="bezent-studio-drawer"
      aria-label={`${meta.label} Inspector`}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="bezent-studio-drawer__header">
        <div>
          <h3 className="bezent-studio-drawer__title">{block.layerName?.trim() || meta.label}</h3>
          <p className="bezent-studio-drawer__sub">Inspector Properties</p>
        </div>
        <div className="bezent-studio-topbar__right">
          <IconButton
            variant="ghost"
            label={block.locked ? 'Unlock element' : 'Lock element'}
            onClick={() => onToggleLock(block.id)}
          >
            <StudioIcon name={block.locked ? 'lock' : 'unlock'} size={15} />
          </IconButton>
          <IconButton variant="ghost" label="Close settings" onClick={onClose}>
            <BezentIcon name="close" size={16} />
          </IconButton>
        </div>
      </div>

      <div className="bezent-studio-drawer__body">
        {/* Element-Specific Controls */}
        {block.type === 'header' && (
          <CollapsibleGroup title="Header Content" defaultOpen>
            <Stack gap="sm">
              <div className="bezent-studio-drawer-row-switch">
                <span>Show Company Logo</span>
                <Switch
                  checked={block.showLogo ?? true}
                  onChange={(e) => onChangeBlock({ ...block, showLogo: e.target.checked })}
                  aria-label="Show Company Logo"
                />
              </div>
              {companyLogoUrl && (block.showLogo ?? true) && (
                <div className="bezent-studio-drawer-logo-card">
                  <img
                    src={companyLogoUrl}
                    alt="Company logo"
                    className="bezent-studio-drawer-logo-img"
                  />
                  <span>Company logo active</span>
                </div>
              )}
              <FormField label="Header Colour">
                <StudioColorPicker
                  value={block.headerColor || brandColor}
                  swatches={STUDIO_BRAND_COLORS.map((c) => ({
                    label: c.label,
                    value: c.value,
                    swatchClass: SWATCH_CLASS_MAP[c.value] ?? '',
                  }))}
                  onChange={(color) => onChangeBlock({ ...block, headerColor: color })}
                />
              </FormField>
              <FormField label="Header Title">
                <Input
                  value={block.title || ''}
                  onChange={(e) => onChangeBlock({ ...block, title: e.target.value })}
                />
              </FormField>
              <FormField label="Subtitle">
                <Input
                  value={block.subtitle || ''}
                  onChange={(e) => onChangeBlock({ ...block, subtitle: e.target.value })}
                />
              </FormField>
            </Stack>
          </CollapsibleGroup>
        )}

        {block.type === 'button' && (
          <CollapsibleGroup title="Button & Link" defaultOpen>
            <Stack gap="sm">
              <FormField label="Button Label">
                <Input
                  value={block.buttonLabel || ''}
                  onChange={(e) => onChangeBlock({ ...block, buttonLabel: e.target.value })}
                />
              </FormField>
              <FormField label="Destination URL">
                <Input
                  value={block.buttonUrl || ''}
                  onChange={(e) => onChangeBlock({ ...block, buttonUrl: e.target.value })}
                  placeholder="https://... or {{registration_link}}"
                />
              </FormField>
              <FormField label="Dynamic URL Field">
                <Select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      onChangeBlock({ ...block, buttonUrl: e.target.value });
                    }
                  }}
                >
                  <option value="">Choose dynamic URL...</option>
                  <option value="{{registration_link}}">Registration Link</option>
                  <option value="{{portal.link}}">Portal Link</option>
                </Select>
              </FormField>
              <FormField label="Style & Width">
                <div className="bezent-studio-seg bezent-studio-seg--full">
                  <button
                    type="button"
                    className={`bezent-studio-seg__btn ${(block.buttonVariant ?? 'primary') === 'primary' ? 'is-active' : ''}`}
                    onClick={() => onChangeBlock({ ...block, buttonVariant: 'primary' })}
                  >
                    Filled
                  </button>
                  <button
                    type="button"
                    className={`bezent-studio-seg__btn ${block.buttonVariant === 'outline' ? 'is-active' : ''}`}
                    onClick={() => onChangeBlock({ ...block, buttonVariant: 'outline' })}
                  >
                    Outline
                  </button>
                  <button
                    type="button"
                    className={`bezent-studio-seg__btn ${block.buttonWidthMode === 'full' ? 'is-active' : ''}`}
                    onClick={() =>
                      onChangeBlock({
                        ...block,
                        buttonWidthMode: block.buttonWidthMode === 'full' ? 'auto' : 'full',
                      })
                    }
                  >
                    Full
                  </button>
                </div>
              </FormField>
              <FormField label="Button Colour">
                <StudioColorPicker
                  value={block.buttonColor || brandColor}
                  swatches={STUDIO_BRAND_COLORS.map((c) => ({
                    label: c.label,
                    value: c.value,
                    swatchClass: SWATCH_CLASS_MAP[c.value] ?? '',
                  }))}
                  onChange={(color) => onChangeBlock({ ...block, buttonColor: color })}
                />
              </FormField>
              <FormField label="Text Colour">
                <div className="bezent-studio-swatch-row">
                  {BUTTON_TEXT_COLORS.map((tc) => (
                    <button
                      key={tc.value}
                      type="button"
                      title={tc.label}
                      aria-label={tc.label}
                      className={`bezent-studio-swatch ${tc.swatchClass} ${(block.buttonTextColor || '#ffffff') === tc.value ? 'is-active' : ''}`}
                      onClick={() => onChangeBlock({ ...block, buttonTextColor: tc.value })}
                    />
                  ))}
                </div>
              </FormField>
              <FormField label="Corner Radius">
                <div className="bezent-studio-seg bezent-studio-seg--full">
                  {(['none', 'sm', 'md', 'lg'] as const).map((rad) => (
                    <button
                      key={rad}
                      type="button"
                      className={`bezent-studio-seg__btn ${(block.buttonRadius ?? 'md') === rad ? 'is-active' : ''}`}
                      onClick={() => onChangeBlock({ ...block, buttonRadius: rad })}
                    >
                      {rad.toUpperCase()}
                    </button>
                  ))}
                </div>
              </FormField>
            </Stack>
          </CollapsibleGroup>
        )}

        {(block.type === 'image' || block.type === 'logo') && (
          <CollapsibleGroup title="Image & Crop" defaultOpen>
            <Stack gap="sm">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="bezent-sr-only"
                onChange={handleImageFileSelect}
              />
              <div
                role="button"
                tabIndex={0}
                aria-label="Drop image file here, or click to upload"
                className={`bezent-studio-upload-dropzone ${inspectorDragOver ? 'is-drag-over' : ''}`}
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
                    setInspectorDragOver(true);
                  }
                }}
                onDragLeave={() => setInspectorDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setInspectorDragOver(false);
                  void processInspectorImageFiles(e.dataTransfer.files);
                }}
              >
                <BezentIcon name="upload" size={16} />
                <span className="bezent-studio-upload-dropzone__title">
                  {block.imageUrl ? 'Drop image to replace or browse' : 'Drop image here or browse'}
                </span>
              </div>
              {uploadError && <p className="bezent-studio-error-text">{uploadError}</p>}
              <FormField label="Hosted Image URL">
                <Input
                  value={block.imageUrl || ''}
                  onChange={(e) => onChangeBlock({ ...block, imageUrl: e.target.value })}
                  placeholder="https://cdn.example.com/banner.png"
                />
              </FormField>
              <div className="bezent-studio-drawer-row-switch">
                <span>Lock Aspect Ratio</span>
                <Switch
                  checked={block.lockAspectRatio ?? true}
                  onChange={(e) => onChangeBlock({ ...block, lockAspectRatio: e.target.checked })}
                  aria-label="Lock Aspect Ratio"
                />
              </div>
              <FormField label="Fit & Crop">
                <div className="bezent-studio-seg bezent-studio-seg--full">
                  <button
                    type="button"
                    className={`bezent-studio-seg__btn ${(block.imageFit ?? 'contain') === 'contain' ? 'is-active' : ''}`}
                    onClick={() => onChangeBlock({ ...block, imageFit: 'contain' })}
                  >
                    Fit
                  </button>
                  <button
                    type="button"
                    className={`bezent-studio-seg__btn ${block.imageFit === 'cover' ? 'is-active' : ''}`}
                    onClick={() => onChangeBlock({ ...block, imageFit: 'cover' })}
                  >
                    Fill
                  </button>
                </div>
              </FormField>
              <FormField label={`Width (${block.imageWidth ?? 100}%)`}>
                <div className="bezent-studio-slider-row">
                  <input
                    type="range"
                    min={15}
                    max={100}
                    step={5}
                    value={block.imageWidth ?? 100}
                    onChange={(e) =>
                      onChangeBlock({ ...block, imageWidth: Number(e.target.value) })
                    }
                    className="bezent-studio-range"
                  />
                  <input
                    type="number"
                    min={15}
                    max={100}
                    aria-label="Image width percentage"
                    className="bezent-studio-num-input"
                    value={block.imageWidth ?? 100}
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        imageWidth: Math.max(15, Math.min(100, Number(e.target.value) || 100)),
                      })
                    }
                  />
                </div>
              </FormField>
              <FormField label="Corner Radius (px)">
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={2}
                  value={block.imageRadius ?? 6}
                  onChange={(e) => onChangeBlock({ ...block, imageRadius: Number(e.target.value) })}
                  className="bezent-studio-range"
                />
              </FormField>
              <FormField label="Alternative Text">
                <Input
                  value={block.imageAlt || ''}
                  onChange={(e) => onChangeBlock({ ...block, imageAlt: e.target.value })}
                />
              </FormField>
              <FormField label="Image Destination Link">
                <Input
                  value={block.imageLink || ''}
                  onChange={(e) => onChangeBlock({ ...block, imageLink: e.target.value })}
                  placeholder="https://..."
                />
              </FormField>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() =>
                  onChangeBlock({
                    ...block,
                    imageWidth: block.type === 'logo' ? 28 : 100,
                    imageHeight: undefined,
                    imageCrop: 'original',
                    imageFit: 'contain',
                  })
                }
              >
                Reset Image Size
              </Button>
            </Stack>
          </CollapsibleGroup>
        )}

        {block.type === 'icon' && (
          <CollapsibleGroup title="Icon Badge" defaultOpen>
            <Stack gap="sm">
              <FormField label="Symbol">
                <div className="bezent-studio-swatch-row">
                  {ICON_BADGE_SYMBOLS.map((ic) => (
                    <button
                      key={ic.symbol}
                      type="button"
                      className={`bezent-studio-tb-chipbtn ${block.iconSymbol === ic.symbol ? 'is-active' : ''}`}
                      onClick={() =>
                        onChangeBlock({
                          ...block,
                          iconSymbol: ic.symbol,
                          iconColor: ic.defaultColor,
                        })
                      }
                    >
                      {ic.symbol}
                    </button>
                  ))}
                </div>
              </FormField>
              <FormField label="Badge Colour">
                <StudioColorPicker
                  value={block.iconColor || brandColor}
                  swatches={STUDIO_BRAND_COLORS.map((c) => ({
                    label: c.label,
                    value: c.value,
                    swatchClass: SWATCH_CLASS_MAP[c.value] ?? '',
                  }))}
                  onChange={(color) => onChangeBlock({ ...block, iconColor: color })}
                />
              </FormField>
            </Stack>
          </CollapsibleGroup>
        )}

        {block.type === 'banner' && (
          <CollapsibleGroup title="Banner Settings" defaultOpen>
            <Stack gap="sm">
              <FormField label="Badge Tag">
                <Input
                  value={block.bannerBadge || ''}
                  onChange={(e) => onChangeBlock({ ...block, bannerBadge: e.target.value })}
                />
              </FormField>
              <FormField label="Banner CTA Label">
                <Input
                  value={block.bannerCtaLabel || ''}
                  onChange={(e) => onChangeBlock({ ...block, bannerCtaLabel: e.target.value })}
                />
              </FormField>
              <FormField label="Banner CTA Link">
                <Input
                  value={block.bannerCtaUrl || ''}
                  onChange={(e) => onChangeBlock({ ...block, bannerCtaUrl: e.target.value })}
                />
              </FormField>
              <FormField label="Banner Colour">
                <StudioColorPicker
                  value={block.bannerColor || brandColor}
                  swatches={STUDIO_BRAND_COLORS.map((c) => ({
                    label: c.label,
                    value: c.value,
                    swatchClass: SWATCH_CLASS_MAP[c.value] ?? '',
                  }))}
                  onChange={(color) => onChangeBlock({ ...block, bannerColor: color })}
                />
              </FormField>
            </Stack>
          </CollapsibleGroup>
        )}

        {block.type === 'alert' && (
          <CollapsibleGroup title="Alert Tone" defaultOpen>
            <div className="bezent-studio-seg bezent-studio-seg--full">
              {(['info', 'success', 'warning'] as const).map((tone) => (
                <button
                  key={tone}
                  type="button"
                  className={`bezent-studio-seg__btn ${(block.alertTone ?? 'info') === tone ? 'is-active' : ''}`}
                  onClick={() => onChangeBlock({ ...block, alertTone: tone })}
                >
                  {tone.charAt(0).toUpperCase() + tone.slice(1)}
                </button>
              ))}
            </div>
          </CollapsibleGroup>
        )}

        {block.type === 'table' && block.tableData && (
          <CollapsibleGroup title="Table Controls" defaultOpen>
            <Stack gap="sm">
              <div className="bezent-studio-seg bezent-studio-seg--full">
                <button
                  type="button"
                  className="bezent-studio-seg__btn"
                  onClick={() => {
                    const tbl = block.tableData!;
                    onChangeBlock({
                      ...block,
                      tableData: {
                        ...tbl,
                        rows: [...tbl.rows, tbl.headers.map(() => 'Value')],
                      },
                    });
                  }}
                >
                  + Add Row
                </button>
                <button
                  type="button"
                  className="bezent-studio-seg__btn"
                  onClick={() => {
                    const tbl = block.tableData!;
                    onChangeBlock({
                      ...block,
                      tableData: {
                        ...tbl,
                        headers: [...tbl.headers, `Column ${tbl.headers.length + 1}`],
                        rows: tbl.rows.map((r) => [...r, 'Value']),
                      },
                    });
                  }}
                >
                  + Add Column
                </button>
              </div>
              <div className="bezent-studio-drawer-row-switch">
                <span>Striped Rows</span>
                <Switch
                  checked={block.tableData.striped ?? true}
                  onChange={(e) =>
                    onChangeBlock({
                      ...block,
                      tableData: { ...block.tableData!, striped: e.target.checked },
                    })
                  }
                  aria-label="Striped table rows"
                />
              </div>
            </Stack>
          </CollapsibleGroup>
        )}

        {block.type === 'contact' && (
          <CollapsibleGroup title="Contact Fields" defaultOpen>
            <Stack gap="sm">
              <FormField label="Section Title">
                <Input
                  value={block.contactTitle || ''}
                  onChange={(e) => onChangeBlock({ ...block, contactTitle: e.target.value })}
                />
              </FormField>
              <FormField label="HR Email">
                <Input
                  value={block.contactEmail || ''}
                  onChange={(e) => onChangeBlock({ ...block, contactEmail: e.target.value })}
                />
              </FormField>
              <FormField label="Phone">
                <Input
                  value={block.contactPhone || ''}
                  onChange={(e) => onChangeBlock({ ...block, contactPhone: e.target.value })}
                />
              </FormField>
              <FormField label="Address">
                <Input
                  value={block.contactAddress || ''}
                  onChange={(e) => onChangeBlock({ ...block, contactAddress: e.target.value })}
                />
              </FormField>
              <FormField label="Office Hours">
                <Input
                  value={block.contactHours || ''}
                  onChange={(e) => onChangeBlock({ ...block, contactHours: e.target.value })}
                />
              </FormField>
            </Stack>
          </CollapsibleGroup>
        )}

        {block.type === 'social' && (
          <CollapsibleGroup title="Social Links" defaultOpen>
            <Stack gap="xs">
              {(block.socialLinks ?? []).map((item) => (
                <div key={item.id} className="bezent-studio-row-card">
                  <Input
                    value={item.label}
                    placeholder="Label"
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        socialLinks: (block.socialLinks ?? []).map((s) =>
                          s.id === item.id ? { ...s, label: e.target.value } : s,
                        ),
                      })
                    }
                  />
                  <Input
                    value={item.url}
                    placeholder="https://..."
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        socialLinks: (block.socialLinks ?? []).map((s) =>
                          s.id === item.id ? { ...s, url: e.target.value } : s,
                        ),
                      })
                    }
                  />
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  onChangeBlock({
                    ...block,
                    socialLinks: [
                      ...(block.socialLinks ?? []),
                      {
                        id: nextBlockId('soc'),
                        platform: 'website',
                        label: 'Portal',
                        url: '{{registration_link}}',
                      },
                    ],
                  })
                }
              >
                + Add Social Link
              </Button>
            </Stack>
          </CollapsibleGroup>
        )}

        {block.type === 'info_card' && (
          <CollapsibleGroup title="Card Content" defaultOpen>
            <Stack gap="sm">
              <FormField label="Card Heading">
                <Input
                  value={block.cardTitle || ''}
                  onChange={(e) => onChangeBlock({ ...block, cardTitle: e.target.value })}
                />
              </FormField>
              {(block.rows ?? []).map((row) => (
                <div key={row.id} className="bezent-studio-row-card">
                  <div className="bezent-studio-row-card__top">
                    <Input
                      value={row.label}
                      placeholder="Label"
                      onChange={(e) =>
                        onChangeBlock({
                          ...block,
                          rows: (block.rows ?? []).map((r) =>
                            r.id === row.id ? { ...r, label: e.target.value } : r,
                          ),
                        })
                      }
                    />
                    <IconButton
                      variant="ghost"
                      label="Remove row"
                      onClick={() =>
                        onChangeBlock({
                          ...block,
                          rows: (block.rows ?? []).filter((r) => r.id !== row.id),
                        })
                      }
                    >
                      <BezentIcon name="close" size={14} />
                    </IconButton>
                  </div>
                  <Input
                    value={row.value}
                    placeholder="Value"
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        rows: (block.rows ?? []).map((r) =>
                          r.id === row.id ? { ...r, value: e.target.value } : r,
                        ),
                      })
                    }
                  />
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  onChangeBlock({
                    ...block,
                    rows: [
                      ...(block.rows ?? []),
                      { id: nextBlockId('row'), label: 'Field', value: '{{employee_name}}' },
                    ],
                  })
                }
              >
                + Add Row
              </Button>
            </Stack>
          </CollapsibleGroup>
        )}

        {/* Position & Size */}
        <CollapsibleGroup title="Position & Size" defaultOpen={false}>
          <Stack gap="sm">
            <FormField label="Alignment">
              <div className="bezent-studio-seg bezent-studio-seg--full">
                {(['left', 'center', 'right'] as const).map((a) => (
                  <button
                    key={a}
                    type="button"
                    className={`bezent-studio-seg__btn ${(block.align ?? 'left') === a ? 'is-active' : ''}`}
                    onClick={() => onChangeBlock({ ...block, align: a })}
                  >
                    {a.charAt(0).toUpperCase() + a.slice(1)}
                  </button>
                ))}
              </div>
            </FormField>

            {block.type !== 'spacer' && block.type !== 'divider' && (
              <FormField label={`Container Width (${block.widthPercent ?? 100}%)`}>
                <div className="bezent-studio-slider-row">
                  <input
                    type="range"
                    min={35}
                    max={100}
                    step={5}
                    value={block.widthPercent ?? 100}
                    onChange={(e) =>
                      onChangeBlock({ ...block, widthPercent: Number(e.target.value) })
                    }
                    className="bezent-studio-range"
                  />
                  <input
                    type="number"
                    min={35}
                    max={100}
                    aria-label="Width percentage"
                    className="bezent-studio-num-input"
                    value={block.widthPercent ?? 100}
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        widthPercent: Math.max(35, Math.min(100, Number(e.target.value) || 100)),
                      })
                    }
                  />
                </div>
              </FormField>
            )}

            {block.type === 'spacer' && (
              <FormField label={`Spacer Height (${block.spacerHeight ?? 20}px)`}>
                <input
                  type="range"
                  min={8}
                  max={120}
                  step={4}
                  value={block.spacerHeight ?? 20}
                  onChange={(e) =>
                    onChangeBlock({ ...block, spacerHeight: Number(e.target.value) })
                  }
                  className="bezent-studio-range"
                />
              </FormField>
            )}
          </Stack>
        </CollapsibleGroup>

        {/* Typography */}
        {(block.type === 'text' || block.type === 'heading' || block.type === 'footer') && (
          <CollapsibleGroup title="Typography" defaultOpen={block.type === 'heading'}>
            <Stack gap="sm">
              {block.type === 'heading' && (
                <FormField label="Heading Level">
                  <div className="bezent-studio-seg bezent-studio-seg--full">
                    {(['h1', 'h2', 'h3'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        className={`bezent-studio-seg__btn ${(block.level ?? 'h2') === lvl ? 'is-active' : ''}`}
                        onClick={() => onChangeBlock({ ...block, level: lvl })}
                      >
                        {lvl.toUpperCase()}
                      </button>
                    ))}
                  </div>
                </FormField>
              )}
              <FormField label="Font Family">
                <Select
                  value={typo.fontFamily ?? block.fontFamily ?? 'sans'}
                  onChange={(e) => {
                    const fk = e.target.value as EmailSafeFontKey;
                    onChangeBlock({
                      ...block,
                      fontFamily: fk,
                      typography: { ...typo, fontFamily: fk },
                    });
                  }}
                >
                  {EMAIL_FONT_FAMILIES.map((f) => (
                    <option key={f.key} value={f.key}>
                      {f.label}
                    </option>
                  ))}
                </Select>
              </FormField>
              <FormField
                label={`Font Size (${typo.fontSize ?? (block.type === 'heading' ? 20 : 14)}px)`}
              >
                <div className="bezent-studio-slider-row">
                  <input
                    type="range"
                    min={11}
                    max={36}
                    step={1}
                    value={typo.fontSize ?? (block.type === 'heading' ? 20 : 14)}
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        typography: { ...typo, fontSize: Number(e.target.value) },
                      })
                    }
                    className="bezent-studio-range"
                  />
                  <input
                    type="number"
                    min={11}
                    max={36}
                    aria-label="Font size px"
                    className="bezent-studio-num-input"
                    value={typo.fontSize ?? (block.type === 'heading' ? 20 : 14)}
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        typography: {
                          ...typo,
                          fontSize: Math.max(11, Math.min(36, Number(e.target.value) || 14)),
                        },
                      })
                    }
                  />
                </div>
              </FormField>
              <FormField label={`Line Height (${typo.lineHeight ?? 1.6})`}>
                <input
                  type="range"
                  min={1.1}
                  max={2.2}
                  step={0.1}
                  value={typo.lineHeight ?? 1.6}
                  onChange={(e) =>
                    onChangeBlock({
                      ...block,
                      typography: { ...typo, lineHeight: Number(e.target.value) },
                    })
                  }
                  className="bezent-studio-range"
                />
              </FormField>
              <FormField label={`Letter Spacing (${typo.letterSpacing ?? 0}px)`}>
                <input
                  type="range"
                  min={-0.5}
                  max={4}
                  step={0.5}
                  value={typo.letterSpacing ?? 0}
                  onChange={(e) =>
                    onChangeBlock({
                      ...block,
                      typography: { ...typo, letterSpacing: Number(e.target.value) },
                    })
                  }
                  className="bezent-studio-range"
                />
              </FormField>
              <FormField label="Text Colour">
                <StudioColorPicker
                  value={typo.color || block.textColor || '#334155'}
                  swatches={STUDIO_BRAND_COLORS.slice(0, 5).map((c) => ({
                    label: c.label,
                    value: c.value,
                    swatchClass: SWATCH_CLASS_MAP[c.value] ?? '',
                  }))}
                  onChange={(color) =>
                    onChangeBlock({
                      ...block,
                      textColor: color,
                      typography: { ...typo, color },
                    })
                  }
                />
              </FormField>
            </Stack>
          </CollapsibleGroup>
        )}

        {/* Background & Border */}
        <CollapsibleGroup title="Appearance & Border" defaultOpen={false}>
          <Stack gap="sm">
            <FormField label="Background Colour">
              <div className="bezent-studio-swatch-row">
                {SECTION_BG_COLORS.map((bg) => (
                  <button
                    key={bg.label}
                    type="button"
                    title={bg.label}
                    aria-label={bg.label}
                    className={`bezent-studio-swatch ${bg.swatchClass} ${(block.backgroundColor || '') === bg.value ? 'is-active' : ''}`}
                    onClick={() =>
                      onChangeBlock({ ...block, backgroundColor: bg.value || undefined })
                    }
                  />
                ))}
              </div>
            </FormField>
            <FormField label="Border Style">
              <Select
                value={br.style ?? 'none'}
                onChange={(e) =>
                  onChangeBlock({
                    ...block,
                    border: {
                      ...br,
                      style: e.target.value as 'none' | 'solid' | 'dashed' | 'dotted',
                      width: br.width || 1,
                      color: br.color || '#cbd5e1',
                    },
                  })
                }
              >
                <option value="none">None</option>
                <option value="solid">Solid</option>
                <option value="dashed">Dashed</option>
                <option value="dotted">Dotted</option>
              </Select>
            </FormField>
            {br.style && br.style !== 'none' && (
              <>
                <FormField label={`Border Width (${br.width ?? 1}px)`}>
                  <input
                    type="range"
                    min={1}
                    max={6}
                    step={1}
                    value={br.width ?? 1}
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        border: { ...br, width: Number(e.target.value) },
                      })
                    }
                    className="bezent-studio-range"
                  />
                </FormField>
                <FormField label={`Corner Radius (${br.radius ?? 6}px)`}>
                  <input
                    type="range"
                    min={0}
                    max={24}
                    step={2}
                    value={br.radius ?? 6}
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        border: { ...br, radius: Number(e.target.value) },
                      })
                    }
                    className="bezent-studio-range"
                  />
                </FormField>
              </>
            )}
          </Stack>
        </CollapsibleGroup>

        {/* Spacing (4-side Linkable) */}
        <CollapsibleGroup title="Spacing" defaultOpen={false}>
          <Stack gap="sm">
            <div className="bezent-studio-drawer-row-switch">
              <span>Link All Sides</span>
              <Switch
                checked={linkedPadding}
                onChange={(e) =>
                  onChangeBlock({
                    ...block,
                    spacing: { ...sp, linkedPadding: e.target.checked },
                  })
                }
                aria-label="Link spacing on all four sides"
              />
            </div>
            {linkedPadding ? (
              <FormField label={`Padding (${ptVal}px)`}>
                <div className="bezent-studio-slider-row">
                  <input
                    type="range"
                    min={0}
                    max={48}
                    step={2}
                    value={ptVal}
                    onChange={(e) => updatePaddingAll(Number(e.target.value))}
                    className="bezent-studio-range"
                  />
                  <input
                    type="number"
                    min={0}
                    max={48}
                    aria-label="All padding px"
                    className="bezent-studio-num-input"
                    value={ptVal}
                    onChange={(e) =>
                      updatePaddingAll(Math.max(0, Math.min(48, Number(e.target.value) || 0)))
                    }
                  />
                </div>
              </FormField>
            ) : (
              <div className="bezent-studio-spacing-grid">
                <FormField label="Top">
                  <input
                    type="number"
                    min={0}
                    max={48}
                    className="bezent-studio-num-input"
                    value={ptVal}
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        spacing: { ...sp, paddingTop: Number(e.target.value) || 0 },
                      })
                    }
                  />
                </FormField>
                <FormField label="Right">
                  <input
                    type="number"
                    min={0}
                    max={48}
                    className="bezent-studio-num-input"
                    value={prVal}
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        spacing: { ...sp, paddingRight: Number(e.target.value) || 0 },
                      })
                    }
                  />
                </FormField>
                <FormField label="Bottom">
                  <input
                    type="number"
                    min={0}
                    max={48}
                    className="bezent-studio-num-input"
                    value={pbVal}
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        spacing: { ...sp, paddingBottom: Number(e.target.value) || 0 },
                      })
                    }
                  />
                </FormField>
                <FormField label="Left">
                  <input
                    type="number"
                    min={0}
                    max={48}
                    className="bezent-studio-num-input"
                    value={plVal}
                    onChange={(e) =>
                      onChangeBlock({
                        ...block,
                        spacing: { ...sp, paddingLeft: Number(e.target.value) || 0 },
                      })
                    }
                  />
                </FormField>
              </div>
            )}
          </Stack>
        </CollapsibleGroup>

        {/* Advanced & Reusable Block */}
        <CollapsibleGroup title="Advanced" defaultOpen={false}>
          <Stack gap="sm">
            <FormField label="Layer Label (Editor Only)">
              <Input
                value={block.layerName || ''}
                placeholder={meta.label}
                onChange={(e) => onChangeBlock({ ...block, layerName: e.target.value })}
              />
            </FormField>
            {savePromptOpen ? (
              <div className="bezent-studio-row-card">
                <Input
                  value={reusableName}
                  placeholder="Section name (e.g. HR Footer)"
                  onChange={(e) => setReusableName(e.target.value)}
                />
                <div className="bezent-studio-preset-confirm__actions">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSavePromptOpen(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      onSaveReusable(block, reusableName || meta.label);
                      setSavePromptOpen(false);
                      setReusableName('');
                    }}
                  >
                    Save
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setReusableName(block.layerName?.trim() || meta.label);
                  setSavePromptOpen(true);
                }}
              >
                <StudioIcon name="template" size={14} /> Save as Reusable Block
              </Button>
            )}
          </Stack>
        </CollapsibleGroup>
      </div>

      <div className="bezent-studio-drawer__footer">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={Boolean(block.locked)}
          onClick={onDelete}
        >
          <BezentIcon name="delete" size={14} /> Remove Section
        </Button>
      </div>
    </aside>
  );
}
