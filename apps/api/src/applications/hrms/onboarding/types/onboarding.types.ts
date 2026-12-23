export type EmploymentType = 'full_time' | 'part_time' | 'contract' | 'intern';
export type OnboardingStage =
  'preboarding' | 'documents' | 'induction' | 'completed' | (string & {});
export type OnboardingStatus = 'draft' | 'active' | 'withdrawn' | 'completed';

export interface CreateNewHireDto {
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

export interface CreateCaseDto {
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
  status?: 'draft' | 'active';
}

export interface UpdateDraftDto {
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
}

export interface SubmitCaseDto {
  firstName: string;
  lastName?: string;
  email: string;
  phone?: string;
  departmentId: string;
  designationId: string;
  locationId?: string;
  joiningDate: string;
  employmentType?: EmploymentType;
  version?: number;
}

export interface OnboardingProgressSummary {
  completedCount: number;
  totalCount: number;
  percentage: number;
  pendingDocumentsCount: number;
  overdueTasksCount: number;
  pendingApprovalsCount: number;
  mandatoryIncompleteCount: number;
}

export interface OnboardingCaseListItem {
  id: string;
  tenantId: string;
  companyId: string;
  candidateCode?: string | null;
  firstName: string | null;
  lastName?: string | null;
  fullName: string;
  email: string | null;
  phone?: string | null;
  joiningDate: string | null;
  employmentType: EmploymentType;
  stage: OnboardingStage;
  status: OnboardingStatus;
  version: number;
  draftPayload?: Record<string, unknown> | null;
  assignedHrId?: string | null;
  assignedHrName?: string | null;
  progress?: OnboardingProgressSummary;
  withdrawalReason?: string | null;
  withdrawnAt?: Date | null;
  completedAt?: Date | null;
  departmentId: string | null;
  departmentName?: string | null;
  designationId: string | null;
  designationName?: string | null;
  locationId: string | null;
  locationName?: string | null;
  createdAt: Date;
  updatedAt?: Date;
}

export interface TransitionStageDto {
  toStage: string;
  notes?: string;
  version: number;
}

export interface WithdrawCaseDto {
  reason: string;
  version: number;
}

export interface OnboardingCaseHistoryItem {
  id: string;
  tenantId: string;
  companyId: string;
  caseId: string;
  fromStage: string | null;
  toStage: string;
  action: 'transition' | 'revert' | 'withdraw' | 'complete';
  notes: string | null;
  createdAt: Date;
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

export interface PaginatedNewHiresResult {
  items: OnboardingCaseListItem[];
  pagination: PaginationMetadata;
  counts: StageCounts;
}

export interface ListNewHiresParams {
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
