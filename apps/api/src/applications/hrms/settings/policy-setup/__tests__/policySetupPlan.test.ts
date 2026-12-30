import { describe, expect, it, vi } from 'vitest';
import type { SetupValue } from '../../../../../platform/ai/setup/aiSetup.js';
import { AiSetupPlanService } from '../../../../../platform/ai/setup/aiSetupPlan.service.js';
import { hrmsSetupCatalog } from '../hrmsSetupCatalog.js';

const SCOPE = { tenantId: 't1', companyId: 'c1' };
const TODAY = '2027-01-04';
const ALL = [...new Set(hrmsSetupCatalog.groups.flatMap((g) => g.anyPermission))];
type Current = Record<string, Record<string, SetupValue>>;

/** The real settings and rules, with the values in use now given by the test. */
function planner(current: Current = {}, failing: string[] = []) {
  return new AiSetupPlanService(() => ({
    ...hrmsSetupCatalog,
    groups: hrmsSetupCatalog.groups.map((g) => ({
      ...g,
      describeTarget: undefined,
      readCurrent: () =>
        failing.includes(g.id)
          ? Promise.reject(new Error('down'))
          : Promise.resolve(current[g.id] ?? {}),
    })),
  }));
}

const build = (
  files: Record<string, string>,
  { current, permissions = ALL }: { current?: Current; permissions?: string[] } = {},
) =>
  planner(current).buildPlan(
    SCOPE,
    { permissions, workspaces: ['hrms'] },
    Object.entries(files).map(([name, text]) => ({ name, text })),
    TODAY,
  );

async function values(text: string) {
  const plan = await build({ 'policy.txt': text });
  return Object.fromEntries(plan.groups.flatMap((g) => g.lines.map((l) => [l.settingId, l.value])));
}

/** Made-up policies, laid out the way a PDF gives them: one table cell a line. */
const HR_MANUAL = [
  '4.1 Hours. Staff report to work at 9:30 am and stay at least 10 hours a day.',
  'That includes a 45-minute lunch and two 15-minute breaks.',
  'The first and third Saturdays are holidays.',
  'Arriving late is allowed 3 times a month, up to 20 minutes each time',
  'Late by 20 minutes to 1 hour',
  'Deduction of one hours pay',
  'Each further half-hour',
  'Deduction of one more hours pay',
  'Late more than 6 times in a month',
  'Deduction of half a days pay',
  'Staff may leave up to 2 hours early, twice a month',
  'A compensatory off must be used within 45 days.',
  'New staff are on probation for 4 months.',
  'After confirmation the notice period is 2 months, or salary in lieu of notice.',
].join('\n');

const LEAVE_POLICY = [
  'Annual leave 21 days in a calendar year',
  'After probation',
  'Maternity leave',
  'As the law requires',
].join('\n');

