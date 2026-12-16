// @vitest-environment jsdom
import { describe, it, expect, beforeAll, afterEach, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Modal } from '../Modal';

// jsdom has no layout, so report every element as rendered.
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  HTMLElement.prototype.getClientRects = () => [{}] as unknown as DOMRectList;
});

let root: Root | null = null;

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

function mount(isOpen: boolean, onClose: () => void, popupOpen = false) {
  if (!root) {
    const host = document.body.appendChild(document.createElement('div'));
    root = createRoot(host);
  }
  act(() =>
    root!.render(
      <Modal isOpen={isOpen} onClose={onClose} title="Dialog">
        <select tabIndex={-1} aria-hidden="true" data-testid="hidden" />
        <input aria-label="Name" />
        <button type="button" aria-haspopup="listbox" aria-expanded={popupOpen}>
          Pick
        </button>
        <button type="button">Save</button>
      </Modal>,
    ),
  );
}

function press(key: string, shiftKey = false) {
  const event = new KeyboardEvent('keydown', { key, shiftKey, bubbles: true, cancelable: true });
  act(() => {
    document.activeElement!.dispatchEvent(event);
  });
}

const byText = (text: string) =>
  Array.from(document.querySelectorAll('button')).find((b) => b.textContent === text)!;
const closeButton = () => document.querySelector<HTMLElement>('[aria-label="Close dialog"]')!;
const nameInput = () => document.querySelector<HTMLElement>('[aria-label="Name"]')!;

describe('Modal keyboard behavior', () => {
  it('focuses the first real field, skipping hidden helpers', () => {
    mount(true, () => {});
    expect(document.activeElement).toBe(nameInput());
  });

  it('returns focus to the opener when it closes', () => {
    const opener = document.body.appendChild(document.createElement('button'));
    opener.focus();
    mount(true, () => {});
    expect(document.activeElement).not.toBe(opener);
    mount(false, () => {});
    expect(document.activeElement).toBe(opener);
  });

  it('wraps Tab and Shift+Tab inside the dialog', () => {
    mount(true, () => {});
    byText('Save').focus();
    press('Tab');
    expect(document.activeElement).toBe(closeButton());
    press('Tab', true);
    expect(document.activeElement).toBe(byText('Save'));
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    mount(true, onClose);
    press('Escape');
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('leaves Escape to a popup that is open inside it', () => {
    const onClose = vi.fn();
    mount(true, onClose, true);
    press('Escape');
    expect(onClose).not.toHaveBeenCalled();
  });
});
