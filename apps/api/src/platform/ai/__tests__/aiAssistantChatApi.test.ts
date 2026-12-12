import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from 'vitest';
import request from 'supertest';
import { and, eq } from 'drizzle-orm';
import { createApp } from '../../../app/server/createApp.js';
import { getDb, isDatabaseConfigured } from '../../../db/connection.js';
import { companyAiSettings } from '../../../db/schema.js';
import { hrmsTestHeaders } from '../../__tests__/support/testSession.js';

/**
 * End to end through the real chain: requirePlatformAuth → requireCompanyContext
 * (access resolved from MySQL) → controller → AiAssistantService. Uses its own
 * synthetic company so its AI settings row never affects other suites.
 */
describe.skipIf(!isDatabaseConfigured)('POST /api/v1/platform/ai/chat (MySQL)', () => {
  const app = createApp();
  const tenantId = 'tenant_ai_chat_01';
  const companyId = 'comp_ai_chat_01';
  let headers: Record<string, string>;

  async function clearAiSettings() {
    await getDb()
      .delete(companyAiSettings)
      .where(
        and(eq(companyAiSettings.tenantId, tenantId), eq(companyAiSettings.companyId, companyId)),
      );
  }

  beforeAll(async () => {
    headers = await hrmsTestHeaders(companyId, tenantId);
    await clearAiSettings();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await clearAiSettings();
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .post('/api/v1/platform/ai/chat')
      .send({ message: 'How do I apply for leave?' });
    expect(res.status).toBe(401);
  });

  it('requires a company context', async () => {
    const res = await request(app)
      .post('/api/v1/platform/ai/chat')
      .set('authorization', headers.authorization!)
      .send({ message: 'How do I apply for leave?' });
    expect(res.status).toBe(400);
  });

  it('explains how to enable AI when the company has not turned it on', async () => {
    const res = await request(app)
      .post('/api/v1/platform/ai/chat')
      .set(headers)
      .send({ message: 'How do I apply for leave?' });

    expect(res.status).toBe(200);
    expect(res.body.data.source).toBe('local');
    expect(res.body.data.reply).toContain('Settings → Workforce → AI & Import');
    expect(res.body.data.suggestedActions).toEqual([
      { label: 'Open AI & Import settings', path: '/hrms/settings?module=workforce&tab=ai-config' },
    ]);
  });

  it('answers in strict local-only mode with zero external calls and HRMS-scoped actions', async () => {
    const put = await request(app)
      .put('/api/v1/platform/ai/settings')
      .set(headers)
      .send({ enabled: true, strictLocalOnly: true, apiKey: 'AIza-should-never-be-used' });
    expect(put.status).toBe(200);

    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await request(app)
      .post('/api/v1/platform/ai/chat')
      .set(headers)
      .send({ message: 'How do I apply for leave?' });

    expect(res.status).toBe(200);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(res.body.data.source).toBe('local');
    const actionPaths = (res.body.data.suggestedActions as Array<{ path: string }>).map(
      (a) => a.path,
    );
    // The HR test operator has HRMS leave rights but no linked employee (no ESS).
    expect(actionPaths).toContain('/hrms/leave/overview');
    expect(actionPaths.some((p) => p.startsWith('/ess/'))).toBe(false);
  });

  it('rejects an empty message', async () => {
    const res = await request(app)
      .post('/api/v1/platform/ai/chat')
      .set(headers)
      .send({ message: '' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
