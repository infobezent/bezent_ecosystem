import { useEffect, type RefObject } from 'react';
import type { EmailSafeFontKey, TemplateBlock, TemplateBlockType } from '../types';
import type { StudioIconName } from './StudioIcons';

export const EMAIL_FONT_FAMILIES: ReadonlyArray<{
  key: EmailSafeFontKey;
  label: string;
  stack: string;
}> = [
  {
    key: 'sans',
    label: 'Modern Sans (Arial / System)',
    stack: "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif",
  },
  {
    key: 'verdana',
    label: 'Verdana Clean Sans',
    stack: 'Verdana,Geneva,Helvetica,Arial,sans-serif',
  },
  {
    key: 'trebuchet',
    label: 'Trebuchet Modern Sans',
    stack: "'Trebuchet MS',Helvetica,Arial,sans-serif",
  },
  {
    key: 'serif',
    label: 'Classic Serif (Times / Georgia)',
    stack: "Georgia,'Times New Roman',Times,serif",
  },
  {
    key: 'georgia',
    label: 'Editorial Georgia Serif',
    stack: "Georgia,'Palatino Linotype','Book Antiqua',Palatino,serif",
  },
  {
    key: 'mono',
    label: 'Monospace (Courier / Code)',
    stack: "'SFMono-Regular',Menlo,Monaco,Consolas,'Courier New',monospace",
  },
];

export function getEmailFontStack(key?: EmailSafeFontKey): string {
  return EMAIL_FONT_FAMILIES.find((f) => f.key === key)?.stack ?? EMAIL_FONT_FAMILIES[0]!.stack;
}

/**
 * Applies runtime CSS custom properties to a DOM element without using prohibited JSX `style` attributes.
 */
export function useDynamicCssVars(
  ref: RefObject<HTMLElement | null>,
  vars: Record<string, string | undefined | null>,
): void {
  const serialized = JSON.stringify(vars);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const parsed = JSON.parse(serialized) as Record<string, string | undefined | null>;
    for (const [key, val] of Object.entries(parsed)) {
      if (val === undefined || val === null || val === '') {
        el.style.removeProperty(key);
      } else {
        el.style.setProperty(key, val);
      }
    }
  }, [ref, serialized]);
}

