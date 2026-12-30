import type {
  EmailDesignSettings,
  EmailSafeFontKey,
  TemplateBlock,
  TemplateBlockType,
} from '../types';
import { getEmailFontStack } from './studioBrandHelpers';

export const DEFAULT_DESIGN_SETTINGS: EmailDesignSettings = {
  emailBackground: '#f1f5f9',
  contentBackground: '#ffffff',
  contentWidth: 600,
  defaultFont: 'sans',
  defaultTextColor: '#334155',
  defaultHeadingColor: '#0f172a',
  defaultLinkColor: '#2563eb',
  primaryColor: '#2563eb',
  secondaryColor: '#0f766e',
  defaultSectionSpacing: 16,
  defaultButtonVariant: 'primary',
  defaultButtonRadius: 'md',
};

export interface BlockPaletteItem {
  type: TemplateBlockType;
  label: string;
  description: string;
  category: 'layout' | 'content';
  glyph: string;
}

export const BLOCK_PALETTE: readonly BlockPaletteItem[] = [
  {
    type: 'text',
    label: 'Text',
    description: 'Body paragraph & formatting',
    category: 'content',
    glyph: 'T',
  },
  {
    type: 'heading',
    label: 'Heading',
    description: 'Section or title heading',
    category: 'content',
    glyph: 'H',
  },
  {
    type: 'button',
    label: 'Button',
    description: 'Call-to-action link',
    category: 'content',
    glyph: 'B',
  },
  {
    type: 'image',
    label: 'Image',
    description: 'Upload or link an image',
    category: 'content',
    glyph: 'I',
  },
  {
    type: 'logo',
    label: 'Logo',
    description: 'Company brand mark',
    category: 'content',
    glyph: 'L',
  },
  {
    type: 'icon',
    label: 'Icon Badge',
    description: 'Compact milestone or highlight icon',
    category: 'content',
    glyph: '✓',
  },
  {
    type: 'banner',
    label: 'Banner',
    description: 'Full-width callout banner',
    category: 'content',
    glyph: '▣',
  },
  {
    type: 'info_card',
    label: 'Information card',
    description: 'Structured key-value details',
    category: 'content',
    glyph: 'C',
  },
  {
    type: 'alert',
    label: 'Alert Box',
    description: 'Highlighted notice or reminder',
    category: 'content',
    glyph: '!',
  },
  {
    type: 'social',
    label: 'Social Links',
    description: 'Company website & social buttons',
    category: 'content',
    glyph: '@',
  },
  {
    type: 'contact',
    label: 'Contact Info',
    description: 'HR desk email, phone & hours',
    category: 'content',
    glyph: '✉',
  },
  {
    type: 'table',
    label: 'Table',
    description: 'Email-safe multi-row data table',
    category: 'content',
    glyph: '⊞',
  },
  {
    type: 'divider',
    label: 'Divider',
    description: 'Subtle horizontal line',
    category: 'layout',
    glyph: '—',
  },
  {
    type: 'spacer',
    label: 'Space',
    description: 'Breathing room between sections',
    category: 'layout',
    glyph: '↕',
  },
  {
    type: 'columns',
    label: 'Columns',
    description: 'Multi-column email row',
    category: 'layout',
    glyph: '‖',
  },
  {
    type: 'container',
    label: 'Container',
    description: 'Group blocks inside a styled box',
    category: 'layout',
    glyph: '▢',
  },
  {
    type: 'header',
    label: 'Header',
    description: 'Company logo & banner',
    category: 'layout',
    glyph: '▔',
  },
  {
    type: 'footer',
    label: 'Footer',
    description: 'Sign-off & closing note',
    category: 'layout',
    glyph: '▁',
  },
];

export function getPaletteForMode(mode: 'email' | 'letter'): readonly BlockPaletteItem[] {
  if (mode === 'letter') {
    return BLOCK_PALETTE.filter((item) => item.type !== 'button' && item.type !== 'social');
  }
  return BLOCK_PALETTE;
}

export const STUDIO_BRAND_COLORS = [
  { label: 'BEZENT Blue', value: '#2563eb' },
  { label: 'Deep Navy', value: '#1e3a8a' },
  { label: 'Indigo', value: '#4f46e5' },
  { label: 'Royal Purple', value: '#7c3aed' },
  { label: 'Deep Teal', value: '#0f766e' },
  { label: 'Emerald', value: '#059669' },
  { label: 'Amber Gold', value: '#d97706' },
  { label: 'Coral', value: '#ea580c' },
  { label: 'Rose', value: '#e11d48' },
  { label: 'Slate Charcoal', value: '#1e293b' },
] as const;

export const SAMPLE_STUDIO_VARS: Record<string, string> = {
  first_name: 'Arun',
  employee_name: 'Arun Kumar',
  'employee.name': 'Arun Kumar',
  employee_number: 'EMP-1042',
  work_email: 'arun.kumar@company.com',
  joining_date: '2026-04-01',
  'joining.date': '2026-04-01',
  candidate_name: 'Priya Nair',
  'candidate.name': 'Priya Nair',
  candidate_email: 'priya.nair@example.com',
  candidate_address: '42 MG Road, Bengaluru 560001',
  position_name: 'Senior Software Engineer',
  job_title: 'Senior Software Engineer',
  'job.title': 'Senior Software Engineer',
  department: 'Engineering',
  reporting_manager: 'Vikram Menon (VP Engineering)',
  work_location: 'Bengaluru HQ',
  ctc_annual: 'INR 18,00,000',
  probation_months: '6',
  notice_period: '60 days',
  company_address: '100 Tech Park, Outer Ring Road, Bengaluru',
  hr_name: 'Ananya Rao',
  hr_designation: 'Head of People Operations',
  registration_link: 'https://portal.bezent.com/onboarding/intake',
  'portal.link': 'https://portal.bezent.com/onboarding/intake',
  document_name: 'Degree Certificate',
  stage_name: 'Document Verification',
  effective_date: '2026-04-01',
  'effective.date': '2026-04-01',
  current_date: '2026-04-01',
  reference_number: 'BEZ/DOC/2026/0042',
};

export interface DynamicFieldMeta {
  key: string;
  tag: string;
  label: string;
  description: string;
  category: 'Recipient' | 'Company' | 'Role & Dates' | 'Links & Docs';
  sampleValue: string;
}

export const DYNAMIC_FIELD_CATALOG: readonly DynamicFieldMeta[] = [
  {
    key: 'candidate_name',
    tag: '{{candidate_name}}',
    label: 'Candidate Name',
    description: 'Full name of the candidate',
    category: 'Recipient',
    sampleValue: 'Priya Nair',
  },
  {
    key: 'employee_name',
    tag: '{{employee_name}}',
    label: 'Employee Name',
    description: 'Full name of the employee',
    category: 'Recipient',
    sampleValue: 'Arun Kumar',
  },
  {
    key: 'first_name',
    tag: '{{first_name}}',
    label: 'First Name',
    description: 'Recipient first name',
    category: 'Recipient',
    sampleValue: 'Arun',
  },
  {
    key: 'candidate_email',
    tag: '{{candidate_email}}',
    label: 'Candidate Email',
    description: 'Personal email of candidate',
    category: 'Recipient',
    sampleValue: 'priya.nair@example.com',
  },
  {
    key: 'work_email',
    tag: '{{work_email}}',
    label: 'Work Email',
    description: 'Company email assigned at onboarding',
    category: 'Recipient',
    sampleValue: 'arun.kumar@company.com',
  },
  {
    key: 'employee_number',
    tag: '{{employee_number}}',
    label: 'Employee ID',
    description: 'Unique staff identifier',
    category: 'Recipient',
    sampleValue: 'EMP-1042',
  },
  {
    key: 'company_name',
    tag: '{{company_name}}',
    label: 'Company Name',
    description: 'Organization display name',
    category: 'Company',
    sampleValue: 'BEZENT Technologies',
  },
  {
    key: 'hr_name',
    tag: '{{hr_name}}',
    label: 'HR Contact Name',
    description: 'People Operations sender name',
    category: 'Company',
    sampleValue: 'Ananya Rao',
  },
  {
    key: 'hr_designation',
    tag: '{{hr_designation}}',
    label: 'HR Contact Title',
    description: 'Designation of the HR signatory',
    category: 'Company',
    sampleValue: 'Head of People Operations',
  },
  {
    key: 'company_address',
    tag: '{{company_address}}',
    label: 'Company Address',
    description: 'Registered office address',
    category: 'Company',
    sampleValue: '100 Tech Park, Outer Ring Road, Bengaluru',
  },
  {
    key: 'position_name',
    tag: '{{position_name}}',
    label: 'Job Title',
    description: 'Role or designation name',
    category: 'Role & Dates',
    sampleValue: 'Senior Software Engineer',
  },
  {
    key: 'department',
    tag: '{{department}}',
    label: 'Department',
    description: 'Assigned business department',
    category: 'Role & Dates',
    sampleValue: 'Engineering',
  },
  {
    key: 'joining_date',
    tag: '{{joining_date}}',
    label: 'Joining Date',
    description: 'Confirmed start date',
    category: 'Role & Dates',
    sampleValue: '2026-04-01',
  },
  {
    key: 'reporting_manager',
    tag: '{{reporting_manager}}',
    label: 'Reporting Manager',
    description: 'Primary manager name',
    category: 'Role & Dates',
    sampleValue: 'Vikram Menon (VP Engineering)',
  },
  {
    key: 'work_location',
    tag: '{{work_location}}',
    label: 'Work Location',
    description: 'Assigned office or remote hub',
    category: 'Role & Dates',
    sampleValue: 'Bengaluru HQ',
  },
  {
    key: 'effective_date',
    tag: '{{effective_date}}',
    label: 'Effective Date',
    description: 'Date document or change takes effect',
    category: 'Role & Dates',
    sampleValue: '2026-04-01',
  },
  {
    key: 'current_date',
    tag: '{{current_date}}',
    label: 'Current Date',
    description: 'Today’s date when sent',
    category: 'Role & Dates',
    sampleValue: '2026-04-01',
  },
  {
    key: 'registration_link',
    tag: '{{registration_link}}',
    label: 'Registration Link',
    description: 'Direct portal link for candidate intake',
    category: 'Links & Docs',
    sampleValue: 'https://portal.bezent.com/onboarding/intake',
  },
  {
    key: 'document_name',
    tag: '{{document_name}}',
    label: 'Document Name',
    description: 'Requested or reviewed document title',
    category: 'Links & Docs',
    sampleValue: 'Degree Certificate',
  },
  {
    key: 'stage_name',
    tag: '{{stage_name}}',
    label: 'Onboarding Stage',
    description: 'Current workflow stage name',
    category: 'Links & Docs',
    sampleValue: 'Document Verification',
  },
  {
    key: 'reference_number',
    tag: '{{reference_number}}',
    label: 'Reference Number',
    description: 'Official letter reference code',
    category: 'Links & Docs',
    sampleValue: 'BEZ/DOC/2026/0042',
  },
];

