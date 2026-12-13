import { describe, it, expect, vi, afterEach, beforeEach, type MockInstance } from 'vitest';
import express, {
  type NextFunction,
  type Request as ExpressRequest,
  type Response as ExpressResponse,
} from 'express';
import request from 'supertest';
import {
  AiAssistantService,
  isConfidentLocalMatch,
  maskForExternalModel,
  matchTopic,
} from '../service/aiAssistant.service.js';
import { AiAnswerCache } from '../service/aiAnswerCache.js';
import type { AiSettingsService } from '../service/aiSettings.service.js';
import { AiAssistantController } from '../controller/aiAssistant.controller.js';
import { errorHandler } from '../../../app/errors/errorHandler.js';
import type { AiCallerScope } from '../types/ai.types.js';
import type { CompanyAccess } from '../../access/types/access.types.js';
import { expandPermissionKeys, findSystemRole } from '../../access/catalog/accessCatalog.js';

type RuntimeConfig = Awaited<ReturnType<AiSettingsService['resolveRuntimeConfig']>>;

function runtimeConfig(overrides: Partial<RuntimeConfig> = {}): RuntimeConfig {
  return {
    enabled: true,
    strictLocalOnly: true,
    provider: 'gemini',
    model: 'gemini-3.8-flash',
    apiKey: 'AIza-test-key',
    features: { smartEmployeeImport: true },
    ...overrides,
  };
}

function serviceWith(cfg: RuntimeConfig): AiAssistantService {
  const settings = {
    resolveRuntimeConfig: vi.fn().mockResolvedValue(cfg),
  } as unknown as AiSettingsService;
  return new AiAssistantService(settings);
}

/** Self-service only: no HRMS workspace, no admin permissions. */
const ESS_EMPLOYEE: AiCallerScope = {
  workspaces: ['ess'],
  permissions: [
    'ess.profile.view',
    'ess.leave.view',
    'ess.leave.apply',
    'ess.attendance.view',
    'ess.attendance.mark',
  ],
};

/** HR administrator: HRMS workspace with settings and employee-create rights. */
const HR_MANAGER: AiCallerScope = {
  workspaces: ['hrms'],
  permissions: [
    'hrms.employees.view',
    'hrms.employees.create',
    'hrms.leave.view',
    'hrms.leave.approve',
    'hrms.attendance.view',
    'hrms.attendance.regularize',
    'hrms.settings.view',
    'hrms.settings.manage',
  ],
};

/** Line manager: HRMS workspace, team leave/attendance only — no settings, no import. */
const LINE_MANAGER: AiCallerScope = {
  workspaces: ['hrms'],
  permissions: [
    'hrms.team.view',
    'hrms.employees.view',
    'hrms.leave.view',
    'hrms.leave.approve',
    'hrms.attendance.view',
    'hrms.attendance.regularize',
  ],
};

const paths = (actions: Array<{ path: string }>) => actions.map((a) => a.path);

/** Mentions leave, but too loosely for a sure local answer, so it goes to Gemini. */
const LEAVE_FOR_GEMINI = 'Can I take leave for my sister wedding next month?';

