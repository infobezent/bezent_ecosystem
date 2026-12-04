import { describe, it, expect } from 'vitest';
import { renderTemplateBodyHtml } from '../templateMarkdown';

describe('renderTemplateBodyHtml', () => {
  it('shows an empty-state message for blank content', () => {
    expect(renderTemplateBodyHtml('')).toContain('No content drafted yet');
    expect(renderTemplateBodyHtml('   \n  ')).toContain('No content drafted yet');
  });

  it('wraps plain text in a paragraph', () => {
    expect(renderTemplateBodyHtml('Hello there')).toBe('<p>Hello there</p>');
  });

  it('renders bold, italic, underline, strikethrough and inline code', () => {
    expect(renderTemplateBodyHtml('**bold**')).toBe('<p><strong>bold</strong></p>');
    expect(renderTemplateBodyHtml('*italic*')).toBe('<p><em>italic</em></p>');
    expect(renderTemplateBodyHtml('++underline++')).toBe('<p><u>underline</u></p>');
    expect(renderTemplateBodyHtml('~~strike~~')).toBe('<p><s>strike</s></p>');
    expect(renderTemplateBodyHtml('`code`')).toBe('<p><code>code</code></p>');
  });

  it('renders links with a safe target/rel', () => {
    expect(renderTemplateBodyHtml('[portal](https://example.com)')).toBe(
      '<p><a href="https://example.com" target="_blank" rel="noopener noreferrer">portal</a></p>',
    );
  });

  it('groups consecutive bullet lines into a single list', () => {
    expect(renderTemplateBodyHtml('• one\n• two\n• three')).toBe(
      '<ul><li>one</li><li>two</li><li>three</li></ul>',
    );
  });

  it('groups consecutive numbered lines into an ordered list', () => {
    expect(renderTemplateBodyHtml('1. first\n2. second')).toBe(
      '<ol><li>first</li><li>second</li></ol>',
    );
  });

  it('renders a blockquote', () => {
    expect(renderTemplateBodyHtml('> Please review')).toBe(
      '<blockquote>Please review</blockquote>',
    );
  });

  it('renders a horizontal rule for a lone "---" line', () => {
    expect(renderTemplateBodyHtml('Above\n---\nBelow')).toBe('<p>Above</p><hr /><p>Below</p>');
  });

  it('highlights merge tags as inline spans', () => {
    expect(renderTemplateBodyHtml('Dear {{employee.name}},')).toBe(
      '<p>Dear <span class="bezent-template-preview-tag">{{employee.name}}</span>,</p>',
    );
  });

  it('escapes HTML instead of rendering it, so a template body can never inject markup', () => {
    const html = renderTemplateBodyHtml('<script>alert(1)</script>');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });

  it('joins multiple plain lines in one paragraph with line breaks', () => {
    expect(renderTemplateBodyHtml('line one\nline two')).toBe('<p>line one<br />line two</p>');
  });
});
