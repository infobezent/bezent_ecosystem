import { describe, it, expect, vi, afterEach, beforeEach, type MockInstance } from 'vitest';
import ExcelJS from 'exceljs';
import { encryptAiApiKey, decryptAiApiKey } from '../service/aiCrypto.js';
import { auditService } from '../../audit/service/audit.service.js';
import { AiSettingsService } from '../service/aiSettings.service.js';
import { AiGatewayService } from '../service/aiGateway.service.js';
import type { AiSettingsRepository } from '../repository/aiSettings.repository.js';
import { EmployeeImportService } from '../../../applications/hrms/employees/import/service/employeeImport.service.js';
import type { EmployeeImportRepository } from '../../../applications/hrms/employees/import/repository/employeeImport.repository.js';

describe('Platform AI Settings & Zero-PII Smart Import (ADR-022)', () => {
  it('encrypts and decrypts API keys using AES-256-GCM', () => {
    const cipher = encryptAiApiKey('AIza-test-secret-key-123');
    expect(cipher).not.toContain('AIza-test-secret-key-123');
    expect(decryptAiApiKey(cipher)).toBe('AIza-test-secret-key-123');
    expect(decryptAiApiKey('tampered:data:here')).toBeNull();
  });

  it('never exposes raw API keys from AiSettingsService.getSettings', async () => {
    const encrypted = encryptAiApiKey('AIza-super-secret');
    const mockRepo = {
      findByCompany: vi.fn().mockResolvedValue({
        id: 'ais_1',
        tenantId: 't_1',
        companyId: 'c_1',
        enabled: true,
        strictLocalOnly: true,
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        encryptedApiKey: encrypted,
        features: { smartEmployeeImport: true },
        updatedByUserId: 'usr_1',
        createdAt: new Date('2026-12-11T00:00:00Z'),
        updatedAt: new Date('2026-12-11T00:00:00Z'),
      }),
    } as unknown as AiSettingsRepository;

    const svc = new AiSettingsService(mockRepo);
    const dto = await svc.getSettings('t_1', 'c_1');
    expect(dto.hasApiKey).toBe(true);
    expect(JSON.stringify(dto)).not.toContain('AIza-super-secret');
  });

  describe('Gemini model selection', () => {
    afterEach(() => {
      vi.restoreAllMocks();
    });

    const savedRow = (model: string) => ({
      id: 'ais_1',
      tenantId: 't_1',
      companyId: 'c_1',
      enabled: true,
      strictLocalOnly: false,
      provider: 'gemini',
      model,
      encryptedApiKey: null,
      features: { smartEmployeeImport: true },
      updatedByUserId: 'usr_1',
      createdAt: new Date('2026-12-11T00:00:00Z'),
      updatedAt: new Date('2026-12-11T00:00:00Z'),
    });

    const settingsWith = (model: string, upsert = vi.fn()) =>
      new AiSettingsService({
        findByCompany: vi.fn().mockResolvedValue(savedRow(model)),
        upsert,
      } as unknown as AiSettingsRepository);

    it('runs a company that saved a retired Gemini 2.5 model on the current default', async () => {
      for (const retired of ['gemini-2.5-pro', 'gemini-2.5-flash']) {
        const svc = settingsWith(retired);
        expect((await svc.getSettings('t_1', 'c_1')).model, retired).toBe('gemini-3.8-flash');
        expect((await svc.resolveRuntimeConfig('t_1', 'c_1')).model, retired).toBe(
          'gemini-3.8-flash',
        );
      }
    });

    it('keeps a supported saved model', async () => {
      const svc = settingsWith('gemini-3.5-flash-lite');
      expect((await svc.resolveRuntimeConfig('t_1', 'c_1')).model).toBe('gemini-3.5-flash-lite');
    });

    it('saves only supported models and replaces a retired one on the next save', async () => {
      vi.spyOn(auditService, 'logEvent').mockResolvedValue(
        undefined as unknown as Awaited<ReturnType<typeof auditService.logEvent>>,
      );
      const upsert = vi.fn().mockImplementation(async (row: { model: string }) => ({
        ...savedRow(row.model),
        ...row,
      }));
      const svc = settingsWith('gemini-2.5-pro', upsert);

      await expect(
        svc.updateSettings('t_1', 'c_1', 'usr_1', 'admin@example.test', {
          model: 'gemini-2.5-pro',
        }),
      ).rejects.toThrow('Unsupported model');
      expect(upsert).not.toHaveBeenCalled();

      await svc.updateSettings('t_1', 'c_1', 'usr_1', 'admin@example.test', { enabled: true });
      expect(upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({ model: 'gemini-3.8-flash' }),
      );

      await svc.updateSettings('t_1', 'c_1', 'usr_1', 'admin@example.test', {
        model: 'gemini-3.5-flash-lite',
      });
      expect(upsert).toHaveBeenLastCalledWith(
        expect.objectContaining({ model: 'gemini-3.5-flash-lite' }),
      );
    });
  });

  it('AiGatewayService never makes external calls when strictLocalOnly is true', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const mockSettings = {
      resolveRuntimeConfig: vi.fn().mockResolvedValue({
        enabled: true,
        strictLocalOnly: true,
        provider: 'gemini',
        model: 'gemini-3.8-flash',
        apiKey: 'AIza-key',
        features: { smartEmployeeImport: true },
      }),
    } as unknown as AiSettingsService;

    const gateway = new AiGatewayService(mockSettings);
    const res = await gateway.inferHeaderMapping('t_1', 'c_1', {
      headers: [{ index: 1, header: 'Staff Code', shape: 'text' }],
      targetFields: ['employeeNumber'],
    });

    expect(res).toEqual({ mappings: {}, source: 'local' });
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });

  describe('AiGatewayService Gemini header mapping', () => {
    const API_KEY = 'AIza-secret-gateway-key';
    const mappingRequest = {
      headers: [{ index: 2, header: 'Staff Code', shape: 'text' as const }],
      targetFields: ['employeeNumber', 'workEmail'],
    };

    let warnSpy: MockInstance<typeof console.warn>;
    beforeEach(() => {
      warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    });
    afterEach(() => {
      vi.useRealTimers();
      vi.restoreAllMocks();
    });

    const gatewayFor = (model: string) =>
      new AiGatewayService({
        resolveRuntimeConfig: vi.fn().mockResolvedValue({
          enabled: true,
          strictLocalOnly: false,
          provider: 'gemini',
          model,
          apiKey: API_KEY,
          features: { smartEmployeeImport: true },
        }),
      } as unknown as AiSettingsService);

    const jsonResponse = (body: unknown, status = 200) =>
      ({ ok: status < 400, status, json: async () => body }) as unknown as Response;

    const answer = (mapping: Record<string, string>) =>
      jsonResponse({
        candidates: [
          { finishReason: 'STOP', content: { parts: [{ text: JSON.stringify(mapping) }] } },
        ],
      });

    const sentGenerationConfig = (fetchSpy: MockInstance<typeof fetch>) => {
      const init = fetchSpy.mock.calls[0]![1] as RequestInit;
      return (JSON.parse(String(init.body)) as { generationConfig: Record<string, unknown> })
        .generationConfig;
    };

    /** The single fallback line, checked to hold no key or request URL. */
    const loggedFallback = (): string => {
      expect(warnSpy).toHaveBeenCalledTimes(1);
      const line = warnSpy.mock.calls[0]!.map(String).join(' ');
      expect(line).not.toContain(API_KEY);
      expect(line).not.toContain('generativelanguage.googleapis.com');
      return line;
    };

    it('uses the lowest thinking level each model takes', async () => {
      const cases: Array<[string, unknown]> = [
        ['gemini-3.8-flash', { thinkingLevel: 'LOW' }],
        ['gemini-3.5-flash-lite', { thinkingLevel: 'MINIMAL' }],
        ['gemini-3.1-pro-preview', undefined],
      ];
      for (const [model, expected] of cases) {
        const fetchSpy = vi
          .spyOn(globalThis, 'fetch')
          .mockResolvedValue(answer({ '2': 'employeeNumber' }));

        const res = await gatewayFor(model).inferHeaderMapping('t_1', 'c_1', mappingRequest);

        expect(sentGenerationConfig(fetchSpy).thinkingConfig, model).toEqual(expected);
        expect(res, model).toEqual({ mappings: { 2: 'employeeNumber' }, source: 'gemini' });
        fetchSpy.mockRestore();
      }
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('falls back and logs why when a MAX_TOKENS reply has no parts, without the key', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        jsonResponse({ candidates: [{ finishReason: 'MAX_TOKENS', content: {} }] }),
      );

      const res = await gatewayFor('gemini-3.8-flash').inferHeaderMapping(
        't_1',
        'c_1',
        mappingRequest,
      );

      expect(res).toEqual({ mappings: {}, source: 'local' });
      const line = loggedFallback();
      expect(line).toContain('gemini-3.8-flash');
      expect(line).toContain('MAX_TOKENS');
      expect(line).not.toContain('Staff Code');
    });

    it('reads the answer part, not a thought part', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        jsonResponse({
          candidates: [
            {
              content: {
                parts: [
                  { text: JSON.stringify({ '2': 'workEmail' }), thought: true },
                  { text: JSON.stringify({ '2': 'employeeNumber' }) },
                ],
              },
            },
          ],
        }),
      );

      const res = await gatewayFor('gemini-3.8-flash').inferHeaderMapping(
        't_1',
        'c_1',
        mappingRequest,
      );

      expect(res).toEqual({ mappings: { 2: 'employeeNumber' }, source: 'gemini' });
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('logs the HTTP status and Google error status, not the error message', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        jsonResponse(
          {
            error: {
              status: 'RESOURCE_EXHAUSTED',
              message: `Quota exceeded for key ${API_KEY}`,
            },
          },
          429,
        ),
      );

      const res = await gatewayFor('gemini-3.8-flash').inferHeaderMapping(
        't_1',
        'c_1',
        mappingRequest,
      );

      expect(res.source).toBe('local');
      expect(loggedFallback()).toContain('HTTP 429 RESOURCE_EXHAUSTED');
    });

    it('logs a reply that is not a JSON object', async () => {
      vi.spyOn(globalThis, 'fetch').mockResolvedValue(
        jsonResponse({ candidates: [{ content: { parts: [{ text: 'Staff Code is the ID' }] } }] }),
      );

      const res = await gatewayFor('gemini-3.8-flash').inferHeaderMapping(
        't_1',
        'c_1',
        mappingRequest,
      );

      expect(res.source).toBe('local');
      expect(loggedFallback()).toContain('not a JSON object');
    });

    it('waits 20s for Gemini before falling back, and logs the timeout', async () => {
      vi.useFakeTimers();
      vi.spyOn(globalThis, 'fetch').mockImplementation(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () =>
              reject(new DOMException('This operation was aborted', 'AbortError')),
            );
          }),
      );

      let settled = false;
      const pending = gatewayFor('gemini-3.8-flash')
        .inferHeaderMapping('t_1', 'c_1', mappingRequest)
        .finally(() => {
          settled = true;
        });

      await vi.advanceTimersByTimeAsync(19_000);
      expect(settled).toBe(false);
      await vi.advanceTimersByTimeAsync(1_000);

      expect(await pending).toEqual({ mappings: {}, source: 'local' });
      expect(loggedFallback()).toContain('timed out after 20s');
    });

    it('logs a network error by name and code, never its message', async () => {
      vi.spyOn(globalThis, 'fetch').mockRejectedValue(
        new TypeError(
          `fetch failed for https://generativelanguage.googleapis.com/?key=${API_KEY}`,
          { cause: Object.assign(new Error('getaddrinfo failed'), { code: 'ENOTFOUND' }) },
        ),
      );

      const res = await gatewayFor('gemini-3.8-flash').inferHeaderMapping(
        't_1',
        'c_1',
        mappingRequest,
      );

      expect(res.source).toBe('local');
      expect(loggedFallback()).toContain('TypeError (ENOTFOUND)');
    });
  });

  describe('Smart Employee Import (Row 5 headers, DD-MM-YYYY, Employee Name, "-")', () => {
    let importService: EmployeeImportService;

    beforeEach(() => {
      const mockRepo = {
        createImport: vi.fn().mockImplementation((data) => Promise.resolve({ ...data })),
        createImportRows: vi.fn().mockResolvedValue(undefined),
      } as unknown as EmployeeImportRepository;

      const emptyDb = {
        select: vi.fn().mockReturnValue({
          from: vi.fn().mockReturnValue({ where: vi.fn().mockResolvedValue([]) }),
        }),
      };

      importService = new EmployeeImportService(mockRepo, emptyDb);
    });

    it('auto-detects Row 5 headers, splits Employee Name, and normalizes DD-MM-YYYY dates locally', async () => {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('Active Employees');
      ws.addRow(['APJ 3D Design Solutions - Active Employee Details']);
      ws.addRow(['Confidential: contains salary']);
      ws.addRow([]);
      ws.addRow(['EMPLOYEE', 'PERSONAL']);
      ws.addRow([
        'S.No',
        'Emp ID',
        'Employee Name',
        'Joining Date',
        'Employment Type',
        'Probation (Dec 2026)',
        'Email (login)',
      ]);
      ws.addRow([
        1,
        '-',
        'Ankur Barai',
        '02-12-2026',
        'Salaried',
        'On probation',
        'ankur@apj3d.in',
      ]);

      const buffer = Buffer.from(await wb.xlsx.writeBuffer());
      const summary = await importService.validateImportFile(
        't_1',
        'c_1',
        'usr_1',
        {
          fileName: 'tapin.xlsx',
          fileFormat: 'xlsx',
          fileSize: buffer.length,
          buffer,
        },
        { skipDuplicates: true, autoGenerateId: true, smartImport: true },
      );

      expect(summary.totalRecords).toBe(1);
      expect(summary.validRecords).toBe(1);
      expect(summary.rows[0]?.status).toBe('valid');
      expect(summary.rows[0]?.employeeName).toBe('Ankur Barai');
      expect(summary.rows[0]?.workEmail).toBe('ankur@apj3d.in');
    });
  });
});