export const BRAND_CLASS_MAP: Record<string, string> = {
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

export const SWATCH_CLASS_MAP: Record<string, string> = {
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

export const SECTION_BG_COLORS = [
  { label: 'Default', value: '', className: 'is-sec-bg-none', swatchClass: 'is-bg-none' },
  { label: 'White', value: '#ffffff', className: 'is-sec-bg-white', swatchClass: 'is-bg-white' },
  { label: 'Soft Gray', value: '#f8fafc', className: 'is-sec-bg-gray', swatchClass: 'is-bg-gray' },
  {
    label: 'Cool Slate',
    value: '#f1f5f9',
    className: 'is-sec-bg-slate',
    swatchClass: 'is-bg-slate',
  },
  { label: 'Soft Blue', value: '#eff6ff', className: 'is-sec-bg-blue', swatchClass: 'is-bg-blue' },
  { label: 'Soft Teal', value: '#f0fdfa', className: 'is-sec-bg-teal', swatchClass: 'is-bg-teal' },
  {
    label: 'Warm Cream',
    value: '#fefce8',
    className: 'is-sec-bg-cream',
    swatchClass: 'is-bg-cream',
  },
] as const;

export const BUTTON_TEXT_COLORS = [
  {
    label: 'White',
    value: '#ffffff',
    className: 'is-btn-txt-white',
    swatchClass: 'is-btntxt-white',
  },
  {
    label: 'Dark Ink',
    value: '#0f172a',
    className: 'is-btn-txt-ink',
    swatchClass: 'is-btntxt-ink',
  },
  {
    label: 'Brand Blue',
    value: '#2563eb',
    className: 'is-btn-txt-blue',
    swatchClass: 'is-btntxt-blue',
  },
  {
    label: 'Deep Navy',
    value: '#1e3a8a',
    className: 'is-btn-txt-navy',
    swatchClass: 'is-btntxt-navy',
  },
  {
    label: 'Deep Teal',
    value: '#0f766e',
    className: 'is-btn-txt-teal',
    swatchClass: 'is-btntxt-teal',
  },
] as const;

export const INLINE_TEXT_COLORS = [
  { label: 'Default Dark', value: '#0f172a', swatchClass: 'is-swatch-ink' },
  { label: 'Body Slate', value: '#334155', swatchClass: 'is-swatch-body' },
  { label: 'Muted Gray', value: '#64748b', swatchClass: 'is-swatch-muted' },
  { label: 'Blue', value: '#2563eb', swatchClass: 'is-swatch-blue' },
  { label: 'Teal', value: '#0f766e', swatchClass: 'is-swatch-teal' },
  { label: 'Green', value: '#059669', swatchClass: 'is-swatch-green' },
  { label: 'Red', value: '#dc2626', swatchClass: 'is-swatch-red' },
  { label: 'Purple', value: '#7c3aed', swatchClass: 'is-swatch-purple' },
] as const;

export const HIGHLIGHT_COLORS = [
  { label: 'None', value: 'transparent', swatchClass: 'is-hl-none' },
  { label: 'Soft Blue', value: '#dbeafe', swatchClass: 'is-hl-blue' },
  { label: 'Soft Mint', value: '#d1fae5', swatchClass: 'is-hl-mint' },
  { label: 'Warm Cream', value: '#fef3c7', swatchClass: 'is-hl-cream' },
  { label: 'Soft Rose', value: '#ffe4e6', swatchClass: 'is-hl-rose' },
  { label: 'Soft Lavender', value: '#ede9fe', swatchClass: 'is-hl-purple' },
] as const;

export function getSectionBgClass(value?: string): string {
  if (!value) return '';
  return SECTION_BG_COLORS.find((item) => item.value === value)?.className ?? '';
}

export function getButtonTextClass(value?: string): string {
  if (!value) return '';
  return BUTTON_TEXT_COLORS.find((item) => item.value === value)?.className ?? '';
}

export function getImageWidthClass(width?: number): string {
  const clamped = Math.max(20, Math.min(100, Math.round((width ?? 100) / 10) * 10));
  return `is-img-w-${clamped}`;
}

export function getSpacerHeightClass(height?: number): string {
  const steps = [8, 12, 16, 20, 24, 32, 40, 48, 56, 64];
  const target = height ?? 20;
  let closest = 20;
  let minDiff = Infinity;
  for (const s of steps) {
    const diff = Math.abs(s - target);
    if (diff < minDiff) {
      minDiff = diff;
      closest = s;
    }
  }
  return `is-spacer-${closest}`;
}

export function getFontFamilyClass(fontFamily?: TemplateBlock['fontFamily']): string {
  if (!fontFamily || fontFamily === 'sans') return 'is-font-sans';
  return `is-font-${fontFamily}`;
}

export const ICON_BADGE_SYMBOLS = [
  { label: 'Sparkle Check', symbol: '✓', defaultColor: '#2563eb' },
  { label: 'Milestone Star', symbol: '★', defaultColor: '#0f766e' },
  { label: 'Calendar Date', symbol: '📅', defaultColor: '#1e3a8a' },
  { label: 'Verified Shield', symbol: '🛡', defaultColor: '#059669' },
  { label: 'Rocket Launch', symbol: '🚀', defaultColor: '#4f46e5' },
  { label: 'Mail Dispatch', symbol: '✉', defaultColor: '#2563eb' },
] as const;

export const BLOCK_TYPE_META: Record<TemplateBlockType, { label: string; icon: StudioIconName }> = {
  text: { label: 'Text', icon: 'text' },
  heading: { label: 'Heading', icon: 'heading' },
  image: { label: 'Image', icon: 'image' },
  logo: { label: 'Logo', icon: 'logo' },
  icon: { label: 'Icon Badge', icon: 'iconBadge' },
  button: { label: 'Button', icon: 'button' },
  banner: { label: 'Banner', icon: 'banner' },
  alert: { label: 'Alert Box', icon: 'alert' },
  info_card: { label: 'Information card', icon: 'infoCard' },
  social: { label: 'Social Links', icon: 'social' },
  contact: { label: 'Contact Info', icon: 'contact' },
  table: { label: 'Table', icon: 'table' },
  divider: { label: 'Divider', icon: 'divider' },
  columns: { label: 'Columns', icon: 'columns' },
  container: { label: 'Container', icon: 'container' },
  spacer: { label: 'Space', icon: 'spacer' },
  header: { label: 'Header', icon: 'header' },
  footer: { label: 'Footer', icon: 'footer' },
  document_settings: { label: 'Document Settings', icon: 'palette' },
};
