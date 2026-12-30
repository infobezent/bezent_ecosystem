import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { getDb, isDatabaseConfigured } from '../../../../db/connection.js';
import { companyAiSettings } from '../../../../db/schema.js';
import { essFixture, seedEssApiFixture } from '../../ess/__tests__/support/essApiFixture.js';

/** The real chain: session → server-resolved employee → registered record → Leave module. */
describe.skipIf(!isDatabaseConfigured)('BEZENT AI own leave balance (MySQL)', () => {
  const app = createApp();
  let headers: Record<string, string>;

  const clearAiSettings = () =>
    getDb()
      .delete(companyAiSettings)
      .where(
        and(
          eq(companyAiSettings.tenantId, essFixture.tenantId),
          eq(companyAiSettings.companyId, essFixture.companyId),
        ),
      );

  beforeAll(async () => {
    const { employeeToken } = await seedEssApiFixture();
    await clearAiSettings();
    await getDb()
      .insert(companyAiSettings)
      .values({
        id: 'ai_leave_record_test',
        tenantId: essFixture.tenantId,
        companyId: essFixture.companyId,
        enabled: true,
        strictLocalOnly: true,
        features: { smartEmployeeImport: false },
      });
    headers = {
      authorization: `Bearer ${employeeToken}`,
      'x-company-id': essFixture.companyId,
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await clearAiSettings();
  });

  it('shows the same balances as the Leave page', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const page = await request(app).get('/api/v1/ess/leave').set(headers);
    const res = await request(app)
      .post('/api/v1/platform/ai/chat')
      .set(headers)
      .send({ message: 'How many leaves do I have left?' });

    expect(page.status).toBe(200);
    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe('records');
    const balances = page.body.data.balances as Array<{
      leaveTypeName: string;
      availableDays: number | null;
    }>;
    expect(balances.length).toBeGreaterThan(0);
    for (const b of balances) {
      expect(res.body.data.reply).toContain(
        b.availableDays === null
          ? `${b.leaveTypeName}: no fixed limit`
          : `${b.leaveTypeName}: ${Math.round(b.availableDays * 100) / 100} day`,
      );
    }
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
