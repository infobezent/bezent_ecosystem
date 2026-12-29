// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell, type AppShellProps } from '../index';

const baseProps: AppShellProps = {
  navItems: [{ id: 'dashboard', label: 'Dashboard', icon: 'dashboard' }],
  userInitials: 'BZ',
  isDarkTheme: false,
  railItems: [{ id: 'calendar', label: 'Calendar', icon: 'calendar' }],
  children: <div>Workspace</div>,
};

describe('Floating BEZENT AI button', () => {
  let container: HTMLDivElement;
  let root: Root;

  const render = (props: Partial<AppShellProps> = {}) =>
    act(() => root.render(<AppShell {...baseProps} {...props} />));
  const aiButtons = () =>
    Array.from(container.querySelectorAll<HTMLButtonElement>('button[aria-label="BEZENT AI"]')) as [
      HTMLButtonElement,
      ...HTMLButtonElement[],
    ];

  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it('is the only AI entry point and sits outside the right rail', () => {
    render({ onAI: vi.fn() });

    expect(aiButtons()).toHaveLength(1);
    expect(aiButtons()[0].closest('.right-rail')).toBeNull();
    expect(aiButtons()[0].querySelector('img')?.getAttribute('alt')).toBe('');
    const rail = container.querySelector('.right-rail')!;
    expect(rail.querySelector('button[aria-label="Quick Create"]')).not.toBeNull();
    expect(rail.querySelector('button[aria-label="Calendar"]')).not.toBeNull();
  });

  it('calls onAI on click, triggers the click launch animation, and reflects pressed state', () => {
    vi.useFakeTimers();
    try {
      vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
        cb(0);
        return 1;
      });
      const onAI = vi.fn();
      render({ onAI });
      expect(aiButtons()[0].getAttribute('aria-pressed')).toBe('false');
      expect(aiButtons()[0].classList.contains('is-launching')).toBe(false);

      act(() => aiButtons()[0].click());
      expect(onAI).toHaveBeenCalledTimes(1);
      expect(aiButtons()[0].classList.contains('is-launching')).toBe(true);

      act(() => {
        aiButtons()[0].dispatchEvent(new Event('animationend', { bubbles: true }));
      });
      expect(aiButtons()[0].classList.contains('is-launching')).toBe(false);

      render({ onAI, aiActive: true });
      expect(aiButtons()[0].getAttribute('aria-pressed')).toBe('true');
      expect(aiButtons()[0].classList.contains('is-active')).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stays available when the right rail is collapsed', () => {
    render({ onAI: vi.fn() });
    act(() =>
      container
        .querySelector<HTMLButtonElement>('button[aria-label="Collapse utility panel"]')!
        .click(),
    );

    expect(container.querySelector('button[aria-label="Quick Create"]')).toBeNull();
    expect(aiButtons()).toHaveLength(1);
  });

  it('shows its tooltip on hover', () => {
    render({ onAI: vi.fn() });
    expect(container.querySelector('[role="tooltip"]')).toBeNull();

    act(() => {
      aiButtons()[0].dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    });
    expect(container.querySelector('[role="tooltip"]')?.textContent).toBe('BEZENT AI');
  });

  it('is not rendered when the host supplies no AI action', () => {
    render();
    expect(aiButtons()).toHaveLength(0);
    expect(container.querySelector('.app-shell--ai-button')).toBeNull();
  });
});
