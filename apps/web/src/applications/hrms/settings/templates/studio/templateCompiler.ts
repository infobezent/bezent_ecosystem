import type { TemplateBlock, TemplateBlockType } from '../types';

export interface BlockPaletteItem {
  type: TemplateBlockType;
  label: string;
  description: string;
  category: 'layout' | 'content';
  glyph: string;
}

export const BLOCK_PALETTE: readonly BlockPaletteItem[] = [
  {
    type: 'header',
    label: 'Logo Header',
    description: 'Brand banner',
    category: 'layout',
    glyph: '▔',
  },
  {
    type: 'columns',
    label: 'Two columns',
    description: 'Two columns',
    category: 'layout',
    glyph: '◫',
  },
  {
    type: 'divider',
    label: 'Divider',
    description: 'Separator line',
    category: 'layout',
    glyph: '―',
  },
  { type: 'spacer', label: 'Spacer', description: 'Vertical gap', category: 'layout', glyph: '↕' },
  { type: 'footer', label: 'Footer', description: 'Sign-off note', category: 'layout', glyph: '▁' },
  {
    type: 'heading',
    label: 'Heading',
    description: 'Title (H1–H3)',
    category: 'content',
    glyph: 'H',
  },
  { type: 'text', label: 'Paragraph', description: 'Body & tags', category: 'content', glyph: '¶' },
  {
    type: 'info_card',
    label: 'Info Card',
    description: 'Key-value box',
    category: 'content',
    glyph: '☷',
  },
  {
    type: 'button',
    label: 'Button',
    description: 'Action link',
    category: 'content',
    glyph: '⬭',
  },
  { type: 'image', label: 'Image', description: 'Hosted image', category: 'content', glyph: '▣' },
];

export function getPaletteForMode(mode: 'email' | 'letter'): readonly BlockPaletteItem[] {
  if (mode === 'letter') {
    return BLOCK_PALETTE.filter((item) => item.type !== 'button');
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
        leftContent: 'Department\nEngineering',
        rightContent: 'Reporting To\nPeople Operations',
        padding: 'compact',
      };
    case 'image':
      return {
        id,
        type: 'image',
        imageUrl: '',
        imageAlt: 'Company welcome banner',
        imageWidth: 100,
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
]);

export function sanitizeRichTextHtml(raw: string): string {
  if (!raw) return '';
  const hasHtml = /<\/?(strong|b|em|i|u|s|strike|br|p|div|span)\b/i.test(raw);
  if (!hasHtml) {
    return escapeHtml(raw)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/\+\+(.+?)\+\+/g, '<u>$1</u>')
      .replace(/~~(.+?)~~/g, '<s>$1</s>')
      .replace(/\*(.+?)\*/g, '<em>$1</em>')
      .replace(/\n/g, '<br />');
  }
  // Strip any disallowed tags and all attributes from allowed tags to guarantee XSS safety
  return raw
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?>[\s\S]*?<\/style>/gi, '')
    .replace(/<\/?([a-zA-Z0-9-]+)(?:\s[^>]*)?>/g, (full, tagName: string) => {
      const tag = tagName.toLowerCase();
      if (!ALLOWED_RICH_TAGS.has(tag)) return '';
      if (tag === 'br') return '<br />';
      const isClosing = full.startsWith('</');
      return isClosing ? `</${tag}>` : `<${tag}>`;
    });
}

export function stripRichTextToPlain(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div)>/gi, '\n')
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

