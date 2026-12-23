import { appConfig } from '../../../../app/config/env';
import { authorizedFetch } from '../../../../platform/auth';

/**
 * Employees API client — canonical HRMS employee records (Employee ≠ User ≠
 * Candidate). Every call hits the real backend; failures surface as
 * `EmployeesApiError`, never as fallback data.
 */

export type SourceOfHire =
  'direct_applicant' | 'referral' | 'agency' | 'campus' | 'linkedin' | 'other';
export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'intern';
export type EmploymentStatus =
  | 'pending_activation'
  | 'active'
  | 'probation'
  | 'notice'
  | 'terminated'
  | 'suspended'
  | 'resigned';

export interface EmployeeRecord {
  id: string;
  employeeNumber: string;
  userId?: string | null;
  firstName: string;
  lastName: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  departmentId: string | null;
  departmentName: string | null;
  designationId: string | null;
  designationName: string | null;
  locationId: string | null;
  locationName: string | null;
  locationCountry?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  totalExperienceYears?: string | number | null;
  reportingManagerId: string | null;
  reportingManagerName: string | null;
  joiningDate: string;
  probationEndDate: string | null;
  confirmationDate: string | null;
  lastWorkingDate: string | null;
  sourceOfHire: SourceOfHire | null;
  noticePeriodDays: number | null;
  contractEndDate: string | null;
  employmentType: EmploymentType;
  employmentStatus: EmploymentStatus;
}

export interface PaginationMetadata {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export interface EmployeeStatusCounts {
  all: number;
  active: number;
  probation: number;
  pending_activation: number;
  notice: number;
  inactive: number;
}

export interface EmployeeListResponse {
  data: EmployeeRecord[];
  pagination: PaginationMetadata;
  statusCounts?: EmployeeStatusCounts;
}

export interface ListEmployeesQuery {
  search?: string;
  departmentId?: string;
  departmentIds?: string[];
  locationId?: string;
  locationIds?: string[];
  employmentType?: EmploymentType;
  employmentStatus?: EmploymentStatus;
  employmentStatuses?: EmploymentStatus[];
  joiningDateFrom?: string;
  joiningDateTo?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  page?: number;
  pageSize?: number;
}

export class EmployeesApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status: number, code: string) {
    super(message);
    this.name = 'EmployeesApiError';
    this.status = status;
    this.code = code;
  }
}

