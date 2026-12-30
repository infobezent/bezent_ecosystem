import { afterEach, describe, expect, it, vi } from 'vitest';
import { AiAssistantService } from '../../../../platform/ai/service/aiAssistant.service.js';
import type { AiSettingsService } from '../../../../platform/ai/service/aiSettings.service.js';
import type { AiCallerScope } from '../../../../platform/ai/types/ai.types.js';
import { asksOwnLeaveBalance, createLeaveBalanceAiRecord } from '../service/leaveAiRecord.js';

const EMPLOYEE: AiCallerScope = { workspaces: ['ess'], permissions: ['ess.leave.view'] };

const balance = (over: object) => ({
  leaveTypeName: 'Casual Leave',
  totalDays: 12,
  usedDays: 4,
  pendingDays: 1,
  availableDays: 7,
  ...over,
});

function setup(cfg: object = {}, balances: object[] = [balance({})]) {
  const getWorkspace = vi.fn().mockResolvedValue({ balances, cycle: { label: '2026' } });
  const settings = {
    resolveRuntimeConfig: vi.fn().mockResolvedValue({
      enabled: true,
      strictLocalOnly: false,
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      apiKey: 'AIza-test-key',
      features: { smartEmployeeImport: true },
      ...cfg,
    }),
  } as unknown as AiSettingsService;
  const service = new AiAssistantService(settings, undefined, () => [
    createLeaveBalanceAiRecord({ getWorkspace }),
  ]);
  const ask = (message: string, scope = EMPLOYEE, employeeId: string | null = 'emp_1') =>
    service.chat('t_1', 'c_1', scope, { message }, employeeId);
  return { ask, getWorkspace };
}

function mockGemini(answer: object) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(
    async () =>
      ({
        ok: true,
        json: async () => ({
          candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }],
        }),
      }) as unknown as Response,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('own leave balance question', () => {
  it.each([
    'How many leaves do I have left?',
    'my leave balance',
    'How do I check my leave balance?',
    'how much casual leave is remaining',
    'comp off balance',
  ])('recognises "%s"', (q) => expect(asksOwnLeaveBalance(q)).toBe(true));

  it.each([
    'How many leaves does Ravi have left?',
    "What is Priya's leave balance?",
    'ரவி leave balance',
    'Can I import leave balances?',
    'team leave balance',
    'How do I apply for leave?',
    'how many days left',
    '',
  ])('leaves "%s" alone', (q) => expect(asksOwnLeaveBalance(q)).toBe(false));
});

describe('BEZENT AI leave balance answer (ADR-029)', () => {
  it('answers from the caller’s own record without calling the model', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const { ask, getWorkspace } = setup();

    const res = await ask('How many leaves do I have left?');

    expect(res).toEqual({
      reply:
        'Your leave balance (2026):\nCasual Leave: 7 days left (4 of 12 used, 1 waiting for approval)',
      source: 'records',
      suggestedActions: [{ label: 'Open my leave', path: '/ess/leave' }],
    });
    expect(getWorkspace).toHaveBeenCalledWith('t_1', 'c_1', 'emp_1');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('answers Tamil questions in Tamil', async () => {
    const res = await setup().ask('enaku evlo leave irukku');
    expect(res.reply).toContain('Casual Leave: 7 days irukku');
  });

  it('reads the balance again every time', async () => {
    const { ask, getWorkspace } = setup();
    await ask('my leave balance');
    await ask('my leave balance');
    expect(getWorkspace).toHaveBeenCalledTimes(2);
  });

  it('describes unlimited, half-day and missing balances', async () => {
    const mixed = setup({}, [
      balance({ availableDays: null, totalDays: null, usedDays: 1 }),
      balance({ leaveTypeName: 'Sick Leave', availableDays: 0.5, pendingDays: 0, usedDays: 11.5 }),
    ]);
    const { reply } = await mixed.ask('my leave balance');
    expect(reply).toContain('Casual Leave: no fixed limit, 1 day used');
    expect(reply).toContain('Sick Leave: 0.5 days left (11.5 of 12 used)');
    expect((await setup({}, []).ask('my leave balance')).reply).toContain('Ask your HR team');
  });

  it('lets the model pick the record, but never shows it the data', async () => {
    const fetchSpy = mockGemini({ reply: '', actionIds: [], recordId: 'my_leave_balance' });
    const { ask, getWorkspace } = setup();

    const first = await ask('do I still have enough leave for a long vacation');
    await ask('do I still have enough leave for a long vacation');

    expect(first.source).toBe('records');
    expect(getWorkspace).toHaveBeenCalledTimes(2);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const sent = String((fetchSpy.mock.calls[0]![1] as RequestInit).body);
    expect(sent).toContain('my_leave_balance');
    expect(sent).not.toContain('Casual Leave');
    expect(sent).not.toContain('emp_1');
  });

  it('ignores a record the model made up', async () => {
    mockGemini({ reply: 'I cannot see that.', actionIds: [], recordId: 'ravi_salary' });
    const { ask, getWorkspace } = setup();
    expect((await ask('what does Ravi earn')).source).toBe('gemini');
    expect(getWorkspace).not.toHaveBeenCalled();
  });

  it('works in strict local-only mode, and not when AI is off', async () => {
    expect((await setup({ strictLocalOnly: true }).ask('my leave balance')).source).toBe('records');
    const off = setup({ enabled: false });
    expect((await off.ask('my leave balance')).source).toBe('local');
    expect(off.getWorkspace).not.toHaveBeenCalled();
  });

  it('needs an employee record and access to the Leave page', async () => {
    const { ask, getWorkspace } = setup({ strictLocalOnly: true });
    await ask('my leave balance', EMPLOYEE, null);
    await ask('my leave balance', { workspaces: ['ess'], permissions: [] });
    await ask('my leave balance', { workspaces: ['hrms'], permissions: ['ess.leave.view'] });
    expect(getWorkspace).not.toHaveBeenCalled();
  });

  it('points to the page when the balance cannot be read', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const { ask, getWorkspace } = setup();
    getWorkspace.mockRejectedValue(new Error('db down'));
    const res = await ask('my leave balance');
    expect(res.source).toBe('local');
    expect(res.reply).not.toContain('db down');
    expect(res.suggestedActions[0]?.path).toBe('/ess/leave');
  });
});
