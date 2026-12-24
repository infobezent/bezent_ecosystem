import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  STUDIO_PRESETS,
  compileBlocksToHtml,
  compileBlocksToText,
  createBlock,
  legacyBodyToBlocks,
} from '../templateCompiler';
import { TemplateStudioModal } from '../TemplateStudioModal';
import type { EmailTemplateItem, LetterFormatItem } from '../../types';

describe('Canva-style Template Studio Compiler & UI', () => {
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

  it('renders 3-pane Visual Email Studio for EmailTemplateItem', () => {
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
    expect(html).toContain('Logo Header');
    expect(html).toContain('Info Card');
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
    expect(html).toContain('A4 Letter Format Studio');
    expect(html).toContain('is-letter');
  });
});
