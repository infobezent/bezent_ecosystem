import { describe, it, expect, vi } from 'vitest';
import { AiPolicyParserService } from '../service/aiPolicyParser.service.js';

describe('AiPolicyParserService', () => {
  const service = new AiPolicyParserService();

  it('reads settings for every module without any external request', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const result = service.parsePolicy({
      policyText: [
        'Hiring Policy: Requisition SLA is 30 days. Interview feedback SLA is 24 hours.',
        'Attendance Policy: Full day requires 8 hours, half day 4 hours, grace period 15 minutes, regularization within 7 days.',
        'Leave Policy: Maximum carry forward 10 days. Sandwich rule applies.',
        'Workforce Policy: Probation period is 90 days. Notice period is 60 days.',
      ].join('\n'),
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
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

  it('scopes local extraction to targetModule when specified', () => {
    const result = service.parsePolicy({
      targetModule: 'hiring',
      policyText:
        'Requisition SLA is 45 days. Probation period is 90 days. Full day requires 8 hours.',
    });

    expect(result.source).toBe('local');
    expect(result.module).toBe('hiring');
    expect(result.modules).toHaveLength(1);
    expect(result.modules?.[0]?.module).toBe('hiring');
  });

  it('returns empty changes with helpful summary when no numeric/rule settings match', () => {
    const result = service.parsePolicy({
      policyText: 'Welcome to our company! Please be respectful and collaborative.',
    });

    expect(result.source).toBe('local');
    expect(result.changes).toEqual([]);
    expect(result.modules).toEqual([]);
    expect(result.summary).toContain('No matching numeric/rule settings found');
  });

  it('extracts text from uncompressed PDF literal streams in fileBase64', () => {
    const fakePdf =
      '%PDF-1.4\n1 0 obj\n<< /Length 44 >>\nstream\nBT (Probation period is 120 days) Tj ET\nendstream\nendobj\n%%EOF';
    const fileBase64 = Buffer.from(fakePdf, 'latin1').toString('base64');

    const result = service.parsePolicy({
      policyText: '',
      fileBase64,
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

  it('says so when a PDF has no readable text', () => {
    const scan = Buffer.from('%PDF-1.4\n%%EOF', 'latin1').toString('base64');
    expect(() => service.parsePolicy({ policyText: '', fileBase64: scan })).toThrow(
      'Validation failed',
    );
  });

  it('reads common leave rule wording', () => {
    const read = (policyText: string) => {
      const result = service.parsePolicy({ policyText, targetModule: 'leave' });
      return Object.fromEntries(result.changes.map((c) => [c.key, c.value]));
    };

    expect(
      read(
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
      read('For more than 4 days, submit a doctor’s note. Half-day leaves are not allowed.'),
    ).toEqual({ requireAttachmentAfterDays: 4, allowHalfDayLeave: false });
  });
});
