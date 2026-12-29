import { Fragment, type ReactNode } from 'react';

/**
 * Lightweight, XSS-safe Markdown and semantic highlighter for BEZENT AI replies.
 * Renders Gemini-style hierarchy (headings, scannable bullet/step lists,
 * highlight pills, inline code, navigation paths and callouts) without HTML
 * injection or inline styles.
 */

const INLINE_TOKEN_RE = /`([^`\n]+)`|==([^=\n]+)==|\*\*([^*\n]+)\*\*|\*([^*\n]+)\*/g;

const SEMANTIC_HIGHLIGHT_RE =
  /([A-Z][A-Za-z0-9]*(?:(?:\s+|&|\/|-)+[A-Z0-9][A-Za-z0-9]*)*(?:\s*→\s*[A-Z][A-Za-z0-9]*(?:(?:\s+|&|\/|-)+[A-Z0-9][A-Za-z0-9]*)*)+|(?<![A-Za-z0-9_])\.(?:xlsx|XLSX|csv|CSV|pdf|PDF|docx?|DOCX?|txt|TXT|md|MD|json|JSON)\b|\b(?:DD-MM-YYYY|YYYY-MM-DD|MM-DD-YYYY)\b)/g;

function renderPlainHighlights(text: string, keyPrefix: string): ReactNode {
  if (!text) return null;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let idx = 0;

  SEMANTIC_HIGHLIGHT_RE.lastIndex = 0;
  for (
    let match = SEMANTIC_HIGHLIGHT_RE.exec(text);
    match;
    match = SEMANTIC_HIGHLIGHT_RE.exec(text)
  ) {
    const start = match.index;
    const token = match[0];
    if (start > lastIndex) {
      parts.push(text.slice(lastIndex, start));
    }
    if (token.includes('→')) {
      parts.push(
        <span key={`${keyPrefix}-p-${idx++}`} className="bezent-ai-reply__path">
          {token}
        </span>,
      );
    } else {
      parts.push(
        <code key={`${keyPrefix}-c-${idx++}`} className="bezent-ai-reply__code">
          {token}
        </code>,
      );
    }
    lastIndex = start + token.length;
  }

  if (lastIndex === 0) return text;
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

function renderInline(text: string, keyPrefix: string): ReactNode {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let idx = 0;

  INLINE_TOKEN_RE.lastIndex = 0;
  for (let match = INLINE_TOKEN_RE.exec(text); match; match = INLINE_TOKEN_RE.exec(text)) {
    const start = match.index;
    if (start > lastIndex) {
      nodes.push(
        <Fragment key={`${keyPrefix}-t-${idx++}`}>
          {renderPlainHighlights(text.slice(lastIndex, start), `${keyPrefix}-pl-${idx}`)}
        </Fragment>,
      );
    }

    if (match[1] !== undefined) {
      nodes.push(
        <code key={`${keyPrefix}-code-${idx++}`} className="bezent-ai-reply__code">
          {match[1]}
        </code>,
      );
    } else if (match[2] !== undefined) {
      nodes.push(
        <mark key={`${keyPrefix}-hl-${idx++}`} className="bezent-ai-reply__highlight">
          {match[2]}
        </mark>,
      );
    } else if (match[3] !== undefined) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="bezent-ai-reply__strong">
          {renderPlainHighlights(match[3], `${keyPrefix}-bp-${idx}`)}
        </strong>,
      );
    } else if (match[4] !== undefined) {
      nodes.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="bezent-ai-reply__em">
          {match[4]}
        </em>,
      );
    }

    lastIndex = start + match[0].length;
  }

  if (lastIndex === 0) {
    return renderPlainHighlights(text, `${keyPrefix}-raw`);
  }
  if (lastIndex < text.length) {
    nodes.push(
      <Fragment key={`${keyPrefix}-end`}>
        {renderPlainHighlights(text.slice(lastIndex), `${keyPrefix}-endp`)}
      </Fragment>,
    );
  }
  return nodes;
}

export interface AiReplyContentProps {
  text: string;
}

export function AiReplyContent({ text }: AiReplyContentProps) {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return null;

  const lines = normalized.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockIndex = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i++;
      }
      if (i < lines.length) i++;
      blocks.push(
        <pre key={`pre-${blockIndex++}`} className="bezent-ai-reply__pre">
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    // Heading (#, ##, ###)
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const key = `h-${blockIndex++}`;
      blocks.push(
        <h4 key={key} className="bezent-ai-reply__heading">
          {renderInline(headingMatch[2] ?? '', key)}
        </h4>,
      );
      i++;
      continue;
    }

    // Callout / blockquote (> ...)
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test((lines[i] ?? '').trim())) {
        quoteLines.push((lines[i] ?? '').trim().replace(/^>\s?/, ''));
        i++;
      }
      const key = `q-${blockIndex++}`;
      blocks.push(
        <aside key={key} className="bezent-ai-reply__callout">
          {quoteLines.map((qLine, qIdx) => (
            <p key={`${key}-${qIdx}`} className="bezent-ai-reply__callout-line">
              {renderInline(qLine, `${key}-${qIdx}`)}
            </p>
          ))}
        </aside>,
      );
      continue;
    }

    // Unordered list (- item or * item)
    if (/^\s*[-*]\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^\s*[-*]\s+/, ''));
        i++;
      }
      const key = `ul-${blockIndex++}`;
      blocks.push(
        <ul key={key} className="bezent-ai-reply__list bezent-ai-reply__list--bullet">
          {items.map((item, itemIdx) => (
            <li key={`${key}-${itemIdx}`} className="bezent-ai-reply__list-item">
              {renderInline(item, `${key}-${itemIdx}`)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    // Ordered list (1. item)
    if (/^\s*\d+\.\s+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+\.\s+/.test(lines[i] ?? '')) {
        items.push((lines[i] ?? '').replace(/^\s*\d+\.\s+/, ''));
        i++;
      }
      const key = `ol-${blockIndex++}`;
      blocks.push(
        <ol key={key} className="bezent-ai-reply__list bezent-ai-reply__list--ordered">
          {items.map((item, itemIdx) => (
            <li key={`${key}-${itemIdx}`} className="bezent-ai-reply__list-item">
              {renderInline(item, `${key}-${itemIdx}`)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    // Paragraph (join contiguous plain lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i] ?? '';
      const curTrimmed = cur.trim();
      if (
        !curTrimmed ||
        curTrimmed.startsWith('```') ||
        /^(#{1,3})\s+/.test(curTrimmed) ||
        /^>\s?/.test(curTrimmed) ||
        /^\s*[-*]\s+/.test(cur) ||
        /^\s*\d+\.\s+/.test(cur)
      ) {
        break;
      }
      paraLines.push(curTrimmed);
      i++;
    }
    const key = `p-${blockIndex++}`;
    blocks.push(
      <p key={key} className="bezent-ai-reply__p">
        {renderInline(paraLines.join(' '), key)}
      </p>,
    );
  }

  return <div className="bezent-ai-reply">{blocks}</div>;
}
