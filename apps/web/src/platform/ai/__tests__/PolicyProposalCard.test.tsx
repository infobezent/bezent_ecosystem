// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PolicyProposalCard } from '../PolicyProposalCard';
import type { PolicyParseResult } from '../aiAssistantApi';

const change = (key: string, label: string, value: string | number | boolean) => ({
  key,
  label,
  value,
  reason: '',
});
const workforce = {
  module: 'workforce' as const,
  moduleLabel: 'Workforce Settings',
  summary: '',
  changes: [
    change('defaultProbationDays', 'Probation', 120),
    change('confirmedNoticeDays', 'Notice', 30),
    change('allowNoticeBuyout', 'Buyout', true),
  ],
};
const hiring = {
  module: 'hiring' as const,
  moduleLabel: 'Hiring Settings',
  summary: '',
  changes: [change('offerValidityDays', 'Offer validity', 10)],
};
const attendance = {
  module: 'attendance' as const,
  moduleLabel: 'Attendance Settings',
  summary: '',
  changes: [change('gracePeriodMinutes', 'Grace', 10)],
};
const proposal = (modules: PolicyParseResult['modules']): PolicyParseResult => ({
  ...modules![0]!,
  source: 'local',
  modules,
});

const settings = {
  readCurrent: vi.fn(),
  save: vi.fn(),
  pagePath: (module: string) => '/settings/' + module,
};
const onSaved = vi.fn();
const onNavigate = vi.fn();
let host: HTMLDivElement;
let root: Root;

const button = (text: string) =>
  [...host.querySelectorAll('button')].find((b) => b.textContent?.includes(text));
const tick = (label: string) =>
  [...host.querySelectorAll('label')]
    .find((l) => l.textContent?.includes(label))!
    .querySelector('input')!;

async function show(modules: PolicyParseResult['modules']) {
  const value = proposal(modules);
  await act(async () => {
    root.render(
      <PolicyProposalCard
        proposal={value}
        settings={settings}
        onNavigate={onNavigate}
        onSaved={onSaved}
        onDismiss={() => {}}
      />,
    );
  });
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.clearAllMocks();
  settings.readCurrent.mockImplementation(async (module: string) =>
    module === 'attendance'
      ? null
      : {
          defaultProbationDays: 90,
          confirmedNoticeDays: 60,
          allowNoticeBuyout: true,
          offerValidityDays: 7,
        },
  );
  settings.save.mockResolvedValue(undefined);
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('settings found in a policy', () => {
  it('shows old and new values and saves only the ticked changes, once', async () => {
    await show([workforce]);
    expect(host.textContent).toContain('Probation: 90 → 120');
    expect(host.textContent).toContain('Notice: 60 → 30');
    expect(tick('Buyout: Yes (already set)').disabled).toBe(true);
    await act(async () => tick('Notice').click());
    expect(settings.save).not.toHaveBeenCalled();

    const save = button('Save 1 change')!;
    await act(async () => {
      save.click();
      save.click();
    });
    expect(settings.save).toHaveBeenCalledTimes(1);
    expect(settings.save).toHaveBeenCalledWith('workforce', { defaultProbationDays: 120 });
    expect(onSaved).toHaveBeenCalledWith('Saved: Workforce Settings.');
  });

  it('only links to settings that cannot be saved from here', async () => {
    await show([attendance]);
    expect(host.textContent).toContain('Grace: 10');
    expect(button('Save')).toBeUndefined();
    await act(async () => button('Open Attendance Settings')!.click());
    expect(onNavigate).toHaveBeenCalledWith('/settings/attendance');
  });

  it('says what was saved and what was not when one part fails', async () => {
    settings.save.mockImplementation(async (module: string) => {
      if (module === 'hiring') throw new Error('No permission');
    });
    await show([hiring, workforce]);
    await act(async () => button('Save 3 changes')!.click());
    expect(host.textContent).toContain('Saved: Workforce Settings.');
    expect(host.textContent).toContain('Not saved. Hiring Settings: No permission');
    expect(button('Save 1 change')).toBeDefined();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('saves nothing when the current values cannot be read', async () => {
    settings.readCurrent.mockRejectedValue(new Error('Offline'));
    await show([workforce]);
    expect(host.textContent).toContain('could not be loaded');
    expect(button('Save')).toBeUndefined();
  });
});
