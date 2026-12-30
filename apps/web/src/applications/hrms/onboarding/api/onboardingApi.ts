import { appConfig } from '../../../../app/config/env';
import { authorizedFetch } from '../../../../platform/auth';

export interface CompanyMaster {
  id: string;
  name: string;
  code: string;
}

export interface DepartmentMaster {
  id: string;
  name: string;
  code: string;
}

export interface DesignationMaster {
  id: string;
  name: string;
  code: string;
}

export interface LocationMaster {
  id: string;
  name: string;
  code: string;
  city?: string | null;
  country?: string | null;
}

export interface OrganizationMasters {
  company: CompanyMaster;
  departments: DepartmentMaster[];
  designations: DesignationMaster[];
  locations: LocationMaster[];
}

export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'intern';
export type OnboardingStage =
  'preboarding' | 'documents' | 'induction' | 'completed' | (string & {});
export type OnboardingStatus = 'draft' | 'active' | 'withdrawn' | 'completed';

export interface OnboardingProgressSummary {
  completedCount: number;
  totalCount: number;
  percentage: number;
  pendingDocumentsCount: number;
  overdueTasksCount: number;
  pendingApprovalsCount: number;
  mandatoryIncompleteCount: number;
}

export interface OnboardingCaseHistoryItem {
  id: string;
  caseId: string;
  fromStage: string | null;
  toStage: string;
  action: 'transition' | 'revert' | 'withdraw' | 'complete';
  notes: string | null;
  createdAt: string;
}

export interface OnboardingCaseItem {
  id: string;
  tenantId: string;
  companyId: string;
  candidateCode?: string | null;
  firstName: string;
  lastName?: string | null;
  fullName: string;
  email: string;
  phone?: string | null;
  joiningDate: string;
  employmentType: EmploymentType;
  stage: OnboardingStage;
  status: OnboardingStatus;
  version?: number;
  draftPayload?: Record<string, unknown> | null;
  assignedHrId?: string | null;
  assignedHrName?: string | null;
  progress?: OnboardingProgressSummary;
  withdrawalReason?: string | null;
  withdrawnAt?: string | null;
  completedAt?: string | null;
  departmentId: string;
  departmentName?: string | null;
  designationId: string;
  designationName?: string | null;
  locationId?: string | null;
  locationName?: string | null;
  createdAt: string;
  updatedAt?: string;
}

export interface CreateNewHirePayload {
  firstName: string;
  lastName?: string;
  email: string;
  phone?: string;
  companyId: string;
  departmentId: string;
  designationId: string;
  locationId?: string;
  joiningDate: string;
  employmentType?: EmploymentType;
}

export interface PaginationMetadata {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface StageCounts {
  all: number;
  preboarding: number;
  documents: number;
  induction?: number;
  completed: number;
  withdrawn?: number;
  [stageKey: string]: number | undefined;
}

export interface FetchNewHiresOptions {
  page?: number;
  pageSize?: number;
  stage?: string;
  search?: string;
  departmentId?: string;
  departmentIds?: string[];
  locationId?: string;
  locationIds?: string[];
  employmentType?: string;
  status?: string;
  joiningDateFrom?: string;
  joiningDateTo?: string;
  assignedHr?: string;
}

export interface PaginatedNewHiresResponse {
  data: OnboardingCaseItem[];
  pagination: PaginationMetadata;
  counts: StageCounts;
}

export async function fetchOrganizationMasters(): Promise<OrganizationMasters> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/organization/masters`);
  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    throw new Error(errorJson.error?.message || 'Failed to fetch organization masters');
  }
  const json = await res.json();
  return json.data;
}

export async function fetchNewHiresPaginated(
  options: FetchNewHiresOptions = {},
): Promise<PaginatedNewHiresResponse> {
  const params = new URLSearchParams();
  if (options.page) params.set('page', String(options.page));
  if (options.pageSize) params.set('pageSize', String(options.pageSize));
  if (options.stage && options.stage !== 'all') params.set('stage', options.stage);
  if (options.search) params.set('search', options.search);
  if (options.departmentId) params.set('departmentId', options.departmentId);
  if (options.departmentIds && options.departmentIds.length > 0) {
    params.set('departmentIds', options.departmentIds.join(','));
  }
  if (options.locationId) params.set('locationId', options.locationId);
  if (options.locationIds && options.locationIds.length > 0) {
    params.set('locationIds', options.locationIds.join(','));
  }
  if (options.employmentType) params.set('employmentType', options.employmentType);
  if (options.status) params.set('status', options.status);
  if (options.joiningDateFrom) params.set('joiningDateFrom', options.joiningDateFrom);
  if (options.joiningDateTo) params.set('joiningDateTo', options.joiningDateTo);
  if (options.assignedHr) params.set('assignedHr', options.assignedHr);

  const queryString = params.toString() ? `?${params.toString()}` : '';
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/onboarding/new-hires${queryString}`,
  );
  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    throw new Error(errorJson.error?.message || 'Failed to fetch onboarding cases');
  }
  const json = await res.json();
  return {
    data: json.data || [],
    pagination: json.pagination || {
      page: options.page || 1,
      pageSize: options.pageSize || 25,
      totalItems: 0,
      totalPages: 0,
    },
    counts: json.counts || {
      all: 0,
      preboarding: 0,
      documents: 0,
      completed: 0,
    },
  };
}

