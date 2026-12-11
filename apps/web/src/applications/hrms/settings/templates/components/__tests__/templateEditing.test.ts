import { describe, it, expect } from 'vitest';
import { insertAtCursor, numberLines, prefixLines, wrapSelection } from '../templateEditing';
import type { TemplateEditingTarget } from '../templateEditing';

/**
 * A duck-typed stand-in for HTMLTextAreaElement. This repo's test
 * environment is Node (no jsdom), so a plain object with the handful of
 * members these helpers actually touch is enough to exercise the
 * cursor-aware editing logic without a real DOM.
 */
function createTarget(value: string, selectionStart: number, selectionEnd: number) {
  let currentValue = value;
  const textarea = {
    selectionStart,
    selectionEnd,
    focus: () => {},
    setSelectionRange(start: number, end: number) {
      this.selectionStart = start;
      this.selectionEnd = end;
    },
  };
  const target: TemplateEditingTarget = {
    get value() {
      return currentValue;
    },
    onChange: (next: string) => {
      currentValue = next;
    },
    getTextarea: () => textarea as unknown as HTMLTextAreaElement,
  };

  return { target, textarea, getValue: () => currentValue };
}

describe('insertAtCursor', () => {
  it('inserts text at the caret, not at the end', () => {
    const { target, getValue } = createTarget('Hello World', 5, 5);
    insertAtCursor(target, '!!!');
    expect(getValue()).toBe('Hello!!! World');
  });

  it('replaces a selection with the inserted text', () => {
    const { target, getValue } = createTarget('Hello World', 6, 11);
    insertAtCursor(target, '{{employee.name}}');
    expect(getValue()).toBe('Hello {{employee.name}}');
  });

  it('appends with a leading space when no textarea is mounted yet', () => {
    const target: TemplateEditingTarget = {
      value: 'Hello',
      onChange: (next) => {
        result = next;
      },
      getTextarea: () => null,
    };
    let result = '';
    insertAtCursor(target, '{{tag}}');
    expect(result).toBe('Hello {{tag}}');
  });
});

describe('wrapSelection', () => {
  it('wraps the selected text with the given prefix/suffix', () => {
    const { target, getValue, textarea } = createTarget('Hello World', 6, 11);
    wrapSelection(target, '**');
    expect(getValue()).toBe('Hello **World**');
    expect(textarea.selectionStart).toBe(8);
    expect(textarea.selectionEnd).toBe(13);
  });

  it('inserts a placeholder when nothing is selected', () => {
    const { target, getValue } = createTarget('Hello World', 6, 6);
    wrapSelection(target, '**');
    expect(getValue()).toBe('Hello **text**World');
  });

  it('supports distinct prefix and suffix for links', () => {
    const { target, getValue } = createTarget('Click here', 6, 10);
    wrapSelection(target, '[', '](https://)');
    expect(getValue()).toBe('Click [here](https://)');
  });
});

describe('prefixLines', () => {
  it('prefixes only the line the caret is on', () => {
    const { target, getValue } = createTarget('line1\nline2\nline3', 7, 7);
    prefixLines(target, '> ');
    expect(getValue()).toBe('line1\n> line2\nline3');
  });

  it('prefixes every line spanned by a multi-line selection', () => {
    const { target, getValue } = createTarget('a\nb\nc', 0, 5);
    prefixLines(target, '• ');
    expect(getValue()).toBe('• a\n• b\n• c');
  });
});

describe('numberLines', () => {
  it('numbers every line in the selection sequentially', () => {
    const { target, getValue } = createTarget('alpha\nbeta\ngamma', 0, 16);
    numberLines(target);
    expect(getValue()).toBe('1. alpha\n2. beta\n3. gamma');
  });
});
