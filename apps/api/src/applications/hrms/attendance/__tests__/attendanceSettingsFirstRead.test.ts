import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { eq } from 'drizzle-orm';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import {
  attendanceGeneralSettings,
  attendancePayrollSettings,
  attendancePolicies,
  attendanceRegularizationSettings,
  attendanceSecuritySettings,
  companies,
} from '../../../../db/schema.js';
import { AttendanceSettingsService } from '../service/attendanceSettings.service.js';

/**
 * Audit ATT-07: a company's attendance settings are created on first read. When
 * several first reads ran at once, most failed with 500 (duplicate key on the
 * company's settings row) and each created its own default company policy.
 *
 * Uses a company created for this suite, so every read really is a first read.
 */
describe.skipIf(!isDatabaseConfigured)('Attendance settings first read under concurrency', () => {
  const tenantId = 'tenant_demo_01';
  const companyId = 'comp_att_first_read_test';
  const service = new AttendanceSettingsService();
  const settingsTables = [
    attendanceGeneralSettings,
    attendanceRegularizationSettings,
    attendanceSecuritySettings,
    attendancePayrollSettings,
  ] as const;

  const removeCompanyRows = async () => {
    const db = getDb();
    for (const table of settingsTables) {
      await db.delete(table).where(eq(table.companyId, companyId));
    }
    await db.delete(attendancePolicies).where(eq(attendancePolicies.companyId, companyId));
  };

  beforeAll(async () => {
    await getDb()
      .insert(companies)
      .values({ id: companyId, tenantId, name: 'Attendance First Read Test', code: 'AFRT' })
      .onDuplicateKeyUpdate({ set: { status: 'active' } });
    await removeCompanyRows();
  });

  afterAll(async () => {
    await removeCompanyRows();
    await getDb().delete(companies).where(eq(companies.id, companyId));
  });

  it('creates each settings record once when first reads run at the same time', async () => {
    const reads = await Promise.allSettled(
      Array.from({ length: 6 }).flatMap(() => [
        service.getGeneralSettings(tenantId, companyId),
        service.getRegularizationSettings(tenantId, companyId),
        service.getSecuritySettings(tenantId, companyId),
        service.getPayrollSettings(tenantId, companyId),
      ]),
    );

    expect(reads.filter((r) => r.status === 'rejected')).toEqual([]);
    for (const table of settingsTables) {
      const rows = await getDb().select().from(table).where(eq(table.companyId, companyId));
      expect(rows).toHaveLength(1);
    }
  });

  it('creates one default company policy when first resolutions run at the same time', async () => {
    const results = await Promise.all(
      Array.from({ length: 6 }).map(() =>
        service.resolveEffectivePolicy(tenantId, companyId, undefined, undefined, '2026-12-01'),
      ),
    );

    expect(new Set(results.map((r) => r.policy.id)).size).toBe(1);
    const rows = await getDb()
      .select()
      .from(attendancePolicies)
      .where(eq(attendancePolicies.companyId, companyId));
    expect(rows).toHaveLength(1);
    expect(rows[0]!.status).toBe('published');
    expect(rows[0]!.scope).toBe('company');
  });
});
