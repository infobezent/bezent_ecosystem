import { deflateSync } from 'node:zlib';
import { describe, it, expect, vi } from 'vitest';
import { AiPolicyParserService } from '../service/aiPolicyParser.service.js';
import { readPolicyPdfText } from '../service/aiPolicyPdfText.js';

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

  const readAll = (policyText: string) =>
    Object.fromEntries(
      (service.parsePolicy({ policyText }).modules ?? []).flatMap((m) =>
        m.changes.map((c) => [c.key, c.value]),
      ),
    );

  it('takes probation and notice lengths only from the rule itself', () => {
    expect(
      readAll(
        [
          'Leave carried by 9 employees',
          '10. Probation and Confirmation',
          'After probation, employees get 15 days of leave.',
          'First probation appraisal and 30-day onboarding review',
          'Every new employee is on probation for three (3) months. The final appraisal is on the 85th day.',
          'During probation the notice period is 15 days.',
          'Leave during the notice period needs approval within 3 days.',
          'After confirmation, either party may give three months notice in writing.',
        ].join('\n'),
      ),
    ).toEqual({ defaultProbationDays: 90, confirmedNoticeDays: 90 });
  });

  it('does not turn unrelated rules into settings', () => {
    expect(
      readAll(
        [
          'Absence shall be regularised by a leave request email.',
          'Trainee candidates need a passing score of 70%.',
          'Lunch is no more than 45 minutes.',
          'A minimum 98% attendance earns a reward.',
          'Salary in lieu of notice is not allowed.',
          'Payroll queries have an SLA of 3 days.',
        ].join('\n'),
      ),
    ).toEqual({});
  });

  it('tells the admin when the late grace has a monthly limit', () => {
    const result = service.parsePolicy({
      policyText:
        'Late arrival allowed up to 2 times a month, each time by no more than 30 minutes',
      targetModule: 'attendance',
    });
    expect(result.changes).toEqual([
      expect.objectContaining({
        key: 'gracePeriodMinutes',
        value: 30,
        reason: expect.stringContaining('only 2 times a month'),
      }),
    ]);
  });

  describe('PDF text', () => {
    const pdf = (content: Buffer | string, filter: string) =>
      Buffer.concat([
        Buffer.from(`%PDF-1.4\n1 0 obj\n<< ${filter} >>\nstream\n`, 'latin1'),
        Buffer.from(content as string, 'latin1'),
        Buffer.from('\nendstream\nendobj\n%%EOF', 'latin1'),
      ]).toString('base64');

    const ascii85 = (data: Buffer) => {
      let out = '';
      for (let i = 0; i < data.length; i += 4) {
        const chunk = data.subarray(i, i + 4);
        let n = Buffer.concat([chunk, Buffer.alloc(4 - chunk.length)]).readUInt32BE(0);
        let group = '';
        for (let k = 0; k < 5; k++) {
          group = String.fromCharCode((n % 85) + 33) + group;
          n = Math.floor(n / 85);
        }
        out += chunk.length === 4 && group === '!!!!!' ? 'z' : group.slice(0, chunk.length + 1);
      }
      return `${out}~>`;
    };

    it('reads ASCII85 pages, escaped brackets, wrapped lines and spaced arrays', () => {
      const page =
        'BT /F1 10 Tf (10. Probation) Tj ET\n' +
        'BT /F1 10 Tf (Employees \\(new\\) are on probation for) Tj T* (3 months.) Tj ET\n' +
        'BT /F1 10 Tf [(The no) 20 (tice) -300 (period) -300 (is) -300 (60) -300 (days.)] TJ ET';
      const fileBase64 = pdf(
        ascii85(deflateSync(Buffer.from(page, 'latin1'))),
        '/Filter [ /ASCII85Decode /FlateDecode ]',
      );
      expect(readPolicyPdfText(fileBase64)).toBe(
        '10. Probation\nEmployees (new) are on probation for 3 months.\nThe notice period is 60 days.',
      );
      const result = service.parsePolicy({ policyText: '', fileBase64 });
      expect(result.changes.map((c) => [c.key, c.value])).toEqual([
        ['defaultProbationDays', 90],
        ['confirmedNoticeDays', 60],
      ]);
    });

    it('puts a sentence back together when each line is its own block', () => {
      const page =
        'BT (The probation period is) Tj ET BT (60 days for new) Tj ET BT (employees.) Tj ET';
      expect(readPolicyPdfText(pdf(page, ''))).toBe(
        'The probation period is 60 days for new employees.',
      );
    });

    it('says the PDF cannot be read instead of finding no settings', () => {
      const coded = pdf('BT <00120034> Tj <00450067> Tj ET', '');
      const damaged = pdf('not zlib', '/Filter /FlateDecode');
      const locked = pdf('BT (Probation period is 60 days) Tj ET', '/Encrypt 5 0 R');
      for (const fileBase64 of [coded, damaged, locked]) {
        expect(readPolicyPdfText(fileBase64)).toBeNull();
        expect(() => service.parsePolicy({ policyText: '', fileBase64 })).toThrow(
          'Validation failed',
        );
      }
    });
  });
});
