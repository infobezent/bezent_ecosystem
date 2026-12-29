import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DEFAULT_DESIGN_SETTINGS,
  LAYOUT_PRESETS,
  STUDIO_PRESETS,
  TEXT_PRESETS,
  canNestInside,
  cloneBlockWithNewIds,
  compileBlocksToHtml,
  compileBlocksToText,
  createBlock,
  deleteBlockInTree,
  extractDesignSettings,
  findBlockInTree,
  getDynamicFieldMeta,
  insertBlockInTree,
  interpolateTemplateVars,
  legacyBodyToBlocks,
  moveBlockInTree,
  packBlocksWithDesignSettings,
  renderFriendlyTokensHtml,
  richContentToEditorHtml,
  sanitizeRichTextHtml,
} from '../templateCompiler';
import { readDroppedTemplateFiles } from '../studioStorage';
import { TemplateStudioModal } from '../TemplateStudioModal';
import type { EmailTemplateItem, LetterFormatItem } from '../../types';

describe('Simplified WYSIWYG Visual Email Studio Compiler & UI', () => {
  it('converts legacy body with key-value lines into structured blocks', () => {
    const legacy = `Hi {{first_name}},\n\nEmployee ID: {{employee_number}}\nWork Email: {{work_email}}\n\nWarm regards,\nBEZENT HR`;
    const blocks = legacyBodyToBlocks(legacy, { title: 'BEZENT', showLogo: true });

    expect(blocks.some((b) => b.type === 'header')).toBe(true);
    const kv = blocks.find((b) => b.type === 'info_card');
    expect(kv?.rows).toHaveLength(2);
    expect(kv?.rows?.[0]?.label).toBe('Employee ID');
    expect(blocks.some((b) => b.type === 'footer')).toBe(true);
  });

  it('compiles blocks to XSS-safe responsive HTML and plain text', () => {
    const blocks = [
      createBlock('header'),
      { ...createBlock('heading'), content: 'Welcome <script>alert(1)</script>' },
      createBlock('info_card'),
      createBlock('button'),
    ];

    const html = compileBlocksToHtml(blocks, { brandColor: '#0f766e', companyName: 'BEZENT' });
    expect(html).toContain('role="presentation"');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('#0f766e');

    const text = compileBlocksToText(blocks);
    expect(text).toContain('Employee ID: {{employee_number}}');
    expect(text).toContain('Sign In to Portal');
  });

  it('provides starter presets with blocks', () => {
    expect(STUDIO_PRESETS.length).toBeGreaterThanOrEqual(3);
    for (const preset of STUDIO_PRESETS) {
      expect(preset.blocks().length).toBeGreaterThan(0);
    }
  });

  it('sanitizes rich formatting lists and safe links while blocking unsafe tags/urls', () => {
    const html = sanitizeRichTextHtml(
      '<ul><li>Item <strong>One</strong></li></ul><a href="https://bezent.com">Open</a><a href="javascript:alert(1)">Bad</a><script>evil()</script>',
    );
    expect(html).toContain('<ul>');
    expect(html).toContain('<strong>One</strong>');
    expect(html).toContain('href="https://bezent.com"');
    expect(html).not.toContain('javascript:');
    expect(html).not.toContain('<script>');
  });

  it('maps raw variables to human-friendly chips and preserves canonical syntax', () => {
    expect(getDynamicFieldMeta('{{candidate_name}}').label).toBe('Candidate Name');
    expect(getDynamicFieldMeta('company_name').label).toBe('Company Name');

    const editorHtml = richContentToEditorHtml(
      'Hello {{candidate_name}}, welcome to {{company_name}}!',
    );
    expect(editorHtml).toContain('data-var-tag="{{candidate_name}}"');
    expect(editorHtml).toContain('Candidate Name');
    expect(editorHtml).toContain('Company Name');

    const friendlyPreview = renderFriendlyTokensHtml('<p>Hi {{candidate_name}}</p>');
    expect(friendlyPreview).toContain('Candidate Name');
    expect(friendlyPreview).not.toContain('{{candidate_name}}');
  });

  it('renders focused Visual Email Studio without permanent sidebars', () => {
    const emailItem: EmailTemplateItem = {
      id: 'tpl_employee_welcome',
      name: 'Employee Welcome Email',
      code: 'employee_created',
      category: 'onboarding',
      subject: 'Welcome to {{company_name}}',
      body: 'Hi {{first_name}}',
      status: 'published',
      triggerEvent: 'Triggered on employee created',
      mergeTags: ['{{first_name}}', '{{employee_number}}'],
      showCompanyLogo: true,
    };

    const html = renderToStaticMarkup(
      <TemplateStudioModal
        isOpen
        target={{ kind: 'email', item: emailItem }}
        onClose={vi.fn()}
        onSaveEmail={vi.fn()}
      />,
    );

    expect(html).toContain('Employee Welcome Email');
    expect(html).toContain('Visual Email Studio');
    expect(html).toContain('Save &amp; Publish');
    expect(html).toContain('Email formatting toolbar');
    expect(html).toContain('Insert Field');
    expect(html).toContain('Add Content');
    expect(html).toContain('Brand Settings');
    expect(html).toContain('Choose Template');
    expect(html).not.toContain('Block Properties');
  });

  it('renders A4 Letter Format Studio for LetterFormatItem', () => {
    const letterItem: LetterFormatItem = {
      id: 'ltr_offer',
      name: 'Offer Letter',
      code: 'offer_letter',
      type: 'offer_letter',
      description: 'Official offer letter',
      status: 'published',
      referencePattern: 'REF/{{year}}',
      authorizerRole: 'HR Director',
      bodyContent: 'Dear {{employee_name}},',
      mergeTags: ['{{employee_name}}'],
      showCompanyLogo: true,
    };

    const html = renderToStaticMarkup(
      <TemplateStudioModal
        isOpen
        target={{ kind: 'letter', item: letterItem }}
        onClose={vi.fn()}
        onSaveLetter={vi.fn()}
      />,
    );

    expect(html).toContain('Offer Letter');
    expect(html).toContain('Letter Format Studio');
    expect(html).toContain('is-letter');
    expect(html).toContain('data-var-tag="{{employee_name}}"');
  });

  it('supports tree insertion, cross-container move, nesting guards, and deep cloning', () => {
    const colBlock = createBlock('columns');
    const txtBlock = { ...createBlock('text'), content: 'Moved paragraph' };
    const root = [colBlock, txtBlock];

    // Move existing text block into Column 2 of colBlock
    const moved = moveBlockInTree(root, txtBlock.id, {
      parentId: colBlock.id,
      colIndex: 1,
      index: 0,
    });
    expect(moved).toHaveLength(1);
    expect(moved[0]?.columnsData?.[1]?.some((b) => b.content === 'Moved paragraph')).toBe(true);

    // Prevent invalid nesting of header/footer inside columns or containers
    expect(canNestInside('header', colBlock.id)).toBe(false);
    expect(canNestInside('footer', colBlock.id)).toBe(false);
    expect(canNestInside('button', colBlock.id)).toBe(true);

    // Clone generates distinct IDs recursively
    const cloned = cloneBlockWithNewIds(moved[0]!);
    expect(cloned.id).not.toBe(moved[0]!.id);
    expect(cloned.columnsData?.[1]?.[0]?.id).not.toBe(txtBlock.id);

    // Delete from nested column
    const afterDel = deleteBlockInTree(moved, txtBlock.id);
    expect(findBlockInTree(afterDel, txtBlock.id)).toBeNull();

    // Insert inside container
    const box = createBlock('container');
    const btn = { ...createBlock('button'), buttonUrl: '{{registration_link}}' };
    const withChild = insertBlockInTree([box], btn, { parentId: box.id, index: 0 });
    expect(withChild[0]?.children?.some((c) => c.buttonUrl === '{{registration_link}}')).toBe(true);
  });

  it('compiles all email-safe blocks, strips editor metadata, and persists design settings', () => {
    const docSettings = {
      ...DEFAULT_DESIGN_SETTINGS,
      emailBackground: '#e2e8f0',
      contentWidth: 640,
      defaultFont: 'georgia' as const,
      defaultLinkColor: '#0f766e',
    };
    const banner = {
      ...createBlock('banner'),
      layerName: 'SecretEditorOnlyLayerName',
      locked: true,
    };
    const alert = createBlock('alert');
    const table = createBlock('table');
    const social = createBlock('social');
    const contact = createBlock('contact');
    const container = createBlock('container');
    const columns = createBlock('columns');

    const packed = packBlocksWithDesignSettings(
      [banner, alert, table, social, contact, container, columns],
      docSettings,
    );
    const extracted = extractDesignSettings(packed);
    expect(extracted.designSettings.contentWidth).toBe(640);
    expect(extracted.designSettings.emailBackground).toBe('#e2e8f0');
    expect(extracted.contentBlocks).toHaveLength(7);

    const html = compileBlocksToHtml(packed, { companyName: 'Acme Corp', brandColor: '#0f766e' });
    expect(html).toContain('max-width:640px');
    expect(html).toContain('background-color:#e2e8f0');
    expect(html).toContain('Milestone');
    expect(html).toContain('Important Reminder');
    expect(html).not.toContain('SecretEditorOnlyLayerName');
    expect(html).not.toContain('<script>');

    const resolved = interpolateTemplateVars(html, 'Acme Corp');
    expect(resolved).toContain('2026-04-01');
    expect(LAYOUT_PRESETS.length).toBeGreaterThanOrEqual(8);
    expect(TEXT_PRESETS.length).toBeGreaterThanOrEqual(9);
  });

  it('preserves Candidate Invitation template content, fields, and triggers in 5-area workspace', () => {
    const candidateInvite: EmailTemplateItem = {
      id: 'tpl_candidate_invitation',
      name: 'Candidate Invitation',
      code: 'candidate_invited',
      category: 'onboarding',
      subject: 'Welcome to {{company_name}} – Please Complete Your Pre-Onboarding Registration',
      body: `Dear {{candidate_name}},

Welcome to {{company_name}}! We are delighted to invite you to begin your onboarding journey for the position of {{position_name}}.

Please click the link below to access your pre-hire registration portal and submit your details:
{{registration_link}}

Expected Date of Joining: {{joining_date}}

Warm regards,
{{company_name}} Human Resources`,
      status: 'published',
      triggerEvent: 'Triggered on candidate invited',
      mergeTags: [
        '{{candidate_name}}',
        '{{company_name}}',
        '{{position_name}}',
        '{{joining_date}}',
        '{{registration_link}}',
      ],
      showCompanyLogo: true,
    };

    const html = renderToStaticMarkup(
      <TemplateStudioModal
        isOpen
        target={{ kind: 'email', item: candidateInvite }}
        onClose={vi.fn()}
        onSaveEmail={vi.fn()}
      />,
    );

    expect(html).toContain('Candidate Invitation');
    expect(html).toContain('data-var-tag="{{candidate_name}}"');
    expect(html).toContain('data-var-tag="{{position_name}}"');
    expect(html).toContain('data-var-tag="{{registration_link}}"');
    expect(html).toContain('data-var-tag="{{joining_date}}"');
    expect(html).toContain('Inspector Properties');
    expect(html).toContain('Header Content');
    expect(html).toContain('Desktop');
    expect(html).toContain('Mobile');
    expect(html).toContain('100%');
    expect(html).not.toContain('Block Properties');
  });

  it('processes dropped image and text files and rejects unsupported or oversized files', async () => {
    const imgFile = new File(['png-bytes'], 'banner.png', { type: 'image/png' });
    const txtFile = new File(['Hello from dropped file'], 'note.txt', { type: 'text/plain' });
    const badFile = new File(['%PDF'], 'contract.pdf', { type: 'application/pdf' });

    const result = await readDroppedTemplateFiles([imgFile, txtFile, badFile]);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]?.kind).toBe('image');
    expect(result.items[0]?.name).toBe('banner');
    expect(result.items[1]).toMatchObject({
      kind: 'text',
      name: 'note',
      content: 'Hello from dropped file',
    });
    expect(result.errors).toHaveLength(1);
    expect(result.errors[0]).toContain('Unsupported file "contract.pdf"');
  });
});
