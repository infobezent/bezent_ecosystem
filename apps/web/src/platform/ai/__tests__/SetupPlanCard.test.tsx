// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SetupPlanCard } from '../SetupPlanCard';
import type { SetupPlan, SetupPlanGroup } from '../aiAssistantApi';
import { toPlanFile } from '../policyFiles';

const group = (over: Partial<SetupPlanGroup>): SetupPlanGroup => ({
  id: 'workforce',
  label: 'Probation and notice',
  pagePath: '/hrms/settings?module=workforce',
  applies: 'at_once',
  lines: [],
  questions: [],
  failed: false,
  ...over,
});
const line = {
  settingId: 'notice',
  label: 'Notice after confirmation',
  currentText: '60 days',
  text: '90 days',
  sources: [{ file: 'Manual.pdf', quote: 'The notice period is 3 months.' }],
  alreadySet: false,
  affectsPay: false,
};
const plan = (over: Partial<SetupPlan>): SetupPlan => ({
  files: [{ name: 'Manual.pdf', readable: true }],
  groups: [],
  notPermitted: [],
  unsupported: [],
  ...over,
});

const onNavigate = vi.fn();
const onDismiss = vi.fn();
let host: HTMLDivElement;
let root: Root;
const show = (value: SetupPlan) =>
  act(() => root.render(<SetupPlanCard plan={value} {...{ onNavigate, onDismiss }} />));
const tiles = () =>
  [...host.querySelectorAll('.bezent-ai-plan__tile-count')].map((t) => t.lastChild!.textContent);
const openTile = (label: string) =>
  act(() =>
    [...host.querySelectorAll<HTMLButtonElement>('.bezent-ai-plan__tile')]
      .find((b) => b.textContent!.endsWith(label))!
      .click(),
  );
const click = (text: string) =>
  act(() => [...host.querySelectorAll('button')].find((b) => b.textContent === text)!.click());

beforeAll(() => {
  (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  vi.clearAllMocks();
  host = document.body.appendChild(document.createElement('div'));
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

describe('SetupPlanCard', () => {
  it('shows old and new values, their source and what changes pay', () => {
    show(
      plan({
        groups: [
          group({
            lines: [
              line,
              { ...line, settingId: 'probation', label: 'Probation', alreadySet: true },
              { ...line, settingId: 'buyout', label: 'Buyout', affectsPay: true },
            ],
          }),
        ],
      }),
    );
    expect(host.textContent).toContain('From 1 policy. Nothing has been saved');
    expect(tiles()).toEqual(['2', '0', '1']);
    expect(host.textContent).toContain('Notice after confirmation90 dayswas 60 days');
    expect(host.textContent).toContain('ManualThe notice period is 3 months.');
    expect(host.textContent).not.toContain('Probation90 days');
    expect(host.textContent!.split('Changes pay')).toHaveLength(2);
    openTile('No change');
    expect(host.textContent).toContain('Probation90 days');
    expect(host.textContent).not.toContain('Notice after');
  });

  it('shows disagreements with both sources, and missing values', () => {
    const question = {
      ...line,
      text: 'Which one is right?',
      reason: 'files_disagree' as const,
      options: [
        { text: '90 days', sources: line.sources },
        { text: '30 days', sources: [{ file: 'Handbook.pdf', quote: 'Notice is 30 days.' }] },
      ],
    };
    show(
      plan({
        groups: [
          group({
            applies: 'from_a_date',
            questions: [
              question,
              {
                ...question,
                settingId: 'carry',
                reason: 'missing',
                text: 'How many days?',
                options: [],
              },
            ],
          }),
        ],
      }),
    );
    expect(host.textContent).toContain('Notice after confirmation: Which one is right?');
    expect(host.textContent).toContain('30 days (Handbook)');
    expect(host.textContent).toContain('How many days?');
    // With nothing to change, it starts on what needs an answer.
    expect(tiles()).toEqual(['0', '2', '0']);
  });

  it('says what is not in the plan and hides empty groups', () => {
    show(
      plan({
        files: [
          { name: 'Manual.pdf', readable: true },
          { name: 'scan.pdf', readable: false },
        ],
        groups: [
          group({ id: 'hiring', label: 'Hiring' }),
          group({ id: 'leave', label: 'Leave', failed: true }),
        ],
        notPermitted: ['Attendance policy'],
        unsupported: [
          { label: 'Referral reward', source: { file: 'Manual.pdf', quote: 'reward' } },
        ],
      }),
    );
    expect(host.textContent).toContain('Could not read scan.pdf');
    expect(host.textContent).not.toContain('Hiring');
    expect(host.textContent).toContain('current settings could not be loaded');
    expect(host.textContent).toContain('Referral reward (Manual)');
    expect(host.textContent).toContain('you cannot change them: Attendance policy');
  });

  it('starts with everything closed, so the whole plan fits', () => {
    show(
      plan({
        groups: [group({ lines: [line] }), group({ id: 'leave', label: 'Leave', lines: [line] })],
      }),
    );
    const open = (selector: string) =>
      [...host.querySelectorAll<HTMLDetailsElement>(selector)].map((d) => d.open);
    expect(open('.bezent-ai-plan__group')).toEqual([false, false]);
    expect(open('.bezent-ai-plan__row')).toEqual([false, false]);
  });

  it('opens the settings page and closes', () => {
    show(plan({ groups: [group({ lines: [line] })] }));
    click('Open settings');
    expect(onNavigate).toHaveBeenCalledWith('/hrms/settings?module=workforce');
    click('Close plan');
    expect(onDismiss).toHaveBeenCalledOnce();
  });
});

describe('toPlanFile', () => {
  const file = (name: string, content: string) =>
    Object.assign(new File([content], name), {
      text: () => Promise.resolve(content),
      arrayBuffer: () => Promise.resolve(new TextEncoder().encode(content).buffer),
    });

  it('sends PDFs whole, text cleaned with its lines, and Word files as unreadable', async () => {
    expect(await toPlanFile(file('a.PDF', '%PDF'))).toEqual({
      name: 'a.PDF',
      fileBase64: btoa('%PDF'),
    });
    expect(await toPlanFile(file('a.txt', 'Notice\n3 months\u0000'))).toEqual({
      name: 'a.txt',
      text: 'Notice\n3 months ',
    });
    expect(await toPlanFile(file('a.docx', 'PK'))).toEqual({ name: 'a.docx', text: '' });
  });
});
