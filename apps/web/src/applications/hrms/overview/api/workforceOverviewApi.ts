import { appConfig } from '../../../../app/config/env';
import { authorizedFetch } from '../../../../platform/auth';
import type { fetchEmployees } from '../../employees/api/employeesApi';
import type { fetchNewHiresPaginated } from '../../onboarding/api/onboardingApi';
import type { fetchEmployeeActions } from '../../employee-administration/api/employeeAdministrationApi';
import type { fetchDocuments } from '../../documents/api/documentsApi';
import type { fetchJobRequisitions } from '../../recruitment/api/recruitmentApi';

type Body<F extends (...args: never[]) => Promise<unknown>> = Awaited<ReturnType<F>>;

/** Each section carries the same body as its own list endpoint. */
export interface WorkforceOverviewSections {
  total: Body<typeof fetchEmployees>;
  active: Body<typeof fetchEmployees>;
  newHires: Body<typeof fetchNewHiresPaginated>;
  list: Body<typeof fetchEmployees>;
  pendingActions: Body<typeof fetchEmployeeActions>;
  pendingDocuments: Body<typeof fetchDocuments>;
  expiringDocuments: Body<typeof fetchDocuments>;
  recentActions: Body<typeof fetchEmployeeActions>;
  transfers: Body<typeof fetchEmployeeActions>;
  promotions: Body<typeof fetchEmployeeActions>;
  separations: Body<typeof fetchEmployeeActions>;
  pendingTransfers: Body<typeof fetchEmployeeActions>;
  pendingPromotions: Body<typeof fetchEmployeeActions>;
  pendingSeparations: Body<typeof fetchEmployeeActions>;
  requisitions: Body<typeof fetchJobRequisitions>;
}

type RawSection = { ok: true; body: unknown } | { ok: false; status: number; message: string };

export type SettledSections = {
  [K in keyof WorkforceOverviewSections]: PromiseSettledResult<WorkforceOverviewSections[K]>;
};

/**
 * Loads every Workforce Overview section in a single request. A section the
 * user may not see (or that failed) comes back as `rejected`, exactly as the
 * separate requests used to.
 */
export async function fetchWorkforceOverview(params: {
  departmentId?: string;
  locationId?: string;
  effectiveDateFrom?: string;
  effectiveDateTo?: string;
}): Promise<SettledSections> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  const qs = query.toString();
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/workforce/overview${qs ? `?${qs}` : ''}`,
  );
  const json = (await res.json().catch(() => null)) as {
    data?: Record<string, RawSection>;
    error?: { message?: string };
  } | null;
  if (!res.ok || !json?.data) {
    throw new Error(
      json?.error?.message ?? `Failed to load the workforce overview (${res.status})`,
    );
  }
  const sections = json.data;
  const settle = (key: keyof WorkforceOverviewSections): PromiseSettledResult<never> => {
    const section = sections[key];
    if (section?.ok) return { status: 'fulfilled', value: section.body as never };
    return {
      status: 'rejected',
      reason: new Error(section && !section.ok ? section.message : 'Section missing'),
    };
  };
  return {
    total: settle('total'),
    active: settle('active'),
    newHires: settle('newHires'),
    list: settle('list'),
    pendingActions: settle('pendingActions'),
    pendingDocuments: settle('pendingDocuments'),
    expiringDocuments: settle('expiringDocuments'),
    recentActions: settle('recentActions'),
    transfers: settle('transfers'),
    promotions: settle('promotions'),
    separations: settle('separations'),
    pendingTransfers: settle('pendingTransfers'),
    pendingPromotions: settle('pendingPromotions'),
    pendingSeparations: settle('pendingSeparations'),
    requisitions: settle('requisitions'),
  };
}
