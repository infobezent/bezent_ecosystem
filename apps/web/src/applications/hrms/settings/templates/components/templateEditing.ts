/**
 * Cursor-aware text editing helpers for the template body editor.
 *
 * Plain `<textarea>` elements don't expose a rich-text selection API, so every
 * toolbar action (bold, bullet list, merge-tag insert, ...) has to read and
 * restore `selectionStart` / `selectionEnd` by hand. These helpers centralize
 * that bookkeeping so the toolbar and merge-tag chips never clobber the
 * caret position or the text outside the current selection.
 */

export interface TemplateEditingTarget {
  value: string;
  onChange: (next: string) => void;
  getTextarea: () => HTMLTextAreaElement | null;
}

function restoreSelection(textarea: HTMLTextAreaElement | null, start: number, end: number) {
  if (!textarea) return;
  const applySelection = () => {
    textarea.focus();
    textarea.setSelectionRange(start, end);
  };
  // Selection can only be restored after React has committed the new value;
  // `requestAnimationFrame` isn't defined outside a browser (e.g. in tests).
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(applySelection);
  } else {
    applySelection();
  }
}

/** Inserts `text` at the caret (or appends it, with no textarea mounted yet). */
export function insertAtCursor(target: TemplateEditingTarget, text: string): void {
  const textarea = target.getTextarea();
  if (!textarea) {
    target.onChange(target.value ? `${target.value} ${text}` : text);
    return;
  }
  const start = textarea.selectionStart ?? target.value.length;
  const end = textarea.selectionEnd ?? target.value.length;
  const next = target.value.slice(0, start) + text + target.value.slice(end);
  target.onChange(next);
  restoreSelection(textarea, start + text.length, start + text.length);
}

/** Wraps the current selection with `prefix`/`suffix` (bold, italic, code, ...). */
export function wrapSelection(
  target: TemplateEditingTarget,
  prefix: string,
  suffix: string = prefix,
  placeholder = 'text',
): void {
  const textarea = target.getTextarea();
  if (!textarea) {
    insertAtCursor(target, `${prefix}${placeholder}${suffix}`);
    return;
  }
  const start = textarea.selectionStart ?? target.value.length;
  const end = textarea.selectionEnd ?? target.value.length;
  const selected = target.value.slice(start, end) || placeholder;
  const next = target.value.slice(0, start) + prefix + selected + suffix + target.value.slice(end);
  target.onChange(next);
  restoreSelection(textarea, start + prefix.length, start + prefix.length + selected.length);
}

/** Prefixes every line touched by the current selection (quote, bullet list). */
export function prefixLines(target: TemplateEditingTarget, linePrefix: string): void {
  const textarea = target.getTextarea();
  if (!textarea) {
    insertAtCursor(target, `\n${linePrefix}`);
    return;
  }
  const start = textarea.selectionStart ?? target.value.length;
  const end = textarea.selectionEnd ?? target.value.length;
  const lineStart = target.value.lastIndexOf('\n', start - 1) + 1;
  const nextBreak = target.value.indexOf('\n', end);
  const lineEnd = nextBreak === -1 ? target.value.length : nextBreak;

  const block = target.value.slice(lineStart, lineEnd);
  const prefixed = block
    .split('\n')
    .map((line) => `${linePrefix}${line}`)
    .join('\n');

  const next = target.value.slice(0, lineStart) + prefixed + target.value.slice(lineEnd);
  target.onChange(next);
  restoreSelection(textarea, lineStart, lineStart + prefixed.length);
}

/** Numbers every line touched by the current selection sequentially ("1. ", "2. ", ...). */
export function numberLines(target: TemplateEditingTarget): void {
  const textarea = target.getTextarea();
  if (!textarea) {
    insertAtCursor(target, '\n1. ');
    return;
  }
  const start = textarea.selectionStart ?? target.value.length;
  const end = textarea.selectionEnd ?? target.value.length;
  const lineStart = target.value.lastIndexOf('\n', start - 1) + 1;
  const nextBreak = target.value.indexOf('\n', end);
  const lineEnd = nextBreak === -1 ? target.value.length : nextBreak;

  const block = target.value.slice(lineStart, lineEnd);
  const numbered = block
    .split('\n')
    .map((line, index) => `${index + 1}. ${line}`)
    .join('\n');

  const next = target.value.slice(0, lineStart) + numbered + target.value.slice(lineEnd);
  target.onChange(next);
  restoreSelection(textarea, lineStart, lineStart + numbered.length);
}
