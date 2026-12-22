import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { AiPolicyParserService } from '../service/aiPolicyParser.service.js';
import type { AiSettingsService } from '../service/aiSettings.service.js';

function createStubSettings(
  runtimeConfig: {
    enabled: boolean;
    strictLocalOnly: boolean;
    model: string;
    apiKey: string | null;
  } | null,
): AiSettingsService {
  return {
    resolveRuntimeConfig: vi.fn().mockResolvedValue(runtimeConfig),
  } as unknown as AiSettingsService;
}

describe('AiPolicyParserService', () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('extracts multi-module settings locally when strictLocalOnly is true (no external fetch)', async () => {
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const service = new AiPolicyParserService(
      createStubSettings({
        enabled: true,
        strictLocalOnly: true,
        model: 'gemini-3.8-flash',
        apiKey: 'secret-key',
      }),
    );

    const result = await service.parsePolicy('t_1', 'c_1', {
      policyText: [
        'Hiring Policy: Requisition SLA is 30 days. Interview feedback SLA is 24 hours.',
        'Attendance Policy: Full day requires 8 hours, half day 4 hours, grace period 15 minutes, regularization within 7 days.',
        'Leave Policy: Maximum carry forward 10 days. Sandwich rule applies.',
        'Workforce Policy: Probation period is 90 days. Notice period is 60 days.',
      ].join('\n'),
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.source).toBe('local');
    expect(result.modules?.map((m) => m.module)).toEqual(
      expect.arrayContaining(['attendance', 'workforce', 'leave', 'hiring']),
    );

    const hiringMod = result.modules?.find((m) => m.module === 'hiring');
    expect(hiringMod?.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'requisitionSlaDays', value: 30 }),
        expect.objectContaining({ key: 'interviewFeedbackSlaHours', value: 24 }),
      ]),
    );

    const attMod = result.modules?.find((m) => m.module === 'attendance');
    expect(attMod?.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'fullDayThresholdHours', value: 8 }),
        expect.objectContaining({ key: 'halfDayThresholdHours', value: 4 }),
        expect.objectContaining({ key: 'gracePeriodMinutes', value: 15 }),
        expect.objectContaining({ key: 'regularizationWindowDays', value: 7 }),
      ]),
    );

    const wfMod = result.modules?.find((m) => m.module === 'workforce');
    expect(wfMod?.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'defaultProbationDays', value: 90 }),
        expect.objectContaining({ key: 'confirmedNoticeDays', value: 60 }),
      ]),
    );
  });

  it('scopes local extraction to targetModule when specified', async () => {
    const service = new AiPolicyParserService(createStubSettings(null));

    const result = await service.parsePolicy('t_1', 'c_1', {
      targetModule: 'hiring',
      policyText:
        'Requisition SLA is 45 days. Probation period is 90 days. Full day requires 8 hours.',
    });

    expect(result.source).toBe('local');
    expect(result.module).toBe('hiring');
    expect(result.modules).toHaveLength(1);
    expect(result.modules?.[0]?.module).toBe('hiring');
  });

  it('returns empty changes with helpful summary when no numeric/rule settings match', async () => {
    const service = new AiPolicyParserService(createStubSettings(null));

    const result = await service.parsePolicy('t_1', 'c_1', {
      policyText: 'Welcome to our company! Please be respectful and collaborative.',
    });

    expect(result.source).toBe('local');
    expect(result.changes).toEqual([]);
    expect(result.modules).toEqual([]);
    expect(result.summary).toContain('No matching numeric/rule settings found');
  });

  it('uses Gemini response when enabled and clamps/validates extracted fields', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            finishReason: 'STOP',
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    summary: 'Parsed HR policy via Gemini',
                    modules: [
                      {
                        module: 'hiring',
                        summary: 'Hiring SLAs',
                        changes: [
                          { key: 'requisitionSlaDays', value: 999, reason: 'Clamped to max 365' },
                          { key: 'unknownKey', value: 123, reason: 'Should be dropped' },
                        ],
                      },
                      {
                        module: 'workforce',
                        summary: 'Workforce rules',
                        changes: [
                          { key: 'confirmationMode', value: 'auto_confirm', reason: 'Explicit' },
                          { key: 'confirmationMode', value: 'invalid_enum', reason: 'Dropped' },
                        ],
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    });
    globalThis.fetch = fetchMock as unknown as typeof fetch;

    const service = new AiPolicyParserService(
      createStubSettings({
        enabled: true,
        strictLocalOnly: false,
        model: 'gemini-3.8-flash',
        apiKey: 'test-gemini-key',
      }),
    );

    const result = await service.parsePolicy('t_1', 'c_1', {
      policyText: 'Hiring requisition SLA 999 days. Confirmation mode auto_confirm.',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(result.source).toBe('gemini');
    expect(result.modules).toHaveLength(2);
    expect(result.modules?.[0]?.changes).toEqual([
      expect.objectContaining({ key: 'requisitionSlaDays', value: 365 }),
    ]);
    expect(result.modules?.[1]?.changes).toEqual([
      expect.objectContaining({ key: 'confirmationMode', value: 'auto_confirm' }),
    ]);
  });

  it('falls back to local extraction when Gemini returns non-OK or invalid JSON', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
    }) as unknown as typeof fetch;

    const service = new AiPolicyParserService(
      createStubSettings({
        enabled: true,
        strictLocalOnly: false,
        model: 'gemini-3.8-flash',
        apiKey: 'test-gemini-key',
      }),
    );

    const result = await service.parsePolicy('t_1', 'c_1', {
      policyText: 'Attendance grace period is 10 minutes.',
    });

    expect(result.source).toBe('local');
    expect(result.module).toBe('attendance');
    expect(result.changes).toEqual(
      expect.arrayContaining([expect.objectContaining({ key: 'gracePeriodMinutes', value: 10 })]),
    );
  });

  it('extracts text from uncompressed PDF literal streams in fileBase64', async () => {
    const service = new AiPolicyParserService(createStubSettings(null));
    const fakePdf =
      '%PDF-1.4\n1 0 obj\n<< /Length 44 >>\nstream\nBT (Probation period is 120 days) Tj ET\nendstream\nendobj\n%%EOF';
    const fileBase64 = Buffer.from(fakePdf, 'latin1').toString('base64');

    const result = await service.parsePolicy('t_1', 'c_1', {
      policyText: 'Uploaded PDF',
      fileBase64,
      fileName: 'hr-policy.pdf',
    });

    expect(result.source).toBe('local');
    expect(result.modules?.some((m) => m.module === 'workforce')).toBe(true);
    const wf = result.modules?.find((m) => m.module === 'workforce');
    expect(wf?.changes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: 'defaultProbationDays', value: 120 }),
      ]),
    );
  });

  it('reads common leave rule wording without Gemini', async () => {
    const service = new AiPolicyParserService(createStubSettings(null));
    const read = async (policyText: string) => {
      const result = await service.parsePolicy('t_1', 'c_1', { policyText, targetModule: 'leave' });
      return Object.fromEntries(result.changes.map((c) => [c.key, c.value]));
    };

    expect(
      await read(
        'Half day leave is allowed. Apply 3 days in advance. Negative leave balance is not permitted. ' +
          'A medical certificate is required for sick leave of more than 2 consecutive days.',
      ),
    ).toEqual({
      allowHalfDayLeave: true,
      minAdvanceNoticeDays: 3,
      allowNegativeBalance: false,
      requireAttachmentAfterDays: 2,
    });
    expect(
      await read('For more than 4 days, submit a doctor’s note. Half-day leaves are not allowed.'),
    ).toEqual({ requireAttachmentAfterDays: 4, allowHalfDayLeave: false });
  });
});
