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
    expect(aiButtons()[0].querySelector('img')).toBeNull();
    expect(aiButtons()[0].querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    const rail = container.querySelector('.right-rail')!;
    expect(rail.querySelector('button[aria-label="Quick Create"]')).not.toBeNull();
    expect(rail.querySelector('button[aria-label="Calendar"]')).not.toBeNull();
  });

  it('opens the assistant at once, ripples, and rests while the drawer is open', () => {
    const onAI = vi.fn();
    render({ onAI });
    const ripple = () => container.querySelector('.ai-assistant-button__ripple');
    const companion = () => aiButtons()[0].querySelector('svg')!;
    expect(aiButtons()[0].getAttribute('aria-pressed')).toBe('false');
    expect(companion().dataset.expression).toBe('idle');
    expect(ripple()).toBeNull();

    act(() => aiButtons()[0].click());
    expect(onAI).toHaveBeenCalledTimes(1);
    expect(companion().dataset.expression).toBe('excited');
    expect(ripple()).not.toBeNull();

    act(() => {
      ripple()!.dispatchEvent(new Event('animationend', { bubbles: true }));
    });
    expect(ripple()).toBeNull();

    render({ onAI, aiActive: true });
    expect(aiButtons()[0].getAttribute('aria-pressed')).toBe('true');
    expect(aiButtons()[0].classList.contains('is-active')).toBe(true);
    expect(companion().dataset.live).toBeUndefined();

    render({ onAI, aiActive: false });
    expect(companion().dataset.expression).toBe('idle');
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
    expect(container.querySelector('[role="tooltip"]')?.textContent).toBe('How can I help?');
  });

  it('is not rendered when the host supplies no AI action', () => {
    render();
    expect(aiButtons()).toHaveLength(0);
    expect(container.querySelector('.app-shell--ai-button')).toBeNull();
  });
});
