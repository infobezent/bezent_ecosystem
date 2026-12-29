import React, { useEffect, useState } from 'react';

export interface ColorSwatchOption {
  label: string;
  value: string;
  swatchClass: string;
}

interface StudioColorPickerProps {
  value: string;
  swatches: readonly ColorSwatchOption[];
  fallbackColor?: string;
  allowCustom?: boolean;
  customLabel?: string;
  onChange: (hexColor: string) => void;
}

export function normalizeHexColor(raw: string, fallback = '#2563eb'): string {
  const trimmed = (raw || '').trim();
  if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed.toLowerCase();
  const short = trimmed.match(/^#([0-9a-fA-F])([0-9a-fA-F])([0-9a-fA-F])$/);
  if (short) {
    return `#${short[1]}${short[1]}${short[2]}${short[2]}${short[3]}${short[3]}`.toLowerCase();
  }
  return fallback;
}

export function StudioColorPicker({
  value,
  swatches,
  fallbackColor = '#2563eb',
  allowCustom = true,
  customLabel = 'Custom colour',
  onChange,
}: StudioColorPickerProps) {
  const safeHex = normalizeHexColor(value, fallbackColor);
  const [hexDraft, setHexDraft] = useState(safeHex.toUpperCase());

  useEffect(() => {
    setHexDraft(safeHex.toUpperCase());
  }, [safeHex]);

  const isPreset = swatches.some((s) => s.value.toLowerCase() === (value || '').toLowerCase());

  return (
    <div className="bezent-studio-color-picker">
      <div className="bezent-studio-swatch-row">
        {swatches.map((s) => {
          const isActive = (value || '').toLowerCase() === s.value.toLowerCase();
          return (
            <button
              key={s.label}
              type="button"
              title={s.label}
              aria-label={s.label}
              className={`bezent-studio-swatch ${s.swatchClass} ${isActive ? 'is-active' : ''}`}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => onChange(s.value)}
            />
          );
        })}

        {allowCustom && (
          <label
            className={`bezent-studio-color-wheel ${!isPreset && value ? 'is-active' : ''}`}
            title={customLabel}
          >
            <input
              type="color"
              className="bezent-studio-color-wheel__input"
              aria-label={customLabel}
              value={safeHex}
              onChange={(e) => onChange(e.target.value)}
            />
          </label>
        )}
      </div>

      {allowCustom && (
        <div className="bezent-studio-custom-hex-row">
          <span className="bezent-studio-custom-hex-row__label">Custom Hex</span>
          <div className="bezent-studio-custom-hex-box">
            <input
              type="color"
              className="bezent-studio-custom-hex-box__native"
              aria-label={`${customLabel} swatch`}
              value={safeHex}
              onChange={(e) => onChange(e.target.value)}
            />
            <input
              type="text"
              className="bezent-studio-custom-hex-box__text"
              aria-label="Hex colour code"
              maxLength={7}
              value={hexDraft}
              placeholder="#2563EB"
              onChange={(e) => {
                const raw = e.target.value;
                setHexDraft(raw.toUpperCase());
                const candidate = raw.startsWith('#') ? raw : `#${raw}`;
                if (/^#[0-9a-fA-F]{6}$/.test(candidate)) {
                  onChange(candidate.toLowerCase());
                }
              }}
              onBlur={() => {
                const candidate = hexDraft.startsWith('#') ? hexDraft : `#${hexDraft}`;
                const valid = normalizeHexColor(candidate, '');
                if (valid) {
                  onChange(valid);
                  setHexDraft(valid.toUpperCase());
                } else {
                  setHexDraft(safeHex.toUpperCase());
                }
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
