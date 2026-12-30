import { beforeEach, describe, expect, it, vi } from 'vitest';
import { BadRequestError } from '../../../app/errors/AppError.js';
import type { AiSetupPlansRepository } from '../repository/aiSetupPlans.repository.js';
import type { SetupCatalog, SetupChanges, SetupGroup, SetupValue } from '../setup/aiSetup.js';
import {
  AiSetupApplyService,
  type ApplyGroupResult,
  type PlanApproval,
  type SetupCaller,
} from '../setup/aiSetupApply.service.js';
import { AiSetupPlanService, type SetupPlan } from '../setup/aiSetupPlan.service.js';

const CALLER: SetupCaller = {
  tenantId: 't1',
  companyId: 'c1',
  userId: 'u1',
  email: 'hr@example.com',
  access: { permissions: ['hr.manage'], workspaces: ['hrms'] },
};
const finds = (word: string, value: SetupValue) => (lines: readonly string[], i: number) =>
  lines[i]!.includes(word) ? value : null;

/** Settings kept in memory, so a test can change them behind the plan's back. */
let stored: Record<string, SetupValue | null>;
let applied: { group: string; changes: SetupChanges; date: string }[];
let fail: Error | null;

const group = (over: Partial<SetupGroup> & Pick<SetupGroup, 'id' | 'settings'>): SetupGroup => ({
  label: over.id,
  pagePath: '/hrms/settings',
  anyPermission: ['hr.manage'],
  applies: 'at_once',
  readCurrent: () => Promise.resolve({ ...stored }),
  apply: (_scope, _actor, changes, date) => {
    applied.push({ group: over.id, changes, date });
    if (over.id === 'dated' && fail) return Promise.reject(fail);
    Object.assign(stored, changes);
    return Promise.resolve();
  },
  ...over,
});
let catalog: SetupCatalog;

function setup() {
  const rows = new Map<
    string,
    { status: string; plan: SetupPlan; results: ApplyGroupResult[] | null }
  >();
  const repo = {
    companyTimeZone: () => Promise.resolve('Asia/Kolkata'),
    create: (_owner: unknown, plan: SetupPlan) => {
      rows.set('p1', { status: 'ready', plan, results: null });
      return Promise.resolve('p1');
    },
    find: (_owner: unknown, id: string) =>
      Promise.resolve(rows.has(id) ? { id, ...structuredClone(rows.get(id)!) } : null),
    claim: (_o: unknown, id: string, from: string, to: string, results: ApplyGroupResult[]) => {
      const row = rows.get(id)!;
      if (row.status !== from) return Promise.resolve(false);
      Object.assign(row, { status: to, results: structuredClone(results) });
      return Promise.resolve(true);
    },
    saveResults: (id: string, results: ApplyGroupResult[], status?: string) => {
      const row = rows.get(id)!;
      row.results = structuredClone(results);
      if (status) row.status = status;
      return Promise.resolve();
    },
  } as unknown as AiSetupPlansRepository;
  const audit = { logEvent: vi.fn().mockResolvedValue(undefined) };
  const service = new AiSetupApplyService(
    new AiSetupPlanService(() => catalog),
    repo,
    () => catalog,
    audit,
  );
  const settled = async () => {
    await vi.waitFor(() => expect(rows.get('p1')!.status).toBe('applied'));
    return Object.fromEntries(
      rows.get('p1')!.results!.flatMap((g) => g.settings.map((s) => [s.settingId, s])),
    );
  };
  return { service, audit, settled, rows };
}

const POLICY = [{ name: 'policy.txt', text: 'Notice rule\nBuyout rule\nGrace rule\n' }];
const TOMORROW = new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10);
const all: PlanApproval = {
  settingIds: ['notice', 'buyout', 'grace'],
  answers: { carry: { value: 5 }, offs: { option: 1 } },
  payApproved: true,
  startDate: TOMORROW,
};

beforeEach(() => {
  stored = { notice: 30, buyout: false, grace: 15, carry: null, offs: 'a' };
  applied = [];
  fail = null;
  catalog = {
    unsupported: [],
    groups: [
      group({
        id: 'dated',
        applies: 'from_a_date',
        settings: [{ id: 'grace', label: 'Grace', read: finds('grace', 10) }],
      }),
      group({
        id: 'now',
        settings: [
          { id: 'notice', label: 'Notice', read: finds('notice', 60) },
          { id: 'buyout', label: 'Buyout', affectsPay: true, read: finds('buyout', true) },
          {
            id: 'carry',
            label: 'Carry',
            question: { text: 'How many?', answer: { type: 'number', min: 0, max: 30 } },
          },
          {
            id: 'offs',
            label: 'Offs',
            question: {
              text: 'Which?',
              options: [
                { value: 'a', label: 'A' },
                { value: 'b', label: 'B' },
              ],
            },
          },
        ],
      }),
    ],
  };
});

