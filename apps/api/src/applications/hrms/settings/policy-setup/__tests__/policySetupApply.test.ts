import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../../../app/server/createApp.js';
import { isDatabaseConfigured } from '../../../../../db/connection.js';
import type { SetupPlanView } from '../../../../../platform/ai/setup/aiSetupApply.service.js';
import {
  hrmsTestHeaders,
  hrmsTestHeadersForUser,
} from '../../../../../platform/__tests__/support/testSession.js';
import { attendanceCompOffService } from '../../../attendance/service/attendanceCompOff.service.js';
import { attendanceSettingsService } from '../../../attendance/service/attendanceSettings.service.js';
import { leavePoliciesService } from '../../../leave/service/leavePolicies.service.js';
import { compOffPolicyOn } from '../policySetupApply.js';

/** Made-up policies that set something in every group. */
const FILES = [
  {
    name: 'Manual.txt',
    text: [
      'Staff report to work at 9:30 am and stay at least 10 hours a day.',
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
      'New staff are on probation for 4 months.',
      'After confirmation the notice period is 2 months, or salary in lieu of notice.',
    ].join('\n'),
  },
  { name: 'Leave.txt', text: 'Annual leave 21 days in a calendar year\nAfter probation' },
];

const day = (offset: number) =>
  new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10);

