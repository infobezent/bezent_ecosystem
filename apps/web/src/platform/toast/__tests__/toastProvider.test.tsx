import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ToastProvider, useToast } from '../ToastProvider';
import type { ToastContextValue } from '../types';

function ProbeConsumer({ onCapture }: { onCapture: (ctx: ToastContextValue) => void }) {
  const ctx = useToast();
  onCapture(ctx);
  return <span>toast-probe</span>;
}

describe('Global ToastProvider & useToast', () => {
  it('renders children and mounts the accessible corner toast portal', () => {
    let captured: ToastContextValue | null = null;

    const html = renderToStaticMarkup(
      <ToastProvider>
        <ProbeConsumer onCapture={(ctx) => (captured = ctx)} />
      </ToastProvider>,
    );

    expect(html).toContain('toast-probe');
    expect(html).toContain('bezent-toast-portal');
    expect(html).toContain('aria-live="polite"');
    expect(captured).not.toBeNull();
    expect(typeof captured!.toast).toBe('function');
    expect(typeof captured!.success).toBe('function');
    expect(typeof captured!.warning).toBe('function');
    expect(typeof captured!.danger).toBe('function');
    expect(typeof captured!.error).toBe('function');
    expect(typeof captured!.info).toBe('function');
    expect(typeof captured!.dismiss).toBe('function');
    expect(typeof captured!.clear).toBe('function');
  });

  it('returns a safe no-op fallback when useToast is used outside ToastProvider', () => {
    let captured: ToastContextValue | null = null;

    const html = renderToStaticMarkup(<ProbeConsumer onCapture={(ctx) => (captured = ctx)} />);

    expect(html).toContain('toast-probe');
    expect(captured).not.toBeNull();
    expect(() => {
      expect(captured!.toast({ variant: 'info', message: 'Hello' })).toBe('');
      expect(captured!.success('Saved')).toBe('');
      expect(captured!.warning('Careful')).toBe('');
      expect(captured!.danger('Failed')).toBe('');
      expect(captured!.error('Errored')).toBe('');
      expect(captured!.info('FYI')).toBe('');
      captured!.dismiss('nonexistent-id');
      captured!.clear();
    }).not.toThrow();
  });
});