describe('AiSetupApplyService', () => {
  it('saves the approved lines and answers, each group on its date', async () => {
    const { service, audit, settled } = setup();
    const plan = await service.createPlan(CALLER, POLICY);
    const started = await service.approve(CALLER, plan.id, all);
    expect(started.status).toBe('applying');
    expect(started.results!.flatMap((g) => g.settings.map((s) => s.status))).toEqual(
      Array(5).fill('waiting'),
    );
    const results = await settled();
    expect(applied).toEqual([
      { group: 'dated', changes: { grace: 10 }, date: TOMORROW },
      {
        group: 'now',
        changes: { notice: 60, buyout: true, carry: 5, offs: 'b' },
        date: plan.today,
      },
    ]);
    expect(Object.values(results).map((s) => s.status)).toEqual(Array(5).fill('saved'));
    expect(audit.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'ai_setup_plan_applied', actorUserId: 'u1' }),
    );
    // Approving again saves nothing twice.
    await expect(service.approve(CALLER, plan.id, all)).rejects.toThrow('already approved');
    expect(applied).toHaveLength(2);
  });

  it('leaves out what was not ticked or answered', async () => {
    const { service, settled } = setup();
    const { id } = await service.createPlan(CALLER, POLICY);
    await service.approve(CALLER, id, {
      settingIds: ['notice'],
      answers: {},
      payApproved: false,
      startDate: null,
    });
    await settled();
    expect(applied.map((a) => a.changes)).toEqual([{ notice: 60 }]);
  });

  it('refuses an approval that is not complete or not from this plan', async () => {
    const { service } = setup();
    const { id } = await service.createPlan(CALLER, POLICY);
    const refused = async (over: Partial<PlanApproval>, field: string) =>
      expect(service.approve(CALLER, id, { ...all, ...over })).rejects.toMatchObject({
        details: { [field]: expect.any(String) as string },
      });
    await refused({ payApproved: false }, 'payApproved');
    await refused({ startDate: null }, 'startDate');
    await refused({ startDate: '2020-01-01' }, 'startDate');
    await refused({ settingIds: ['salary'] }, 'settingIds');
    await refused({ settingIds: [], answers: {} }, 'settingIds');
    await refused({ answers: { carry: { value: 31 } } }, 'answers');
    await refused({ answers: { carry: { option: 0 } } }, 'answers');
    await refused({ answers: { offs: { option: 7 } } }, 'answers');
    await refused({ answers: { notice: { value: 5 } } }, 'settingIds');
    expect(applied).toEqual([]);
  });

  it('carries on after a failure, says why, and retries only that part', async () => {
    const { service, settled, rows } = setup();
    const { id } = await service.createPlan(CALLER, POLICY);
    fail = new BadRequestError('There is an unfinished draft.');
    await service.approve(CALLER, id, all);
    expect(await settled()).toMatchObject({
      grace: { status: 'failed' },
      notice: { status: 'saved' },
    });
    expect(rows.get(id)!.results![0]!.message).toBe('There is an unfinished draft.');

    fail = null;
    applied = [];
    await service.retry(CALLER, id);
    expect(await settled()).toMatchObject({ grace: { status: 'saved' } });
    expect(applied.map((a) => a.group)).toEqual(['dated']);
    await expect(service.retry(CALLER, id)).rejects.toThrow('nothing left');
  });

  it('does not show an unexpected error', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { service, settled, rows } = setup();
    const { id } = await service.createPlan(CALLER, POLICY);
    fail = new Error('ER_ACCESS_DENIED root@localhost');
    await service.approve(CALLER, id, all);
    await settled();
    expect(rows.get(id)!.results![0]!.message).toMatch(/^Something went wrong/);
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });

  it('does not overwrite a setting changed after the plan was made', async () => {
    const { service, settled } = setup();
    const { id } = await service.createPlan(CALLER, POLICY);
    stored.notice = 45;
    await service.approve(CALLER, id, all);
    expect((await settled()).notice).toMatchObject({ status: 'changed', oldText: '45' });
    expect(stored).toMatchObject({ notice: 45, carry: 5 });
    // Shown with its new value, HR can still choose the plan's value.
    await service.retry(CALLER, id);
    expect((await settled()).notice).toMatchObject({ status: 'saved', oldValue: 45 });
    expect(stored.notice).toBe(60);
  });

  it('reports a value that did not take effect', async () => {
    const { service, settled } = setup();
    catalog.groups[1]!.apply = () => Promise.resolve();
    const { id } = await service.createPlan(CALLER, POLICY);
    await service.approve(CALLER, id, all);
    expect((await settled()).notice).toMatchObject({ status: 'failed' });
  });

  it('undoes what it saved, but not a change made since', async () => {
    const { service, settled } = setup();
    const { id } = await service.createPlan(CALLER, POLICY);
    await service.approve(CALLER, id, all);
    await settled();
    stored.notice = 90;
    await service.undo(CALLER, id);
    expect(await settled()).toMatchObject({
      notice: { status: 'kept' },
      grace: { status: 'undone' },
      carry: { status: 'undone' },
    });
    expect(stored).toEqual({ notice: 90, buyout: false, grace: 15, carry: null, offs: 'a' });
    expect(applied.at(-1)!.group).toBe('now');
    await expect(service.undo(CALLER, id)).rejects.toThrow('nothing to undo');
  });

  it('checks permission again when saving', async () => {
    const { service, settled, rows } = setup();
    const { id } = await service.createPlan(CALLER, POLICY);
    await service.approve(
      { ...CALLER, access: { permissions: [], workspaces: ['hrms'] } },
      id,
      all,
    );
    expect((await settled()).notice).toMatchObject({ status: 'failed' });
    expect(rows.get(id)!.results![0]!.message).toContain('permission');
    expect(applied).toEqual([]);
  });
});
