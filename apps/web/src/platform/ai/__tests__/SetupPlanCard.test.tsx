// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SetupPlanCard } from '../SetupPlanCard';
import * as api from '../aiAssistantApi';
import type { SetupPlan, SetupPlanGroup, SetupPlanGroupResult } from '../aiAssistantApi';
import { toPlanFile } from '../policyFiles';

const group = (over: Partial<SetupPlanGroup>): SetupPlanGroup => ({
  id: 'workforce',
  label: 'Probation and notice',
  pagePath: '/hrms/settings?module=workforce',
  applies: 'at_once',
  target: null,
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
let plans = 0;
/** Every plan has its own id, as from the server. */
const plan = (over: Partial<SetupPlan>): SetupPlan => ({
  id: `p${++plans}`,
  status: 'ready',
  today: '2027-01-04',
  results: null,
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
  act(() =>
    root.render(<SetupPlanCard key={value.id} plan={value} {...{ onNavigate, onDismiss }} />),
  );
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
    expect(host.textContent).toContain('From 1 policy. Check it, then approve once.');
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
                answer: { type: 'number', min: 0, max: 30 },
              },
            ],
          }),
        ],
      }),
    );
    expect(host.textContent).toContain('Notice after confirmation: Which one is right?');
    expect(host.textContent).toContain('30 daysHandbook');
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

describe('approving a plan', () => {
  const button = (text: string) =>
    [...host.querySelectorAll('button')].find((b) => b.textContent?.startsWith(text))!;
  const tick = (label: string) =>
    act(() =>
      [...host.querySelectorAll<HTMLInputElement>('input[type=checkbox]')]
        .find((i) => (i.getAttribute('aria-label') ?? i.closest('label')!.textContent) === label)!
        .click(),
    );
  const type = (label: string, value: string) =>
    act(() => {
      const input = host.querySelector<HTMLInputElement>(`input[aria-label="${label}"]`)!;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  const flush = (ms = 0) => act(() => vi.advanceTimersByTimeAsync(ms));

  const question = {
    settingId: 'carry',
    label: 'Carry forward',
    text: 'How many days carry over?',
    reason: 'missing' as const,
    options: [],
    answer: { type: 'number' as const, min: 0, max: 30 },
    currentText: '0 days',
    affectsPay: false,
  };
  const offs = {
    ...question,
    settingId: 'offs',
    text: 'Do days off count?',
    answer: undefined,
    options: [
      { text: 'No', sources: [] },
      { text: 'Yes', sources: [] },
    ],
  };
  const ready = () =>
    plan({
      groups: [
        group({
          lines: [
            line,
            { ...line, settingId: 'probation', label: 'Probation' },
            { ...line, settingId: 'buyout', label: 'Buyout', affectsPay: true },
          ],
          questions: [question, offs],
        }),
      ],
    });
  const result = (
    status: SetupPlanGroupResult['settings'][number]['status'],
    message: string | null = null,
  ): SetupPlanGroupResult => ({
    id: 'workforce',
    label: 'Probation and notice',
    pagePath: '/hrms/settings?module=workforce',
    startDate: null,
    settings: [
      { settingId: 'notice', label: 'Notice', text: '90 days', oldText: '60 days', status },
    ],
    message,
  });

  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('sends only what is ticked and answered, and pay changes with their own tick', async () => {
    const value = ready();
    const approve = vi
      .spyOn(api, 'approveSetupPlan')
      .mockResolvedValue({ ...value, status: 'applied', results: [result('saved')] });
    show(value);
    expect(button('Approve').textContent).toBe('Approve and save 2');
    expect(host.textContent).toContain('2 questions not answered');
    tick('Save Probation');
    tick('Also save 1 change that affects pay');
    openTile('To decide');
    type('How many days carry over?', '99');
    expect(host.textContent).toContain('Enter a number from 0 to 30.');
    expect(button('Approve').disabled).toBe(true);
    type('How many days carry over?', '5');
    click('Yes');
    expect(host.textContent).not.toContain('not answered');
    act(() => button('Approve').click());
    await flush();
    expect(approve).toHaveBeenCalledWith(value.id, {
      settingIds: ['notice', 'buyout'],
      answers: { carry: { value: 5 }, offs: { option: 1 } },
      payApproved: true,
      startDate: null,
    });
    expect(host.textContent).toContain('The setting is saved');
  });

  it('asks for a start date before a dated policy is approved', async () => {
    const approve = vi.spyOn(api, 'approveSetupPlan');
    show(plan({ groups: [group({ applies: 'from_a_date', lines: [line] })] }));
    act(() => button('Approve').click());
    await flush();
    expect(approve).not.toHaveBeenCalled();
    expect(host.textContent).toContain('Choose a start date.');
  });

  it('shows an approval the server refused, and keeps the choices', async () => {
    vi.spyOn(api, 'approveSetupPlan').mockRejectedValue(new Error('Choose a start date.'));
    show(ready());
    tick('Save Probation');
    act(() => button('Approve').click());
    await flush();
    expect(host.textContent).toContain('Choose a start date.');
    expect(button('Approve').textContent).toBe('Approve and save 1');
  });

  it('follows the work until it is done, also after a lost connection', async () => {
    const value = plan({ status: 'applying', results: [result('waiting')] });
    const get = vi
      .spyOn(api, 'getSetupPlan')
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue({ ...value, status: 'applied', results: [result('saved')] });
    show(value);
    expect(host.textContent).toContain('Saving your settings');
    await flush(1000);
    await flush(5000);
    expect(host.textContent).toContain('The setting is saved');
    await flush(10_000);
    expect(get).toHaveBeenCalledTimes(2);
  });

  it('says why something was not saved, and tries again', async () => {
    const value = plan({
      status: 'applied',
      results: [
        result('failed', 'There is an unfinished draft.'),
        { ...result('changed'), id: 'leave', label: 'Leave days' },
      ],
    });
    const retry = vi.spyOn(api, 'retrySetupPlan').mockResolvedValue({
      ...value,
      results: [result('saved'), { ...result('saved'), id: 'leave' }],
    });
    show(value);
    expect(host.textContent).toContain('0 of 2 settings saved');
    expect(host.textContent).toContain('There is an unfinished draft.');
    expect(host.textContent).toContain('Not saved. Someone changed it to 60 days');
    expect(button('Undo')).toBeUndefined();
    click('Try again');
    await flush();
    expect(retry).toHaveBeenCalledWith(value.id);
    expect(host.textContent).toContain('All 2 settings are saved');
  });

  it('does not call settings saved when an undo left newer changes alone', () => {
    show(plan({ status: 'applied', results: [result('kept')] }));
    expect(host.textContent).toContain('Nothing was put back');
    expect(host.textContent).toContain('Changed since, so left alone');
    expect(button('Undo')).toBeUndefined();
  });

  it('undoes after asking once more', async () => {
    const value = plan({ status: 'applied', results: [result('saved')] });
    const undo = vi
      .spyOn(api, 'undoSetupPlan')
      .mockResolvedValue({ ...value, results: [result('undone')] });
    show(value);
    click('Undo');
    expect(undo).not.toHaveBeenCalled();
    click('Keep them');
    click('Undo');
    click('Put back');
    await flush();
    expect(undo).toHaveBeenCalledOnce();
    expect(host.textContent).toContain('The old settings are back');
    expect(host.textContent).toContain('60 dayswas 90 days');
    expect(button('Undo')).toBeUndefined();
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
