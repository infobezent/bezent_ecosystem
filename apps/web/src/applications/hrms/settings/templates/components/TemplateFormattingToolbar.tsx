import type { TemplateEditingTarget } from './templateEditing';
import { insertAtCursor, numberLines, prefixLines, wrapSelection } from './templateEditing';

interface TemplateFormattingToolbarProps {
  target: TemplateEditingTarget;
}

/**
 * Formatting toolbar for the template body editor. Every button performs a
 * real, cursor-aware edit (markdown-style tokens rendered back to HTML by
 * `renderTemplateBodyHtml` in Live Preview) — there are no decorative
 * no-op buttons.
 */
export function TemplateFormattingToolbar({ target }: TemplateFormattingToolbarProps) {
  return (
    <div className="bezent-zoho-toolbar" role="toolbar" aria-label="Formatting toolbar">
      <button
        type="button"
        className="bezent-zoho-tb-btn bezent-zoho-tb-btn--bold"
        title="Bold"
        onClick={() => wrapSelection(target, '**')}
      >
        B
      </button>
      <button
        type="button"
        className="bezent-zoho-tb-btn bezent-zoho-tb-btn--italic"
        title="Italic"
        onClick={() => wrapSelection(target, '*')}
      >
        I
      </button>
      <button
        type="button"
        className="bezent-zoho-tb-btn bezent-zoho-tb-btn--underline"
        title="Underline"
        onClick={() => wrapSelection(target, '++')}
      >
        U
      </button>
      <button
        type="button"
        className="bezent-zoho-tb-btn bezent-zoho-tb-btn--strike"
        title="Strikethrough"
        onClick={() => wrapSelection(target, '~~')}
      >
        S
      </button>

      <span className="bezent-zoho-tb-divider" />

      <button
        type="button"
        className="bezent-zoho-tb-btn"
        title="Bullet list"
        onClick={() => prefixLines(target, '• ')}
      >
        •≡
      </button>
      <button
        type="button"
        className="bezent-zoho-tb-btn"
        title="Numbered list"
        onClick={() => numberLines(target)}
      >
        1.≡
      </button>
      <button
        type="button"
        className="bezent-zoho-tb-btn"
        title="Quote"
        onClick={() => prefixLines(target, '> ')}
      >
        &ldquo;
      </button>

      <span className="bezent-zoho-tb-divider" />

      <button
        type="button"
        className="bezent-zoho-tb-btn"
        title="Insert link"
        onClick={() => wrapSelection(target, '[', '](https://)', 'link text')}
      >
        🔗
      </button>
      <button
        type="button"
        className="bezent-zoho-tb-btn"
        title="Inline code"
        onClick={() => wrapSelection(target, '`')}
      >
        &lt;/&gt;
      </button>
      <button
        type="button"
        className="bezent-zoho-tb-btn"
        title="Horizontal rule"
        onClick={() => insertAtCursor(target, '\n---\n')}
      >
        ⌸
      </button>
    </div>
  );
}
