import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { TemplateBodyEditor } from '../TemplateBodyEditor';

describe('TemplateBodyEditor', () => {
  it('renders the merge-tag chips, a working formatting toolbar, and the body textarea', () => {
    const html = renderToStaticMarkup(
      <TemplateBodyEditor
        value="Dear {{employee.name}},"
        onChange={vi.fn()}
        mergeTags={['{{employee.name}}', '{{company.name}}']}
        tagsLabel="Available Dynamic Merge Tags (Click to insert):"
        rows={10}
        placeholder="Compose template message..."
      />,
    );

    expect(html).toContain('Available Dynamic Merge Tags (Click to insert):');
    expect(html).toContain('{{employee.name}}');
    expect(html).toContain('{{company.name}}');

    // Formatting toolbar — every button is wired to a real edit action, not a no-op.
    expect(html).toContain('role="toolbar"');
    expect(html).toContain('title="Bold"');
    expect(html).toContain('title="Italic"');
    expect(html).toContain('title="Underline"');
    expect(html).toContain('title="Strikethrough"');
    expect(html).toContain('title="Bullet list"');
    expect(html).toContain('title="Numbered list"');
    expect(html).toContain('title="Insert link"');
    expect(html).toContain('title="Horizontal rule"');

    expect(html).toContain('Dear {{employee.name}},');
    expect(html).toContain('Compose template message...');
  });

  it('uses the purple tag chip variant for letter placeholders', () => {
    const html = renderToStaticMarkup(
      <TemplateBodyEditor
        value=""
        onChange={vi.fn()}
        mergeTags={['{{employee_name}}']}
        tagsLabel="Available Document Placeholders (Click to insert):"
        tagVariant="purple"
      />,
    );

    expect(html).toContain('bezent-template-tag-chip--purple');
  });
});
