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

export interface CreateEmployeeDto {
  employeeNumber?: string | null;
  userId?: string | null;
  firstName: string;
  lastName?: string | null;
  email: string;
  phone?: string | null;
  departmentId?: string | null;
  designationId?: string | null;
  locationId?: string | null;
  reportingManagerId?: string | null;
  joiningDate: string; // YYYY-MM-DD
  confirmedJoiningDate?: string | null; // YYYY-MM-DD
  probationEndDate?: string | null; // YYYY-MM-DD
  sourceOfHire?: SourceOfHire | null;
  referralCode?: string | null;
  referredByEmployeeId?: string | null;
  noticePeriodDays?: number | null;
  contractEndDate?: string | null; // YYYY-MM-DD
  employmentType?: EmploymentType;
  employmentStatus?: EmploymentStatus;
}

export interface UpdateEmployeeDto {
  firstName?: string;
  lastName?: string | null;
  email?: string;
  phone?: string | null;
  departmentId?: string | null;
  designationId?: string | null;
  locationId?: string | null;
  reportingManagerId?: string | null;
  joiningDate?: string;
  confirmedJoiningDate?: string | null;
  probationEndDate?: string | null;
  employmentType?: EmploymentType;
  employmentStatus?: EmploymentStatus;
  noticePeriodDays?: number | null;
  contractEndDate?: string | null;
  userId?: string | null;
  referralCode?: string | null;
  referredByEmployeeId?: string | null;
}

export interface EmployeeListItem {
  id: string;
  tenantId: string;
  companyId: string;
  employeeNumber: string;
  userId: string | null;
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
  referralCode: string | null;
  referredByEmployeeId: string | null;
  referredByName: string | null;
  joiningDate: string;
  confirmedJoiningDate: string | null;
  probationEndDate: string | null;
  confirmationDate: string | null;
  lastWorkingDate: string | null;
  sourceOfHire: SourceOfHire | null;
  noticePeriodDays: number | null;
  contractEndDate: string | null;
  employmentType: EmploymentType;
  employmentStatus: EmploymentStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type EmployeeDetails = EmployeeListItem;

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

export interface PaginatedEmployeesResult {
  items: EmployeeListItem[];
  pagination: PaginationMetadata;
  statusCounts?: EmployeeStatusCounts;
}

export type EmployeeSortColumn =
  'employee' | 'department' | 'location' | 'employment' | 'joinedDate' | 'status';
export type EmployeeSortOrder = 'asc' | 'desc';

export interface ListEmployeesParams {
  page?: number;
  pageSize?: number;
  search?: string;
  sortBy?: EmployeeSortColumn;
  sortOrder?: EmployeeSortOrder;
  departmentId?: string;
  departmentIds?: string[];
  designationId?: string;
  locationId?: string;
  locationIds?: string[];
  employmentType?: EmploymentType;
  employmentStatus?: EmploymentStatus;
  employmentStatuses?: EmploymentStatus[];
  joiningDateFrom?: string;
  joiningDateTo?: string;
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

export interface DistributionTrendsResult {
  granularity: DistributionTrendGranularity;
  metricUnit: string;
  primaryDeptLabel: string;
  primaryLocLabel: string;
  primaryEmpLabel: string;
  points: DistributionTrendPoint[];
}