describe('HRMS settings plan from policies', () => {
  it('reads every rule of an HR manual and a leave policy', async () => {
    expect(await values(`${HR_MANUAL}\n${LEAVE_POLICY}`)).toEqual({
      startTime: '09:30',
      dayHours: 10,
      lunchMinutes: 45,
      breakMinutes: 30,
      saturdayRule: '1st_3rd_off',
      graceMinutes: 20,
      graceTimes: 3,
      lateHourlyDeduction: {
        afterMinutes: 20,
        firstUpToMinutes: 60,
        firstHours: 1,
        stepMinutes: 30,
        stepHours: 1,
      },
      lateCountDeduction: { times: 7, days: 0.5 },
      earlyDeparture: { minutes: 120, times: 2 },
      compOffValidityDays: 45,
      annualDays: 21,
      leaveYear: 'calendar_year',
      annualInProbation: false,
      defaultProbationDays: 120,
      confirmedNoticeDays: 60,
      allowNoticeBuyout: true,
    });
  });

  it('does not read a setting from a rule about something else', async () => {
    expect(
      await values(
        [
          'The office may open on a first or third Saturday instead of the holiday.',
          'Send trip bills within 4 days.',
          'Meetings start on time and last no more than 45 minutes.',
          'Late submission of claims more than 30 days old is refused.',
          'First probation review and 30-day check-in',
          'Employees get 2 days in a year for training.',
          'Travel claims 5 days after return',
        ].join('\n'),
      ),
    ).toEqual({});
  });

  it('shows old and new values, where they came from and what changes pay', async () => {
    const plan = await build(
      { 'Manual.pdf': HR_MANUAL, 'Handbook.pdf': 'Everyone is on probation for 4 months.' },
      { current: { workforce: { defaultProbationDays: 120, confirmedNoticeDays: 30 } } },
    );
    const lines = plan.groups.find((g) => g.id === 'workforce')!.lines;
    expect(lines).toEqual([
      expect.objectContaining({
        settingId: 'defaultProbationDays',
        text: '120 days',
        alreadySet: true,
        sources: [
          expect.objectContaining({ file: 'Manual.pdf' }),
          { file: 'Handbook.pdf', quote: 'Everyone is on probation for 4 months.' },
        ],
      }),
      expect.objectContaining({
        settingId: 'confirmedNoticeDays',
        currentText: '30 days',
        text: '60 days',
        alreadySet: false,
        affectsPay: false,
      }),
      expect.objectContaining({ settingId: 'allowNoticeBuyout', affectsPay: true }),
    ]);
  });

  it('matches a saved deduction whatever the order of its parts', async () => {
    const plan = await build(
      { a: HR_MANUAL },
      { current: { attendance_policy: { lateCountDeduction: { days: 0.5, times: 7 } } } },
    );
    const line = plan.groups
      .find((g) => g.id === 'attendance_policy')!
      .lines.find((l) => l.settingId === 'lateCountDeduction');
    expect(line).toMatchObject({
      alreadySet: true,
      text: "Half a day's pay from the 7th late arrival in a month",
    });
  });

  it('asks instead of choosing when files disagree', async () => {
    const plan = await build({
      'Manual.pdf': 'The notice period is 3 months.',
      'Handbook.pdf': 'The notice period is 60 days.',
    });
    const group = plan.groups.find((g) => g.id === 'workforce')!;
    expect(group.lines).toEqual([]);
    expect(group.questions.find((q) => q.settingId === 'confirmedNoticeDays')).toMatchObject({
      reason: 'files_disagree',
      options: [
        { value: 90, sources: [{ file: 'Manual.pdf' }] },
        { value: 60, sources: [{ file: 'Handbook.pdf' }] },
      ],
    });
  });

  it('asks for what is missing', async () => {
    const asked = async (text: string) =>
      (await build({ a: text })).groups.flatMap((g) => g.questions.map((q) => q.settingId));
    expect(await asked(`${HR_MANUAL}\n${LEAVE_POLICY}`)).toEqual([
      'regularizationDays',
      'maternityDays',
      'carryForwardDays',
      'certificateAfterDays',
      'daysOffInsideLeave',
    ]);
  });

  it('quotes a table label with its value, but not the next section', async () => {
    const plan = await build({
      a: 'Start time\n9:00 am\nSundays and all Saturdays off\n12. Leave',
    });
    expect(plan.groups[0]!.lines.map((l) => l.sources[0]!.quote)).toEqual([
      'Start time | 9:00 am',
      'Sundays and all Saturdays off',
    ]);
  });

  it('names rules BEZENT has no setting for', async () => {
    const plan = await build({
      a: 'Salary is paid on the 2nd working day of each month.\nA referral bonus is paid after six months.',
    });
    expect(plan.unsupported.map((u) => u.label)).toEqual([
      'Salary payment date',
      'Referral reward',
    ]);
  });

  it('leaves out groups the person may not change', async () => {
    const plan = await build(
      { a: `${HR_MANUAL}\n${LEAVE_POLICY}` },
      { permissions: ['hrms.leave.settings.manage'] },
    );
    expect(plan.groups.map((g) => g.id)).toEqual(['leave', 'leave_year', 'leave_rules']);
    expect(plan.notPermitted).toContain('Attendance policy');
  });

  it('keeps the rest of the plan when one group cannot be read', async () => {
    const plan = await planner({}, ['leave']).buildPlan(
      SCOPE,
      { permissions: ALL, workspaces: ['hrms'] },
      [{ name: 'a', text: `${HR_MANUAL}\n${LEAVE_POLICY}` }],
      TODAY,
    );
    expect(plan.groups.find((g) => g.id === 'leave')).toMatchObject({ failed: true, lines: [] });
    expect(plan.groups.find((g) => g.id === 'workforce')!.lines).toHaveLength(3);
  });

  it('says which files could not be read, and never calls out', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const scan = Buffer.from('%PDF-1.4\n%%EOF').toString('base64');
    const caller = { permissions: ALL, workspaces: ['hrms' as const] };
    const plan = await planner().buildPlan(
      SCOPE,
      caller,
      [
        { name: 'scan.pdf', fileBase64: scan },
        { name: 'ok.txt', text: LEAVE_POLICY },
      ],
      TODAY,
    );
    expect(plan.files).toEqual([
      { name: 'scan.pdf', readable: false },
      { name: 'ok.txt', readable: true },
    ]);
    await expect(
      planner().buildPlan(SCOPE, caller, [{ name: 'scan.pdf', fileBase64: scan }], TODAY),
    ).rejects.toThrow('Validation failed');
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});