async function request<T>(path: string): Promise<T> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}${path}`);

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const error = (body as { error?: { message?: string; code?: string } } | null)?.error;
    throw new EmployeesApiError(
      error?.message ?? `Request failed with status ${res.status}`,
      res.status,
      error?.code ?? 'REQUEST_FAILED',
    );
  }

  return body as T;
}

export async function fetchEmployees(
  query: ListEmployeesQuery = {},
): Promise<EmployeeListResponse> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== '') {
      if (Array.isArray(value)) {
        if (value.length > 0) {
          params.set(key, value.join(','));
        }
      } else {
        params.set(key, String(value));
      }
    }
  }
  const qs = params.toString();
  return request<EmployeeListResponse>(`/hrms/employees${qs ? `?${qs}` : ''}`);
}

export async function exportEmployees(query: ListEmployeesQuery = {}): Promise<EmployeeRecord[]> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (key === 'page' || key === 'pageSize') continue;
    if (value !== undefined && value !== null && value !== '') {
      if (Array.isArray(value)) {
        if (value.length > 0) {
          params.set(key, value.join(','));
        }
      } else {
        params.set(key, String(value));
      }
    }
  }
  const qs = params.toString();
  const body = await request<{ data: EmployeeRecord[] }>(
    `/hrms/employees/export${qs ? `?${qs}` : ''}`,
  );
  return body.data;
}

export async function fetchEmployee(id: string): Promise<EmployeeRecord> {
  const body = await request<{ data: EmployeeRecord }>(`/hrms/employees/${encodeURIComponent(id)}`);
  return body.data;
}

// ---------------------------------------------------------------------------
// Canonical Employee Profile (current record + employee-owned details)
// ---------------------------------------------------------------------------

export interface PersonalDetails {
  middleName: string | null;
  preferredName: string | null;
  gender: string | null;
  dateOfBirth: string | null;
  maritalStatus: string | null;
  bloodGroup: string | null;
  nationality: string | null;
  nativeLanguage: string | null;
  fatherName: string | null;
  guardianName: string | null;
  personalEmail: string | null;
  homePhone: string | null;
  businessPhone: string | null;
  workPhone: string | null;
  addressStreet: string | null;
  addressLine2?: string | null;
  addressCity: string | null;
  addressDistrict: string | null;
  addressState: string | null;
  addressPostalCode: string | null;
  addressCountry: string | null;
  isPermanentSameAsCurrent?: boolean;
  permanentAddressStreet?: string | null;
  permanentAddressLine2?: string | null;
  permanentAddressCity?: string | null;
  permanentAddressDistrict?: string | null;
  permanentAddressState?: string | null;
  permanentAddressPostalCode?: string | null;
  permanentAddressCountry?: string | null;
}

export interface FamilyMember {
  id: string;
  name: string;
  relationship: string;
  dateOfBirth: string | null;
  phone: string | null;
}

export interface Nominee {
  id: string;
  name: string;
  relationship: string;
  sharePercentage: number;
}

export interface EmergencyContact {
  id: string;
  priority: 'primary' | 'secondary';
  name: string;
  relationship: string;
  phone: string;
  email: string | null;
  address: string | null;
  isPrivate: boolean;
}

export interface BankAccount {
  accountHolderName: string;
  /** The API never returns the full account number. */
  accountNumberMasked: string;
  ifscCode: string;
  bankName: string;
  branchName: string | null;
  bankLocation: string | null;
}

export interface Skill {
  id: string;
  skillName: string;
  skillType: string;
  proficiency: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
  level: string | null;
  assessedOn: string | null;
  yearsOfExperience: number | null;
  examinerEmployeeId: string | null;
  verifiedByEmployeeId: string | null;
  mentorEmployeeId: string | null;
  examinerName: string | null;
  verifiedByName: string | null;
  mentorName: string | null;
}

export interface WorkSchedule {
  workingCalendar: string | null;
  workSchedule: string | null;
  workingDays: string[];
  startTime: string;
  endTime: string;
  breakMinutes: number;
  lunchMinutes: number;
  timeZone: string | null;
}

export interface EmployeeEducation {
  id: string;
  qualificationLevel: string;
  degreeCourse: string | null;
  specialisation: string | null;
  institution: string;
  yearOfPassing: string | null;
  score: string | null;
}

export interface EmployeeProfile {
  employee: EmployeeRecord;
  personal: PersonalDetails | null;
  familyMembers: FamilyMember[];
  nominees: Nominee[];
  educations?: EmployeeEducation[];
  emergencyContacts: EmergencyContact[];
  bankAccount: BankAccount | null;
  skills: Skill[];
  workSchedule: WorkSchedule | null;
  parentGuardians?: Array<{ id: string; name: string; relationship: string }>;
}

export async function fetchEmployeeProfile(id: string): Promise<EmployeeProfile> {
  const body = await request<{ data: EmployeeProfile }>(
    `/hrms/employees/${encodeURIComponent(id)}/profile`,
  );
  return body.data;
}

export interface CreateEmployeeRequest {
  employeeNumber?: string | null;
  firstName: string;
  lastName?: string | null;
  email: string;
  phone?: string | null;
  joiningDate: string;
  confirmedJoiningDate?: string | null;
  probationEndDate?: string | null;
  departmentId?: string | null;
  designationId?: string | null;
  locationId?: string | null;
  employmentType?: EmploymentType;
  employmentStatus?: EmploymentStatus;
  reportingManagerId?: string | null;
  sourceOfHire?: SourceOfHire | null;
  referralCode?: string | null;
  referredByEmployeeId?: string | null;
  noticePeriodDays?: number | null;
  contractEndDate?: string | null;
  autoProvisionUser?: boolean;
  details?: {
    personal?: Record<string, unknown>;
    familyMembers?: Array<Record<string, unknown>>;
    parentGuardians?: Array<Record<string, unknown>>;
    nominees?: Array<Record<string, unknown>>;
    educations?: Array<Record<string, unknown>>;
    emergencyContacts?: Array<Record<string, unknown>>;
    bankAccount?: Record<string, unknown>;
    skills?: Array<Record<string, unknown>>;
    workSchedule?: Record<string, unknown>;
  };
}

export async function createEmployee(payload: CreateEmployeeRequest): Promise<EmployeeRecord> {
  const res = await authorizedFetch(`${appConfig.apiBaseUrl}/hrms/employees`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const error = (
      body as { error?: { message?: string; code?: string; details?: unknown } } | null
    )?.error;
    throw new EmployeesApiError(
      error?.message ?? `Request failed with status ${res.status}`,
      res.status,
      error?.code ?? 'REQUEST_FAILED',
    );
  }

  return (body as { data: EmployeeRecord }).data;
}

export type UpdateEmployeeRequest = Partial<
  Pick<
    EmployeeRecord,
    | 'firstName'
    | 'lastName'
    | 'email'
    | 'phone'
    | 'departmentId'
    | 'designationId'
    | 'locationId'
    | 'reportingManagerId'
    | 'employmentType'
    | 'employmentStatus'
    | 'probationEndDate'
    | 'confirmationDate'
    | 'lastWorkingDate'
    | 'contractEndDate'
    | 'noticePeriodDays'
  >
>;

export async function updateEmployee(
  employeeId: string,
  payload: UpdateEmployeeRequest,
): Promise<EmployeeRecord> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/employees/${encodeURIComponent(employeeId)}`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const error = (
      body as { error?: { message?: string; code?: string; details?: unknown } } | null
    )?.error;
    throw new EmployeesApiError(
      error?.message ?? `Request failed with status ${res.status}`,
      res.status,
      error?.code ?? 'REQUEST_FAILED',
    );
  }

  return (body as { data: EmployeeRecord }).data;
}

