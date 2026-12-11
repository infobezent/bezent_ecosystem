/**
 * Renders a template body (plain text with a small set of markdown-style
 * tokens applied by the formatting toolbar) into safe, display-ready HTML
 * for the "Live Preview" pane.
 *
 * All source text is HTML-escaped before any tag is introduced, so no
 * markup typed or pasted by an admin can execute as HTML — only the fixed
 * set of tags this module emits (p, strong, em, u, s, code, a, ul/ol/li,
 * blockquote, hr, span) ever reach the DOM.
 */

const MERGE_TAG_PATTERN = /\{\{\s*[a-zA-Z0-9_.]+\s*\}\}/g;

function escapeHtml(input: string): string {
  return input.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function applyInlineFormatting(line: string): string {
  return line
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\+\+(.+?)\+\+/g, '<u>$1</u>')
    .replace(/~~(.+?)~~/g, '<s>$1</s>')
    .replace(/`([^`]+?)`/g, '<code>$1</code>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(
      /\[([^\]]+)\]\(([^)\s]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>',
    );
}

export function renderTemplateBodyHtml(raw: string): string {
  if (!raw || !raw.trim()) {
    return '<p class="bezent-template-preview-empty">(No content drafted yet)</p>';
  }

  const escaped = escapeHtml(raw).replace(
    MERGE_TAG_PATTERN,
    (match) => `<span class="bezent-template-preview-tag">${match}</span>`,
  );

  const lines = escaped.split('\n');
  const html: string[] = [];

  let list: { type: 'ul' | 'ol'; items: string[] } | null = null;
  let quote: string[] = [];
  let paragraph: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length) {
      html.push(`<p>${paragraph.join('<br />')}</p>`);
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list) {
      html.push(
        `<${list.type}>${list.items.map((item) => `<li>${item}</li>`).join('')}</${list.type}>`,
      );
      list = null;
    }
  };
  const flushQuote = () => {
    if (quote.length) {
      html.push(`<blockquote>${quote.join('<br />')}</blockquote>`);
      quote = [];
    }
  };

  for (const line of lines) {
    if (line === '---') {
      flushParagraph();
      flushList();
      flushQuote();
      html.push('<hr />');
      continue;
    }

    const bulletMatch = line.match(/^(?:•|-)\s+(.*)$/);
    const numberedMatch = line.match(/^\d+\.\s+(.*)$/);
    const quoteMatch = line.match(/^&gt;\s?(.*)$/);

    if (bulletMatch) {
      flushParagraph();
      flushQuote();
      if (!list || list.type !== 'ul') {
        flushList();
        list = { type: 'ul', items: [] };
      }
      list.items.push(applyInlineFormatting(bulletMatch[1] ?? ''));
      continue;
    }

    if (numberedMatch) {
      flushParagraph();
      flushQuote();
      if (!list || list.type !== 'ol') {
        flushList();
        list = { type: 'ol', items: [] };
      }
      list.items.push(applyInlineFormatting(numberedMatch[1] ?? ''));
      continue;
    }

    if (quoteMatch) {
      flushParagraph();
      flushList();
      quote.push(applyInlineFormatting(quoteMatch[1] ?? ''));
      continue;
    }

    flushList();
    flushQuote();

    if (line.trim() === '') {
      flushParagraph();
    } else {
      paragraph.push(applyInlineFormatting(line));
    }
  }

  flushParagraph();
  flushList();
  flushQuote();

  return html.join('');
}