describe.skipIf(!isDatabaseConfigured)('Applying a settings plan (MySQL)', () => {
  const app = createApp();
  // Applying changes the company for good, so every run gets a new one.
  const run = Date.now().toString(36);
  const scope = { tenantId: `t_setup_${run}`, companyId: `c_setup_${run}` };
  let headers: Record<string, string>;

  const url = '/api/v1/platform/ai/setup-plan';
  const post = (path: string, body: object = {}) =>
    request(app).post(`${url}${path}`).set(headers).send(body);
  const makePlan = async () => (await post('', { files: FILES })).body.data as SetupPlanView;

  async function finished(id: string): Promise<SetupPlanView> {
    for (;;) {
      const res = await request(app).get(`${url}/${id}`).set(headers);
      const view = res.body.data as SetupPlanView;
      if (view.status === 'applied') return view;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  const outcome = (view: SetupPlanView) =>
    Object.fromEntries(view.results!.map((g) => [g.id, g.message ?? g.settings[0]!.status]));
  const current = (view: SetupPlanView) =>
    Object.assign({}, ...view.groups.map((g) => g.current)) as Record<string, unknown>;

  beforeAll(async () => {
    headers = await hrmsTestHeaders(scope.companyId, scope.tenantId);
  });

  it('applies the whole plan, and undo gives back every old value', async () => {
    const plan = await makePlan();
    const before = current(plan);
    const startDate = day(10);
    const res = await post(`/${plan.id}/approve`, {
      settingIds: plan.groups.flatMap((g) =>
        g.lines.filter((l) => !l.alreadySet).map((l) => l.settingId),
      ),
      answers: {
        regularizationDays: { value: 4 },
        maternityDays: { value: 100 },
        carryForwardDays: { value: 6 },
        certificateAfterDays: { value: 3 },
        daysOffInsideLeave: { option: 1 },
      },
      payApproved: true,
      startDate,
    });
    expect(res.status).toBe(202);
    const done = await finished(plan.id);
    expect(outcome(done)).toEqual({
      working_hours: 'saved',
      attendance_policy: 'saved',
      attendance_corrections: 'saved',
      leave: 'saved',
      leave_rules: 'saved',
      workforce: 'saved',
    });

    // The dated policies are copies that wait for their day; today's stay in use.
    const on = (date: string) =>
      attendanceSettingsService
        .resolveEffectivePolicy(scope.tenantId, scope.companyId, undefined, undefined, date)
        .then((r) => r.policy);
    expect(await on(day(0))).toMatchObject({ gracePeriodMinutes: 15 });
    expect(await on(startDate)).toMatchObject({
      gracePeriodMinutes: 20,
      version: 2,
      penaltyRules: { enabled: true, lateMarksThreshold: 7, monthlyGraceAllowanceCount: 3 },
    });
    const { items } = await leavePoliciesService.listLeavePolicies(
      scope.tenantId,
      scope.companyId,
      { limit: 100 },
    );
    expect(items.map((p) => [p.status, p.effectiveFrom, p.effectiveTo]).sort()).toEqual([
      ['active', '2000-01-01', day(9)],
      ['scheduled', startDate, null],
    ]);
    expect(items.find((p) => p.status === 'scheduled')!.entitlements).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ leaveTypeCode: 'AL', annualQuota: 21 }),
        expect.objectContaining({ leaveTypeCode: 'CL', annualQuota: 6 }),
        expect.objectContaining({ leaveTypeCode: 'ML', annualQuota: 100 }),
      ]),
    );

    expect((await post(`/${plan.id}/undo`)).status).toBe(202);
    expect(outcome(await finished(plan.id))).toEqual({
      working_hours: 'undone',
      attendance_policy: 'undone',
      attendance_corrections: 'undone',
      leave: 'undone',
      leave_rules: 'undone',
      workforce: 'undone',
    });
    expect(current(await makePlan())).toEqual(before);
    expect(before).toMatchObject({ annualDays: 18, startTime: '09:00', graceMinutes: 15 });
    expect(await on(startDate)).toMatchObject({ gracePeriodMinutes: 15, version: 3 });
  }, 60_000);

  it('starts today when asked, and undoes that too', async () => {
    const plan = await makePlan();
    const { tenantId, companyId } = scope;
    // The plan above left versions that start later, which a change from today must not hide.
    await post(`/${plan.id}/approve`, {
      settingIds: ['annualDays', 'graceMinutes'],
      answers: {},
      payApproved: false,
      startDate: plan.today,
    });
    const blocked = await finished(plan.id);
    expect(outcome(blocked)).toEqual({
      attendance_policy: expect.stringContaining('already starts on') as string,
      leave: expect.stringContaining('already starts on') as string,
    });
    const { items } = await leavePoliciesService.listLeavePolicies(tenantId, companyId, {
      status: 'scheduled',
    });
    await leavePoliciesService.changeStatus(tenantId, companyId, items[0]!.id, 'u', 'archived');
    await post(`/${plan.id}/retry`);
    const retried = await finished(plan.id);
    expect(outcome(retried).leave).toBe('saved');
    await post(`/${plan.id}/undo`);
    expect(outcome(await finished(plan.id)).leave).toBe('undone');
    expect(current(await makePlan()).annualDays).toBe(18);
  }, 60_000);

  it('replaces the compensatory off policy on the same day, and undoes it', async () => {
    const own = { tenantId: `t_comp_${run}`, companyId: `c_comp_${run}` };
    // Another person, because each may make only a few plans a minute.
    const ownHeaders = await hrmsTestHeadersForUser('setupcomp', own.companyId, own.tenantId);
    await attendanceCompOffService.createPolicy(own.tenantId, own.companyId, {
      policyName: 'Comp off',
      effectiveFrom: '2020-01-01',
      validityDays: 90,
    });
    const send = (path: string, body: object = {}) =>
      request(app).post(`${url}${path}`).set(ownHeaders).send(body);
    const settled = async (id: string) => {
      for (;;) {
        const view = (await request(app).get(`${url}/${id}`).set(ownHeaders)).body
          .data as SetupPlanView;
        if (view.status === 'applied') return outcome(view);
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    };
    const files = [
      { name: 'Comp.txt', text: 'Compensatory off must be used within 45 days of being earned.' },
    ];
    const plan = (await send('', { files })).body.data as SetupPlanView;
    expect(current(plan)).toMatchObject({ compOffValidityDays: 90 });
    const validity = async () => (await compOffPolicyOn(own, plan.today))?.validityDays;
    await send(`/${plan.id}/approve`, {
      settingIds: ['compOffValidityDays'],
      answers: {},
      payApproved: false,
      startDate: plan.today,
    });
    expect(await settled(plan.id)).toEqual({ comp_off: 'saved' });
    expect(await validity()).toBe(45);
    // Undo starts on the same day, so only its higher version puts it in front.
    await send(`/${plan.id}/undo`);
    expect(await settled(plan.id)).toEqual({ comp_off: 'undone' });
    expect(await validity()).toBe(90);
  }, 60_000);

  it('keeps a plan to the person who made it', async () => {
    const last = await request(app).get(`${url}/last`).set(headers);
    expect(last.body.data).toMatchObject({ status: 'applied' });
    const plan = await makePlan();
    const other = await hrmsTestHeadersForUser('setupother', scope.companyId, scope.tenantId);
    const res = await request(app).get(`${url}/${plan.id}`).set(other);
    expect(res.status).toBe(404);
    const none = await request(app).get(`${url}/last`).set(other);
    expect(none.body.data).toBeNull();
    const bad = await post(`/${plan.id}/approve`, { settingIds: 'all' });
    expect(bad.status).toBe(400);
  });
});