export type EmployeeDetailSectionKey =
  | 'personal'
  | 'family-members'
  | 'nominees'
  | 'educations'
  | 'emergency-contacts'
  | 'bank-account'
  | 'skills'
  | 'work-schedule';

export async function updateEmployeeSection(
  employeeId: string,
  section: EmployeeDetailSectionKey,
  payload: unknown,
): Promise<EmployeeProfile> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/employees/${encodeURIComponent(employeeId)}/${section}`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const error = (
      body as { error?: { message?: string; code?: string; details?: unknown } } | null
    )?.error;
    throw new EmployeesApiError(
      error?.message ?? `Request failed with status ${res.status}`,
      res.status,
      error?.code ?? 'REQUEST_FAILED',
    );
  }

  return (body as { data: EmployeeProfile }).data;
}

export async function saveEmployeeProfileWorkspace(
  employeeId: string,
  payload: { core?: Record<string, unknown>; details?: Record<string, unknown> },
): Promise<EmployeeProfile> {
  const res = await authorizedFetch(
    `${appConfig.apiBaseUrl}/hrms/employees/${encodeURIComponent(employeeId)}/profile`,
    {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    },
  );

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const error = (
      body as { error?: { message?: string; code?: string; details?: unknown } } | null
    )?.error;
    throw new EmployeesApiError(
      error?.message ?? `Request failed with status ${res.status}`,
      res.status,
      error?.code ?? 'REQUEST_FAILED',
    );
  }

  return (body as { data: EmployeeProfile }).data;
}

export type DistributionTrendGranularity = 'day' | 'month' | 'year';

export interface DistributionTrendSlice {
  primary: number;
  other: number;
}

export interface DistributionTrendPoint {
  label: string;
  fullLabel: string;
  department: DistributionTrendSlice;
  location: DistributionTrendSlice;
  employment: DistributionTrendSlice;
}

export interface DistributionTrendsResponse {
  granularity: DistributionTrendGranularity;
  metricUnit: string;
  primaryDeptLabel: string;
  primaryLocLabel: string;
  primaryEmpLabel: string;
  points: DistributionTrendPoint[];
}

export async function fetchEmployeeDistributionTrends(
  granularity: DistributionTrendGranularity,
): Promise<DistributionTrendsResponse> {
  const params = new URLSearchParams({ granularity });
  const body = await request<{ data: DistributionTrendsResponse }>(
    `/hrms/employees/distribution-trends?${params.toString()}`,
  );
  return body.data;
}
