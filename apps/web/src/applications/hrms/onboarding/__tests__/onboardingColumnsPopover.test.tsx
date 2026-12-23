// @vitest-environment jsdom
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { OnboardingColumnsPopover } from '../components/OnboardingColumnsPopover';
import { DEFAULT_ONBOARDING_COLUMNS, type OnboardingTableColumnConfig } from '../api/onboardingApi';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
let container: HTMLDivElement | null = null;

function mountPopover(props: {
  isOpen: boolean;
  columns: OnboardingTableColumnConfig[];
  onClose?: () => void;
  onApply?: (cols: OnboardingTableColumnConfig[]) => void;
}) {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root!.render(
      <OnboardingColumnsPopover
        isOpen={props.isOpen}
        columns={props.columns}
        onClose={props.onClose ?? vi.fn()}
        onApply={props.onApply ?? vi.fn()}
      />,
    );
  });
  return container;
}

describe('OnboardingColumnsPopover', () => {
  afterEach(() => {
    if (root) {
      act(() => {
        root!.unmount();
      });
      root = null;
    }
    if (container && container.parentNode) {
      container.parentNode.removeChild(container);
      container = null;
    }
  });

  it('renders nothing when isOpen is false', () => {
    const el = mountPopover({
      isOpen: false,
      columns: [...DEFAULT_ONBOARDING_COLUMNS],
    });
    expect(el.firstChild).toBeNull();
  });

  it('displays all default columns and keeps fixed columns disabled', () => {
    const el = mountPopover({
      isOpen: true,
      columns: [...DEFAULT_ONBOARDING_COLUMNS],
    });

    expect(el.textContent).toContain('Manage Columns');
    expect(el.textContent).toContain('Default Columns');
    expect(el.textContent).toContain('Custom Columns');

    for (const col of DEFAULT_ONBOARDING_COLUMNS) {
      expect(el.textContent).toContain(col.label);
    }

    const checkboxes = Array.from(
      el.querySelectorAll('input[type="checkbox"]'),
    ) as HTMLInputElement[];
    const newHireCheckbox = checkboxes[0];
    const actionsCheckbox = checkboxes[checkboxes.length - 1];
    expect(newHireCheckbox?.disabled).toBe(true);
    expect(actionsCheckbox?.disabled).toBe(true);
  });

  it('supports Select All, adding a custom column, and Apply Changes', () => {
    const onApply = vi.fn();
    const el = mountPopover({
      isOpen: true,
      columns: [...DEFAULT_ONBOARDING_COLUMNS],
      onApply,
    });

    const buttons = Array.from(el.querySelectorAll('button'));
    const selectAllBtn = buttons.find((b) => b.textContent?.trim() === 'Select All');
    expect(selectAllBtn).toBeTruthy();
    act(() => {
      selectAllBtn!.click();
    });

    const checkboxesAfterSelectAll = Array.from(
      el.querySelectorAll('input[type="checkbox"]'),
    ) as HTMLInputElement[];
    expect(checkboxesAfterSelectAll.every((cb) => cb.checked)).toBe(true);

    const addCustomBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Add Custom Column'),
    );
    expect(addCustomBtn).toBeTruthy();
    act(() => {
      addCustomBtn!.click();
    });

    const nameInput = el.querySelector(
      'input[placeholder="e.g. Laptop Issued"]',
    ) as HTMLInputElement | null;
    expect(nameInput).toBeTruthy();
    act(() => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
      setter?.call(nameInput, 'Buddy Name');
      nameInput!.dispatchEvent(new Event('input', { bubbles: true }));
      nameInput!.dispatchEvent(new Event('change', { bubbles: true }));
    });

    const saveColBtn = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Add Column',
    );
    expect(saveColBtn).toBeTruthy();
    act(() => {
      saveColBtn!.click();
    });

    expect(el.textContent).toContain('Buddy Name');

    const applyBtn = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Apply Changes',
    );
    expect(applyBtn).toBeTruthy();
    act(() => {
      applyBtn!.click();
    });

    expect(onApply).toHaveBeenCalledTimes(1);
    const appliedCols = onApply.mock.calls[0]?.[0] ?? [];
    expect(
      appliedCols.some(
        (c: OnboardingTableColumnConfig) => c.label === 'Buddy Name' && c.kind === 'custom',
      ),
    ).toBe(true);
  });

  it('resets default columns back to defaults on Reset to Default and supports Remove on custom columns', () => {
    const onApply = vi.fn();
    const modifiedCols: OnboardingTableColumnConfig[] = [
      ...DEFAULT_ONBOARDING_COLUMNS.map((c) =>
        c.key === 'department' ? { ...c, visible: false } : c,
      ),
      {
        key: 'custom_buddy',
        label: 'Buddy Name',
        kind: 'custom',
        dataType: 'text',
        visible: true,
        fixed: false,
        order: 9,
        width: 160,
        required: false,
      },
    ];

    const el = mountPopover({
      isOpen: true,
      columns: modifiedCols,
      onApply,
    });

    expect(el.textContent).toContain('Buddy Name');
    const resetBtn = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Reset to Default',
    );
    expect(resetBtn).toBeTruthy();
    act(() => {
      resetBtn!.click();
    });

    const removeBtn = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Remove',
    );
    expect(removeBtn).toBeTruthy();
    act(() => {
      removeBtn!.click();
    });

    expect(el.textContent).not.toContain('Buddy Name');

    const applyBtn = Array.from(el.querySelectorAll('button')).find(
      (b) => b.textContent?.trim() === 'Apply Changes',
    );
    act(() => {
      applyBtn!.click();
    });

    expect(onApply).toHaveBeenCalledTimes(1);
    const applied = onApply.mock.calls[0]?.[0] ?? [];
    const deptCol = applied.find((c: OnboardingTableColumnConfig) => c.key === 'department');
    expect(deptCol?.visible).toBe(true);
    expect(applied.some((c: OnboardingTableColumnConfig) => c.key === 'custom_buddy')).toBe(false);
  });
});
