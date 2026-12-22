import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  EmployeeAdministrationApiError,
  exportEmployeeActionsXlsx,
} from '../../employee-administration/api/employeeAdministrationApi';
import * as auth from '../../../../platform/auth';

describe('exportEmployeeActionsXlsx', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('requests /hrms/employee-actions/export with filters and returns blob and filename', async () => {
    const mockBlob = new Blob(['xlsx-bytes'], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const fetchSpy = vi.spyOn(auth, 'authorizedFetch').mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({
        'Content-Disposition': 'attachment; filename="BEZENT_Promotions_2026-12-22.xlsx"',
      }),
      blob: async () => mockBlob,
    } as unknown as Response);

    const result = await exportEmployeeActionsXlsx({
      search: 'Priya',
      status: 'pending',
      actionTypes: ['designation_change'],
      departmentId: 'dept-1',
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const calledUrl = String(fetchSpy.mock.calls[0]?.[0]);
    expect(calledUrl).toContain('/hrms/employee-actions/export?');
    expect(calledUrl).toContain('search=Priya');
    expect(calledUrl).toContain('status=pending');
    expect(calledUrl).toContain('actionTypes=designation_change');
    expect(calledUrl).toContain('departmentId=dept-1');
    expect(result.fileName).toBe('BEZENT_Promotions_2026-12-22.xlsx');
    expect(result.blob).toBe(mockBlob);
  });

  it('throws EmployeeAdministrationApiError with server message when no records match', async () => {
    vi.spyOn(auth, 'authorizedFetch').mockResolvedValue({
      ok: false,
      status: 404,
      json: async () => ({
        error: {
          code: 'NO_EXPORT_RECORDS',
          message: 'No promotion records available to export.',
        },
      }),
    } as unknown as Response);

    await expect(exportEmployeeActionsXlsx({ status: 'pending' })).rejects.toMatchObject({
      name: 'EmployeeAdministrationApiError',
      status: 404,
      code: 'NO_EXPORT_RECORDS',
      message: 'No promotion records available to export.',
    } satisfies Partial<EmployeeAdministrationApiError>);
  });
});
