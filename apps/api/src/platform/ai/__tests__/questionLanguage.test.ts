import { describe, it, expect, vi, afterEach } from 'vitest';
import express from 'express';
import request from 'supertest';
import { AiAssistantService, isConfidentLocalMatch } from '../service/aiAssistant.service.js';
import type { AiSettingsService } from '../service/aiSettings.service.js';
import { isOneTypoApart, understandQuestion } from '../rules/questionLanguage.js';
import { parseLeaveDraft } from '../rules/leaveDraft.js';
import { aiChatRateLimiter } from '../routes/aiSettings.routes.js';
import { parseAiChatRequest } from '../validation/aiChat.schema.js';
import { errorHandler } from '../../../app/errors/errorHandler.js';
import type { AiCallerScope } from '../types/ai.types.js';

const TODAY = '2026-12-18';
const EMPLOYEE: AiCallerScope = {
  workspaces: ['ess'],
  permissions: ['ess.leave.view', 'ess.leave.apply', 'ess.attendance.view'],
};

const ask = (message: string) =>
  new AiAssistantService().answerLocally(EMPLOYEE, message, 'gemini', TODAY);
const firstPath = (message: string) => ask(message).suggestedActions[0]?.path;

function geminiService() {
  const settings = {
    resolveRuntimeConfig: vi.fn().mockResolvedValue({
      enabled: true,
      strictLocalOnly: false,
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      apiKey: 'AIza-test-key',
      features: { smartEmployeeImport: true },
    }),
  } as unknown as AiSettingsService;
  return new AiAssistantService(settings);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('understanding the question', () => {
  const vocabulary = new Set(['attendance', 'payslip', 'leave', 'report', 'reports']);

  it('spots one added, missing, changed or swapped letter only', () => {
    expect(isOneTypoApart('payslp', 'payslip')).toBe(true);
    expect(isOneTypoApart('attendence', 'attendance')).toBe(true);
    expect(isOneTypoApart('attednance', 'attendance')).toBe(true);
    expect(isOneTypoApart('payslip', 'payslip')).toBe(false);
    expect(isOneTypoApart('abcdef', 'abxyef')).toBe(false);
  });

  it('corrects a clear misspelling but not short words, digits or a tie', () => {
    expect(understandQuestion('attendence', vocabulary)).toEqual({
      text: 'attendance',
      tanglish: false,
      corrected: true,
    });
    expect(understandQuestion('lease', vocabulary).corrected).toBe(false);
    expect(understandQuestion('repors', new Set(['report', 'repory'])).corrected).toBe(false);
  });

  it('does not read plain English as Tamil', () => {
    for (const q of ['oh ah na', 'my yen for travel', 'open settings']) {
      expect(understandQuestion(q, vocabulary).tanglish, q).toBe(false);
    }
  });

  it('finds payslips under the names people use', () => {
    expect(firstPath('my salary slip')).toBe('/ess/payslips');
    expect(firstPath('payslp download')).toBe('/ess/payslips');
  });

  it('leaves Tamil and corrected questions to the model when there is one', () => {
    expect(isConfidentLocalMatch('leave epdi apply pannanum')).toBe(false);
    expect(isConfidentLocalMatch('attendence')).toBe(false);
  });
});

describe('leave requests in Tamil', () => {
  it.each([
    ['naan naalaiku leave venum', '2026-12-19'],
    ['innaiku leave venum', '2026-12-18'],
    ['naalannaiku leave venum', '2026-12-20'],
    ['velli leave venum', '2026-12-25'],
    ['tommorow leave', '2026-12-19'],
  ])('prefills "%s"', (message, date) => {
    expect(firstPath(message)).toBe(`/ess/leave?apply=1&from=${date}&to=${date}`);
  });

  it.each([
    ['naalaiku leave venam'],
    ['naalaiku leave eduka mudiyuma'],
    ['naalaiku yaar leave'],
    ['naalaiku leave cancel pannanum'],
    ['cancel my leave tomorrow'],
    ["I don't want leave tomorrow"],
  ])('does not prefill a request for "%s"', (message) => {
    expect(firstPath(message)).toBe('/ess/leave');
  });

  it('returns the prefilled request without calling the model', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await geminiService().chat('t_1', 'c_1', EMPLOYEE, {
      message: 'naan naalaiku leave venum',
    });
    expect(res.suggestedActions[0]?.label).toBe('Open full form');
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('keeps a request with health details away from the model', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await geminiService().chat('t_1', 'c_1', EMPLOYEE, {
      message: 'I have high fever and stomach pain so I need sick leave tomorrow',
    });
    expect(res.card).toMatchObject({ type: 'leave_request', leaveType: 'sick' });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('reads "day after tomorrow" as two days ahead', () => {
    expect(parseLeaveDraft('leave day after tomorrow', TODAY)).toEqual({
      from: '2026-12-20',
      to: '2026-12-20',
    });
  });
});

describe('HR terms', () => {
  it.each([
    ['What does LOP mean?', 'loss of pay'],
    ['LOP na enna', 'loss of pay'],
    ['what is comp-off', 'day off you earn'],
    ['full form of CTC', 'cost to company'],
    ['What is a notice period?', 'last working day'],
  ])('explains "%s"', (message, expected) => {
    expect(ask(message).reply).toContain(expected);
  });

  it.each([['What is our notice period?'], ['how many comp off do I have'], ['apply comp off']])(
    'does not answer "%s" with a definition',
    (message) => {
      expect(ask(message).reply).not.toMatch(/^(A notice period is|Comp-off \()/);
    },
  );
});

describe('answer cache and scripts', () => {
  it('keeps different questions in Tamil script apart', async () => {
    const reply = (text: string) =>
      ({
        ok: true,
        json: async () => ({
          candidates: [
            { content: { parts: [{ text: JSON.stringify({ reply: text, actionIds: [] }) }] } },
          ],
        }),
      }) as unknown as Response;
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(reply('one'))
      .mockResolvedValueOnce(reply('two'));
    const svc = geminiService();

    const first = await svc.chat('t_1', 'c_1', EMPLOYEE, { message: 'விடுப்பு எப்படி' });
    const second = await svc.chat('t_1', 'c_1', EMPLOYEE, { message: 'சம்பளம் எங்கே' });

    expect([first.reply, second.reply]).toEqual(['one', 'two']);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});

describe('follow-up questions (ADR-028)', () => {
  const answer = {
    ok: true,
    json: async () => ({
      candidates: [
        { content: { parts: [{ text: JSON.stringify({ reply: 'Open it.', actionIds: [] }) }] } },
      ],
    }),
  } as unknown as Response;
  const history = [
    { role: 'user' as const, text: 'How do I apply for leave? I am a.b@c.io, 98765 43210' },
    { role: 'assistant' as const, text: 'Open Apply for leave.' },
  ];

  it('sends earlier messages masked, and does not cache the answer', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(answer);
    const svc = geminiService();
    const question = { message: 'and how do I cancel it?', history };

    await svc.chat('t_1', 'c_1', EMPLOYEE, question);
    await svc.chat('t_1', 'c_1', EMPLOYEE, question);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const sent = String((fetchSpy.mock.calls[0]![1] as RequestInit).body);
    expect(sent).toContain('How do I apply for leave? I am [email], [number]');
    expect(sent).toContain('Open Apply for leave.');
    expect(sent).not.toContain('a.b@c.io');
    expect(sent).not.toContain('98765');
  });

  it('does not reuse a cached answer for a question that has history', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(answer);
    const svc = geminiService();

    await svc.chat('t_1', 'c_1', EMPLOYEE, { message: 'how do I cancel it' });
    await svc.chat('t_1', 'c_1', EMPLOYEE, { message: 'how do I cancel it', history });

    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it('sends nothing when the question is answered locally', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    await geminiService().chat('t_1', 'c_1', EMPLOYEE, {
      message: 'How do I apply for leave?',
      history,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('accepts up to 6 valid messages and rejects anything else', () => {
    const message = 'hi';
    const line = { role: 'user', text: 'x' };
    expect(parseAiChatRequest({ message })).toEqual({ message });
    expect(parseAiChatRequest({ message, history: Array(6).fill(line) }).history).toHaveLength(6);
    for (const bad of [
      Array(7).fill(line),
      'text',
      [null],
      [{ role: 'system', text: 'x' }],
      [{ role: 'user', text: ' ' }],
      [{ role: 'user', text: 'x'.repeat(1001) }],
    ]) {
      expect(() => parseAiChatRequest({ message, history: bad })).toThrow('Validation failed');
    }
  });
});

describe('question limit', () => {
  it('stops one person after 20 questions a minute without affecting others', async () => {
    aiChatRateLimiter.reset();
    const app = express();
    app.use((req, _res, next) => {
      req.user = { id: String(req.headers['x-user']) } as typeof req.user;
      next();
    });
    app.post('/chat', aiChatRateLimiter, (_req, res) => res.json({}));
    app.use(errorHandler);

    for (let i = 0; i < 20; i += 1) {
      expect((await request(app).post('/chat').set('x-user', 'a')).status).toBe(200);
    }
    const blocked = await request(app).post('/chat').set('x-user', 'a');
    expect(blocked.status).toBe(429);
    expect(blocked.body.error.code).toBe('AI_CHAT_RATE_LIMIT_EXCEEDED');
    expect((await request(app).post('/chat').set('x-user', 'b')).status).toBe(200);
    aiChatRateLimiter.reset();
  });
});
