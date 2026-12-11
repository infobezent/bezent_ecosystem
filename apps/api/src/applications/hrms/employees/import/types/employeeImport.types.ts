export interface ImportOptions {
  skipDuplicates?: boolean;
  sendInvitations?: boolean;
  autoGenerateId?: boolean;
  smartImport?: boolean;
}

export type ImportIssueCategory = 'required' | 'format' | 'duplicate' | 'reference';

export interface ImportIssue {
  category: ImportIssueCategory;
  field: string;
  message: string;
}

export type ImportRowStatus = 'valid' | 'error' | 'duplicate' | 'imported' | 'skipped';

export interface ParsedEmployeeRow {
  rowNumber: number;
  employeeNumber?: string;
  firstName: string;
  middleName?: string;
  lastName?: string;
  workEmail: string;
  personalEmail?: string;
  phone?: string;
  gender?: string;
  dateOfBirth?: string;
  dateOfJoining: string;
  employmentType: string;
  employeeStatus: string;
  department?: string;
  designation?: string;
  jobLevel?: string;
  reportingManagerId?: string;
  workLocation?: string;
  probationStartDate?: string;
  probationEndDate?: string;
  confirmationDate?: string;
  contractStartDate?: string;
  contractEndDate?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  country?: string;
  postalCode?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  emergencyContactRelationship?: string;
  skills?: string;
  notes?: string;
  status: ImportRowStatus;
  issues: ImportIssue[];
  rawData: Record<string, unknown>;
  // Resolved foreign keys:
  departmentId?: string | null;
  designationId?: string | null;
  locationId?: string | null;
  resolvedReportingManagerId?: string | null;
  inFileManagerEmployeeNumber?: string | null;
  hierarchyDepth?: number;
}

export interface ValidationSummary {
  id: string;
  fileName: string;
  fileFormat: 'xlsx' | 'csv';
  fileSize: number;
  totalRecords: number;
  validRecords: number;
  errorRecords: number;
  duplicateRecords: number;
  status: string;
  options: ImportOptions;
  rows: Array<{
    id?: string;
    rowNumber: number;
    employeeName: string;
    employeeNumber?: string;
    workEmail?: string;
    department?: string;
    designation?: string;
    workLocation?: string;
    status: ImportRowStatus;
    issues: ImportIssue[];
    rawData?: Record<string, unknown>;
  }>;
}

/** Why a portal invitation could not be delivered to one imported employee. */
export interface ImportInvitationFailure {
  employeeId: string;
  employeeNumber: string;
  workEmail: string;
  stage: 'provisioning' | 'email';
  reason: string;
}

export interface ProcessImportResult {
  importId: string;
  totalRecords: number;
  importedRecords: number;
  skippedRecords: number;
  errorRecords: number;
  status: 'completed' | 'completed_with_errors' | 'failed';
  message: string;
  /** Whether `ImportOptions.sendInvitations` was set for this run. */
  invitationsRequested: boolean;
  invitationsSent: number;
  invitationsFailed: number;
  /**
   * Imported employees not invited because their status is not eligible for
   * ESS sign-in (`pending_activation`). Always 0 when invitations are off.
   */
  invitationsSkipped: number;
  invitationFailures: ImportInvitationFailure[];
}