export async function fetchNewHires(): Promise<OnboardingCaseItem[]> {
  const res = await fetchNewHiresPaginated({ pageSize: 100 });
  return res.data;
}

export async function createNewHire(payload: CreateNewHirePayload): Promise<OnboardingCaseItem> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/onboarding/new-hires`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    const message = errorJson.error?.message || 'Failed to create new hire';
    const details = errorJson.error?.details
      ? Object.values(errorJson.error.details).join(', ')
      : '';
    throw new Error(details ? `${message}: ${details}` : message);
  }

  const json = await res.json();
  return json.data;
}

export async function transitionCaseStage(
  caseId: string,
  payload: {
    toStage: string;
    notes?: string;
    version: number;
  },
): Promise<OnboardingCaseItem> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/onboarding/cases/${encodeURIComponent(caseId)}/stage`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );

  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    const message = errorJson.error?.message || 'Failed to transition stage';
    const details = errorJson.error?.details
      ? Object.values(errorJson.error.details).join(', ')
      : '';
    throw new Error(details ? `${message}: ${details}` : message);
  }

  const json = await res.json();
  return json.data;
}

export async function fetchOnboardingCaseById(caseId: string): Promise<OnboardingCaseItem> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/onboarding/cases/${encodeURIComponent(caseId)}`,
  );
  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    throw new Error(errorJson.error?.message || 'Failed to fetch onboarding case');
  }
  const json = await res.json();
  return json.data;
}

export async function updateOnboardingCase(
  caseId: string,
  payload: {
    firstName?: string;
    lastName?: string;
    email?: string;
    phone?: string;
    departmentId?: string;
    designationId?: string;
    locationId?: string;
    joiningDate?: string;
    employmentType?: EmploymentType;
    draftPayload?: Record<string, unknown>;
    version?: number;
  },
): Promise<OnboardingCaseItem> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/onboarding/cases/${encodeURIComponent(caseId)}`,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    throw new Error(errorJson.error?.message || 'Failed to update onboarding record');
  }
  const json = await res.json();
  return json.data;
}

export async function withdrawOnboardingCase(
  caseId: string,
  payload: { reason: string; version: number },
): Promise<OnboardingCaseItem> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/onboarding/cases/${encodeURIComponent(caseId)}/withdraw`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  );
  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    throw new Error(errorJson.error?.message || 'Failed to withdraw onboarding case');
  }
  const json = await res.json();
  return json.data;
}

export async function fetchOnboardingCaseHistory(
  caseId: string,
): Promise<OnboardingCaseHistoryItem[]> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/onboarding/cases/${encodeURIComponent(caseId)}/history`,
  );
  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    throw new Error(errorJson.error?.message || 'Failed to fetch stage history');
  }
  const json = await res.json();
  return json.data || [];
}

