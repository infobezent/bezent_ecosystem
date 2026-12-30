/**
 * Employee Self-Service types of the Workforce module: the employee's own
 * profile, career history, documents and requests (served under /api/v1/ess).
 */

export interface EssEmployeeSummary {
  id: string;
  tenantId: string;
  companyId: string;
  employeeNumber: string;
  firstName: string;
  lastName: string | null;
  email: string;
  workPhone?: string | null;
  departmentId: string | null;
  departmentName?: string | null;
  departmentCode?: string | null;
  designationId: string | null;
  designationTitle?: string | null;
  designationCode?: string | null;
  locationId: string | null;
  locationName?: string | null;
  reportingManagerId?: string | null;
  reportingManagerName?: string | null;
  reportingManagerDesignation?: string | null;
  employmentType: string;
  employmentStatus: string;
  joiningDate: string;
  probationEndDate?: string | null;
  confirmationDate?: string | null;
  confirmedJoiningDate?: string | null;
  contractEndDate?: string | null;
  noticePeriodDays?: number | null;
  gender?: string | null;
  avatarPreference?: string | null;
  gradeName?: string | null;
  workMode?: string | null;
}

export interface EssCareerEvent {
  id: string;
  eventType:
    | 'designation_change'
    | 'department_change'
    | 'location_transfer'
    | 'employment_type_change'
    | 'confirm_employee';
  eventLabel: string;
  effectiveDate: string;
  previousValue: string | null;
  newValue: string | null;
  appliedAt: string | null;
}

export interface EssAssignedShift {
  id: string | null;
  name: string;
  code: string | null;
  startTime: string;
  endTime: string;
  workingDays: string[];
  breakMinutes: number;
  lunchMinutes: number;
  timeZone: string | null;
  resolutionSource: string;
}

export interface EssFullProfile {
  employee: EssEmployeeSummary;
  personal: Record<string, unknown> | null;
  familyMembers: Array<Record<string, unknown>>;
  emergencyContacts: Array<Record<string, unknown>>;
  bankAccount: {
    bankName: string;
    accountHolderName: string;
    maskedAccountNumber: string;
    ifscCode: string;
    branchName: string | null;
    bankLocation: string | null;
  } | null;
  skills: Array<Record<string, unknown>>;
  workSchedule: Record<string, unknown> | null;
  assignedShift?: EssAssignedShift | null;
  careerHistory?: EssCareerEvent[];
}

export interface EssDocumentDto {
  id: string;
  category:
    | 'personal_identity'
    | 'address_proof'
    | 'education'
    | 'previous_employment'
    | 'bank_payroll'
    | 'tax_other';
  documentName: string;
  documentNumber: string | null;
  status:
    'pending' | 'under_review' | 'verified' | 'rejected' | 'resubmission_required' | 'expired';
  expiryDate: string | null;
  verificationRemarks?: string | null;
  attachmentName?: string | null;
  attachmentMimeType?: string | null;
  attachmentSizeBytes?: number | null;
  attachmentUrl?: string | null;
  fileAvailable: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateContactDetailsInput {
  personalEmail?: string | null;
  homePhone?: string | null;
  businessPhone?: string | null;
  workPhone?: string | null;
  addressStreet?: string | null;
  addressLine2?: string | null;
  addressCity?: string | null;
  addressDistrict?: string | null;
  addressState?: string | null;
  addressPostalCode?: string | null;
  addressCountry?: string | null;
  isPermanentSameAsCurrent?: boolean;
  permanentAddressStreet?: string | null;
  permanentAddressLine2?: string | null;
  permanentAddressCity?: string | null;
  permanentAddressDistrict?: string | null;
  permanentAddressState?: string | null;
  permanentAddressPostalCode?: string | null;
  permanentAddressCountry?: string | null;
}

export interface EmergencyContactItemInput {
  priority: 'primary' | 'secondary';
  name: string;
  relationship: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  isPrivate?: boolean;
}

export interface FamilyMemberItemInput {
  name: string;
  relationship: string;
  dateOfBirth?: string | null;
  phone?: string | null;
}

export interface CreateProfileChangeRequestInput {
  subject: string;
  section: 'personal' | 'emergency_contact' | 'bank_account' | 'address';
  changes: Record<string, unknown>;
  reason: string;
}

export interface EssProfileChangeRequestDto {
  id: string;
  requestType:
    | 'profile_change'
    | 'attendance_regularization'
    | 'document_request'
    | 'general_service'
    | string;
  subject: string;
  section?: string;
  reason?: string | null;
  changes?: Record<string, unknown>;
  details: {
    section?: string;
    changes?: Record<string, unknown>;
    reason?: string | null;
    [key: string]: unknown;
  };
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  reviewerNotes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SubmitDocumentInput {
  category:
    | 'personal_identity'
    | 'address_proof'
    | 'education'
    | 'previous_employment'
    | 'bank_payroll'
    | 'tax_other';
  documentName: string;
  documentNumber?: string;
  expiryDate?: string;
  attachment?: {
    fileName: string;
    mimeType: string;
    dataBase64: string;
  };
}