export function compileBlocksToHtml(
  blocks: TemplateBlock[],
  options: CompileHtmlOptions = {},
): string {
  const brandColor = options.brandColor || '#2563eb';
  const brandGradient =
    BRAND_GRADIENT_MAP[brandColor] ?? `linear-gradient(120deg,${brandColor},${brandColor})`;
  const companyName = options.companyName || '{{company_name}}';
  const isLetter = options.mode === 'letter';

  const blockRows = blocks
    .map((block) => {
      const pad = PADDING_PX[block.padding ?? 'normal'];
      const align = block.align ?? 'left';
      const bgStyle = block.backgroundColor ? `background-color:${block.backgroundColor};` : '';

      switch (block.type) {
        case 'header': {
          const showLogo = block.showLogo ?? options.showCompanyLogo ?? true;
          const logoImg =
            showLogo && isPublicEmailImageUrl(options.companyLogoUrl)
              ? `<div style="display:inline-block;background-color:#ffffff;padding:6px 10px;border-radius:8px;margin-bottom:14px;"><img src="${escapeHtml(options.companyLogoUrl!)}" alt="${escapeHtml(companyName)}" style="max-height:30px;display:block;" /></div>`
              : '';
          return `<tr><td style="padding:28px 26px;background-color:${brandColor};background-image:${brandGradient};color:#ffffff;text-align:${align};border-radius:10px;">
            ${logoImg}
            <div style="font-size:15px;font-weight:700;letter-spacing:0.02em;color:#ffffff;">${escapeHtml(block.title || companyName)}</div>
            ${block.subtitle ? `<div style="font-size:20px;font-weight:700;line-height:1.25;margin-top:16px;color:#ffffff;">${escapeHtml(block.subtitle)}</div>` : ''}
          </td></tr>`;
        }
        case 'heading': {
          const sizes = { h1: '24px', h2: '19px', h3: '16px' };
          const fontSize = sizes[block.level ?? 'h2'];
          const color = block.textColor || '#0f172a';
          return `<tr><td style="padding:${pad};${bgStyle}text-align:${align};">
            <div style="font-size:${fontSize};font-weight:700;color:${color};line-height:1.35;">${formatTextHtml(block.content || '')}</div>
          </td></tr>`;
        }
        case 'text': {
          const color = block.textColor || '#334155';
          const fontSize =
            block.textSize === 'sm' ? '13px' : block.textSize === 'lg' ? '16px' : '14px';
          return `<tr><td style="padding:${pad};${bgStyle}text-align:${align};">
            <div style="font-size:${fontSize};line-height:1.65;color:${color};">${formatTextHtml(block.content || '')}</div>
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
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #dbe7fb;border-radius:10px;background-color:#f4f8ff;border-collapse:separate;">
              ${block.cardTitle ? `<tr><td colspan="2" style="padding:10px 14px;font-size:11.5px;font-weight:700;text-transform:uppercase;letter-spacing:0.5px;color:${brandColor};border-bottom:1px solid #dbe7fb;">${escapeHtml(block.cardTitle)}</td></tr>` : ''}
              ${rowsHtml}
            </table>
          </td></tr>`;
        }
        case 'button': {
          const isOutline = block.buttonVariant === 'outline';
          const btnStyle = isOutline
            ? `display:inline-block;padding:12px 26px;border:1.5px solid ${brandColor};color:${brandColor};background-color:#ffffff;border-radius:8px;font-size:14px;font-weight:600;text-decoration:none;`
            : `display:inline-block;padding:12px 26px;background-color:${brandColor};color:#ffffff;border-radius:8px;font-size:14px;font-weight:600;text-decoration:none;`;
          const href = block.buttonUrl || '#';
          return `<tr><td style="padding:${pad};${bgStyle}text-align:${align};">
            <a href="${escapeHtml(href)}" style="${btnStyle}">${escapeHtml(block.buttonLabel || 'Open Portal')}</a>
          </td></tr>`;
        }
        case 'columns': {
          return `<tr><td style="padding:${pad};${bgStyle}">
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr>
                <td width="48%" valign="top" style="padding:10px 12px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-size:13px;line-height:1.55;color:#334155;">${formatTextHtml(block.leftContent || '')}</td>
                <td width="4%"></td>
                <td width="48%" valign="top" style="padding:10px 12px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;font-size:13px;line-height:1.55;color:#334155;">${formatTextHtml(block.rightContent || '')}</td>
              </tr>
            </table>
          </td></tr>`;
        }
        case 'image': {
          if (!block.imageUrl?.trim()) return '';
          const width = Math.max(20, Math.min(100, block.imageWidth ?? 100));
          return `<tr><td style="padding:${pad};${bgStyle}text-align:${align};">
            <img src="${escapeHtml(block.imageUrl)}" alt="${escapeHtml(block.imageAlt || '')}" style="max-width:${width}%;height:auto;border-radius:6px;display:inline-block;" />
          </td></tr>`;
        }
        case 'divider':
          return `<tr><td style="padding:${pad};"><hr style="border:none;border-top:1px solid #e2e8f0;margin:0;" /></td></tr>`;
        case 'spacer':
          return `<tr><td style="height:${Math.max(8, block.spacerHeight ?? 20)}px;line-height:1px;font-size:1px;">&nbsp;</td></tr>`;
        case 'footer':
          return `<tr><td style="padding:18px 24px;background-color:#f8fafc;border-top:1px solid #e2e8f0;text-align:${align};border-radius:0 0 8px 8px;">
            <div style="font-size:12.5px;line-height:1.6;color:#64748b;">${formatTextHtml(block.content || '')}</div>
          </td></tr>`;
        default:
          return '';
      }
    })
    .join('\n');

  const maxWidth = isLetter ? '760px' : '600px';
  return `<div style="color-scheme:light only;background-color:#f1f5f9;padding:24px 12px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table role="presentation" align="center" width="100%" cellspacing="0" cellpadding="0" style="max-width:${maxWidth};margin:0 auto;background-color:#ffffff;border-radius:8px;border:1px solid #e2e8f0;border-collapse:separate;">
    ${blockRows}
  </table>
</div>`;
}

export function compileBlocksToText(blocks: TemplateBlock[]): string {
  return blocks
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
        case 'columns':
          return [block.leftContent, block.rightContent].filter(Boolean).join('\n\n');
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