const FIELD_ALIAS_LABEL_MAP: Record<string, Partial<DynamicFieldMeta>> = {
  'company.name': {
    label: 'Company Name',
    category: 'Company',
    description: 'Organization display name',
  },
  'employee.name': {
    label: 'Employee Name',
    category: 'Recipient',
    description: 'Full name of the employee',
  },
  'candidate.name': {
    label: 'Candidate Name',
    category: 'Recipient',
    description: 'Full name of the candidate',
  },
  job_title: {
    label: 'Job Title',
    category: 'Role & Dates',
    description: 'Role or designation name',
  },
  'job.title': {
    label: 'Job Title',
    category: 'Role & Dates',
    description: 'Role or designation name',
  },
  'joining.date': {
    label: 'Joining Date',
    category: 'Role & Dates',
    description: 'Confirmed start date',
  },
  'portal.link': {
    label: 'Registration Link',
    category: 'Links & Docs',
    description: 'Direct portal link',
  },
  'effective.date': {
    label: 'Effective Date',
    category: 'Role & Dates',
    description: 'Effective date',
  },
  ctc_annual: {
    label: 'Annual CTC',
    category: 'Role & Dates',
    description: 'Total annual compensation',
  },
  probation_months: {
    label: 'Probation Period',
    category: 'Role & Dates',
    description: 'Probation length in months',
  },
  notice_period: {
    label: 'Notice Period',
    category: 'Role & Dates',
    description: 'Notice period duration',
  },
  candidate_address: {
    label: 'Candidate Address',
    category: 'Recipient',
    description: 'Residential address',
  },
};

