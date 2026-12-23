import { essRequest } from './essApi';

/**
 * ESS client of the Workforce module: the employee's own profile, career
 * history, documents and requests (/api/v1/ess/profile*, /career-history,
 * /documents*, /requests*).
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
  avatarPreference?: 'male' | 'female' | 'neutral' | string | null;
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

export interface EssDocument {
  id: string;
  category:
    | 'personal_identity'
    | 'address_proof'
    | 'education'
    | 'previous_employment'
    | 'bank_payroll'
    | 'tax_other';
  documentName: string;
  documentType?: string | null;
  documentNumber?: string | null;
  status:
    'pending' | 'under_review' | 'verified' | 'rejected' | 'resubmission_required' | 'expired';
  expiryDate?: string | null;
  verificationRemarks?: string | null;
  attachmentName?: string | null;
  attachmentMimeType?: string | null;
  attachmentSizeBytes?: number | null;
  attachmentUrl?: string | null;
  fileAvailable?: boolean;
  createdAt: string;
}

export interface EssRequest {
  id: string;
  requestType:
    | 'profile_change'
    | 'attendance_regularization'
    | 'on_duty'
    | 'overtime'
    | 'comp_off'
    | 'document_request'
    | 'general_service';
  subject: string;
  details: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  reviewerNotes?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface EssPersonalDetails {
  employeeId?: string;
  middleName?: string | null;
  preferredName?: string | null;
  gender?: string | null;
  dateOfBirth?: string | null;
  maritalStatus?: string | null;
  bloodGroup?: string | null;
  nationality?: string | null;
  nativeLanguage?: string | null;
  fatherName?: string | null;
  guardianName?: string | null;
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

export interface EssEmergencyContact {
  id?: string;
  priority: 'primary' | 'secondary';
  name: string;
  relationship: string;
  phone: string;
  email?: string | null;
  address?: string | null;
  isPrivate?: boolean;
}

export interface EssFamilyMember {
  id?: string;
  name: string;
  relationship: string;
  dateOfBirth?: string | null;
  phone?: string | null;
  sortOrder?: number;
}

export interface EssSkill {
  id?: string;
  skillName: string;
  skillType: string;
  proficiency: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert' | string;
  level?: string | null;
  assessedOn?: string | null;
  yearsOfExperience?: number | null;
  sortOrder?: number;
}

export interface EssWorkSchedule {
  workingCalendar?: string | null;
  workSchedule?: string | null;
  workingDays?: string[];
  startTime?: string | null;
  endTime?: string | null;
  breakMinutes?: number | null;
  lunchMinutes?: number | null;
  timeZone?: string | null;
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
  personal: EssPersonalDetails | null;
  familyMembers: EssFamilyMember[];
  emergencyContacts: EssEmergencyContact[];
  bankAccount: {
    bankName: string;
    accountHolderName: string;
    maskedAccountNumber: string;
    ifscCode: string;
    branchName: string | null;
    bankLocation?: string | null;
  } | null;
  skills: EssSkill[];
  workSchedule: EssWorkSchedule | null;
  assignedShift?: EssAssignedShift | null;
  careerHistory?: EssCareerEvent[];
}

export const essProfileApi = {
  // Profile
  getProfile: () => essRequest<EssFullProfile>('/profile'),
  getCareerHistory: () => essRequest<EssCareerEvent[]>('/career-history'),
  updateContactDetails: (payload: Partial<EssPersonalDetails>) =>
    essRequest<EssFullProfile>('/profile/personal', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  updateEmergencyContacts: (payload: EssEmergencyContact[]) =>
    essRequest<EssFullProfile>('/profile/emergency-contacts', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  updateFamilyMembers: (payload: EssFamilyMember[]) =>
    essRequest<EssFullProfile>('/profile/family-members', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  getProfileChangeRequests: () => essRequest<EssRequest[]>('/profile/change-requests'),
  submitProfileChangeRequest: (payload: {
    subject: string;
    section: 'personal' | 'emergency_contact' | 'bank_account' | 'address';
    changes: Record<string, unknown>;
    reason: string;
  }) =>
    essRequest<EssRequest>('/profile/change-requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  // Documents
  getDocuments: () => essRequest<{ documents: EssDocument[] }>('/documents'),
  uploadDocument: (payload: {
    category: EssDocument['category'];
    documentName: string;
    documentNumber?: string;
    expiryDate?: string;
    attachment?: {
      fileName: string;
      mimeType: string;
      dataBase64: string;
    };
  }) =>
    essRequest<EssDocument>('/documents/upload', { method: 'POST', body: JSON.stringify(payload) }),

  // Requests
  getRequests: () => essRequest<{ requests: EssRequest[] }>('/requests'),
  createRequest: (payload: {
    requestType: 'document_request' | 'general_service';
    subject: string;
    details?: Record<string, unknown>;
  }) => essRequest<EssRequest>('/requests', { method: 'POST', body: JSON.stringify(payload) }),
  cancelRequest: (id: string) =>
    essRequest<EssRequest>(`/requests/${id}/cancel`, { method: 'POST' }),
};
