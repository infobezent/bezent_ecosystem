import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  EmptyState,
  FormField,
  FormGrid,
  IconButton,
  Inline,
  Input,
  LocaleDatePicker,
  Modal,
  Section,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import type { EmployeeProfile } from '../api/employeesApi';
import { updateEmployee, updateEmployeeSection } from '../api/employeesApi';
import {
  createDocument,
  type DocumentCategory,
  type EmployeeDocument,
} from '../../documents/api/documentsApi';
import { DocumentDetailModal } from '../../documents/components/DocumentDetail';
import {
  EMPLOYMENT_STATUS_LABELS,
  employmentStatusVariant,
  employmentTypeLabel,
  formatDate,
  getAvatarColor,
  getInitials,
} from '../model/employeeModel';

export const EDITOR_SECTIONS = [
  { id: 'personal', label: 'Personal' },
  { id: 'contact', label: 'Contact' },
  { id: 'employment', label: 'Employment' },
  { id: 'organization', label: 'Organization' },
  { id: 'payroll', label: 'Payroll' },
  { id: 'documents', label: 'Documents' },
  { id: 'additional', label: 'Additional' },
] as const;

export type EditorSectionId = (typeof EDITOR_SECTIONS)[number]['id'];

export function isEditorSection(value: string | null): value is EditorSectionId {
  return Boolean(value && EDITOR_SECTIONS.some((s) => s.id === value));
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const GENDER_OPTIONS = [
  { value: '', label: 'Select Gender' },
  { value: 'Male', label: 'Male' },
  { value: 'Female', label: 'Female' },
  { value: 'Non-Binary', label: 'Non-Binary' },
  { value: 'Prefer not to say', label: 'Prefer not to say' },
];

const MARITAL_OPTIONS = [
  { value: '', label: 'Select Marital Status' },
  { value: 'Single', label: 'Single' },
  { value: 'Married', label: 'Married' },
  { value: 'Divorced', label: 'Divorced' },
  { value: 'Widowed', label: 'Widowed' },
];

const BLOOD_GROUP_OPTIONS = [
  { value: '', label: 'Select Blood Group' },
  { value: 'A+', label: 'A+' },
  { value: 'A-', label: 'A-' },
  { value: 'B+', label: 'B+' },
  { value: 'B-', label: 'B-' },
  { value: 'AB+', label: 'AB+' },
  { value: 'AB-', label: 'AB-' },
  { value: 'O+', label: 'O+' },
  { value: 'O-', label: 'O-' },
];

const RELATIONSHIP_OPTIONS = [
  { value: 'Spouse', label: 'Spouse' },
  { value: 'Father', label: 'Father' },
  { value: 'Mother', label: 'Mother' },
  { value: 'Child', label: 'Child' },
  { value: 'Sibling', label: 'Sibling' },
  { value: 'Guardian', label: 'Guardian' },
  { value: 'Friend', label: 'Friend' },
  { value: 'Other', label: 'Other' },
];

const PROFICIENCY_OPTIONS = [
  { value: 'Beginner', label: 'Beginner' },
  { value: 'Intermediate', label: 'Intermediate' },
  { value: 'Advanced', label: 'Advanced' },
  { value: 'Expert', label: 'Expert' },
];

const DOCUMENT_CATEGORY_OPTIONS: Array<{ value: DocumentCategory; label: string }> = [
  { value: 'personal_identity', label: 'Identity Proof' },
  { value: 'address_proof', label: 'Address Proof' },
  { value: 'education', label: 'Education Certificates' },
  { value: 'previous_employment', label: 'Experience Letters' },
  { value: 'bank_payroll', label: 'Bank & Payroll Documents' },
  { value: 'tax_other', label: 'Tax & Other Documents' },
];

interface PersonalDraft {
  firstName: string;
  middleName: string;
  lastName: string;
  preferredName: string;
  dateOfBirth: string;
  gender: string;
  maritalStatus: string;
  bloodGroup: string;
  nationality: string;
  nativeLanguage: string;
  fatherName: string;
  guardianName: string;
  familyMembers: Array<{
    id: string;
    name: string;
    relationship: string;
    dateOfBirth: string;
    phone: string;
  }>;
  nominees: Array<{ id: string; name: string; relationship: string; sharePercentage: string }>;
  educations: Array<{
    id: string;
    qualificationLevel: string;
    degreeCourse: string;
    specialisation: string;
    institution: string;
    yearOfPassing: string;
    score: string;
  }>;
}

interface ContactDraft {
  email: string;
  phone: string;
  workPhone: string;
  personalEmail: string;
  homePhone: string;
  businessPhone: string;
  addressStreet: string;
  addressLine2: string;
  addressCity: string;
  addressDistrict: string;
  addressState: string;
  addressPostalCode: string;
  addressCountry: string;
  isPermanentSameAsCurrent: boolean;
  permanentAddressStreet: string;
  permanentAddressLine2: string;
  permanentAddressCity: string;
  permanentAddressDistrict: string;
  permanentAddressState: string;
  permanentAddressPostalCode: string;
  permanentAddressCountry: string;
  primaryName: string;
  primaryRelationship: string;
  primaryPhone: string;
  primaryEmail: string;
  primaryAddress: string;
  primaryIsPrivate: boolean;
  secondaryName: string;
  secondaryRelationship: string;
  secondaryPhone: string;
  secondaryEmail: string;
  secondaryAddress: string;
}

interface EmploymentDraft {
  noticePeriodDays: string;
  contractEndDate: string;
}

interface PayrollDraft {
  accountHolderName: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
  branchName: string;
  bankLocation: string;
}

interface AdditionalDraft {
  skills: Array<{
    id: string;
    skillName: string;
    skillType: string;
    proficiency: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
    yearsOfExperience: string;
  }>;
  workSchedule: string;
  workingCalendar: string;
  workingDays: string;
  startTime: string;
  endTime: string;
  breakMinutes: string;
  lunchMinutes: string;
  timeZone: string;
}

function buildPersonalDraft(p: EmployeeProfile): PersonalDraft {
  return {
    firstName: p.employee.firstName || '',
    middleName: p.personal?.middleName || '',
    lastName: p.employee.lastName || '',
    preferredName: p.personal?.preferredName || '',
    dateOfBirth: p.personal?.dateOfBirth || '',
    gender: p.personal?.gender || '',
    maritalStatus: p.personal?.maritalStatus || '',
    bloodGroup: p.personal?.bloodGroup || '',
    nationality: p.personal?.nationality || '',
    nativeLanguage: p.personal?.nativeLanguage || '',
    fatherName: p.personal?.fatherName || '',
    guardianName: p.personal?.guardianName || '',
    familyMembers: (p.familyMembers || []).map((f) => ({
      id: f.id,
      name: f.name,
      relationship: f.relationship,
      dateOfBirth: f.dateOfBirth || '',
      phone: f.phone || '',
    })),
    nominees: (p.nominees || []).map((n) => ({
      id: n.id,
      name: n.name,
      relationship: n.relationship,
      sharePercentage: String(n.sharePercentage ?? 0),
    })),
    educations: (p.educations || []).map((e) => ({
      id: e.id,
      qualificationLevel: e.qualificationLevel,
      degreeCourse: e.degreeCourse || '',
      specialisation: e.specialisation || '',
      institution: e.institution,
      yearOfPassing: e.yearOfPassing || '',
      score: e.score || '',
    })),
  };
}

function buildContactDraft(p: EmployeeProfile): ContactDraft {
  const primary = p.emergencyContacts.find((c) => c.priority === 'primary');
  const secondary = p.emergencyContacts.find((c) => c.priority === 'secondary');
  return {
    email: p.employee.email || '',
    phone: p.employee.phone || '',
    workPhone: p.personal?.workPhone || p.employee.phone || '',
    personalEmail: p.personal?.personalEmail || '',
    homePhone: p.personal?.homePhone || '',
    businessPhone: p.personal?.businessPhone || '',
    addressStreet: p.personal?.addressStreet || '',
    addressLine2: p.personal?.addressLine2 || '',
    addressCity: p.personal?.addressCity || '',
    addressDistrict: p.personal?.addressDistrict || '',
    addressState: p.personal?.addressState || '',
    addressPostalCode: p.personal?.addressPostalCode || '',
    addressCountry: p.personal?.addressCountry || '',
    isPermanentSameAsCurrent: p.personal?.isPermanentSameAsCurrent ?? true,
    permanentAddressStreet: p.personal?.permanentAddressStreet || '',
    permanentAddressLine2: p.personal?.permanentAddressLine2 || '',
    permanentAddressCity: p.personal?.permanentAddressCity || '',
    permanentAddressDistrict: p.personal?.permanentAddressDistrict || '',
    permanentAddressState: p.personal?.permanentAddressState || '',
    permanentAddressPostalCode: p.personal?.permanentAddressPostalCode || '',
    permanentAddressCountry: p.personal?.permanentAddressCountry || '',
    primaryName: primary?.name || '',
    primaryRelationship: primary?.relationship || 'Spouse',
    primaryPhone: primary?.phone || '',
    primaryEmail: primary?.email || '',
    primaryAddress: primary?.address || '',
    primaryIsPrivate: primary?.isPrivate ?? false,
    secondaryName: secondary?.name || '',
    secondaryRelationship: secondary?.relationship || 'Sibling',
    secondaryPhone: secondary?.phone || '',
    secondaryEmail: secondary?.email || '',
    secondaryAddress: secondary?.address || '',
  };
}

function buildEmploymentDraft(p: EmployeeProfile): EmploymentDraft {
  return {
    noticePeriodDays:
      p.employee.noticePeriodDays !== null ? String(p.employee.noticePeriodDays) : '30',
    contractEndDate: p.employee.contractEndDate || '',
  };
}

function buildPayrollDraft(p: EmployeeProfile): PayrollDraft {
  return {
    accountHolderName: p.bankAccount?.accountHolderName || '',
    bankName: p.bankAccount?.bankName || '',
    accountNumber: '',
    ifscCode: p.bankAccount?.ifscCode || '',
    branchName: p.bankAccount?.branchName || '',
    bankLocation: p.bankAccount?.bankLocation || '',
  };
}

function buildAdditionalDraft(p: EmployeeProfile): AdditionalDraft {
  return {
    skills: (p.skills || []).map((s) => ({
      id: s.id,
      skillName: s.skillName,
      skillType: s.skillType,
      proficiency: s.proficiency,
      yearsOfExperience: s.yearsOfExperience !== null ? String(s.yearsOfExperience) : '',
    })),
    workSchedule: p.workSchedule?.workSchedule || '',
    workingCalendar: p.workSchedule?.workingCalendar || '',
    workingDays: (
      p.workSchedule?.workingDays || ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']
    ).join(', '),
    startTime: p.workSchedule?.startTime || '09:00',
    endTime: p.workSchedule?.endTime || '18:00',
    breakMinutes: String(p.workSchedule?.breakMinutes ?? 15),
    lunchMinutes: String(p.workSchedule?.lunchMinutes ?? 45),
    timeZone: p.workSchedule?.timeZone || '',
  };
}

export interface EmployeeEditorWorkspaceProps {
  profile: EmployeeProfile;
  canViewPayroll: boolean;
  canViewDocuments: boolean;
  canManageDocuments: boolean;
  canManageActions: boolean;
  documents: EmployeeDocument[];
  documentsLoading: boolean;
  documentsError: string | null;
  onReloadProfile: () => Promise<void>;
  onReloadDocuments: () => void;
  onBackToProfile: () => void;
  onNavigateWorkflow: (path: string) => void;
}

/**
 * Full-page section-level Employee Editor V2 workspace.
 * Enforces workflow-controlled boundaries, masked bank protection, and per-section saves.
 */
export function EmployeeEditorWorkspace({
  profile,
  canViewPayroll,
  canViewDocuments,
  canManageDocuments,
  canManageActions,
  documents,
  documentsLoading,
  documentsError,
  onReloadProfile,
  onReloadDocuments,
  onBackToProfile,
  onNavigateWorkflow,
}: EmployeeEditorWorkspaceProps) {
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { employee } = profile;

  const visibleSections = useMemo(
    () =>
      EDITOR_SECTIONS.filter((s) => {
        if (s.id === 'payroll' && !canViewPayroll) return false;
        if (s.id === 'documents' && !canViewDocuments) return false;
        return true;
      }),
    [canViewPayroll, canViewDocuments],
  );

  const requestedSection = searchParams.get('section');
  const activeSection: EditorSectionId =
    isEditorSection(requestedSection) && visibleSections.some((s) => s.id === requestedSection)
      ? requestedSection
      : 'personal';

  const selectSection = useCallback(
    (section: EditorSectionId) => {
      setSearchParams(section === 'personal' ? {} : { section });
    },
    [setSearchParams],
  );

  const [personalBase, setPersonalBase] = useState<PersonalDraft>(() =>
    buildPersonalDraft(profile),
  );
  const [personalDraft, setPersonalDraft] = useState<PersonalDraft>(() =>
    buildPersonalDraft(profile),
  );
  const [contactBase, setContactBase] = useState<ContactDraft>(() => buildContactDraft(profile));
  const [contactDraft, setContactDraft] = useState<ContactDraft>(() => buildContactDraft(profile));
  const [employmentBase, setEmploymentBase] = useState<EmploymentDraft>(() =>
    buildEmploymentDraft(profile),
  );
  const [employmentDraft, setEmploymentDraft] = useState<EmploymentDraft>(() =>
    buildEmploymentDraft(profile),
  );
  const [payrollBase, setPayrollBase] = useState<PayrollDraft>(() => buildPayrollDraft(profile));
  const [payrollDraft, setPayrollDraft] = useState<PayrollDraft>(() => buildPayrollDraft(profile));
  const [additionalBase, setAdditionalBase] = useState<AdditionalDraft>(() =>
    buildAdditionalDraft(profile),
  );
  const [additionalDraft, setAdditionalDraft] = useState<AdditionalDraft>(() =>
    buildAdditionalDraft(profile),
  );

  useEffect(() => {
    const p = buildPersonalDraft(profile);
    const c = buildContactDraft(profile);
    const e = buildEmploymentDraft(profile);
    const pay = buildPayrollDraft(profile);
    const add = buildAdditionalDraft(profile);
    setPersonalBase(p);
    setPersonalDraft(p);
    setContactBase(c);
    setContactDraft(c);
    setEmploymentBase(e);
    setEmploymentDraft(e);
    setPayrollBase(pay);
    setPayrollDraft(pay);
    setAdditionalBase(add);
    setAdditionalDraft(add);
  }, [profile]);

  const dirtyMap: Record<EditorSectionId, boolean> = {
    personal: JSON.stringify(personalDraft) !== JSON.stringify(personalBase),
    contact: JSON.stringify(contactDraft) !== JSON.stringify(contactBase),
    employment: JSON.stringify(employmentDraft) !== JSON.stringify(employmentBase),
    organization: false,
    payroll: JSON.stringify(payrollDraft) !== JSON.stringify(payrollBase),
    documents: false,
    additional: JSON.stringify(additionalDraft) !== JSON.stringify(additionalBase),
  };

  const anyDirty = Object.values(dirtyMap).some(Boolean);
  const currentDirty = dirtyMap[activeSection];

  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (anyDirty) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [anyDirty]);

  const [saving, setSaving] = useState(false);
  const [sectionError, setSectionError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [openDocId, setOpenDocId] = useState<string | null>(null);

  // New document state
  const [newDocCategory, setNewDocCategory] = useState<DocumentCategory>('personal_identity');
  const [newDocName, setNewDocName] = useState('');
  const [newDocNumber, setNewDocNumber] = useState('');
  const [newDocExpiry, setNewDocExpiry] = useState('');
  const [addingDoc, setAddingDoc] = useState(false);

  useEffect(() => {
    setSectionError(null);
    setFieldErrors({});
  }, [activeSection]);

  const handleResetSection = () => {
    setSectionError(null);
    setFieldErrors({});
    if (activeSection === 'personal') setPersonalDraft(personalBase);
    if (activeSection === 'contact') setContactDraft(contactBase);
    if (activeSection === 'employment') setEmploymentDraft(employmentBase);
    if (activeSection === 'payroll') setPayrollDraft(payrollBase);
    if (activeSection === 'additional') setAdditionalDraft(additionalBase);
  };

  const handleSaveSection = async () => {
    if (saving || !currentDirty) return;
    setSectionError(null);
    const errors: Record<string, string> = {};

    try {
      if (activeSection === 'personal') {
        if (!personalDraft.firstName.trim()) errors.firstName = 'First name is required';
        const totalShare = personalDraft.nominees.reduce(
          (acc, n) => acc + (Number(n.sharePercentage) || 0),
          0,
        );
        if (personalDraft.nominees.length > 0 && totalShare > 100) {
          errors.nominees = 'Total nominee share percentage cannot exceed 100%';
        }
        if (Object.keys(errors).length > 0) {
          setFieldErrors(errors);
          return;
        }
        setSaving(true);
        if (
          personalDraft.firstName.trim() !== employee.firstName ||
          personalDraft.lastName.trim() !== (employee.lastName || '')
        ) {
          await updateEmployee(employee.id, {
            firstName: personalDraft.firstName.trim(),
            lastName: personalDraft.lastName.trim() || null,
          });
        }
        await updateEmployeeSection(employee.id, 'personal', {
          ...(profile.personal || {}),
          middleName: personalDraft.middleName.trim() || null,
          preferredName: personalDraft.preferredName.trim() || null,
          dateOfBirth: personalDraft.dateOfBirth || null,
          gender: personalDraft.gender || null,
          maritalStatus: personalDraft.maritalStatus || null,
          bloodGroup: personalDraft.bloodGroup || null,
          nationality: personalDraft.nationality.trim() || null,
          nativeLanguage: personalDraft.nativeLanguage.trim() || null,
          fatherName: personalDraft.fatherName.trim() || null,
          guardianName: personalDraft.guardianName.trim() || null,
        });
        await updateEmployeeSection(
          employee.id,
          'family-members',
          personalDraft.familyMembers
            .filter((f) => f.name.trim())
            .map((f) => ({
              name: f.name.trim(),
              relationship: f.relationship || 'Other',
              dateOfBirth: f.dateOfBirth || null,
              phone: f.phone.trim() || null,
            })),
        );
        await updateEmployeeSection(
          employee.id,
          'nominees',
          personalDraft.nominees
            .filter((n) => n.name.trim())
            .map((n) => ({
              name: n.name.trim(),
              relationship: n.relationship || 'Other',
              sharePercentage: Number(n.sharePercentage) || 0,
            })),
        );
        await updateEmployeeSection(
          employee.id,
          'educations',
          personalDraft.educations
            .filter((edu) => edu.qualificationLevel.trim() && edu.institution.trim())
            .map((edu) => ({
              qualificationLevel: edu.qualificationLevel.trim(),
              degreeCourse: edu.degreeCourse.trim() || null,
              specialisation: edu.specialisation.trim() || null,
              institution: edu.institution.trim(),
              yearOfPassing: edu.yearOfPassing.trim() || null,
              score: edu.score.trim() || null,
            })),
        );
      } else if (activeSection === 'contact') {
        if (!contactDraft.email.trim() || !EMAIL_REGEX.test(contactDraft.email.trim())) {
          errors.email = 'Valid work email is required';
        }
        if (
          contactDraft.personalEmail.trim() &&
          !EMAIL_REGEX.test(contactDraft.personalEmail.trim())
        ) {
          errors.personalEmail = 'Invalid personal email format';
        }
        if (Object.keys(errors).length > 0) {
          setFieldErrors(errors);
          return;
        }
        setSaving(true);
        if (
          contactDraft.email.trim() !== employee.email ||
          contactDraft.phone.trim() !== (employee.phone || '')
        ) {
          await updateEmployee(employee.id, {
            email: contactDraft.email.trim(),
            phone: contactDraft.phone.trim() || null,
          });
        }
        const permStreet = contactDraft.isPermanentSameAsCurrent
          ? contactDraft.addressStreet
          : contactDraft.permanentAddressStreet;
        const permLine2 = contactDraft.isPermanentSameAsCurrent
          ? contactDraft.addressLine2
          : contactDraft.permanentAddressLine2;
        const permCity = contactDraft.isPermanentSameAsCurrent
          ? contactDraft.addressCity
          : contactDraft.permanentAddressCity;
        const permDistrict = contactDraft.isPermanentSameAsCurrent
          ? contactDraft.addressDistrict
          : contactDraft.permanentAddressDistrict;
        const permState = contactDraft.isPermanentSameAsCurrent
          ? contactDraft.addressState
          : contactDraft.permanentAddressState;
        const permPin = contactDraft.isPermanentSameAsCurrent
          ? contactDraft.addressPostalCode
          : contactDraft.permanentAddressPostalCode;
        const permCountry = contactDraft.isPermanentSameAsCurrent
          ? contactDraft.addressCountry
          : contactDraft.permanentAddressCountry;

        await updateEmployeeSection(employee.id, 'personal', {
          ...(profile.personal || {}),
          personalEmail: contactDraft.personalEmail.trim() || null,
          workPhone: contactDraft.workPhone.trim() || null,
          homePhone: contactDraft.homePhone.trim() || null,
          businessPhone: contactDraft.businessPhone.trim() || null,
          addressStreet: contactDraft.addressStreet.trim() || null,
          addressLine2: contactDraft.addressLine2.trim() || null,
          addressCity: contactDraft.addressCity.trim() || null,
          addressDistrict: contactDraft.addressDistrict.trim() || null,
          addressState: contactDraft.addressState.trim() || null,
          addressPostalCode: contactDraft.addressPostalCode.trim() || null,
          addressCountry: contactDraft.addressCountry.trim() || null,
          isPermanentSameAsCurrent: contactDraft.isPermanentSameAsCurrent,
          permanentAddressStreet: permStreet.trim() || null,
          permanentAddressLine2: permLine2.trim() || null,
          permanentAddressCity: permCity.trim() || null,
          permanentAddressDistrict: permDistrict.trim() || null,
          permanentAddressState: permState.trim() || null,
          permanentAddressPostalCode: permPin.trim() || null,
          permanentAddressCountry: permCountry.trim() || null,
        });

        const contactsPayload = [];
        if (contactDraft.primaryName.trim() && contactDraft.primaryPhone.trim()) {
          contactsPayload.push({
            priority: 'primary',
            name: contactDraft.primaryName.trim(),
            relationship: contactDraft.primaryRelationship || 'Spouse',
            phone: contactDraft.primaryPhone.trim(),
            email: contactDraft.primaryEmail.trim() || null,
            address: contactDraft.primaryAddress.trim() || null,
            isPrivate: contactDraft.primaryIsPrivate,
          });
        }
        if (contactDraft.secondaryName.trim() && contactDraft.secondaryPhone.trim()) {
          contactsPayload.push({
            priority: 'secondary',
            name: contactDraft.secondaryName.trim(),
            relationship: contactDraft.secondaryRelationship || 'Sibling',
            phone: contactDraft.secondaryPhone.trim(),
            email: contactDraft.secondaryEmail.trim() || null,
            address: contactDraft.secondaryAddress.trim() || null,
            isPrivate: false,
          });
        }
        await updateEmployeeSection(employee.id, 'emergency-contacts', contactsPayload);
      } else if (activeSection === 'employment') {
        const days = Number(employmentDraft.noticePeriodDays);
        if (!Number.isInteger(days) || days < 0 || days > 365) {
          errors.noticePeriodDays = 'Notice period must be between 0 and 365 days';
        }
        if (Object.keys(errors).length > 0) {
          setFieldErrors(errors);
          return;
        }
        setSaving(true);
        await updateEmployee(employee.id, {
          noticePeriodDays: days,
          contractEndDate: employmentDraft.contractEndDate || null,
        });
      } else if (activeSection === 'payroll') {
        if (!payrollDraft.accountHolderName.trim()) {
          errors.accountHolderName = 'Account holder name is required';
        }
        if (!payrollDraft.bankName.trim()) {
          errors.bankName = 'Bank name is required';
        }
        if (
          !payrollDraft.ifscCode.trim() ||
          !IFSC_REGEX.test(payrollDraft.ifscCode.trim().toUpperCase())
        ) {
          errors.ifscCode = 'IFSC must be 11 characters (e.g. HDFC0001234)';
        }
        const rawAcc = payrollDraft.accountNumber.trim();
        if (!profile.bankAccount && !rawAcc) {
          errors.accountNumber = 'Account number is required';
        }
        if (rawAcc && rawAcc.includes('*')) {
          errors.accountNumber = 'Enter the full new account number to update it';
        }
        if (Object.keys(errors).length > 0) {
          setFieldErrors(errors);
          return;
        }
        if (rawAcc) {
          setSaving(true);
          await updateEmployeeSection(employee.id, 'bank-account', {
            accountHolderName: payrollDraft.accountHolderName.trim(),
            bankName: payrollDraft.bankName.trim(),
            accountNumber: rawAcc,
            ifscCode: payrollDraft.ifscCode.trim().toUpperCase(),
            branchName: payrollDraft.branchName.trim() || null,
            bankLocation: payrollDraft.bankLocation.trim() || null,
          });
        } else {
          setSectionError('Enter the full account number to update bank details.');
          return;
        }
      } else if (activeSection === 'additional') {
        setSaving(true);
        await updateEmployeeSection(
          employee.id,
          'skills',
          additionalDraft.skills
            .filter((s) => s.skillName.trim())
            .map((s) => ({
              skillName: s.skillName.trim(),
              skillType: s.skillType.trim() || 'Technical',
              proficiency: s.proficiency,
              yearsOfExperience: s.yearsOfExperience ? Number(s.yearsOfExperience) : null,
            })),
        );
        const daysList = additionalDraft.workingDays
          .split(',')
          .map((d) => d.trim())
          .filter(Boolean);
        if (daysList.length > 0 && additionalDraft.startTime && additionalDraft.endTime) {
          await updateEmployeeSection(employee.id, 'work-schedule', {
            workSchedule: additionalDraft.workSchedule.trim() || null,
            workingCalendar: additionalDraft.workingCalendar.trim() || null,
            workingDays: daysList,
            startTime: additionalDraft.startTime,
            endTime: additionalDraft.endTime,
            breakMinutes: Number(additionalDraft.breakMinutes) || 0,
            lunchMinutes: Number(additionalDraft.lunchMinutes) || 0,
            timeZone: additionalDraft.timeZone.trim() || null,
          });
        }
      }

      await onReloadProfile();
      toast.success('Section changes saved successfully.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to save section changes.';
      setSectionError(message);
      toast.error(message);
    } finally {
      setSaving(false);
    }
  };

  const handleAddDocument = async () => {
    if (!newDocName.trim()) {
      setSectionError('Document name is required.');
      return;
    }
    try {
      setAddingDoc(true);
      setSectionError(null);
      await createDocument({
        employeeId: employee.id,
        category: newDocCategory,
        documentName: newDocName.trim(),
        documentNumber: newDocNumber.trim() || null,
        expiryDate: newDocExpiry || null,
      });
      setNewDocName('');
      setNewDocNumber('');
      setNewDocExpiry('');
      toast.success('Document record added.');
      onReloadDocuments();
    } catch (err) {
      setSectionError(err instanceof Error ? err.message : 'Failed to add document.');
    } finally {
      setAddingDoc(false);
    }
  };

  const isSeparated =
    employee.employmentStatus === 'terminated' || employee.employmentStatus === 'resigned';
  const isFixedTerm =
    employee.employmentType === 'contract' || employee.employmentType === 'intern';

  return (
    <div className="bezent-editor-v2-page">
      {/* A. Compact Dark Identity Header + B. Horizontal 7-Tab Navigation */}
      <div className="bezent-editor-v2-shell">
        <div className="bezent-editor-v2-header">
          <div className="bezent-editor-v2-header__left">
            <IconButton
              label="Back to Employee Profile"
              variant="ghost"
              tooltipDirection="right"
              className="bezent-profile-v2-back-btn"
              onClick={() => (anyDirty ? setShowCancelModal(true) : onBackToProfile())}
              aria-label="Back to Employee Profile"
            >
              <BezentIcon name="arrowLeft" size={18} />
            </IconButton>

            <Avatar
              initials={getInitials(employee.fullName)}
              color={getAvatarColor(employee.id || employee.employeeNumber)}
              size="md"
              alt={employee.fullName}
            />

            <div className="bezent-profile-v2-identity">
              <h1 className="bezent-profile-v2-name">{employee.fullName}</h1>
              <p className="bezent-profile-v2-meta">
                <span>
                  {[
                    employee.employeeNumber,
                    employee.designationName,
                    employee.departmentName,
                    employee.locationName,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </p>
            </div>
          </div>

          <div className="bezent-editor-v2-header__right">
            <Badge variant={employmentStatusVariant(employee.employmentStatus)} size="sm">
              {EMPLOYMENT_STATUS_LABELS[employee.employmentStatus]}
            </Badge>
            <Badge variant={saving ? 'info' : anyDirty ? 'warning' : 'success'} size="sm">
              {saving ? 'Saving…' : anyDirty ? 'Unsaved Changes' : 'All Changes Saved'}
            </Badge>
            {canManageActions && !isSeparated && (
              <div className="bezent-profile-v2-more-wrap">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setMoreOpen((prev) => !prev)}
                  aria-expanded={moreOpen}
                >
                  More Actions
                  <BezentIcon name="chevronDown" size={14} />
                </Button>
                {moreOpen && (
                  <div className="bezent-profile-v2-more-menu" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      className="bezent-profile-v2-more-item"
                      onClick={() => {
                        setMoreOpen(false);
                        onNavigateWorkflow('/hrms/workforce/transfers');
                      }}
                    >
                      Initiate Transfer / Manager Change
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="bezent-profile-v2-more-item"
                      onClick={() => {
                        setMoreOpen(false);
                        onNavigateWorkflow('/hrms/workforce/promotions');
                      }}
                    >
                      Request Employment / Status Change
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* B. Single-Row Horizontal Edit Navigation */}
        <div className="bezent-editor-v2-tabs" role="tablist" aria-label="Employee editor sections">
          {visibleSections.map((sec) => {
            const isSelected = activeSection === sec.id;
            const isDirty = dirtyMap[sec.id];
            return (
              <button
                key={sec.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                className={`bezent-editor-v2-tab ${isSelected ? 'is-active' : ''}`}
                onClick={() => selectSection(sec.id)}
              >
                <span>{sec.label}</span>
                {isDirty && (
                  <span
                    className="bezent-editor-v2-dirty-dot"
                    title="Unsaved changes in this section"
                  />
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* C. Main Editing Workspace (Active section only) */}
      <div className="bezent-editor-v2-body" role="tabpanel">
        {sectionError && (
          <Alert variant="error" title="Could not save changes">
            {sectionError}
          </Alert>
        )}

        {/* SECTION 01 — Personal */}
        {activeSection === 'personal' && (
          <Stack gap="lg">
            <Section
              title="Basic Information"
              subtitle="Legal name, demographics, and personal identifiers."
            >
              <FormGrid columns={2}>
                <FormField label="First Name" required error={fieldErrors.firstName}>
                  <Input
                    value={personalDraft.firstName}
                    onChange={(e) => setPersonalDraft((d) => ({ ...d, firstName: e.target.value }))}
                  />
                </FormField>
                <FormField label="Middle Name">
                  <Input
                    value={personalDraft.middleName}
                    onChange={(e) =>
                      setPersonalDraft((d) => ({ ...d, middleName: e.target.value }))
                    }
                  />
                </FormField>
                <FormField label="Last Name">
                  <Input
                    value={personalDraft.lastName}
                    onChange={(e) => setPersonalDraft((d) => ({ ...d, lastName: e.target.value }))}
                  />
                </FormField>
                <FormField label="Preferred Name">
                  <Input
                    value={personalDraft.preferredName}
                    onChange={(e) =>
                      setPersonalDraft((d) => ({ ...d, preferredName: e.target.value }))
                    }
                  />
                </FormField>
                <FormField label="Date of Birth">
                  <LocaleDatePicker
                    value={personalDraft.dateOfBirth}
                    onChange={(val) => setPersonalDraft((d) => ({ ...d, dateOfBirth: val }))}
                  />
                </FormField>
                <FormField label="Gender">
                  <Select
                    value={personalDraft.gender}
                    onChange={(e) => setPersonalDraft((d) => ({ ...d, gender: e.target.value }))}
                    options={GENDER_OPTIONS}
                  />
                </FormField>
                <FormField label="Marital Status">
                  <Select
                    value={personalDraft.maritalStatus}
                    onChange={(e) =>
                      setPersonalDraft((d) => ({ ...d, maritalStatus: e.target.value }))
                    }
                    options={MARITAL_OPTIONS}
                  />
                </FormField>
                <FormField label="Blood Group">
                  <Select
                    value={personalDraft.bloodGroup}
                    onChange={(e) =>
                      setPersonalDraft((d) => ({ ...d, bloodGroup: e.target.value }))
                    }
                    options={BLOOD_GROUP_OPTIONS}
                  />
                </FormField>
                <FormField label="Nationality">
                  <Input
                    value={personalDraft.nationality}
                    onChange={(e) =>
                      setPersonalDraft((d) => ({ ...d, nationality: e.target.value }))
                    }
                  />
                </FormField>
                <FormField label="Native Language">
                  <Input
                    value={personalDraft.nativeLanguage}
                    onChange={(e) =>
                      setPersonalDraft((d) => ({ ...d, nativeLanguage: e.target.value }))
                    }
                  />
                </FormField>
              </FormGrid>
            </Section>

            <Section
              title="Family & Nominees"
              subtitle="Parent/guardian records, dependents, and benefit nominees."
            >
              <Stack gap="md">
                {personalDraft.maritalStatus === 'Married' && (
                  <Alert variant="info">
                    Marital status is Married — you can add Spouse details under Family Members or
                    Nominees below.
                  </Alert>
                )}
                <FormGrid columns={2}>
                  <FormField label="Father's Name">
                    <Input
                      value={personalDraft.fatherName}
                      onChange={(e) =>
                        setPersonalDraft((d) => ({ ...d, fatherName: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="Guardian Name">
                    <Input
                      value={personalDraft.guardianName}
                      onChange={(e) =>
                        setPersonalDraft((d) => ({ ...d, guardianName: e.target.value }))
                      }
                    />
                  </FormField>
                </FormGrid>

                <Inline justify="between" align="center">
                  <strong>Family Members ({personalDraft.familyMembers.length})</strong>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPersonalDraft((d) => ({
                        ...d,
                        familyMembers: [
                          ...d.familyMembers,
                          {
                            id: `fam-${Date.now()}`,
                            name: '',
                            relationship:
                              personalDraft.maritalStatus === 'Married' ? 'Spouse' : 'Child',
                            dateOfBirth: '',
                            phone: '',
                          },
                        ],
                      }))
                    }
                  >
                    + Add Family Member
                  </Button>
                </Inline>
                {personalDraft.familyMembers.map((fm, idx) => (
                  <FormGrid key={fm.id} columns={2}>
                    <FormField label="Name">
                      <Input
                        value={fm.name}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            familyMembers: d.familyMembers.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField label="Relationship">
                      <Select
                        value={fm.relationship}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            familyMembers: d.familyMembers.map((item, i) =>
                              i === idx ? { ...item, relationship: e.target.value } : item,
                            ),
                          }))
                        }
                        options={RELATIONSHIP_OPTIONS}
                      />
                    </FormField>
                    <FormField label="Phone">
                      <Input
                        value={fm.phone}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            familyMembers: d.familyMembers.map((item, i) =>
                              i === idx ? { ...item, phone: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField label="Action">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setPersonalDraft((d) => ({
                            ...d,
                            familyMembers: d.familyMembers.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        Remove
                      </Button>
                    </FormField>
                  </FormGrid>
                ))}

                <Inline justify="between" align="center">
                  <strong>Nominees ({personalDraft.nominees.length})</strong>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPersonalDraft((d) => ({
                        ...d,
                        nominees: [
                          ...d.nominees,
                          {
                            id: `nom-${Date.now()}`,
                            name: '',
                            relationship: 'Spouse',
                            sharePercentage: '100',
                          },
                        ],
                      }))
                    }
                  >
                    + Add Nominee
                  </Button>
                </Inline>
                {fieldErrors.nominees && <Alert variant="error">{fieldErrors.nominees}</Alert>}
                {personalDraft.nominees.map((nom, idx) => (
                  <FormGrid key={nom.id} columns={2}>
                    <FormField label="Nominee Name">
                      <Input
                        value={nom.name}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            nominees: d.nominees.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField label="Relationship">
                      <Select
                        value={nom.relationship}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            nominees: d.nominees.map((item, i) =>
                              i === idx ? { ...item, relationship: e.target.value } : item,
                            ),
                          }))
                        }
                        options={RELATIONSHIP_OPTIONS}
                      />
                    </FormField>
                    <FormField label="Share %">
                      <Input
                        type="number"
                        value={nom.sharePercentage}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            nominees: d.nominees.map((item, i) =>
                              i === idx ? { ...item, sharePercentage: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField label="Action">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setPersonalDraft((d) => ({
                            ...d,
                            nominees: d.nominees.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        Remove
                      </Button>
                    </FormField>
                  </FormGrid>
                ))}

                <Inline justify="between" align="center">
                  <strong>Education ({personalDraft.educations.length})</strong>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setPersonalDraft((d) => ({
                        ...d,
                        educations: [
                          ...d.educations,
                          {
                            id: `edu-${Date.now()}`,
                            qualificationLevel: "UG (Bachelor's Degree)",
                            degreeCourse: '',
                            specialisation: '',
                            institution: '',
                            yearOfPassing: '',
                            score: '',
                          },
                        ],
                      }))
                    }
                  >
                    + Add Education
                  </Button>
                </Inline>
                {personalDraft.educations.map((edu, idx) => (
                  <FormGrid key={edu.id} columns={2}>
                    <FormField label="Qualification Level">
                      <Input
                        value={edu.qualificationLevel}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            educations: d.educations.map((item, i) =>
                              i === idx ? { ...item, qualificationLevel: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField label="Institution / University">
                      <Input
                        value={edu.institution}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            educations: d.educations.map((item, i) =>
                              i === idx ? { ...item, institution: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField label="Degree / Course">
                      <Input
                        value={edu.degreeCourse}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            educations: d.educations.map((item, i) =>
                              i === idx ? { ...item, degreeCourse: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField label="Specialisation">
                      <Input
                        value={edu.specialisation}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            educations: d.educations.map((item, i) =>
                              i === idx ? { ...item, specialisation: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField label="Year of Passing">
                      <Input
                        value={edu.yearOfPassing}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            educations: d.educations.map((item, i) =>
                              i === idx ? { ...item, yearOfPassing: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField label="Percentage / CGPA">
                      <Input
                        value={edu.score}
                        onChange={(e) =>
                          setPersonalDraft((d) => ({
                            ...d,
                            educations: d.educations.map((item, i) =>
                              i === idx ? { ...item, score: e.target.value } : item,
                            ),
                          }))
                        }
                      />
                    </FormField>
                    <FormField label="Action">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setPersonalDraft((d) => ({
                            ...d,
                            educations: d.educations.filter((_, i) => i !== idx),
                          }))
                        }
                      >
                        Remove
                      </Button>
                    </FormField>
                  </FormGrid>
                ))}
              </Stack>
            </Section>
          </Stack>
        )}

        {/* SECTION 02 — Contact */}
        {activeSection === 'contact' && (
          <Stack gap="lg">
            <Section
              title="Work & Personal Contact"
              subtitle="Official and personal communication channels."
            >
              <FormGrid columns={2}>
                <FormField label="Work Email" required error={fieldErrors.email}>
                  <Input
                    type="email"
                    value={contactDraft.email}
                    onChange={(e) => setContactDraft((d) => ({ ...d, email: e.target.value }))}
                  />
                </FormField>
                <FormField label="Mobile / Primary Phone">
                  <Input
                    value={contactDraft.phone}
                    onChange={(e) => setContactDraft((d) => ({ ...d, phone: e.target.value }))}
                  />
                </FormField>
                <FormField label="Personal Email" error={fieldErrors.personalEmail}>
                  <Input
                    type="email"
                    value={contactDraft.personalEmail}
                    onChange={(e) =>
                      setContactDraft((d) => ({ ...d, personalEmail: e.target.value }))
                    }
                  />
                </FormField>
                <FormField label="Work Phone">
                  <Input
                    value={contactDraft.workPhone}
                    onChange={(e) => setContactDraft((d) => ({ ...d, workPhone: e.target.value }))}
                  />
                </FormField>
                <FormField label="Home Phone">
                  <Input
                    value={contactDraft.homePhone}
                    onChange={(e) => setContactDraft((d) => ({ ...d, homePhone: e.target.value }))}
                  />
                </FormField>
                <FormField label="Business Phone">
                  <Input
                    value={contactDraft.businessPhone}
                    onChange={(e) =>
                      setContactDraft((d) => ({ ...d, businessPhone: e.target.value }))
                    }
                  />
                </FormField>
              </FormGrid>
            </Section>

            <Section
              title="Addresses"
              subtitle="Current residential address and permanent address."
            >
              <Stack gap="md">
                <FormGrid columns={2}>
                  <FormField label="Current Street">
                    <Input
                      value={contactDraft.addressStreet}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, addressStreet: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="Current Address Line 2">
                    <Input
                      value={contactDraft.addressLine2}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, addressLine2: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="City">
                    <Input
                      value={contactDraft.addressCity}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, addressCity: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="State">
                    <Input
                      value={contactDraft.addressState}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, addressState: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="Postal Code">
                    <Input
                      value={contactDraft.addressPostalCode}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, addressPostalCode: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="Country">
                    <Input
                      value={contactDraft.addressCountry}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, addressCountry: e.target.value }))
                      }
                    />
                  </FormField>
                </FormGrid>

                <Switch
                  label="Permanent address is same as current address"
                  checked={contactDraft.isPermanentSameAsCurrent}
                  onChange={(e) =>
                    setContactDraft((d) => ({
                      ...d,
                      isPermanentSameAsCurrent: e.target.checked,
                    }))
                  }
                />

                {!contactDraft.isPermanentSameAsCurrent && (
                  <FormGrid columns={2}>
                    <FormField label="Permanent Street">
                      <Input
                        value={contactDraft.permanentAddressStreet}
                        onChange={(e) =>
                          setContactDraft((d) => ({
                            ...d,
                            permanentAddressStreet: e.target.value,
                          }))
                        }
                      />
                    </FormField>
                    <FormField label="Permanent City">
                      <Input
                        value={contactDraft.permanentAddressCity}
                        onChange={(e) =>
                          setContactDraft((d) => ({ ...d, permanentAddressCity: e.target.value }))
                        }
                      />
                    </FormField>
                    <FormField label="Permanent State">
                      <Input
                        value={contactDraft.permanentAddressState}
                        onChange={(e) =>
                          setContactDraft((d) => ({ ...d, permanentAddressState: e.target.value }))
                        }
                      />
                    </FormField>
                    <FormField label="Permanent Postal Code">
                      <Input
                        value={contactDraft.permanentAddressPostalCode}
                        onChange={(e) =>
                          setContactDraft((d) => ({
                            ...d,
                            permanentAddressPostalCode: e.target.value,
                          }))
                        }
                      />
                    </FormField>
                  </FormGrid>
                )}
              </Stack>
            </Section>

            <Section
              title="Emergency Contacts"
              subtitle="Primary and secondary emergency contacts."
            >
              <Stack gap="md">
                <FormGrid columns={2}>
                  <FormField label="Primary Contact Name">
                    <Input
                      value={contactDraft.primaryName}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, primaryName: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="Primary Relationship">
                    <Select
                      value={contactDraft.primaryRelationship}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, primaryRelationship: e.target.value }))
                      }
                      options={RELATIONSHIP_OPTIONS}
                    />
                  </FormField>
                  <FormField label="Primary Phone">
                    <Input
                      value={contactDraft.primaryPhone}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, primaryPhone: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="Primary Email">
                    <Input
                      value={contactDraft.primaryEmail}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, primaryEmail: e.target.value }))
                      }
                    />
                  </FormField>
                </FormGrid>
                <Switch
                  label="Mark primary emergency contact as private"
                  checked={contactDraft.primaryIsPrivate}
                  onChange={(e) =>
                    setContactDraft((d) => ({ ...d, primaryIsPrivate: e.target.checked }))
                  }
                />
                <FormGrid columns={2}>
                  <FormField label="Secondary Contact Name">
                    <Input
                      value={contactDraft.secondaryName}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, secondaryName: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="Secondary Relationship">
                    <Select
                      value={contactDraft.secondaryRelationship}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, secondaryRelationship: e.target.value }))
                      }
                      options={RELATIONSHIP_OPTIONS}
                    />
                  </FormField>
                  <FormField label="Secondary Phone">
                    <Input
                      value={contactDraft.secondaryPhone}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, secondaryPhone: e.target.value }))
                      }
                    />
                  </FormField>
                  <FormField label="Secondary Email">
                    <Input
                      value={contactDraft.secondaryEmail}
                      onChange={(e) =>
                        setContactDraft((d) => ({ ...d, secondaryEmail: e.target.value }))
                      }
                    />
                  </FormField>
                </FormGrid>
              </Stack>
            </Section>
          </Stack>
        )}

        {/* SECTION 03 — Employment */}
        {activeSection === 'employment' && (
          <Stack gap="lg">
            <Section
              title="Editable Employment Terms"
              subtitle="Notice period and fixed-term contract dates."
            >
              <FormGrid columns={2}>
                <FormField label="Notice Period (Days)" error={fieldErrors.noticePeriodDays}>
                  <Input
                    type="number"
                    value={employmentDraft.noticePeriodDays}
                    onChange={(e) =>
                      setEmploymentDraft((d) => ({ ...d, noticePeriodDays: e.target.value }))
                    }
                  />
                </FormField>
                {isFixedTerm && (
                  <FormField label="Contract End Date">
                    <LocaleDatePicker
                      value={employmentDraft.contractEndDate}
                      onChange={(val) =>
                        setEmploymentDraft((d) => ({ ...d, contractEndDate: val }))
                      }
                    />
                  </FormField>
                )}
              </FormGrid>
            </Section>

            <Section
              title="Workflow-Controlled Lifecycle Details"
              subtitle="Status, confirmation, probation, and separation changes require Employee Administration workflows."
              actions={
                canManageActions && !isSeparated ? (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onNavigateWorkflow('/hrms/workforce/promotions')}
                  >
                    Open Lifecycle Workflows
                  </Button>
                ) : undefined
              }
            >
              <FormGrid columns={2}>
                <FormField label="Employee Number">
                  <Input value={employee.employeeNumber} disabled readOnly />
                </FormField>
                <FormField label="Employment Type">
                  <Input value={employmentTypeLabel(employee.employmentType)} disabled readOnly />
                </FormField>
                <FormField label="Employment Status">
                  <Input
                    value={EMPLOYMENT_STATUS_LABELS[employee.employmentStatus]}
                    disabled
                    readOnly
                  />
                </FormField>
                <FormField label="Date of Joining">
                  <Input value={formatDate(employee.joiningDate)} disabled readOnly />
                </FormField>
                <FormField label="Probation End Date">
                  <Input
                    value={
                      employee.probationEndDate
                        ? formatDate(employee.probationEndDate)
                        : 'Not Specified'
                    }
                    disabled
                    readOnly
                  />
                </FormField>
                <FormField label="Confirmation Date">
                  <Input
                    value={
                      employee.confirmationDate
                        ? formatDate(employee.confirmationDate)
                        : 'Pending Confirmation'
                    }
                    disabled
                    readOnly
                  />
                </FormField>
                <FormField label="Last Working Date">
                  <Input
                    value={
                      employee.lastWorkingDate ? formatDate(employee.lastWorkingDate) : 'Not Set'
                    }
                    disabled
                    readOnly
                  />
                </FormField>
              </FormGrid>
            </Section>
          </Stack>
        )}

        {/* SECTION 04 — Organization */}
        {activeSection === 'organization' && (
          <Section
            title="Organization Placement"
            subtitle="Department, designation, location, and reporting manager changes are governed by transfer/job-change workflows."
            actions={
              canManageActions && !isSeparated ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onNavigateWorkflow('/hrms/workforce/transfers')}
                >
                  Initiate Transfer / Manager Change
                </Button>
              ) : undefined
            }
          >
            <FormGrid columns={2}>
              <FormField label="Department">
                <Input value={employee.departmentName || 'Not Assigned'} disabled readOnly />
              </FormField>
              <FormField label="Designation">
                <Input value={employee.designationName || 'Not Assigned'} disabled readOnly />
              </FormField>
              <FormField label="Work Location">
                <Input value={employee.locationName || 'Not Assigned'} disabled readOnly />
              </FormField>
              <FormField label="Reporting Manager">
                <Input value={employee.reportingManagerName || 'Not Assigned'} disabled readOnly />
              </FormField>
            </FormGrid>
          </Section>
        )}

        {/* SECTION 05 — Payroll */}
        {activeSection === 'payroll' && canViewPayroll && (
          <Stack gap="lg">
            <Section
              title="Salary Bank Account"
              subtitle={
                profile.bankAccount
                  ? `Current masked account: ${profile.bankAccount.accountNumberMasked}. Enter full new account number to replace.`
                  : 'Configure employee salary disbursement bank account.'
              }
            >
              <FormGrid columns={2}>
                <FormField
                  label="Account Holder Name"
                  required
                  error={fieldErrors.accountHolderName}
                >
                  <Input
                    value={payrollDraft.accountHolderName}
                    onChange={(e) =>
                      setPayrollDraft((d) => ({ ...d, accountHolderName: e.target.value }))
                    }
                  />
                </FormField>
                <FormField label="Bank Name" required error={fieldErrors.bankName}>
                  <Input
                    value={payrollDraft.bankName}
                    onChange={(e) => setPayrollDraft((d) => ({ ...d, bankName: e.target.value }))}
                  />
                </FormField>
                <FormField
                  label="Account Number"
                  required={!profile.bankAccount}
                  error={fieldErrors.accountNumber}
                >
                  <Input
                    value={payrollDraft.accountNumber}
                    placeholder={profile.bankAccount?.accountNumberMasked || 'Enter account number'}
                    onChange={(e) =>
                      setPayrollDraft((d) => ({ ...d, accountNumber: e.target.value }))
                    }
                  />
                </FormField>
                <FormField label="IFSC Code" required error={fieldErrors.ifscCode}>
                  <Input
                    value={payrollDraft.ifscCode}
                    onChange={(e) =>
                      setPayrollDraft((d) => ({ ...d, ifscCode: e.target.value.toUpperCase() }))
                    }
                  />
                </FormField>
                <FormField label="Branch Name">
                  <Input
                    value={payrollDraft.branchName}
                    onChange={(e) => setPayrollDraft((d) => ({ ...d, branchName: e.target.value }))}
                  />
                </FormField>
                <FormField label="Bank Location">
                  <Input
                    value={payrollDraft.bankLocation}
                    onChange={(e) =>
                      setPayrollDraft((d) => ({ ...d, bankLocation: e.target.value }))
                    }
                  />
                </FormField>
              </FormGrid>
            </Section>

            <Section title="Compensation & Statutory Details">
              <Alert variant="info">
                Compensation structure, tax regime, and statutory (PF/ESI/PT/LWF) settings are not
                yet configured in the backend payroll module.
              </Alert>
            </Section>
          </Stack>
        )}

        {/* SECTION 06 — Documents */}
        {activeSection === 'documents' && canViewDocuments && (
          <Stack gap="lg">
            {canManageDocuments && (
              <Section
                title="Add Employee Document"
                subtitle="Register an official employee document."
              >
                <FormGrid columns={2}>
                  <FormField label="Category">
                    <Select
                      value={newDocCategory}
                      onChange={(e) => setNewDocCategory(e.target.value as DocumentCategory)}
                      options={DOCUMENT_CATEGORY_OPTIONS}
                    />
                  </FormField>
                  <FormField label="Document Name" required>
                    <Input
                      value={newDocName}
                      placeholder="e.g. Aadhaar Card, Offer Letter"
                      onChange={(e) => setNewDocName(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Document Number">
                    <Input
                      value={newDocNumber}
                      placeholder="Optional identifier"
                      onChange={(e) => setNewDocNumber(e.target.value)}
                    />
                  </FormField>
                  <FormField label="Expiry Date">
                    <LocaleDatePicker value={newDocExpiry} onChange={setNewDocExpiry} />
                  </FormField>
                </FormGrid>
                <Inline justify="end">
                  <Button
                    variant="primary"
                    size="sm"
                    loading={addingDoc}
                    onClick={handleAddDocument}
                  >
                    Add Document
                  </Button>
                </Inline>
              </Section>
            )}

            <Section title="Recorded Documents">
              {documentsLoading ? (
                <span>Loading documents...</span>
              ) : documentsError ? (
                <Alert variant="error">{documentsError}</Alert>
              ) : documents.length === 0 ? (
                <EmptyState
                  size="compact"
                  title="No documents recorded"
                  description="Documents added for this employee will appear here."
                />
              ) : (
                <Table hoverable aria-label="Employee documents">
                  <TableHead>
                    <TableRow>
                      <TableHeaderCell>Document Name</TableHeaderCell>
                      <TableHeaderCell>Category</TableHeaderCell>
                      <TableHeaderCell>Status</TableHeaderCell>
                      <TableHeaderCell>Expiry Date</TableHeaderCell>
                      <TableHeaderCell>Actions</TableHeaderCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {documents.map((doc) => (
                      <TableRow key={doc.id}>
                        <TableCell>{doc.documentName}</TableCell>
                        <TableCell>{doc.category}</TableCell>
                        <TableCell>
                          <Badge
                            variant={doc.status === 'verified' ? 'success' : 'neutral'}
                            size="sm"
                          >
                            {doc.status}
                          </Badge>
                        </TableCell>
                        <TableCell>{formatDate(doc.expiryDate)}</TableCell>
                        <TableCell>
                          <Button variant="text" size="sm" onClick={() => setOpenDocId(doc.id)}>
                            Preview / Manage
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Section>
          </Stack>
        )}

        {/* SECTION 07 — Additional */}
        {activeSection === 'additional' && (
          <Stack gap="lg">
            <Section
              title="Skills & Competencies"
              subtitle="Technical and professional skills (System Access Administration is managed separately)."
              actions={
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    setAdditionalDraft((d) => ({
                      ...d,
                      skills: [
                        ...d.skills,
                        {
                          id: `skill-${Date.now()}`,
                          skillName: '',
                          skillType: 'Technical',
                          proficiency: 'Intermediate',
                          yearsOfExperience: '1',
                        },
                      ],
                    }))
                  }
                >
                  + Add Skill
                </Button>
              }
            >
              <Stack gap="md">
                {additionalDraft.skills.length === 0 ? (
                  <EmptyState
                    size="compact"
                    title="No skills recorded"
                    description="Click + Add Skill to record technical or professional skills."
                  />
                ) : (
                  additionalDraft.skills.map((sk, idx) => (
                    <FormGrid key={sk.id} columns={3}>
                      <FormField label="Skill">
                        <Input
                          value={sk.skillName}
                          onChange={(e) =>
                            setAdditionalDraft((d) => ({
                              ...d,
                              skills: d.skills.map((item, i) =>
                                i === idx ? { ...item, skillName: e.target.value } : item,
                              ),
                            }))
                          }
                        />
                      </FormField>
                      <FormField label="Type">
                        <Input
                          value={sk.skillType}
                          onChange={(e) =>
                            setAdditionalDraft((d) => ({
                              ...d,
                              skills: d.skills.map((item, i) =>
                                i === idx ? { ...item, skillType: e.target.value } : item,
                              ),
                            }))
                          }
                        />
                      </FormField>
                      <FormField label="Proficiency">
                        <Select
                          value={sk.proficiency}
                          onChange={(e) =>
                            setAdditionalDraft((d) => ({
                              ...d,
                              skills: d.skills.map((item, i) =>
                                i === idx
                                  ? {
                                      ...item,
                                      proficiency: e.target.value as
                                        'Beginner' | 'Intermediate' | 'Advanced' | 'Expert',
                                    }
                                  : item,
                              ),
                            }))
                          }
                          options={PROFICIENCY_OPTIONS}
                        />
                      </FormField>
                      <FormField label="Experience (yrs)">
                        <Input
                          type="number"
                          value={sk.yearsOfExperience}
                          onChange={(e) =>
                            setAdditionalDraft((d) => ({
                              ...d,
                              skills: d.skills.map((item, i) =>
                                i === idx ? { ...item, yearsOfExperience: e.target.value } : item,
                              ),
                            }))
                          }
                        />
                      </FormField>
                      <FormField label="Action">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setAdditionalDraft((d) => ({
                              ...d,
                              skills: d.skills.filter((_, i) => i !== idx),
                            }))
                          }
                        >
                          Remove
                        </Button>
                      </FormField>
                    </FormGrid>
                  ))
                )}
              </Stack>
            </Section>

            <Section title="Work Schedule" subtitle="Assigned shift schedule and working days.">
              <FormGrid columns={2}>
                <FormField label="Work Schedule">
                  <Input
                    value={additionalDraft.workSchedule}
                    onChange={(e) =>
                      setAdditionalDraft((d) => ({ ...d, workSchedule: e.target.value }))
                    }
                  />
                </FormField>
                <FormField label="Working Calendar">
                  <Input
                    value={additionalDraft.workingCalendar}
                    onChange={(e) =>
                      setAdditionalDraft((d) => ({ ...d, workingCalendar: e.target.value }))
                    }
                  />
                </FormField>
                <FormField label="Working Days (comma-separated)">
                  <Input
                    value={additionalDraft.workingDays}
                    onChange={(e) =>
                      setAdditionalDraft((d) => ({ ...d, workingDays: e.target.value }))
                    }
                  />
                </FormField>
                <FormField label="Time Zone">
                  <Input
                    value={additionalDraft.timeZone}
                    onChange={(e) =>
                      setAdditionalDraft((d) => ({ ...d, timeZone: e.target.value }))
                    }
                  />
                </FormField>
                <FormField label="Start Time (HH:MM)">
                  <Input
                    value={additionalDraft.startTime}
                    onChange={(e) =>
                      setAdditionalDraft((d) => ({ ...d, startTime: e.target.value }))
                    }
                  />
                </FormField>
                <FormField label="End Time (HH:MM)">
                  <Input
                    value={additionalDraft.endTime}
                    onChange={(e) => setAdditionalDraft((d) => ({ ...d, endTime: e.target.value }))}
                  />
                </FormField>
              </FormGrid>
            </Section>
          </Stack>
        )}
      </div>

      {/* D. Sticky Bottom Action Bar */}
      <div className="bezent-editor-v2-sticky-bar">
        <Inline gap="sm" align="center">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => (anyDirty ? setShowCancelModal(true) : onBackToProfile())}
          >
            Cancel
          </Button>
          {currentDirty && (
            <Button variant="outline" size="sm" onClick={handleResetSection} disabled={saving}>
              Reset Section
            </Button>
          )}
        </Inline>

        <Inline gap="md" align="center">
          {currentDirty && (
            <span className="bezent-text-sm bezent-font-semibold">
              Unsaved changes in {EDITOR_SECTIONS.find((s) => s.id === activeSection)?.label}
            </span>
          )}
          {activeSection !== 'organization' && activeSection !== 'documents' && (
            <Button
              variant="primary"
              size="md"
              disabled={!currentDirty || saving}
              loading={saving}
              onClick={() => void handleSaveSection()}
            >
              {saving ? 'Saving…' : 'Save Section'}
            </Button>
          )}
        </Inline>
      </div>

      {showCancelModal && (
        <Modal
          isOpen={showCancelModal}
          onClose={() => setShowCancelModal(false)}
          title="Unsaved Changes"
          size="sm"
          footer={
            <Inline justify="end" gap="sm">
              <Button variant="secondary" onClick={() => setShowCancelModal(false)}>
                Keep Editing
              </Button>
              <Button variant="primary" onClick={onBackToProfile}>
                Discard &amp; Exit
              </Button>
            </Inline>
          }
        >
          <p>You have unsaved changes. Discard them and return to the Employee Profile?</p>
        </Modal>
      )}

      <DocumentDetailModal documentId={openDocId} onClose={() => setOpenDocId(null)} />
    </div>
  );
}