function humanizeFieldKey(rawKey: string): string {
  return rawKey
    .replace(/[._-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

export function normalizeFieldTag(tagOrKey: string): { key: string; tag: string } {
  const cleaned = tagOrKey.trim().replace(/^\{\{\s*|\s*\}\}$/g, '');
  return { key: cleaned, tag: `{{${cleaned}}}` };
}

export function getDynamicFieldMeta(tagOrKey: string): DynamicFieldMeta {
  const { key, tag } = normalizeFieldTag(tagOrKey);
  const direct = DYNAMIC_FIELD_CATALOG.find((item) => item.key === key);
  if (direct) return direct;
  const alias = FIELD_ALIAS_LABEL_MAP[key];
  return {
    key,
    tag,
    label: alias?.label ?? humanizeFieldKey(key),
    description: alias?.description ?? `Dynamic ${humanizeFieldKey(key).toLowerCase()} value`,
    category: alias?.category ?? 'Recipient',
    sampleValue: SAMPLE_STUDIO_VARS[key] ?? humanizeFieldKey(key),
  };
}

export function listDynamicFields(mergeTags?: string[]): DynamicFieldMeta[] {
  const seen = new Set<string>();
  const ordered: DynamicFieldMeta[] = [];
  for (const tag of mergeTags ?? []) {
    const meta = getDynamicFieldMeta(tag);
    if (!seen.has(meta.key)) {
      seen.add(meta.key);
      ordered.push(meta);
    }
  }
  for (const item of DYNAMIC_FIELD_CATALOG) {
    if (!seen.has(item.key)) {
      seen.add(item.key);
      ordered.push(item);
    }
  }
  return ordered;
}

let seqCounter = 1;
export function nextBlockId(prefix = 'blk'): string {
  seqCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${seqCounter}`;
}

export function createBlock(type: TemplateBlockType): TemplateBlock {
  const id = nextBlockId();
  switch (type) {
    case 'header':
      return {
        id,
        type: 'header',
        title: '{{company_name}}',
        subtitle: 'Human Resources & People Operations',
        showLogo: true,
        align: 'left',
        padding: 'normal',
      };
    case 'heading':
      return {
        id,
        type: 'heading',
        level: 'h2',
        content: 'Welcome to {{company_name}}, {{first_name}}!',
        align: 'left',
        padding: 'compact',
      };
    case 'text':
      return {
        id,
        type: 'text',
        content:
          'We are excited to have you on board. Please review your details below and sign in to your Employee Self-Service portal.',
        align: 'left',
        padding: 'compact',
      };
    case 'info_card':
      return {
        id,
        type: 'info_card',
        cardTitle: 'Your Account Details',
        rows: [
          { id: nextBlockId('row'), label: 'Employee ID', value: '{{employee_number}}' },
          { id: nextBlockId('row'), label: 'Work Email', value: '{{work_email}}' },
          { id: nextBlockId('row'), label: 'Joining Date', value: '{{joining_date}}' },
        ],
        padding: 'normal',
      };
    case 'button':
      return {
        id,
        type: 'button',
        buttonLabel: 'Sign In to Portal',
        buttonUrl: 'https://portal.bezent.com/login',
        buttonVariant: 'primary',
        align: 'center',
        padding: 'normal',
      };
    case 'columns':
      return {
        id,
        type: 'columns',
        columnCount: 2,
        columnDistribution: 'equal',
        columnsData: [
          [
            {
              id: nextBlockId(),
              type: 'text',
              content: '<strong>Department</strong><br />Engineering',
              padding: 'compact',
            },
          ],
          [
            {
              id: nextBlockId(),
              type: 'text',
              content: '<strong>Reporting To</strong><br />People Operations',
              padding: 'compact',
            },
          ],
        ],
        leftContent: 'Department\nEngineering',
        rightContent: 'Reporting To\nPeople Operations',
        padding: 'compact',
      };
    case 'container':
      return {
        id,
        type: 'container',
        backgroundColor: '#f8fafc',
        border: { width: 1, style: 'solid', color: '#e2e8f0', radius: 8 },
        spacing: {
          paddingTop: 16,
          paddingRight: 16,
          paddingBottom: 16,
          paddingLeft: 16,
          linkedPadding: true,
        },
        children: [
          {
            id: nextBlockId(),
            type: 'text',
            content: 'Click or drop elements inside this container section.',
            padding: 'compact',
          },
        ],
      };
    case 'logo':
      return {
        id,
        type: 'logo',
        imageWidth: 28,
        align: 'left',
        padding: 'compact',
        lockAspectRatio: true,
        imageFit: 'contain',
      };
    case 'icon':
      return {
        id,
        type: 'icon',
        iconSymbol: '✓',
        iconLabel: 'Action Verified',
        iconColor: '#2563eb',
        iconSize: 28,
        align: 'left',
        padding: 'compact',
      };
    case 'banner':
      return {
        id,
        type: 'banner',
        bannerBadge: 'Onboarding Update',
        bannerTitle: 'Welcome to {{company_name}}',
        bannerSubtitle: 'Complete your pre-boarding steps before {{joining_date}}.',
        bannerCtaLabel: 'Open Portal',
        bannerCtaUrl: '{{registration_link}}',
        align: 'left',
        padding: 'normal',
      };
    case 'alert':
      return {
        id,
        type: 'alert',
        alertTone: 'info',
        alertTitle: 'Important Reminder',
        alertContent: 'Please complete verification documents prior to {{joining_date}}.',
        padding: 'compact',
      };
    case 'social':
      return {
        id,
        type: 'social',
        align: 'center',
        padding: 'normal',
        socialLinks: [
          {
            id: nextBlockId('soc'),
            platform: 'website',
            label: 'Website',
            url: 'https://bezent.com',
          },
          {
            id: nextBlockId('soc'),
            platform: 'linkedin',
            label: 'LinkedIn',
            url: 'https://linkedin.com',
          },
          {
            id: nextBlockId('soc'),
            platform: 'email',
            label: 'HR Email',
            url: 'mailto:hr@bezent.com',
          },
        ],
      };
    case 'contact':
      return {
        id,
        type: 'contact',
        contactTitle: 'Need Assistance?',
        contactEmail: 'hr@bezent.com',
        contactPhone: '+91 80 0000 0000',
        contactAddress: '{{company_address}}',
        contactHours: 'Mon–Fri, 9:00 AM – 6:00 PM',
        padding: 'normal',
      };
    case 'table':
      return {
        id,
        type: 'table',
        padding: 'normal',
        tableData: {
          headers: ['Milestone', 'Target Date', 'Status'],
          rows: [
            ['Pre-Boarding Portal', '{{joining_date}}', 'Pending'],
            ['Document Verification', '{{joining_date}}', 'Required'],
          ],
          striped: true,
        },
      };
    case 'image':
      return {
        id,
        type: 'image',
        imageUrl: '',
        imageAlt: 'Company welcome banner',
        imageWidth: 100,
        lockAspectRatio: true,
        imageFit: 'contain',
        imageCrop: 'original',
        align: 'center',
        padding: 'compact',
      };
    case 'divider':
      return { id, type: 'divider', padding: 'compact' };
    case 'spacer':
      return { id, type: 'spacer', spacerHeight: 20 };
    case 'footer':
      return {
        id,
        type: 'footer',
        content: 'Warm regards,\n{{company_name}} People & Culture Team',
        align: 'left',
        padding: 'normal',
      };
    case 'document_settings':
      return {
        id: '__doc_settings__',
        type: 'document_settings',
        designSettings: { ...DEFAULT_DESIGN_SETTINGS },
      };
  }
}

export function interpolateTemplateVars(
  text: string,
  companyName: string,
  extraVars?: Record<string, string>,
): string {
  const vars: Record<string, string> = {
    ...SAMPLE_STUDIO_VARS,
    company_name: companyName,
    'company.name': companyName,
    ...extraVars,
  };
  return text.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (match, key: string) => {
    return vars[key] ?? match;
  });
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const ALLOWED_RICH_TAGS = new Set([
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'br',
  'p',
  'div',
  'span',
  'ul',
  'ol',
  'li',
  'a',
  'font',
]);

const ALLOWED_CSS_PROPS = new Set([
  'color',
  'background-color',
  'font-size',
  'font-weight',
  'font-family',
  'line-height',
  'letter-spacing',
  'text-align',
  'text-decoration',
]);

const SAFE_CSS_VALUE_RE =
  /^(#[0-9a-fA-F]{3,8}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|rgba\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*(0|1|0?\.\d+)\s*\)|transparent|inherit|left|center|right|justify|underline|line-through|none|bold|normal|\d{3}|-?\d+(\.\d+)?(px|em)?|[a-zA-Z0-9\s,'"-]{1,80})$/;

function sanitizeInlineStyleAttr(rawStyle: string): string {
  const parts = rawStyle.split(';');
  const safeParts: string[] = [];
  for (const part of parts) {
    const colonIdx = part.indexOf(':');
    if (colonIdx === -1) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim();
    if (!ALLOWED_CSS_PROPS.has(prop) || !val) continue;
    if (/url\s*\(|expression\s*\(|javascript:/i.test(val)) continue;
    if (!SAFE_CSS_VALUE_RE.test(val)) continue;
    safeParts.push(`${prop}:${val.replace(/"/g, "'")}`);
  }
  return safeParts.join(';');
}

export function sanitizeHref(rawHref: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed) return null;
  if (/^\{\{\s*[a-zA-Z0-9_.]+\s*\}\}$/.test(trimmed)) return trimmed;
  if (/^(https?:\/\/|mailto:|\/|#)/i.test(trimmed)) return trimmed;
  return null;
}

function extractAttrValue(attrs: string, attrName: string): string | null {
  const doubleRe = new RegExp(`\\b${attrName}\\s*=\\s*"([^"]*)"`, 'i');
  const singleRe = new RegExp(`\\b${attrName}\\s*=\\s*'([^']*)'`, 'i');
  const m = attrs.match(doubleRe) || attrs.match(singleRe);
  return m?.[1] ?? null;
}

export function sanitizeRichTextHtml(raw: string): string {
  if (!raw) return '';
  const hasHtml = /<\/?(strong|b|em|i|u|s|strike|br|p|div|span|ul|ol|li|a|font)\b/i.test(raw);
  if (!hasHtml) {
    return escapeHtml(raw)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\+\+(.+?)\+\+/g, '<u>$1</u>')
      .replace(/~~(.+?)~~/g, '<s>$1</s>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br />');
  }
  // Strip any disallowed tags and unsafe attributes while preserving safe formatting, lists, and links
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<\/?([a-zA-Z0-9-]+)((?:\s+[^>]*)?)>/g, (full, tagName: string, attrs: string) => {
      const tag = tagName.toLowerCase();
      if (!ALLOWED_RICH_TAGS.has(tag)) return '';
      if (tag === 'br') return '<br />';
      const isClosing = full.startsWith('</');
      if (tag === 'font') {
        if (isClosing) return '</span>';
        const color = extractAttrValue(attrs || '', 'color');
        const safeStyle = color ? sanitizeInlineStyleAttr(`color:${color}`) : '';
        return safeStyle ? `<span style="${escapeHtml(safeStyle)}">` : '<span>';
      }
      if (isClosing) return `</${tag}>`;

      if (tag === 'a') {
        const rawHref = extractAttrValue(attrs || '', 'href') || '';
        const safeHref = sanitizeHref(rawHref);
        if (!safeHref) return '<span style="text-decoration:underline">';
        return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer" style="color:#2563eb;text-decoration:underline">`;
      }

      if (
        tag === 'span' ||
        tag === 'p' ||
        tag === 'div' ||
        tag === 'li' ||
        tag === 'ul' ||
        tag === 'ol'
      ) {
        const rawStyle = extractAttrValue(attrs || '', 'style');
        const safeStyle = rawStyle ? sanitizeInlineStyleAttr(rawStyle) : '';
        if (safeStyle) {
          return `<${tag} style="${escapeHtml(safeStyle)}">`;
        }
      }

      return `<${tag}>`;
    });
}

export function stripRichTextToPlain(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\+\+(.+?)\+\+/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");
}

/**
 * Replaces `{{token}}` occurrences in HTML text segments (never inside `<tag ...>` attributes)
 * using the supplied formatter callback.
 */
function transformTextVariablesInHtml(
  html: string,
  replacer: (fullMatch: string, key: string) => string,
): string {
  return html
    .split(/(<[^>]+>)/g)
    .map((segment) => {
      if (segment.startsWith('<') && segment.endsWith('>')) {
        return segment;
      }
      return segment.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (match, key: string) =>
        replacer(match, key),
      );
    })
    .join('');
}

export function richContentToEditorHtml(raw: string): string {
  const sanitized = sanitizeRichTextHtml(raw);
  return transformTextVariablesInHtml(sanitized, (_match, key) => {
    const meta = getDynamicFieldMeta(key);
    return `<span class="bezent-studio-var-chip" contenteditable="false" data-var-tag="${escapeHtml(meta.tag)}" title="${escapeHtml(meta.description)}">${escapeHtml(meta.label)}</span>`;
  });
}

export function plainTextToChipEditorHtml(raw: string): string {
  const escaped = escapeHtml(raw || '').replace(/\n/g, '<br />');
  return transformTextVariablesInHtml(escaped, (_match, key) => {
    const meta = getDynamicFieldMeta(key);
    return `<span class="bezent-studio-var-chip" contenteditable="false" data-var-tag="${escapeHtml(meta.tag)}" title="${escapeHtml(meta.description)}">${escapeHtml(meta.label)}</span>`;
  });
}

export function renderFriendlyTokensHtml(html: string): string {
  return transformTextVariablesInHtml(html, (_match, key) => {
    const meta = getDynamicFieldMeta(key);
    return `<span class="bezent-studio-preview-var" title="${escapeHtml(meta.description)}">${escapeHtml(meta.label)}</span>`;
  });
}

/**
 * Converts live contentEditable DOM (containing `.bezent-studio-var-chip` spans) back into
 * clean sanitized HTML storing canonical `{{variable_name}}` syntax.
 */
export function editorDomToRichContent(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement;
  const chips = clone.querySelectorAll('[data-var-tag]');
  chips.forEach((chip) => {
    const tag = chip.getAttribute('data-var-tag') || '';
    const textNode = root.ownerDocument.createTextNode(tag);
    chip.parentNode?.replaceChild(textNode, chip);
  });
  return sanitizeRichTextHtml(clone.innerHTML);
}

export function editorDomToPlainContent(root: HTMLElement): string {
  const clone = root.cloneNode(true) as HTMLElement;
  const chips = clone.querySelectorAll('[data-var-tag]');
  chips.forEach((chip) => {
    const tag = chip.getAttribute('data-var-tag') || '';
    const textNode = root.ownerDocument.createTextNode(tag);
    chip.parentNode?.replaceChild(textNode, chip);
  });
  const text = stripRichTextToPlain(clone.innerHTML)
    .replace(/\u00a0/g, ' ')
    .replace(/\n+/g, ' ');
  return text;
}

function formatTextHtml(raw: string): string {
  return sanitizeRichTextHtml(raw);
}

const PADDING_PX: Record<NonNullable<TemplateBlock['padding']>, string> = {
  compact: '10px 24px',
  normal: '16px 24px',
  spacious: '24px 24px',
};

export interface CompileHtmlOptions {
  brandColor?: string;
  companyName?: string;
  companyLogoUrl?: string | null;
  showCompanyLogo?: boolean;
  mode?: 'email' | 'letter';
}

const BRAND_GRADIENT_MAP: Record<string, string> = {
  '#2563eb': 'linear-gradient(120deg,#0f3d8a,#2a74e0)',
  '#1e3a8a': 'linear-gradient(120deg,#0f172a,#1e3a8a)',
  '#4f46e5': 'linear-gradient(120deg,#312e81,#6366f1)',
  '#7c3aed': 'linear-gradient(120deg,#4c1d95,#8b5cf6)',
  '#0f766e': 'linear-gradient(120deg,#0b4f4a,#14b8a6)',
  '#059669': 'linear-gradient(120deg,#046c4e,#10b981)',
  '#d97706': 'linear-gradient(120deg,#92400e,#f59e0b)',
  '#ea580c': 'linear-gradient(120deg,#9a3412,#f97316)',
  '#e11d48': 'linear-gradient(120deg,#881337,#f43f5e)',
  '#1e293b': 'linear-gradient(120deg,#0f172a,#334155)',
};

function isPublicEmailImageUrl(url?: string | null): boolean {
  if (!url) return false;
  const trimmed = url.trim();
  if (trimmed.startsWith('data:image/')) return true;
  if (!/^https:\/\//i.test(trimmed)) return false;
  return !/^https:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(trimmed);
}

const FONT_FAMILY_CSS: Record<EmailSafeFontKey, string> = {
  sans: getEmailFontStack('sans'),
  serif: getEmailFontStack('serif'),
  mono: getEmailFontStack('mono'),
  georgia: getEmailFontStack('georgia'),
  trebuchet: getEmailFontStack('trebuchet'),
  verdana: getEmailFontStack('verdana'),
};

const BUTTON_SIZE_CSS: Record<NonNullable<TemplateBlock['buttonSize']>, string> = {
  sm: 'padding:8px 18px;font-size:13px;',
  md: 'padding:12px 26px;font-size:14px;',
  lg: 'padding:14px 32px;font-size:15px;',
};

const BUTTON_RADIUS_CSS: Record<NonNullable<TemplateBlock['buttonRadius']>, string> = {
  none: '0px',
  sm: '4px',
  md: '8px',
  lg: '999px',
};

export interface DropLocation {
  parentId?: string;
  colIndex?: number;
  index: number;
}

export function extractDesignSettings(rawBlocks: TemplateBlock[]): {
  contentBlocks: TemplateBlock[];
  designSettings: EmailDesignSettings;
} {
  const settingsNode = rawBlocks.find((b) => b.type === 'document_settings');
  const contentBlocks = rawBlocks.filter((b) => b.type !== 'document_settings');
  return {
    contentBlocks,
    designSettings: {
      ...DEFAULT_DESIGN_SETTINGS,
      ...(settingsNode?.designSettings ?? {}),
    },
  };
}

export function packBlocksWithDesignSettings(
  contentBlocks: TemplateBlock[],
  designSettings: EmailDesignSettings,
): TemplateBlock[] {
  return [
    ...contentBlocks.filter((b) => b.type !== 'document_settings'),
    {
      id: '__doc_settings__',
      type: 'document_settings',
      designSettings,
    },
  ];
}

export function ensureColumnsInitialized(block: TemplateBlock): TemplateBlock[][] {
  const targetCount = block.columnCount ?? 2;
  if (block.columnsData && block.columnsData.length > 0) {
    const cloned = block.columnsData.map((col) => [...col]);
    while (cloned.length < targetCount) {
      cloned.push([]);
    }
    return cloned.slice(0, targetCount);
  }
  const col0: TemplateBlock[] = block.leftContent
    ? [
        {
          id: `${block.id}_col0`,
          type: 'text',
          content: block.leftContent,
          padding: 'compact',
        },
      ]
    : [];
  const col1: TemplateBlock[] = block.rightContent
    ? [
        {
          id: `${block.id}_col1`,
          type: 'text',
          content: block.rightContent,
          padding: 'compact',
        },
      ]
    : [];
  const base = targetCount === 1 ? [col0] : targetCount === 3 ? [col0, col1, []] : [col0, col1];
  return base;
}

export function cloneBlockWithNewIds(block: TemplateBlock): TemplateBlock {
  return {
    ...block,
    id: nextBlockId(),
    rows: block.rows?.map((r) => ({ ...r, id: nextBlockId('row') })),
    socialLinks: block.socialLinks?.map((s) => ({ ...s, id: nextBlockId('soc') })),
    children: block.children?.map(cloneBlockWithNewIds),
    columnsData: block.columnsData?.map((col) => col.map(cloneBlockWithNewIds)),
  };
}

export function findBlockInTree(blocks: TemplateBlock[], targetId: string): TemplateBlock | null {
  for (const block of blocks) {
    if (block.id === targetId) return block;
    if (block.children) {
      const found = findBlockInTree(block.children, targetId);
      if (found) return found;
    }
    if (block.columnsData) {
      for (const col of block.columnsData) {
        const found = findBlockInTree(col, targetId);
        if (found) return found;
      }
    }
  }
  return null;
}

export function updateBlockInTree(
  blocks: TemplateBlock[],
  targetId: string,
  updater: (b: TemplateBlock) => TemplateBlock,
): TemplateBlock[] {
  return blocks.map((block) => {
    if (block.id === targetId) {
      return updater(block);
    }
    let next = block;
    if (block.children) {
      const updatedChildren = updateBlockInTree(block.children, targetId, updater);
      if (updatedChildren !== block.children) {
        next = { ...next, children: updatedChildren };
      }
    }
    if (block.columnsData) {
      const updatedCols = block.columnsData.map((col) => updateBlockInTree(col, targetId, updater));
      if (updatedCols.some((c, i) => c !== block.columnsData?.[i])) {
        next = {
          ...next,
          columnsData: updatedCols,
          leftContent: updatedCols[0]?.map((b) => stripRichTextToPlain(b.content || '')).join('\n'),
          rightContent: updatedCols[1]
            ?.map((b) => stripRichTextToPlain(b.content || ''))
            .join('\n'),
        };
      }
    }
    return next;
  });
}

export function deleteBlockInTree(blocks: TemplateBlock[], targetId: string): TemplateBlock[] {
  return blocks
    .filter((b) => b.id !== targetId)
    .map((block) => {
      if (block.children) {
        return { ...block, children: deleteBlockInTree(block.children, targetId) };
      }
      if (block.columnsData) {
        const nextCols = block.columnsData.map((col) => deleteBlockInTree(col, targetId));
        return {
          ...block,
          columnsData: nextCols,
          leftContent: nextCols[0]?.map((b) => stripRichTextToPlain(b.content || '')).join('\n'),
          rightContent: nextCols[1]?.map((b) => stripRichTextToPlain(b.content || '')).join('\n'),
        };
      }
      return block;
    });
}

export function insertBlockInTree(
  blocks: TemplateBlock[],
  fresh: TemplateBlock,
  loc: DropLocation,
): TemplateBlock[] {
  if (!loc.parentId) {
    const next = [...blocks];
    const idx = Math.max(0, Math.min(loc.index, next.length));
    next.splice(idx, 0, fresh);
    return next;
  }
  return updateBlockInTree(blocks, loc.parentId, (parent) => {
    if (parent.type === 'container') {
      const children = [...(parent.children ?? [])];
      const idx = Math.max(0, Math.min(loc.index, children.length));
      children.splice(idx, 0, fresh);
      return { ...parent, children };
    }
    if (parent.type === 'columns') {
      const cols = ensureColumnsInitialized(parent);
      const colIdx = Math.max(0, Math.min(loc.colIndex ?? 0, cols.length - 1));
      const targetCol = [...(cols[colIdx] ?? [])];
      const idx = Math.max(0, Math.min(loc.index, targetCol.length));
      targetCol.splice(idx, 0, fresh);
      cols[colIdx] = targetCol;
      return {
        ...parent,
        columnsData: cols,
        leftContent: cols[0]?.map((b) => stripRichTextToPlain(b.content || '')).join('\n'),
        rightContent: cols[1]?.map((b) => stripRichTextToPlain(b.content || '')).join('\n'),
      };
    }
    return parent;
  });
}

export function canNestInside(childType: TemplateBlockType, parentId?: string): boolean {
  if (!parentId) return true;
  if (childType === 'header' || childType === 'footer' || childType === 'banner') {
    return false;
  }
  return true;
}

export function moveBlockInTree(
  blocks: TemplateBlock[],
  sourceId: string,
  loc: DropLocation,
): TemplateBlock[] {
  const source = findBlockInTree(blocks, sourceId);
  if (!source || source.locked) return blocks;
  if (loc.parentId === sourceId) return blocks;
  if (loc.parentId && findBlockInTree([source], loc.parentId)) return blocks;
  if (!canNestInside(source.type, loc.parentId)) return blocks;

  const removed = deleteBlockInTree(blocks, sourceId);
  return insertBlockInTree(removed, source, loc);
}

function resolvePaddingCss(block: TemplateBlock, defaultSecSpace = 16): string {
  const sp = block.spacing;
  if (
    sp &&
    (sp.paddingTop !== undefined ||
      sp.paddingRight !== undefined ||
      sp.paddingBottom !== undefined ||
      sp.paddingLeft !== undefined)
  ) {
    const pt = sp.paddingTop ?? defaultSecSpace;
    const pr = sp.paddingRight ?? 24;
    const pb = sp.paddingBottom ?? defaultSecSpace;
    const pl = sp.paddingLeft ?? 24;
    return `${pt}px ${pr}px ${pb}px ${pl}px`;
  }
  return PADDING_PX[block.padding ?? 'normal'];
}

function resolveBorderCss(block: TemplateBlock): string {
  const b = block.border;
  if (!b || !b.style || b.style === 'none' || !b.width) {
    return b?.radius ? `border-radius:${b.radius}px;` : '';
  }
  return `border:${b.width}px ${b.style} ${b.color || '#cbd5e1'};border-radius:${b.radius ?? 6}px;`;
}

function resolveTextTypographyCss(
  block: TemplateBlock,
  design: EmailDesignSettings,
  fallbackSize: number,
  fallbackColor: string,
): string {
  const typo = block.typography;
  const fontKey = typo?.fontFamily || block.fontFamily || design.defaultFont || 'sans';
  const fontCss = FONT_FAMILY_CSS[fontKey] ?? FONT_FAMILY_CSS.sans;
  const fontSize = typo?.fontSize ?? fallbackSize;
  const fontWeight = typo?.fontWeight ?? 'normal';
  const lineHeight = typo?.lineHeight ?? 1.65;
  const letterSpacing = typo?.letterSpacing ? `letter-spacing:${typo.letterSpacing}px;` : '';
  const color = typo?.color || block.textColor || fallbackColor;
  return `font-family:${fontCss};font-size:${fontSize}px;font-weight:${fontWeight};line-height:${lineHeight};color:${color};${letterSpacing}`;
}

export function compileBlocksToHtml(
  blocks: TemplateBlock[],
  options: CompileHtmlOptions = {},
): string {
  const extracted = extractDesignSettings(blocks);
  const design: EmailDesignSettings = {
    ...extracted.designSettings,
    ...(options.brandColor ? { primaryColor: options.brandColor } : {}),
  };
  const visibleBlocks = extracted.contentBlocks;
  const brandColor = options.brandColor || design.primaryColor || '#2563eb';
  const brandGradient =
    BRAND_GRADIENT_MAP[brandColor] ?? `linear-gradient(120deg,${brandColor},${brandColor})`;
  const companyName = options.companyName || '{{company_name}}';
  const isLetter = options.mode === 'letter';

  const renderBlockRows = (items: TemplateBlock[]): string =>
    items
      .map((block) => {
        const pad = resolvePaddingCss(block, design.defaultSectionSpacing);
        const align = block.align ?? 'left';
        const bgStyle = block.backgroundColor ? `background-color:${block.backgroundColor};` : '';
        const borderCss = resolveBorderCss(block);
        const fontStyle = block.fontFamily
          ? `font-family:${FONT_FAMILY_CSS[block.fontFamily]};`
          : '';
        const widthWrapStart =
          block.widthPercent && block.widthPercent < 100
            ? `<div style="max-width:${Math.max(25, Math.min(100, block.widthPercent))}%;${align === 'center' ? 'margin:0 auto;' : align === 'right' ? 'margin-left:auto;' : ''}">`
            : '';
        const widthWrapEnd = widthWrapStart ? '</div>' : '';

        switch (block.type) {
          case 'header': {
            const showLogo = block.showLogo ?? options.showCompanyLogo ?? true;
            const headerBg = block.headerColor || brandColor;
            const headerGradient =
              BRAND_GRADIENT_MAP[headerBg] ?? `linear-gradient(120deg,${headerBg},${headerBg})`;
            const logoImg =
              showLogo && isPublicEmailImageUrl(options.companyLogoUrl)
                ? `<div style="display:inline-block;background-color:#ffffff;padding:6px 10px;border-radius:8px;margin-bottom:14px;"><img src="${escapeHtml(options.companyLogoUrl!)}" alt="${escapeHtml(companyName)}" style="max-height:30px;display:block;" /></div>`
                : '';
            return `<tr><td style="padding:28px 26px;background-color:${headerBg};background-image:${headerGradient};color:#ffffff;text-align:${align};border-radius:10px;${fontStyle}">
            ${logoImg}
            <div style="font-size:15px;font-weight:700;letter-spacing:0.02em;color:#ffffff;">${escapeHtml(block.title || companyName)}</div>
            ${block.subtitle ? `<div style="font-size:20px;font-weight:700;line-height:1.25;margin-top:16px;color:#ffffff;">${escapeHtml(block.subtitle)}</div>` : ''}
          </td></tr>`;
          }
          case 'heading': {
            const sizes = { h1: 24, h2: 19, h3: 16 };
            const baseSize = sizes[block.level ?? 'h2'];
            const typoCss = resolveTextTypographyCss(
              block,
              design,
              baseSize,
              block.textColor || design.defaultHeadingColor || '#0f172a',
            );
            return `<tr><td style="padding:${pad};${bgStyle}text-align:${align};${borderCss}">
            ${widthWrapStart}<div style="${typoCss}font-weight:${block.typography?.fontWeight || 700};">${formatTextHtml(block.content || '')}</div>${widthWrapEnd}
          </td></tr>`;
          }
          case 'text': {
            const baseSize = block.textSize === 'sm' ? 13 : block.textSize === 'lg' ? 16 : 14;
            const typoCss = resolveTextTypographyCss(
              block,
              design,
              baseSize,
              block.textColor || design.defaultTextColor || '#334155',
            );
            return `<tr><td style="padding:${pad};${bgStyle}text-align:${align};${borderCss}">
            ${widthWrapStart}<div style="${typoCss}">${formatTextHtml(block.content || '')}</div>${widthWrapEnd}
          </td></tr>`;
          }
          case 'info_card': {
            const rowsHtml = (block.rows ?? [])
              .map(
                (r) => `<tr>
                <td style="padding:10px 14px;font-size:13px;color:#66758f;border-bottom:1px solid #dbe7fb;width:44%;">${escapeHtml(r.label)}</td>
                <td style="padding:10px 14px;font-size:13px;font-weight:600;color:#13233d;border-bottom:1px solid #dbe7fb;text-align:right;">${escapeHtml(r.value)}</td>
              </tr>`,
              )
              .join('');
            return `<tr><td style="padding:${pad};${bgStyle}">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #dbe7fb;border-radius:10px;background-color:#f4f8ff;border-collapse:separate;${fontStyle}">
              ${block.cardTitle ? `<tr><td colspan="2" style="padding:10px 14px;font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:${brandColor};border-bottom:1px solid #dbe7fb;">${escapeHtml(block.cardTitle)}</td></tr>` : ''}
              ${rowsHtml}
            </table>
          </td></tr>`;
          }
          case 'button': {
            const variant = block.buttonVariant || design.defaultButtonVariant || 'primary';
            const isOutline = variant === 'outline';
            const btnColor = block.buttonColor || brandColor;
            const txtColor = block.buttonTextColor || (isOutline ? btnColor : '#ffffff');
            const borderColor = block.buttonBorderColor || btnColor;
            const sizeCss = BUTTON_SIZE_CSS[block.buttonSize ?? 'md'];
            const radiusCss =
              BUTTON_RADIUS_CSS[block.buttonRadius ?? design.defaultButtonRadius ?? 'md'];
            const fullWidthCss =
              block.buttonWidthMode === 'full'
                ? 'display:block;width:100%;text-align:center;box-sizing:border-box;'
                : 'display:inline-block;';
            const btnStyle = isOutline
              ? `${fullWidthCss}${sizeCss}border:1.5px solid ${borderColor};color:${txtColor};background-color:#ffffff;border-radius:${radiusCss};font-weight:600;text-decoration:none;${fontStyle}`
              : `${fullWidthCss}${sizeCss}background-color:${btnColor};color:${txtColor};border:1.5px solid ${borderColor};border-radius:${radiusCss};font-weight:600;text-decoration:none;${fontStyle}`;
            const safeHref = sanitizeHref(block.buttonUrl || '#') || '#';
            return `<tr><td style="padding:${pad};${bgStyle}text-align:${align};">
            <a href="${escapeHtml(safeHref)}" style="${btnStyle}">${escapeHtml(block.buttonLabel || 'Open Portal')}</a>
          </td></tr>`;
          }
          case 'columns': {
            const cols = ensureColumnsInitialized(block);
            const count = cols.length;
            const widths =
              count === 1
                ? ['100%']
                : count === 3
                  ? ['32%', '32%', '32%']
                  : block.columnDistribution === 'wide-left'
                    ? ['64%', '34%']
                    : block.columnDistribution === 'wide-right'
                      ? ['34%', '64%']
                      : ['49%', '49%'];
            const tds = cols
              .map((colBlocks, ci) => {
                const spacerTd = ci > 0 ? '<td width="2%"></td>' : '';
                const innerHtml =
                  colBlocks.length > 0
                    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${renderBlockRows(colBlocks)}</table>`
                    : '&nbsp;';
                return `${spacerTd}<td width="${widths[ci] || '49%'}" valign="top" style="padding:8px 10px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-size:13px;line-height:1.55;color:#334155;${fontStyle}">${innerHtml}</td>`;
              })
              .join('');
            return `<tr><td style="padding:${pad};${bgStyle}${borderCss}">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>${tds}</tr></table>
          </td></tr>`;
          }
          case 'container': {
            const innerHtml =
              block.children && block.children.length > 0
                ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">${renderBlockRows(block.children)}</table>`
                : '';
            return `<tr><td style="padding:${pad};">
            ${widthWrapStart}<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:${block.backgroundColor || '#f8fafc'};${borderCss}border-collapse:separate;">${innerHtml ? `<tr><td style="padding:8px;">${innerHtml}</td></tr>` : ''}</table>${widthWrapEnd}
          </td></tr>`;
          }
          case 'image':
          case 'logo': {
            const src =
              block.type === 'logo' && !block.imageUrl
                ? options.companyLogoUrl || ''
                : block.imageUrl || '';
            if (!src.trim()) return '';
            const width = Math.max(
              15,
              Math.min(100, block.imageWidth ?? (block.type === 'logo' ? 28 : 100)),
            );
            const radius = block.imageRadius ?? 6;
            const heightCss = block.imageHeight
              ? `height:${block.imageHeight}px;object-fit:${block.imageFit || 'contain'};`
              : 'height:auto;';
            const imgTag = `<img src="${escapeHtml(src)}" alt="${escapeHtml(block.imageAlt || companyName)}" style="max-width:${width}%;width:${width}%;${heightCss}border-radius:${radius}px;display:inline-block;" />`;
            const safeImgHref = block.imageLink ? sanitizeHref(block.imageLink) : null;
            return `<tr><td style="padding:${pad};${bgStyle}text-align:${align};">
            ${safeImgHref ? `<a href="${escapeHtml(safeImgHref)}" target="_blank" rel="noopener noreferrer">${imgTag}</a>` : imgTag}
          </td></tr>`;
          }
          case 'icon': {
            const iconColor = block.iconColor || brandColor;
            const iconSize = block.iconSize ?? 28;
            return `<tr><td style="padding:${pad};${bgStyle}text-align:${align};${fontStyle}">
            <div style="display:inline-flex;align-items:center;gap:10px;">
              <span style="display:inline-block;width:${iconSize}px;height:${iconSize}px;line-height:${iconSize}px;text-align:center;border-radius:8px;background-color:${iconColor};color:#ffffff;font-size:${Math.round(iconSize * 0.52)}px;font-weight:700;">${escapeHtml(block.iconSymbol || '✓')}</span>
              ${block.iconLabel ? `<span style="font-size:14px;font-weight:600;color:#0f172a;">${escapeHtml(block.iconLabel)}</span>` : ''}
            </div>
          </td></tr>`;
          }
          case 'banner': {
            const bannerBg = block.bannerColor || brandColor;
            const safeHref = block.bannerCtaUrl ? sanitizeHref(block.bannerCtaUrl) : null;
            return `<tr><td style="padding:${pad};">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:${bannerBg};border-radius:10px;color:#ffffff;${fontStyle}">
              <tr><td style="padding:22px 24px;text-align:${align};">
                ${block.bannerBadge ? `<div style="display:inline-block;padding:3px 10px;border-radius:999px;background-color:rgba(255,255,255,0.2);font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#ffffff;margin-bottom:8px;">${escapeHtml(block.bannerBadge)}</div>` : ''}
                <div style="font-size:20px;font-weight:700;line-height:1.3;color:#ffffff;">${escapeHtml(block.bannerTitle || '')}</div>
                ${block.bannerSubtitle ? `<div style="font-size:14px;line-height:1.5;margin-top:6px;color:#f1f5f9;">${escapeHtml(block.bannerSubtitle)}</div>` : ''}
                ${block.bannerCtaLabel && safeHref ? `<div style="margin-top:14px;"><a href="${escapeHtml(safeHref)}" style="display:inline-block;padding:9px 18px;border-radius:6px;background-color:#ffffff;color:${bannerBg};font-size:13px;font-weight:700;text-decoration:none;">${escapeHtml(block.bannerCtaLabel)}</a></div>` : ''}
              </td></tr>
            </table>
          </td></tr>`;
          }
          case 'alert': {
            const toneColors =
              block.alertTone === 'success'
                ? { bg: '#ecfdf5', border: '#10b981', ink: '#065f46' }
                : block.alertTone === 'warning'
                  ? { bg: '#fff7ed', border: '#f97316', ink: '#9a3412' }
                  : { bg: '#eff6ff', border: brandColor, ink: '#1e3a8a' };
            return `<tr><td style="padding:${pad};">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:${toneColors.bg};border-left:4px solid ${toneColors.border};border-radius:6px;${fontStyle}">
              <tr><td style="padding:12px 16px;">
                ${block.alertTitle ? `<div style="font-size:13.5px;font-weight:700;color:${toneColors.ink};margin-bottom:4px;">${escapeHtml(block.alertTitle)}</div>` : ''}
                <div style="font-size:13px;line-height:1.55;color:${toneColors.ink};">${formatTextHtml(block.alertContent || '')}</div>
              </td></tr>
            </table>
          </td></tr>`;
          }
          case 'social': {
            const links = (block.socialLinks ?? [])
              .map((s) => {
                const href = sanitizeHref(s.url) || '#';
                return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;margin:0 6px;padding:6px 12px;border-radius:999px;border:1px solid #cbd5e1;background-color:#f8fafc;color:${design.defaultLinkColor};font-size:12px;font-weight:600;text-decoration:none;">${escapeHtml(s.label)}</a>`;
              })
              .join('');
            return `<tr><td style="padding:${pad};${bgStyle}text-align:${align};${fontStyle}">${links}</td></tr>`;
          }
          case 'contact': {
            return `<tr><td style="padding:${pad};">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:${block.backgroundColor || '#f8fafc'};border:1px solid #e2e8f0;border-radius:8px;${fontStyle}">
              <tr><td style="padding:14px 16px;font-size:13px;line-height:1.6;color:#334155;">
                ${block.contactTitle ? `<div style="font-size:13.5px;font-weight:700;color:#0f172a;margin-bottom:4px;">${escapeHtml(block.contactTitle)}</div>` : ''}
                ${block.contactEmail ? `<div>Email: <a href="mailto:${escapeHtml(block.contactEmail)}" style="color:${design.defaultLinkColor};text-decoration:none;">${escapeHtml(block.contactEmail)}</a></div>` : ''}
                ${block.contactPhone ? `<div>Phone: ${escapeHtml(block.contactPhone)}</div>` : ''}
                ${block.contactAddress ? `<div>Address: ${escapeHtml(block.contactAddress)}</div>` : ''}
                ${block.contactHours ? `<div style="color:#64748b;font-size:12px;">Hours: ${escapeHtml(block.contactHours)}</div>` : ''}
              </td></tr>
            </table>
          </td></tr>`;
          }
          case 'table': {
            const tbl = block.tableData;
            if (!tbl) return '';
            const hdrBg = tbl.headerBgColor || brandColor;
            const headRow = `<tr>${tbl.headers
              .map(
                (h) =>
                  `<th style="padding:9px 12px;background-color:${hdrBg};color:#ffffff;font-size:12.5px;font-weight:600;text-align:left;border:1px solid #e2e8f0;">${escapeHtml(h)}</th>`,
              )
              .join('')}</tr>`;
            const bodyRows = tbl.rows
              .map(
                (r, rIdx) =>
                  `<tr style="background-color:${tbl.striped && rIdx % 2 === 1 ? '#f8fafc' : '#ffffff'};">${r
                    .map(
                      (cell) =>
                        `<td style="padding:8px 12px;font-size:13px;color:#334155;border:1px solid #e2e8f0;">${escapeHtml(cell)}</td>`,
                    )
                    .join('')}</tr>`,
              )
              .join('');
            return `<tr><td style="padding:${pad};${bgStyle}">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;border:1px solid #e2e8f0;${fontStyle}">${headRow}${bodyRows}</table>
          </td></tr>`;
          }
          case 'divider':
            return `<tr><td style="padding:${pad};"><hr style="border:none;border-top:1px solid ${block.border?.color || '#e2e8f0'};margin:0;" /></td></tr>`;
          case 'spacer':
            return `<tr><td style="height:${Math.max(8, block.spacerHeight ?? 20)}px;line-height:1px;font-size:1px;">&nbsp;</td></tr>`;
          case 'footer':
            return `<tr><td style="padding:18px 24px;background-color:${block.backgroundColor || '#f8fafc'};border-top:1px solid #e2e8f0;text-align:${align};border-radius:0 0 8px 8px;">
            <div style="font-size:12.5px;line-height:1.6;color:${block.textColor || '#64748b'};${fontStyle}">${formatTextHtml(block.content || '')}</div>
          </td></tr>`;
          default:
            return '';
        }
      })
      .join('\n');

  const maxWidth = isLetter
    ? '760px'
    : `${Math.max(480, Math.min(760, design.contentWidth || 600))}px`;
  const baseFont = FONT_FAMILY_CSS[design.defaultFont] ?? FONT_FAMILY_CSS.sans;
  return `<div style="color-scheme:light only;background-color:${design.emailBackground || '#f1f5f9'};padding:24px 12px;font-family:${baseFont};" data-brand-gradient="${brandGradient}">
  <table role="presentation" align="center" width="100%" cellspacing="0" cellpadding="0" style="max-width:${maxWidth};margin:0 auto;background-color:${design.contentBackground || '#ffffff'};border-radius:8px;border:1px solid #e2e8f0;border-collapse:separate;">
    ${renderBlockRows(visibleBlocks)}
  </table>
</div>`;
}

export function compileBlocksToText(blocks: TemplateBlock[]): string {
  return blocks
    .filter((b) => b.type !== 'document_settings')
    .map((block) => {
      switch (block.type) {
        case 'header':
          return [block.title, block.subtitle].filter(Boolean).join('\n');
        case 'heading':
        case 'text':
        case 'footer':
          return stripRichTextToPlain(block.content || '');
        case 'info_card':
          return [block.cardTitle, ...(block.rows ?? []).map((r) => `${r.label}: ${r.value}`)]
            .filter(Boolean)
            .join('\n');
        case 'button':
          return block.buttonUrl
            ? `${block.buttonLabel || 'Open'}: ${block.buttonUrl}`
            : block.buttonLabel || '';
        case 'banner':
          return [block.bannerTitle, block.bannerSubtitle, block.bannerCtaUrl]
            .filter(Boolean)
            .join('\n');
        case 'alert':
          return [block.alertTitle, stripRichTextToPlain(block.alertContent || '')]
            .filter(Boolean)
            .join(': ');
        case 'contact':
          return [block.contactTitle, block.contactEmail, block.contactPhone, block.contactAddress]
            .filter(Boolean)
            .join('\n');
        case 'social':
          return (block.socialLinks ?? []).map((s) => `${s.label}: ${s.url}`).join(' | ');
        case 'table':
          return block.tableData
            ? [
                block.tableData.headers.join(' | '),
                ...block.tableData.rows.map((r) => r.join(' | ')),
              ].join('\n')
            : '';
        case 'columns': {
          const cols = ensureColumnsInitialized(block);
          const texts = cols.map((col) => compileBlocksToText(col)).filter(Boolean);
          return texts.length > 0
            ? texts.join('\n\n')
            : [block.leftContent, block.rightContent].filter(Boolean).join('\n\n');
        }
        case 'container':
          return block.children ? compileBlocksToText(block.children) : '';
        case 'divider':
          return '---';
        default:
          return '';
      }
    })
    .filter((s) => s.trim().length > 0)
    .join('\n\n');
}

export function legacyBodyToBlocks(
  body: string,
  opts: { title?: string; showLogo?: boolean } = {},
): TemplateBlock[] {
  const blocks: TemplateBlock[] = [
    {
      ...createBlock('header'),
      title: opts.title || '{{company_name}}',
      showLogo: opts.showLogo ?? true,
    },
  ];

  const paragraphs = body
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  paragraphs.forEach((p, idx) => {
    const lines = p.split('\n');
    const isKvBlock =
      lines.length >= 2 &&
      lines.every((l) => {
        const trimmed = l.trim();
        if (/^\d+\.\s+/.test(trimmed)) return false;
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx < 2 || colonIdx > 28) return false;
        const val = trimmed.slice(colonIdx + 1).trim();
        return val.length > 0 && val.length <= 60;
      });
    if (isKvBlock) {
      blocks.push({
        ...createBlock('info_card'),
        cardTitle: 'Key Details',
        rows: lines.map((l) => {
          const colonIdx = l.indexOf(':');
          return {
            id: nextBlockId('row'),
            label: l.slice(0, colonIdx).trim(),
            value: l.slice(colonIdx + 1).trim(),
          };
        }),
      });
    } else if (idx === paragraphs.length - 1 && /^(warm regards|regards|sincerely|best)/i.test(p)) {
      blocks.push({
        ...createBlock('footer'),
        content: p,
      });
    } else {
      blocks.push({
        ...createBlock('text'),
        content: p,
      });
    }
  });

  return blocks;
}

export interface StudioPreset {
  id: string;
  name: string;
  description: string;
  modes?: readonly ('email' | 'letter')[];
  blocks: () => TemplateBlock[];
}

export const STUDIO_PRESETS: readonly StudioPreset[] = [
  {
    id: 'modern_welcome',
    name: 'Modern Welcome',
    description: 'Logo header, greeting, employee info card, and portal CTA button',
    modes: ['email'],
    blocks: () => [
      createBlock('header'),
      createBlock('heading'),
      createBlock('text'),
      createBlock('info_card'),
      createBlock('button'),
      createBlock('footer'),
    ],
  },
  {
    id: 'minimal_card',
    name: 'Minimalist Card',
    description: 'Clean heading, concise message, and sign-off footer',
    modes: ['email', 'letter'],
    blocks: () => [
      { ...createBlock('heading'), content: 'Hello {{first_name}},' },
      createBlock('text'),
      createBlock('divider'),
      createBlock('footer'),
    ],
  },
  {
    id: 'executive_letter',
    name: 'Executive Letterhead',
    description: 'Formal header, 2-column metadata, body text, and signature',
    modes: ['email', 'letter'],
    blocks: () => [
      { ...createBlock('header'), subtitle: 'Official Human Resources Communication' },
      {
        ...createBlock('columns'),
        leftContent: 'Ref No: {{reference_number}}\nDate: {{current_date}}',
        rightContent: 'To: {{employee_name}}\nRole: {{position_name}}',
      },
      createBlock('divider'),
      createBlock('text'),
      { ...createBlock('footer'), content: 'Yours faithfully,\nFor {{company_name}}' },
    ],
  },
];

export function getPresetsForMode(mode: 'email' | 'letter'): readonly StudioPreset[] {
  return STUDIO_PRESETS.filter((p) => !p.modes || p.modes.includes(mode));
}

export interface StudioTextPreset {
  id: string;
  label: string;
  previewClass: string;
  type: TemplateBlockType;
  overrides: Partial<TemplateBlock>;
}

export const TEXT_PRESETS: readonly StudioTextPreset[] = [
  {
    id: 'heading',
    label: 'Heading',
    previewClass: 'bezent-studio-text-preset--h1',
    type: 'heading',
    overrides: { level: 'h1', content: 'Welcome to {{company_name}}' },
  },
  {
    id: 'subheading',
    label: 'Subheading',
    previewClass: 'bezent-studio-text-preset--h2',
    type: 'heading',
    overrides: { level: 'h2', content: 'Next Steps for Your Onboarding' },
  },
  {
    id: 'paragraph',
    label: 'Paragraph',
    previewClass: 'bezent-studio-text-preset--body',
    type: 'text',
    overrides: {
      content:
        'Dear {{candidate_name}}, we are thrilled to welcome you to {{company_name}}. Please review the steps below.',
    },
  },
  {
    id: 'body_text',
    label: 'Body Text',
    previewClass: 'bezent-studio-text-preset--body',
    type: 'text',
    overrides: { content: 'Add your concise email message or instructions here.' },
  },
  {
    id: 'caption',
    label: 'Caption',
    previewClass: 'bezent-studio-text-preset--caption',
    type: 'text',
    overrides: {
      textSize: 'sm',
      textColor: '#64748b',
      content: 'Automated notification sent for {{position_name}} onboarding.',
    },
  },
  {
    id: 'bullet_list',
    label: 'Bulleted List',
    previewClass: 'bezent-studio-text-preset--body',
    type: 'text',
    overrides: {
      content:
        '<ul><li>Complete pre-boarding registration</li><li>Upload required identity documents</li><li>Confirm joining date ({{joining_date}})</li></ul>',
    },
  },
  {
    id: 'numbered_list',
    label: 'Numbered List',
    previewClass: 'bezent-studio-text-preset--body',
    type: 'text',
    overrides: {
      content:
        '<ol><li>Open the candidate portal</li><li>Verify personal details</li><li>Submit documents before start date</li></ol>',
    },
  },
  {
    id: 'hyperlink',
    label: 'Hyperlink',
    previewClass: 'bezent-studio-text-preset--link',
    type: 'text',
    overrides: {
      content:
        'Access your portal directly: <a href="{{registration_link}}" target="_blank" rel="noopener noreferrer">Open Registration Portal</a>',
    },
  },
  {
    id: 'signature',
    label: 'Signature',
    previewClass: 'bezent-studio-text-preset--card',
    type: 'footer',
    overrides: {
      content:
        'Warm regards,<br /><strong>{{hr_name}}</strong><br />{{hr_designation}} · {{company_name}}',
    },
  },
  {
    id: 'highlighted',
    label: 'Highlighted Text',
    previewClass: 'bezent-studio-text-preset--highlight',
    type: 'text',
    overrides: {
      content:
        '<span style="background-color:#dbeafe;color:#1e3a8a;font-size:14px;">Important:</span> Please complete submission prior to {{joining_date}}.',
    },
  },
];

export interface StudioLayoutPreset {
  id: string;
  label: string;
  description: string;
  build: () => TemplateBlock;
}

export const LAYOUT_PRESETS: readonly StudioLayoutPreset[] = [
  {
    id: 'single_column',
    label: 'Single Column',
    description: 'Clean full-width single column section',
    build: () => ({
      ...createBlock('container'),
      layerName: 'Single Column',
      children: [createBlock('text')],
    }),
  },
  {
    id: 'two_columns',
    label: 'Two Equal Columns',
    description: 'Balanced 50/50 split row',
    build: () => ({
      ...createBlock('columns'),
      layerName: '2 Columns',
      columnCount: 2,
      columnDistribution: 'equal',
    }),
  },
  {
    id: 'three_columns',
    label: 'Three Columns',
    description: 'Three side-by-side cards',
    build: () => ({
      ...createBlock('columns'),
      layerName: '3 Columns',
      columnCount: 3,
      columnDistribution: 'equal',
      columnsData: [
        [{ id: nextBlockId(), type: 'text', content: '<strong>Step 1</strong><br />Register' }],
        [{ id: nextBlockId(), type: 'text', content: '<strong>Step 2</strong><br />Upload Docs' }],
        [
          {
            id: nextBlockId(),
            type: 'text',
            content: '<strong>Step 3</strong><br />Join {{company_name}}',
          },
        ],
      ],
    }),
  },
  {
    id: 'left_img_right_text',
    label: 'Left Image + Right Text',
    description: 'Media column paired with copy',
    build: () => ({
      ...createBlock('columns'),
      layerName: 'Image + Text',
      columnCount: 2,
      columnDistribution: 'wide-right',
      columnsData: [
        [createBlock('image')],
        [
          {
            id: nextBlockId(),
            type: 'text',
            content: '<strong>Welcome aboard!</strong><br />Start your pre-boarding checklist.',
          },
        ],
      ],
    }),
  },
  {
    id: 'left_text_right_img',
    label: 'Left Text + Right Image',
    description: 'Copy paired with right media column',
    build: () => ({
      ...createBlock('columns'),
      layerName: 'Text + Image',
      columnCount: 2,
      columnDistribution: 'wide-left',
      columnsData: [
        [
          {
            id: nextBlockId(),
            type: 'text',
            content: '<strong>Role Highlights</strong><br />{{position_name}} · {{department}}',
          },
        ],
        [createBlock('image')],
      ],
    }),
  },
  {
    id: 'full_banner',
    label: 'Full-Width Banner',
    description: 'Hero callout banner with button',
    build: () => createBlock('banner'),
  },
  {
    id: 'header_section',
    label: 'Header Section',
    description: 'Company branded header bar',
    build: () => createBlock('header'),
  },
  {
    id: 'footer_section',
    label: 'Footer Section',
    description: 'Sign-off and legal/HR footer',
    build: () => createBlock('footer'),
  },
  {
    id: 'nested_container',
    label: 'Nested Container',
    description: 'Grouped content container box',
    build: () => createBlock('container'),
  },
];

export interface SectionTemplatePreset {
  id: string;
  category: 'Header' | 'Content' | 'Footer';
  name: string;
  description: string;
  build: () => TemplateBlock;
}

export const SECTION_TEMPLATE_PRESETS: readonly SectionTemplatePreset[] = [
  {
    id: 'sec_header_brand',
    category: 'Header',
    name: 'Corporate Branded Header',
    description: 'Logo badge with title and HR subtitle',
    build: () => createBlock('header'),
  },
  {
    id: 'sec_header_minimal',
    category: 'Header',
    name: 'Minimal Logo Banner',
    description: 'Centered company logo mark',
    build: () => ({ ...createBlock('logo'), align: 'center', imageWidth: 32 }),
  },
  {
    id: 'sec_content_onboarding',
    category: 'Content',
    name: 'Onboarding Checklist Card',
    description: 'Summary box with registration details',
    build: () => ({
      ...createBlock('info_card'),
      cardTitle: 'Onboarding Summary',
      rows: [
        { id: nextBlockId('row'), label: 'Position', value: '{{position_name}}' },
        { id: nextBlockId('row'), label: 'Joining Date', value: '{{joining_date}}' },
        { id: nextBlockId('row'), label: 'Portal Link', value: '{{registration_link}}' },
      ],
    }),
  },
  {
    id: 'sec_content_reminder',
    category: 'Content',
    name: 'Action Reminder Alert',
    description: 'Highlighted notice for pending items',
    build: () => createBlock('alert'),
  },
  {
    id: 'sec_footer_hr',
    category: 'Footer',
    name: 'Standard HR Footer',
    description: 'Sign-off + contact details',
    build: () => ({
      ...createBlock('contact'),
      contactTitle: '{{company_name}} People Operations',
    }),
  },
];