function geminiResponse(body: unknown, ok = true): Response {
  return {
    ok,
    json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(body) }] } }] }),
  } as unknown as Response;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('BEZENT AI Assistant — POST /platform/ai/chat (ADR-022)', () => {
  describe('disabled company AI', () => {
    it('returns a helpful message pointing admins to Settings → Workforce → AI & Import', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const svc = serviceWith(runtimeConfig({ enabled: false, strictLocalOnly: false }));

      const res = await svc.chat('t_1', 'c_1', HR_MANAGER, { message: 'How do I apply leave?' });

      expect(res.source).toBe('local');
      expect(res.reply).toContain('turned off');
      expect(res.reply).toContain('Settings → Workforce → AI & Import');
      expect(paths(res.suggestedActions)).toEqual([
        '/hrms/settings?module=workforce&tab=ai-config',
      ]);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('does not offer the settings shortcut to callers who cannot open settings', async () => {
      const svc = serviceWith(runtimeConfig({ enabled: false }));
      const res = await svc.chat('t_1', 'c_1', ESS_EMPLOYEE, { message: 'hello' });
      expect(res.reply).toContain('Settings → Workforce → AI & Import');
      expect(res.suggestedActions).toEqual([]);
    });
  });

  describe('strict local-only mode', () => {
    it('never makes an external call, even with an API key configured', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const svc = serviceWith(runtimeConfig({ strictLocalOnly: true, apiKey: 'AIza-live-key' }));

      for (const message of [
        'What can I do here?',
        'How do I import employees?',
        'How do I apply for leave?',
        'Fix a missing attendance punch',
        'Is AI enabled for my company?',
        'Show me salary of ravi@example.com +91 98765 43210',
      ]) {
        const res = await svc.chat('t_1', 'c_1', HR_MANAGER, { message });
        expect(res.source).toBe('local');
        expect(res.reply.length).toBeGreaterThan(0);
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('answers locally (no external call) when AI is on but no API key exists', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const svc = serviceWith(runtimeConfig({ strictLocalOnly: false, apiKey: null }));

      const res = await svc.chat('t_1', 'c_1', HR_MANAGER, { message: 'Is AI on?' });

      expect(res.source).toBe('local');
      expect(res.reply).toContain('no Gemini API key');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('reports strict local-only status for AI settings questions', async () => {
      const svc = serviceWith(runtimeConfig());
      const res = await svc.chat('t_1', 'c_1', HR_MANAGER, {
        message: 'Is AI enabled for my company?',
      });
      expect(res.reply).toContain('strict local-only');
      expect(paths(res.suggestedActions)).toEqual([
        '/hrms/settings?module=workforce&tab=ai-config',
      ]);
    });
  });

  describe('permission-scoped answers and actions', () => {
    let svc: AiAssistantService;
    beforeEach(() => {
      svc = serviceWith(runtimeConfig());
    });

    it('gives a self-service employee only ESS leave shortcuts', async () => {
      const res = await svc.chat('t_1', 'c_1', ESS_EMPLOYEE, {
        message: 'How do I apply for leave?',
      });
      expect(paths(res.suggestedActions)).toEqual(['/ess/leave', '/ess/leave/calendar']);
      expect(res.reply).toContain('Apply for leave');
    });

    it('gives an HR manager HRMS leave shortcuts and never ESS ones', async () => {
      const res = await svc.chat('t_1', 'c_1', HR_MANAGER, {
        message: 'How do I apply for leave?',
      });
      expect(paths(res.suggestedActions)).toEqual([
        '/hrms/leave/overview',
        '/hrms/leave/requests',
        '/hrms/settings?module=leave',
      ]);
    });

    it('hides settings shortcuts from a line manager without settings permissions', async () => {
      const res = await svc.chat('t_1', 'c_1', LINE_MANAGER, {
        message: 'Fix a missing attendance punch',
      });
      expect(paths(res.suggestedActions)).toEqual([
        '/hrms/attendance/overview',
        '/hrms/attendance/regularization',
      ]);
      expect(res.reply).not.toContain('Settings → Attendance');
    });

    it('explains, without shortcuts, that employee import needs a permission the caller lacks', async () => {
      const res = await svc.chat('t_1', 'c_1', ESS_EMPLOYEE, {
        message: 'How do I import employees from excel?',
      });
      expect(res.suggestedActions).toEqual([]);
      expect(res.reply).toContain('does not include that permission');
    });

    it('offers employee import to callers who can create employees', async () => {
      const res = await svc.chat('t_1', 'c_1', HR_MANAGER, {
        message: 'How do I import employees?',
      });
      expect(paths(res.suggestedActions)).toEqual([
        '/hrms/workforce/employees/import',
        '/hrms/workforce/employees/import/history',
        '/hrms/settings?module=workforce&tab=ai-config',
      ]);
    });

    it('honours legacy permission aliases', async () => {
      const res = await svc.chat(
        't_1',
        'c_1',
        { workspaces: ['hrms'], permissions: ['hrms.leave.read'] },
        { message: 'leave balance' },
      );
      expect(paths(res.suggestedActions)).toEqual(['/hrms/leave/overview']);
    });

    it('never grants an action without the workspace, even with the permission', async () => {
      const res = await svc.chat(
        't_1',
        'c_1',
        { workspaces: [], permissions: HR_MANAGER.permissions },
        { message: 'leave' },
      );
      expect(res.suggestedActions).toEqual([]);
    });

    it('lists only the workspaces the caller can open for navigation questions', async () => {
      const res = await svc.chat('t_1', 'c_1', ESS_EMPLOYEE, { message: 'What can I do here?' });
      expect(res.reply).toContain('Employee Self-Service');
      expect(res.reply).not.toContain('HRMS');
      expect(paths(res.suggestedActions)).toEqual(['/ess/dashboard']);
    });
  });

  describe('topic matching', () => {
    it.each([
      ['How do I import employees?', 'employee_import'],
      ['Upload a CSV', 'employee_import'],
      ['How do I apply for leave?', 'leave'],
      ['request time-off next week', 'leave'],
      ['Fix a missing attendance punch', 'attendance'],
      ['how to apply comp-off', 'attendance'],
      ['Is AI enabled for my company?', 'ai_settings'],
      ['What can I do here?', 'navigation'],
      ['tell me a joke', 'navigation'],
    ])('%s → %s', (message, topicId) => {
      expect(matchTopic(message).id).toBe(topicId);
    });
  });

  describe('Gemini mode (zero-PII)', () => {
    let warnSpy: MockInstance<typeof console.warn>;
    beforeEach(() => {
      warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    const sentGenerationConfig = (fetchSpy: MockInstance<typeof fetch>) => {
      const init = fetchSpy.mock.calls[0]![1] as RequestInit;
      return (JSON.parse(String(init.body)) as { generationConfig: Record<string, unknown> })
        .generationConfig;
    };

    it('uses the lowest thinking level so the reply fits in the output budget', async () => {
      const cases: Array<[string, unknown]> = [
        ['gemini-3.8-flash', { thinkingLevel: 'LOW' }],
        ['gemini-3.5-flash-lite', { thinkingLevel: 'MINIMAL' }],
        ['gemini-3.1-pro-preview', undefined],
      ];
      for (const [model, expected] of cases) {
        const fetchSpy = vi
          .spyOn(globalThis, 'fetch')
          .mockResolvedValue(geminiResponse({ reply: 'Hello!', actionIds: [] }));
        const svc = serviceWith(runtimeConfig({ strictLocalOnly: false, model }));

        const res = await svc.chat('t_1', 'c_1', HR_MANAGER, { message: 'hi' });

        const generationConfig = sentGenerationConfig(fetchSpy);
        expect(generationConfig.thinkingConfig, model).toEqual(expected);
        expect(generationConfig.maxOutputTokens, model).toBeGreaterThanOrEqual(1024);
        expect(res.source, model).toBe('gemini');
        fetchSpy.mockRestore();
      }
    });

    it('falls back and logs why when thinking uses up the output budget, without leaking the key', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({ candidates: [{ finishReason: 'MAX_TOKENS', content: {} }] }),
      } as unknown as Response);
      const svc = serviceWith(
        runtimeConfig({ strictLocalOnly: false, model: 'gemini-3.8-flash', apiKey: 'AIza-secret' }),
      );

      const res = await svc.chat('t_1', 'c_1', HR_MANAGER, { message: 'hi there' });

      expect(res.source).toBe('local');
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const logged = String(warnSpy.mock.calls[0]![0]);
      expect(logged).toContain('gemini-3.8-flash');
      expect(logged).toContain('MAX_TOKENS');
      expect(logged).not.toContain('AIza-secret');
      expect(logged).not.toContain('hi there');
    });

    it('reads the answer part, not a thought part', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  { text: 'thinking about leave…', thought: true },
                  { text: JSON.stringify({ reply: 'Use Apply for leave.', actionIds: [] }) },
                ],
              },
            },
          ],
        }),
      } as unknown as Response);
      const svc = serviceWith(runtimeConfig({ strictLocalOnly: false, model: 'gemini-3.8-flash' }));

      const res = await svc.chat('t_1', 'c_1', ESS_EMPLOYEE, { message: LEAVE_FOR_GEMINI });

      expect(res.source).toBe('gemini');
      expect(res.reply).toBe('Use Apply for leave.');
    });

    it('sends only the masked question and allowed capabilities, and filters model-picked actions', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        geminiResponse({
          reply: 'Open Apply for leave to request time off.',
          actionIds: ['hrms_leave_requests', 'ess_apply_leave', 'made_up_action'],
        }),
      );
      const svc = serviceWith(runtimeConfig({ strictLocalOnly: false, apiKey: 'AIza-key' }));

      const res = await svc.chat('tenant_secret_1', 'company_secret_1', ESS_EMPLOYEE, {
        message: 'I am ravi.kumar@acme.example, phone +91 98765 43210, can I take leave?',
      });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const [url, init] = fetchSpy.mock.calls[0]!;
      expect(String(url)).toContain('generativelanguage.googleapis.com');
      expect(String(url)).toContain('gemini-3.8-flash');
      const sent = String((init as RequestInit).body);
      expect(sent).not.toContain('ravi.kumar@acme.example');
      expect(sent).not.toContain('98765');
      expect(sent).not.toContain('tenant_secret_1');
      expect(sent).not.toContain('company_secret_1');
      expect(sent).toContain('[email]');
      expect(sent).toContain('[number]');
      // Only actions the caller may open are offered to the model.
      expect(sent).toContain('ess_apply_leave');
      expect(sent).not.toContain('hrms_leave_requests');
      expect(sent).not.toContain('open_employee_import');
      // Topics outside the caller's role are flagged so the model declines them.
      const body = JSON.parse(sent) as { contents: Array<{ parts: Array<{ text: string }> }> };
      const prompt = JSON.parse(body.contents[0]!.parts[0]!.text) as {
        capabilities: Array<{ accessible: boolean }>;
      };
      // Catalog order: employee import, leave, attendance, AI settings, navigation.
      expect(prompt.capabilities.map((c) => c.accessible)).toEqual([false, true, true, true, true]);

      expect(res.source).toBe('gemini');
      expect(res.reply).toBe('Open Apply for leave to request time off.');
      expect(paths(res.suggestedActions)).toEqual(['/ess/leave']);
    });

    it('falls back to the local answer when the provider fails', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(geminiResponse({}, false));
      const svc = serviceWith(runtimeConfig({ strictLocalOnly: false, apiKey: 'AIza-key' }));

      const res = await svc.chat('t_1', 'c_1', HR_MANAGER, { message: LEAVE_FOR_GEMINI });

      expect(res.source).toBe('local');
      expect(paths(res.suggestedActions)).toContain('/hrms/leave/overview');
    });

    it('falls back to the local answer when the provider is unreachable', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('network down'));
      const svc = serviceWith(runtimeConfig({ strictLocalOnly: false, apiKey: 'AIza-key' }));

      const res = await svc.chat('t_1', 'c_1', ESS_EMPLOYEE, {
        message: 'My attendance looks wrong after the night shift',
      });

      expect(res.source).toBe('local');
      expect(paths(res.suggestedActions)).toEqual(['/ess/attendance']);
    });

    it('uses the local shortcuts when the model picks none', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        geminiResponse({ reply: 'You can request leave in self-service.', actionIds: [] }),
      );
      const svc = serviceWith(runtimeConfig({ strictLocalOnly: false, apiKey: 'AIza-key' }));

      const res = await svc.chat('t_1', 'c_1', ESS_EMPLOYEE, { message: LEAVE_FOR_GEMINI });

      expect(res.source).toBe('gemini');
      expect(paths(res.suggestedActions)).toEqual(['/ess/leave', '/ess/leave/calendar']);
    });
  });

  describe('local first in Gemini mode', () => {
    it.each([
      ['What can I do here?'],
      ['How do I import employees?'],
      ['How do I apply for leave?'],
      ['Fix a missing attendance punch'],
      ['Is AI enabled for my company?'],
      ['leave balance'],
      ['how to apply comp-off'],
      ['help'],
    ])('answers "%s" from the catalog', (message) => {
      expect(isConfidentLocalMatch(message)).toBe(true);
    });

    it.each([
      ['hi', 'greeting, no topic'],
      ['open settingss', 'typo, no topic'],
      ['tell me a joke', 'no topic'],
      ['where is the cafeteria', 'only the generic navigation word matched'],
      ['Can I import leave balances?', 'two topics compete'],
      ['how many leaves do I have left this year', 'topic explains too little'],
      [LEAVE_FOR_GEMINI, 'topic explains too little'],
    ])('leaves "%s" to Gemini (%s)', (message) => {
      expect(isConfidentLocalMatch(message)).toBe(false);
    });

    it('answers the quick-prompt chips without calling Gemini', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const svc = serviceWith(runtimeConfig({ strictLocalOnly: false, apiKey: 'AIza-key' }));

      const res = await svc.chat('t_1', 'c_1', ESS_EMPLOYEE, {
        message: 'How do I apply for leave?',
      });

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(res.source).toBe('local');
      expect(paths(res.suggestedActions)).toEqual(['/ess/leave', '/ess/leave/calendar']);
    });

    it('still reports Gemini status, not strict local-only, for a local AI-settings answer', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch');
      const svc = serviceWith(runtimeConfig({ strictLocalOnly: false, apiKey: 'AIza-key' }));

      const res = await svc.chat('t_1', 'c_1', HR_MANAGER, {
        message: 'Is AI enabled for my company?',
      });

      expect(fetchSpy).not.toHaveBeenCalled();
      expect(res.reply).toContain('may use Google Gemini');
    });
  });

  describe('product pages from the navigation catalog (ADR-023)', () => {
    /** The system `manager` role as the access resolver sends it (aliases expanded). */
    const LINE_MANAGER: AiCallerScope = {
      workspaces: ['hrms'],
      permissions: expandPermissionKeys(findSystemRole('role_sys_manager')!.permissions),
    };
    const PAYROLL_VIEWER: AiCallerScope = {
      workspaces: ['hrms'],
      permissions: ['hrms.payroll.view'],
    };
    const RECRUITER: AiCallerScope = {
      workspaces: ['hrms'],
      permissions: ['hrms.recruitment.view'],
    };
    let svc: AiAssistantService;
    beforeEach(() => {
      svc = serviceWith(runtimeConfig());
    });

    it.each([
      ['where is payroll'],
      ['Where can I download my payslip?'],
      ['job openings'],
      ['roles and permissions'],
    ])('answers "%s" from the page catalog without Gemini', (message) => {
      expect(isConfidentLocalMatch(message)).toBe(true);
    });

    it('points a self-service employee to their own payslips, not HRMS payroll', async () => {
      const res = await svc.chat('t_1', 'c_1', ESS_EMPLOYEE, {
        message: 'Where can I download my payslip?',
      });
      expect(res.reply).toContain('Payslips in Employee Self-Service');
      expect(paths(res.suggestedActions)).toEqual(['/ess/payslips']);
    });

    it('says a page is outside the caller’s access instead of linking it', async () => {
      const leaveOnly: AiCallerScope = { workspaces: ['hrms'], permissions: ['hrms.leave.view'] };
      const res = await svc.chat('t_1', 'c_1', leaveOnly, { message: 'where is payroll' });
      expect(res.reply).toContain('Payroll is not part of your access');
      expect(res.suggestedActions).toEqual([]);
    });

    it('opens an HRMS page with its own permission', async () => {
      const res = await svc.chat('t_1', 'c_1', PAYROLL_VIEWER, { message: 'where is payroll' });
      expect(paths(res.suggestedActions)).toEqual(['/hrms/payroll']);
    });

    it('does not open Payroll for a line manager through hrms.administration.view', async () => {
      // hrms.administration.view is a legacy alias of hrms.employees.view, not an admin grant.
      expect(LINE_MANAGER.permissions).toContain('hrms.administration.view');
      const res = await svc.chat('t_1', 'c_1', LINE_MANAGER, { message: 'where is payroll' });
      expect(res.reply).toContain('Payroll is not part of your access');
      expect(res.suggestedActions).toEqual([]);
    });

    it('picks the closest page, not every page in the area', async () => {
      const res = await svc.chat('t_1', 'c_1', RECRUITER, { message: 'job openings' });
      expect(paths(res.suggestedActions)).toEqual(['/hrms/recruitment/job-openings']);
      expect(res.reply).toContain('Hiring → Job Openings in HRMS');
    });

    it('needs the sub-page permission as well as the workspace', async () => {
      const usersOnly: AiCallerScope = {
        workspaces: ['company_admin'],
        permissions: ['company.users.view'],
      };
      const withRoles: AiCallerScope = {
        workspaces: ['company_admin'],
        permissions: ['company.users.view', 'company.roles.view'],
      };

      const denied = await svc.chat('t_1', 'c_1', usersOnly, { message: 'roles and permissions' });
      const allowed = await svc.chat('t_1', 'c_1', withRoles, { message: 'roles and permissions' });

      expect(denied.suggestedActions).toEqual([]);
      expect(denied.reply).toContain('Access → Roles & Permissions is not part of your access');
      expect(paths(allowed.suggestedActions)).toEqual(['/company-admin/roles']);
    });

    it('still prefers a curated how-to topic over page matches', async () => {
      const res = await svc.chat('t_1', 'c_1', ESS_EMPLOYEE, {
        message: 'How do I apply for leave?',
      });
      expect(res.reply).toContain('To request time off');
    });

    it('offers Gemini only the pages the caller can open', async () => {
      const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        geminiResponse({
          reply: 'Your payslips are in self-service.',
          actionIds: ['hrms.payroll', 'ess.payslips'],
        }),
      );
      const geminiSvc = serviceWith(runtimeConfig({ strictLocalOnly: false, apiKey: 'AIza-key' }));

      const res = await geminiSvc.chat('t_1', 'c_1', ESS_EMPLOYEE, {
        message: 'My payslip shows the wrong month, who should I talk to?',
      });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      const body = JSON.parse(String((fetchSpy.mock.calls[0]![1] as RequestInit).body)) as {
        contents: Array<{ parts: Array<{ text: string }> }>;
      };
      const prompt = JSON.parse(body.contents[0]!.parts[0]!.text) as {
        pages: Array<{ workspace: string; pages: Array<{ id: string }> }>;
      };
      const offered = prompt.pages.flatMap((area) => area.pages.map((p) => p.id));
      expect(offered).toContain('ess.payslips');
      expect(offered.every((id) => id.startsWith('ess.'))).toBe(true);
      expect(res.source).toBe('gemini');
      expect(paths(res.suggestedActions)).toEqual(['/ess/payslips']);
    });
  });

  describe('Gemini answer cache', () => {
    const geminiSvc = () =>
      serviceWith(runtimeConfig({ strictLocalOnly: false, apiKey: 'AIza-key' }));
    const stubGemini = () =>
      vi
        .spyOn(globalThis, 'fetch')
        .mockImplementation(async () => geminiResponse({ reply: 'Hello!', actionIds: [] }));

    it('reuses an answer for the same question, ignoring case and punctuation', async () => {
      const fetchSpy = stubGemini();
      const svc = geminiSvc();

      const first = await svc.chat('t_1', 'c_1', HR_MANAGER, { message: 'Hi there' });
      const second = await svc.chat('t_1', 'c_1', HR_MANAGER, { message: 'hi there!!' });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
      expect(second).toEqual(first);
      expect(second.source).toBe('gemini');
    });

    it('does not share answers across companies, tenants, models or permission sets', async () => {
      const fetchSpy = stubGemini();
      const settings = {
        resolveRuntimeConfig: vi
          .fn()
          .mockResolvedValue(runtimeConfig({ strictLocalOnly: false, apiKey: 'AIza-key' })),
      } as unknown as AiSettingsService;
      const svc = new AiAssistantService(settings);

      await svc.chat('t_1', 'c_1', HR_MANAGER, { message: 'hi' });
      await svc.chat('t_1', 'c_2', HR_MANAGER, { message: 'hi' });
      await svc.chat('t_2', 'c_1', HR_MANAGER, { message: 'hi' });
      await svc.chat('t_1', 'c_1', LINE_MANAGER, { message: 'hi' });
      vi.mocked(settings.resolveRuntimeConfig).mockResolvedValue(
        runtimeConfig({
          strictLocalOnly: false,
          apiKey: 'AIza-key',
          model: 'gemini-3.5-flash-lite',
        }),
      );
      await svc.chat('t_1', 'c_1', HR_MANAGER, { message: 'hi' });

      expect(fetchSpy).toHaveBeenCalledTimes(5);
    });

    it('treats the same permissions in another order as the same caller', async () => {
      const fetchSpy = stubGemini();
      const svc = geminiSvc();
      const reordered: AiCallerScope = {
        workspaces: [...HR_MANAGER.workspaces],
        permissions: [...HR_MANAGER.permissions].reverse(),
      };

      await svc.chat('t_1', 'c_1', HR_MANAGER, { message: 'hi' });
      await svc.chat('t_1', 'c_1', reordered, { message: 'hi' });

      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    it('never caches a failed call', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      const fetchSpy = vi
        .spyOn(globalThis, 'fetch')
        .mockRejectedValueOnce(new Error('network down'))
        .mockImplementation(async () => geminiResponse({ reply: 'Hello!', actionIds: [] }));
      const svc = geminiSvc();

      const failed = await svc.chat('t_1', 'c_1', HR_MANAGER, { message: 'hi' });
      const retried = await svc.chat('t_1', 'c_1', HR_MANAGER, { message: 'hi' });

      expect(failed.source).toBe('local');
      expect(retried.source).toBe('gemini');
      expect(fetchSpy).toHaveBeenCalledTimes(2);
    });

    it('expires entries after the TTL and evicts the least recently used', () => {
      let now = 0;
      const cache = new AiAnswerCache(1000, 2, () => now);
      const answer = (reply: string) => ({
        reply,
        source: 'gemini' as const,
        suggestedActions: [],
      });

      cache.set('a', answer('A'));
      cache.set('b', answer('B'));
      expect(cache.get('a')?.reply).toBe('A'); // 'a' is now the most recent
      cache.set('c', answer('C')); // evicts 'b'
      expect(cache.get('b')).toBeUndefined();
      expect(cache.size).toBe(2);

      now = 1000;
      expect(cache.get('a')).toBeUndefined();
      expect(cache.get('c')).toBeUndefined();
      expect(cache.size).toBe(0);
    });

    it('hands out copies, so a caller cannot change a cached answer', () => {
      const cache = new AiAnswerCache();
      cache.set('k', {
        reply: 'Open leave',
        source: 'gemini',
        suggestedActions: [{ label: 'Apply for leave', path: '/ess/leave' }],
      });

      cache.get('k')!.suggestedActions[0]!.path = '/somewhere-else';

      expect(cache.get('k')!.suggestedActions[0]!.path).toBe('/ess/leave');
    });
  });

  it('masks emails and number sequences before anything leaves BEZENT', () => {
    expect(maskForExternalModel('mail a.b@c.io or call 044-2345 6789, acct 1234567890')).toBe(
      'mail [email] or call [number], acct [number]',
    );
    expect(maskForExternalModel('apply 3 days of leave')).toBe('apply 3 days of leave');
  });

  describe('HTTP contract', () => {
    function appFor(scope: AiCallerScope, cfg: RuntimeConfig) {
      const app = express();
      app.use(express.json());
      // Stands in for requirePlatformAuth + requireCompanyContext (covered end
      // to end in aiAssistantChatApi.test.ts against MySQL).
      app.use((req: ExpressRequest, _res: ExpressResponse, next: NextFunction) => {
        req.companyContext = { tenantId: 't_1', companyId: 'c_1' };
        req.access = {
          tenantId: 't_1',
          companyId: 'c_1',
          permissions: [...scope.permissions],
          workspaces: [...scope.workspaces],
        } as unknown as CompanyAccess;
        next();
      });
      const controller = new AiAssistantController(serviceWith(cfg));
      app.post('/chat', controller.chat);
      app.use(errorHandler);
      return app;
    }

    it('returns { data: { reply, source, suggestedActions } }', async () => {
      const res = await request(appFor(ESS_EMPLOYEE, runtimeConfig()))
        .post('/chat')
        .send({ message: 'How do I apply for leave?' });

      expect(res.status).toBe(200);
      expect(res.body.data).toEqual({
        reply: expect.any(String),
        source: 'local',
        suggestedActions: [
          { label: 'Apply for leave', path: '/ess/leave' },
          { label: 'My leave calendar', path: '/ess/leave/calendar' },
        ],
      });
    });

    it.each([[{}], [{ message: '   ' }], [{ message: 42 }], [{ message: 'x'.repeat(1001) }]])(
      'rejects an invalid body %#',
      async (body) => {
        const res = await request(appFor(ESS_EMPLOYEE, runtimeConfig())).post('/chat').send(body);
        expect(res.status).toBe(400);
        expect(res.body.error.code).toBe('VALIDATION_ERROR');
      },
    );
  });
});
