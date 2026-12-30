import { beforeAll, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../../../app/server/createApp.js';
import { isDatabaseConfigured } from '../../../db/connection.js';
import { hrmsTestHeaders } from '../../__tests__/support/testSession.js';

describe.skipIf(!isDatabaseConfigured)('POST /api/v1/platform/ai/setup-plan (MySQL)', () => {
  const app = createApp();
  let headers: Record<string, string>;
  const post = (body: object) =>
    request(app).post('/api/v1/platform/ai/setup-plan').set(headers).send(body);

  beforeAll(async () => {
    headers = await hrmsTestHeaders('comp_ai_setup_01', 'tenant_ai_setup_01');
  });

  it('requires authentication', async () => {
    const res = await request(app).post('/api/v1/platform/ai/setup-plan').send({ files: [] });
    expect(res.status).toBe(401);
  });

  // The route takes 5 uploads a minute from one person; this file sends 4.
  it('refuses a request without usable files', async () => {
    const tooMany = Array.from({ length: 16 }, (_, i) => ({ name: `${i}.txt`, text: 'x' }));
    for (const files of [undefined, [{ name: 'a.txt' }], tooMany]) {
      const res = await post({ files });
      expect(res.status).toBe(400);
      expect(res.body.error.details.files).toBeTruthy();
    }
  });

  it('reads the current value of every group', async () => {
    const res = await post({
      files: [
        {
          name: 'Policy.txt',
          text: 'Probation is 3 months. The notice period is 45 days.\nGrace period of 20 minutes is allowed.',
        },
      ],
    });
    expect(res.status).toBe(200);
    const groups = res.body.data.groups as { id: string; failed: boolean; lines: unknown[] }[];
    expect(groups.filter((g) => g.failed)).toEqual([]);
    expect(groups.map((g) => g.id)).toEqual([
      'working_hours',
      'attendance_policy',
      'attendance_corrections',
      'comp_off',
      'leave',
      'leave_year',
      'leave_rules',
      'workforce',
      'hiring',
    ]);
    expect(groups.find((g) => g.id === 'workforce')!.lines).toEqual([
      expect.objectContaining({
        settingId: 'defaultProbationDays',
        currentText: '90 days',
        alreadySet: true,
      }),
      expect.objectContaining({
        settingId: 'confirmedNoticeDays',
        currentText: '60 days',
        text: '45 days',
      }),
    ]);
    expect(groups.find((g) => g.id === 'attendance_policy')!.lines).toEqual([
      expect.objectContaining({ settingId: 'graceMinutes', text: '20 minutes' }),
    ]);
  });
});