export async function exportNewHiresExcel(
  options: FetchNewHiresOptions = {},
): Promise<{ blob: Blob; fileName: string }> {
  const params = new URLSearchParams();
  if (options.stage && options.stage !== 'all') params.set('stage', options.stage);
  if (options.search) params.set('search', options.search);
  if (options.departmentId) params.set('departmentId', options.departmentId);
  if (options.departmentIds && options.departmentIds.length > 0) {
    params.set('departmentIds', options.departmentIds.join(','));
  }
  if (options.locationId) params.set('locationId', options.locationId);
  if (options.locationIds && options.locationIds.length > 0) {
    params.set('locationIds', options.locationIds.join(','));
  }
  if (options.employmentType) params.set('employmentType', options.employmentType);
  if (options.status) params.set('status', options.status);
  if (options.joiningDateFrom) params.set('joiningDateFrom', options.joiningDateFrom);
  if (options.joiningDateTo) params.set('joiningDateTo', options.joiningDateTo);
  if (options.assignedHr) params.set('assignedHr', options.assignedHr);

  const queryString = params.toString() ? `?${params.toString()}` : '';
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/onboarding/new-hires/export${queryString}`,
  );
  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    throw new Error(errorJson.error?.message || 'Failed to export onboarding report');
  }

  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const fileName =
    match?.[1] || `BEZENT_Onboarding_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
  const blob = await res.blob();
  return { blob, fileName };
}

export type OnboardingColumnDataType = 'text' | 'number' | 'date' | 'dropdown' | 'checkbox';

export interface OnboardingTableColumnConfig {
  key: string;
  label: string;
  kind: 'default' | 'custom';
  fixed?: boolean;
  visible: boolean;
  order: number;
  width?: number;
  dataType?: OnboardingColumnDataType;
  options?: string[];
  defaultValue?: string | number | boolean | null;
  required?: boolean;
}

export const DEFAULT_ONBOARDING_COLUMNS: readonly OnboardingTableColumnConfig[] = [
  {
    key: 'newHire',
    label: 'New Hire',
    kind: 'default',
    fixed: true,
    visible: true,
    order: 0,
    width: 260,
  },
  { key: 'department', label: 'Department', kind: 'default', visible: true, order: 1, width: 170 },
  {
    key: 'location',
    label: 'Work Location',
    kind: 'default',
    visible: false,
    order: 2,
    width: 160,
  },
  {
    key: 'employment',
    label: 'Employment Type',
    kind: 'default',
    visible: false,
    order: 3,
    width: 150,
  },
  {
    key: 'joiningDate',
    label: 'Date of Joining',
    kind: 'default',
    visible: true,
    order: 4,
    width: 140,
  },
  { key: 'stage', label: 'Onboarding Stage', kind: 'default', visible: true, order: 5, width: 180 },
  { key: 'progress', label: 'Progress', kind: 'default', visible: true, order: 6, width: 130 },
  { key: 'assignedHr', label: 'Assigned HR', kind: 'default', visible: true, order: 7, width: 160 },
  {
    key: 'actions',
    label: 'Actions',
    kind: 'default',
    fixed: true,
    visible: true,
    order: 999,
    width: 130,
  },
];

export async function fetchOnboardingColumns(): Promise<OnboardingTableColumnConfig[]> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/onboarding/columns`);
  if (!res.ok) {
    throw new Error('Failed to load column preferences');
  }
  const json = await res.json();
  return Array.isArray(json.data) ? json.data : [...DEFAULT_ONBOARDING_COLUMNS];
}

export async function saveOnboardingColumns(
  columns: OnboardingTableColumnConfig[],
): Promise<OnboardingTableColumnConfig[]> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/onboarding/columns`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ columns }),
  });
  if (!res.ok) {
    const errorJson = await res.json().catch(() => ({}));
    throw new Error(errorJson.error?.message || 'Failed to save column preferences');
  }
  const json = await res.json();
  return Array.isArray(json.data) ? json.data : columns;
}
