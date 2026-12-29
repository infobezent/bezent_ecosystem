import React, { useState } from 'react';
import { Button } from '../../../../../design-system/components/Button/Button';
import { FormField } from '../../../../../design-system/components/FormField/FormField';
import { IconButton } from '../../../../../design-system/components/IconButton/IconButton';
import { Input } from '../../../../../design-system/components/Input/Input';
import { Modal } from '../../../../../design-system/components/Modal/Modal';
import { Stack } from '../../../../../design-system/components/Stack/Stack';
import { Switch } from '../../../../../design-system/components/Switch/Switch';
import { BezentIcon } from '../../../../../design-system/icons';
import { STUDIO_BRAND_COLORS, getPresetsForMode, type StudioPreset } from './templateCompiler';
import { StudioColorPicker } from './StudioColorPicker';
import { SWATCH_CLASS_MAP, BRAND_CLASS_MAP } from './studioBrandHelpers';

interface BrandSettingsDialogProps {
  isOpen: boolean;
  brandColor: string;
  showCompanyLogo: boolean;
  companyLogoUrl?: string | null;
  onChangeBrandColor: (color: string) => void;
  onChangeShowLogo: (show: boolean) => void;
  onClose: () => void;
}

export function BrandSettingsDialog({
  isOpen,
  brandColor,
  showCompanyLogo,
  companyLogoUrl,
  onChangeBrandColor,
  onChangeShowLogo,
  onClose,
}: BrandSettingsDialogProps) {
  if (!isOpen) return null;

  return (
    <aside
      className="bezent-studio-drawer"
      aria-label="Brand Settings"
      onClick={(e) => e.stopPropagation()}
    >
      <div className="bezent-studio-drawer__header">
        <div>
          <h3 className="bezent-studio-drawer__title">Brand Settings</h3>
          <p className="bezent-studio-drawer__sub">Live preview updates on canvas</p>
        </div>
        <IconButton variant="ghost" label="Close Brand Settings" onClick={onClose}>
          <BezentIcon name="close" size={16} />
        </IconButton>
      </div>

      <div className="bezent-studio-drawer__body">
        <Stack gap="md">
          <div className="bezent-studio-scope-note">
            These brand settings apply to the header, accent highlights, and buttons inside{' '}
            <strong>this template</strong>.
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

          <div className="bezent-studio-drawer-row-switch">
            <span>Show Company Logo in Header</span>
            <Switch
              checked={showCompanyLogo}
              onChange={(e) => onChangeShowLogo(e.target.checked)}
              aria-label="Show Company Logo in Header"
            />
          </div>

          {companyLogoUrl && showCompanyLogo && (
            <div className="bezent-studio-drawer-logo-card">
              <img
                src={companyLogoUrl}
                alt="Company logo"
                className="bezent-studio-drawer-logo-img"
              />
              <span>Workspace company logo active</span>
            </div>
          )}
        </Stack>
      </div>

      <div className="bezent-studio-drawer__footer bezent-studio-drawer__footer--end">
        <Button type="button" variant="primary" size="sm" onClick={onClose}>
          Done
        </Button>
      </div>
    </aside>
  );
}

interface ChooseTemplateDialogProps {
  isOpen: boolean;
  mode: 'email' | 'letter';
  brandColor: string;
  onApplyPreset: (preset: StudioPreset) => void;
  onClose: () => void;
}

export function ChooseTemplateDialog({
  isOpen,
  mode,
  brandColor,
  onApplyPreset,
  onClose,
}: ChooseTemplateDialogProps) {
  const [confirmPreset, setConfirmPreset] = useState<StudioPreset | null>(null);
  if (!isOpen) return null;

  const presets = getPresetsForMode(mode);
  const brandClass = BRAND_CLASS_MAP[brandColor] ?? '';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Choose a Starting Layout" size="md">
      <Stack gap="md">
        <p className="bezent-studio-modal-lead">
          Pick a clean, proven layout to start quickly. You can edit every line directly afterwards.
        </p>

        {confirmPreset && (
          <div className="bezent-studio-preset-confirm" role="alert">
            <span>
              Replace current content with <strong>{confirmPreset.name}</strong>? You can still undo
              this step.
            </span>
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
                  onClose();
                }}
              >
                Replace Content
              </Button>
            </div>
          </div>
        )}

        <div className="bezent-studio-preset-grid">
          {presets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="bezent-studio-preset-card"
              onClick={() => setConfirmPreset(preset)}
            >
              <div className={`bezent-studio-preset-thumb ${brandClass}`.trim()} aria-hidden="true">
                {preset.id === 'modern_welcome' && (
                  <>
                    <div className="bezent-studio-preset-thumb__banner" />
                    <div className="bezent-studio-preset-thumb__line is-short" />
                    <div className="bezent-studio-preset-thumb__line" />
                    <div className="bezent-studio-preset-thumb__card" />
                    <div className="bezent-studio-preset-thumb__btn" />
                  </>
                )}
                {preset.id === 'minimal_card' && (
                  <>
                    <div className="bezent-studio-preset-thumb__line is-short" />
                    <div className="bezent-studio-preset-thumb__line" />
                    <div className="bezent-studio-preset-thumb__line" />
                    <div className="bezent-studio-preset-thumb__hr" />
                  </>
                )}
                {preset.id === 'executive_letter' && (
                  <>
                    <div className="bezent-studio-preset-thumb__banner" />
                    <div className="bezent-studio-preset-thumb__cols">
                      <span />
                      <span />
                    </div>
                    <div className="bezent-studio-preset-thumb__line" />
                    <div className="bezent-studio-preset-thumb__line is-short" />
                  </>
                )}
              </div>
              <div className="bezent-studio-preset-card__title">{preset.name}</div>
              <div className="bezent-studio-preset-card__desc">{preset.description}</div>
            </button>
          ))}
        </div>
      </Stack>
    </Modal>
  );
}

interface InsertLinkDialogProps {
  isOpen: boolean;
  onInsert: (url: string, label?: string) => void;
  onClose: () => void;
}

export function InsertLinkDialog({ isOpen, onInsert, onClose }: InsertLinkDialogProps) {
  const [url, setUrl] = useState('https://');
  const [label, setLabel] = useState('');
  if (!isOpen) return null;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Insert Link"
      size="sm"
      footer={
        <>
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="primary"
            size="sm"
            disabled={!url.trim() || url.trim() === 'https://'}
            onClick={() => {
              onInsert(url.trim(), label.trim() || undefined);
              onClose();
            }}
          >
            Insert Link
          </Button>
        </>
      }
    >
      <Stack gap="sm">
        <FormField label="Link Address (URL)" required>
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://portal.company.com or {{registration_link}}"
          />
        </FormField>
        <FormField label="Link Text (optional if text selected)">
          <Input
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="e.g. Open Onboarding Portal"
          />
        </FormField>
      </Stack>
    </Modal>
  );
}
