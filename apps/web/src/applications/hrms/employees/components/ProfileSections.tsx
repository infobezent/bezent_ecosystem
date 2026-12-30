import { useState, type ReactNode } from 'react';
import {
  Alert,
  Badge,
  Button,
  Divider,
  EmptyState,
  Grid,
  IconButton,
  Inline,
  Section,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import type { EmployeeActionListItem } from '../../employee-administration/api/employeeAdministrationApi';
import {
  ACTION_STATUS_LABELS,
  actionStatusVariant,
  actionTypeLabel,
} from '../../employee-administration/model/actionCatalog';
import type { EditableSectionType } from './ProfileSectionInlineForms';
import {
  PersonalDetailsInlineForm,
  ContactDetailsInlineForm,
  EmergencyContactsInlineForm,
  BankAccountInlineForm,
  PositionPlacementInlineForm,
} from './ProfileSectionInlineForms';
import type {
  BankAccount,
  EmergencyContact,
  EmployeeProfile,
  EmployeeRecord,
  Skill,
  WorkSchedule,
} from '../api/employeesApi';
import {
  EMPLOYMENT_STATUS_LABELS,
  SOURCE_OF_HIRE_LABELS,
  employmentStatusVariant,
  employmentTypeLabel,
  formatDate,
  formatNoticePeriod,
} from '../model/employeeModel';
import { DetailItem } from './DetailItem';

interface Field {
  label: string;
  value: ReactNode;
}

/** Grid of label/value pairs; fields without a value are omitted. */
function Fields({ items }: { items: Field[] }) {
  const present = items.filter(
    (item) => item.value !== null && item.value !== undefined && item.value !== '',
  );
  return (
    <Grid columns={3} gap="md">
      {present.map((item) => (
        <DetailItem key={item.label} label={item.label}>
          {item.value}
        </DetailItem>
      ))}
    </Grid>
  );
}

function NothingRecorded({ title, description }: { title: string; description: string }) {
  return <EmptyState size="compact" hideIllustration title={title} description={description} />;
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

export interface OverviewDocumentItem {
  id: string;
  documentName: string;
  category: string;
  status: string;
  expiryDate: string | null;
  updatedAt: string;
}

function computeCompletionPct(fields: unknown[]): number {
  if (fields.length === 0) return 0;
  const filled = fields.filter(
    (v) => v !== null && v !== undefined && String(v).trim() !== '',
  ).length;
  return Math.round((filled / fields.length) * 100);
}

export function ProfileOverview({
  employee,
  profile,
  documents = [],
  recentActions = [],
  onOpenEmployee,
  onOpenAction,
}: {
  employee: EmployeeRecord;
  profile?: EmployeeProfile;
  documents?: OverviewDocumentItem[];
  recentActions?: EmployeeActionListItem[];
  onOpenEmployee: (employeeId: string) => void;
  onOpenAction?: (actionId: string) => void;
}) {
  const personalPct = computeCompletionPct([
    employee.firstName,
    employee.phone || profile?.personal?.workPhone,
    profile?.personal?.gender,
    profile?.personal?.dateOfBirth,
    profile?.personal?.personalEmail,
    profile?.personal?.addressCity,
  ]);

  const employmentPct = computeCompletionPct([
    employee.employeeNumber,
    employee.joiningDate,
    employee.departmentId,
    employee.designationId,
    employee.locationId,
    employee.employmentType,
  ]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const in30DaysIso = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  const alerts: Array<{ variant: 'warning' | 'info' | 'danger'; text: string }> = [];

  if (
    employee.employmentStatus === 'probation' &&
    employee.probationEndDate &&
    employee.probationEndDate <= in30DaysIso
  ) {
    alerts.push({
      variant: employee.probationEndDate <= todayIso ? 'warning' : 'info',
      text: `Probation end date: ${formatDate(employee.probationEndDate)}`,
    });
  }

  const pendingActions = recentActions.filter((a) => a.status === 'pending');
  if (pendingActions.length > 0) {
    alerts.push({
      variant: 'warning',
      text: `${pendingActions.length} pending HR workflow action(s) awaiting completion.`,
    });
  }

  const expiringDocs = documents.filter(
    (d) => d.expiryDate && d.expiryDate >= todayIso && d.expiryDate <= in30DaysIso,
  );
  if (expiringDocs.length > 0) {
    alerts.push({
      variant: 'warning',
      text: `${expiringDocs.length} employee document(s) expiring within 30 days.`,
    });
  }

  if (documents.length === 0) {
    alerts.push({
      variant: 'info',
      text: 'No employee documents uploaded yet.',
    });
  }

  return (
    <Stack gap="lg">
      <Section title="Contact">
        <Fields
          items={[
            { label: 'Work Email', value: employee.email },
            { label: 'Phone', value: employee.phone },
          ]}
        />
      </Section>

      <Section title="Organization">
        <Fields
          items={[
            { label: 'Department', value: employee.departmentName ?? 'Not set' },
            { label: 'Designation', value: employee.designationName ?? 'Not set' },
            { label: 'Location', value: employee.locationName ?? 'Not set' },
            {
              label: 'Reporting Manager',
              value:
                employee.reportingManagerId && employee.reportingManagerName ? (
                  <Button
                    variant="text"
                    size="sm"
                    onClick={() => onOpenEmployee(employee.reportingManagerId!)}
                  >
                    {employee.reportingManagerName}
                  </Button>
                ) : (
                  'Not assigned'
                ),
            },
          ]}
        />
      </Section>

      <Section title="Employment">
        <Fields
          items={[
            { label: 'Employee ID', value: employee.employeeNumber },
            {
              label: 'Employment Status',
              value: (
                <Badge variant={employmentStatusVariant(employee.employmentStatus)} size="sm">
                  {EMPLOYMENT_STATUS_LABELS[employee.employmentStatus]}
                </Badge>
              ),
            },
            { label: 'Employment Type', value: employmentTypeLabel(employee.employmentType) },
            { label: 'Joining Date', value: formatDate(employee.joiningDate) },
            {
              label: 'Current Shift',
              value: profile?.workSchedule?.workSchedule ?? 'Not Assigned',
            },
            {
              label: 'Probation End Date',
              value: employee.probationEndDate ? formatDate(employee.probationEndDate) : null,
            },
            {
              label: 'Confirmation Date',
              value: employee.confirmationDate ? formatDate(employee.confirmationDate) : null,
            },
            {
              label: 'Last Working Date',
              value: employee.lastWorkingDate ? formatDate(employee.lastWorkingDate) : null,
            },
            {
              label: 'Contract End Date',
              value: employee.contractEndDate ? formatDate(employee.contractEndDate) : null,
            },
            { label: 'Notice Period', value: formatNoticePeriod(employee.noticePeriodDays) },
            {
              label: 'Source of Hire',
              value: employee.sourceOfHire ? SOURCE_OF_HIRE_LABELS[employee.sourceOfHire] : null,
            },
          ]}
        />
      </Section>

      {profile && (
        <Section title="Profile Completion">
          <Grid columns={3} gap="md">
            <Stack gap="xs">
              <Inline justify="between" align="center">
                <span className="bezent-text-sm bezent-font-semibold">Personal Information</span>
                <span className="bezent-text-sm">{personalPct}%</span>
              </Inline>
              <progress
                className="bezent-profile-v2-completion-bar"
                value={personalPct}
                max={100}
                aria-label="Personal information completion"
              />
            </Stack>
            <Stack gap="xs">
              <Inline justify="between" align="center">
                <span className="bezent-text-sm bezent-font-semibold">Employment Information</span>
                <span className="bezent-text-sm">{employmentPct}%</span>
              </Inline>
              <progress
                className="bezent-profile-v2-completion-bar"
                value={employmentPct}
                max={100}
                aria-label="Employment information completion"
              />
            </Stack>
            <Stack gap="xs">
              <Inline justify="between" align="center">
                <span className="bezent-text-sm bezent-font-semibold">Documents Recorded</span>
                <span className="bezent-text-sm">{documents.length}</span>
              </Inline>
              <span className="bezent-text-muted bezent-text-sm">
                {documents.filter((d) => d.status === 'verified').length} verified
              </span>
            </Stack>
          </Grid>
        </Section>
      )}

      {alerts.length > 0 && (
        <Section title="Important Alerts">
          <Stack gap="sm">
            {alerts.map((alert, idx) => (
              <Alert key={idx} variant={alert.variant}>
                {alert.text}
              </Alert>
            ))}
          </Stack>
        </Section>
      )}

      {recentActions.length > 0 && (
        <Section title="Recent Activities">
          <Stack gap="xs">
            {recentActions.slice(0, 5).map((act) => (
              <Inline key={act.id} justify="between" align="center">
                <Button variant="text" size="sm" onClick={() => onOpenAction?.(act.id)}>
                  {actionTypeLabel(act.actionType)} · {formatDate(act.effectiveDate)}
                </Button>
                <Badge variant={actionStatusVariant(act.status)} size="sm">
                  {ACTION_STATUS_LABELS[act.status]}
                </Badge>
              </Inline>
            ))}
          </Stack>
        </Section>
      )}
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Personal
// ---------------------------------------------------------------------------

export function PersonalSection({
  profile,
  canEdit = false,
  onEditSection,
  includeContact = true,
  onReload,
}: {
  profile: EmployeeProfile;
  canEdit?: boolean;
  onEditSection?: (section: EditableSectionType) => void;
  includeContact?: boolean;
  onReload?: () => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const { employee, personal, familyMembers, nominees, educations = [] } = profile;
  const address = personal
    ? [
        personal.addressStreet,
        personal.addressCity,
        personal.addressDistrict,
        personal.addressState,
        personal.addressPostalCode,
        personal.addressCountry,
      ]
        .filter(Boolean)
        .join(', ')
    : '';

  if (!personal && familyMembers.length === 0 && nominees.length === 0 && educations.length === 0) {
    if (isEditing) {
      return (
        <Stack gap="lg">
          <Section
            title="Personal Details"
            actions={
              <Button variant="text" size="sm" onClick={() => setIsEditing(false)}>
                Cancel
              </Button>
            }
          >
            <PersonalDetailsInlineForm
              profile={profile}
              onCancel={() => setIsEditing(false)}
              onSaved={() => {
                setIsEditing(false);
                onReload?.();
              }}
            />
          </Section>
        </Stack>
      );
    }

    return (
      <Stack gap="lg">
        <Section
          title="Personal Details"
          actions={
            canEdit ? (
              <IconButton
                label="Edit Personal Details"
                variant="ghost"
                tooltipDirection="left"
                onClick={() => {
                  setIsEditing(true);
                  onEditSection?.('personal-details');
                }}
                aria-label="Edit personal details"
              >
                <BezentIcon name="edit" size={16} />
              </IconButton>
            ) : undefined
          }
        >
          <NothingRecorded
            title="No personal details recorded"
            description="Personal details, family members and nominees will appear here once recorded."
          />
        </Section>
      </Stack>
    );
  }

  return (
    <Stack gap="lg">
      {isEditing ? (
        <Section
          title="Personal Details"
          actions={
            <Button variant="text" size="sm" onClick={() => setIsEditing(false)}>
              Cancel
            </Button>
          }
        >
          <PersonalDetailsInlineForm
            profile={profile}
            onCancel={() => setIsEditing(false)}
            onSaved={() => {
              setIsEditing(false);
              onReload?.();
            }}
          />
        </Section>
      ) : (
        <Section
          title="Personal Details"
          actions={
            canEdit ? (
              <IconButton
                label="Edit Personal Details"
                variant="ghost"
                tooltipDirection="left"
                onClick={() => {
                  setIsEditing(true);
                  onEditSection?.('personal-details');
                }}
                aria-label="Edit personal details"
              >
                <BezentIcon name="edit" size={16} />
              </IconButton>
            ) : undefined
          }
        >
          <Fields
            items={[
              { label: 'First Name', value: employee.firstName || '—' },
              { label: 'Middle Name', value: personal?.middleName || '—' },
              { label: 'Last Name', value: employee.lastName || '—' },
              { label: 'Preferred Name', value: personal?.preferredName || '—' },
              { label: 'Gender', value: personal?.gender || '—' },
              {
                label: 'Date of Birth',
                value: personal?.dateOfBirth ? formatDate(personal.dateOfBirth) : '—',
              },
              { label: 'Marital Status', value: personal?.maritalStatus || '—' },
              { label: 'Blood Group', value: personal?.bloodGroup || '—' },
              { label: 'Nationality', value: personal?.nationality || '—' },
              { label: 'Native Language', value: personal?.nativeLanguage || '—' },
              { label: "Father's Name", value: personal?.fatherName || '—' },
              { label: 'Guardian Name', value: personal?.guardianName || '—' },
            ]}
          />
        </Section>
      )}

      {includeContact && (
        <Section
          title="Personal Contact"
          actions={
            canEdit && onEditSection ? (
              <IconButton
                label="Edit Personal Contact"
                variant="ghost"
                tooltipDirection="left"
                onClick={() => onEditSection('personal-contact')}
                aria-label="Edit personal contact"
              >
                <BezentIcon name="edit" size={16} />
              </IconButton>
            ) : undefined
          }
        >
          {personal ? (
            <Fields
              items={[
                { label: 'Personal Email', value: personal.personalEmail },
                { label: 'Home Phone', value: personal.homePhone },
                { label: 'Business Phone', value: personal.businessPhone },
                { label: 'Work Phone', value: personal.workPhone },
                { label: 'Address', value: address },
              ]}
            />
          ) : (
            <NothingRecorded
              title="No contact details recorded"
              description="Click the edit icon to add contact details and address."
            />
          )}
        </Section>
      )}

      {familyMembers.length > 0 && (
        <Section title="Family Members">
          <Table compact aria-label="Family members">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Name</TableHeaderCell>
                <TableHeaderCell>Relationship</TableHeaderCell>
                <TableHeaderCell>Date of Birth</TableHeaderCell>
                <TableHeaderCell>Phone</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {familyMembers.map((member) => (
                <TableRow key={member.id}>
                  <TableCell>{member.name}</TableCell>
                  <TableCell>{member.relationship}</TableCell>
                  <TableCell>{formatDate(member.dateOfBirth)}</TableCell>
                  <TableCell>{member.phone ?? '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      )}

      {nominees.length > 0 && (
        <Section title="Nominees">
          <Table compact aria-label="Nominees">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Name</TableHeaderCell>
                <TableHeaderCell>Relationship</TableHeaderCell>
                <TableHeaderCell>Share</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {nominees.map((nominee) => (
                <TableRow key={nominee.id}>
                  <TableCell>{nominee.name}</TableCell>
                  <TableCell>{nominee.relationship}</TableCell>
                  <TableCell>{`${nominee.sharePercentage}%`}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      )}

      {educations.length > 0 && (
        <Section title="Education">
          <Table compact aria-label="Education">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Qualification</TableHeaderCell>
                <TableHeaderCell>Degree / Course</TableHeaderCell>
                <TableHeaderCell>Institution</TableHeaderCell>
                <TableHeaderCell>Year</TableHeaderCell>
                <TableHeaderCell>Score</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {educations.map((edu) => (
                <TableRow key={edu.id}>
                  <TableCell>{edu.qualificationLevel}</TableCell>
                  <TableCell>
                    {[edu.degreeCourse, edu.specialisation].filter(Boolean).join(' · ') || '—'}
                  </TableCell>
                  <TableCell>{edu.institution}</TableCell>
                  <TableCell>{edu.yearOfPassing || '—'}</TableCell>
                  <TableCell>{edu.score || '—'}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>
      )}
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Emergency contacts
// ---------------------------------------------------------------------------

export function EmergencyContactsSection({
  contacts,
  canEdit = false,
  onEditSection,
  profile,
  onReload,
}: {
  contacts: EmergencyContact[];
  canEdit?: boolean;
  onEditSection?: (section: EditableSectionType) => void;
  profile?: EmployeeProfile;
  onReload?: () => void;
}) {
  const [isEditing, setIsEditing] = useState(false);

  if (isEditing && profile) {
    return (
      <Section
        title="Emergency Contacts"
        actions={
          <Button variant="text" size="sm" onClick={() => setIsEditing(false)}>
            Cancel
          </Button>
        }
      >
        <EmergencyContactsInlineForm
          profile={profile}
          onCancel={() => setIsEditing(false)}
          onSaved={() => {
            setIsEditing(false);
            onReload?.();
          }}
        />
      </Section>
    );
  }

  if (contacts.length === 0) {
    return (
      <Section
        title="Emergency Contacts"
        actions={
          canEdit ? (
            <IconButton
              label="Add Emergency Contact"
              variant="ghost"
              tooltipDirection="left"
              onClick={() => {
                setIsEditing(true);
                onEditSection?.('emergency-contacts');
              }}
              aria-label="Add emergency contact"
            >
              <BezentIcon name="edit" size={16} />
            </IconButton>
          ) : undefined
        }
      >
        <NothingRecorded
          title="No emergency contacts recorded"
          description="Primary and secondary emergency contacts will appear here once recorded."
        />
      </Section>
    );
  }

  return (
    <Stack gap="lg">
      {contacts.map((contact, idx) => (
        <Section
          key={contact.id}
          title={contact.priority === 'primary' ? 'Primary Contact' : 'Secondary Contact'}
          actions={
            idx === 0 && canEdit ? (
              <IconButton
                label="Edit Emergency Contacts"
                variant="ghost"
                tooltipDirection="left"
                onClick={() => {
                  setIsEditing(true);
                  onEditSection?.('emergency-contacts');
                }}
                aria-label="Edit emergency contacts"
              >
                <BezentIcon name="edit" size={16} />
              </IconButton>
            ) : undefined
          }
          badge={
            contact.isPrivate ? (
              <Badge variant="neutral" size="sm">
                Private
              </Badge>
            ) : undefined
          }
        >
          <Fields
            items={[
              { label: 'Name', value: contact.name || '—' },
              { label: 'Relationship', value: contact.relationship || '—' },
              { label: 'Phone', value: contact.phone || '—' },
              { label: 'Email', value: contact.email || '—' },
              { label: 'Address', value: contact.address || '—' },
            ]}
          />
        </Section>
      ))}
    </Stack>
  );
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

export function AccountsSection({
  bankAccount,
  canEdit = false,
  onEditSection,
}: {
  bankAccount: BankAccount | null;
  canEdit?: boolean;
  onEditSection?: (section: EditableSectionType) => void;
}) {
  return (
    <Section
      title="Bank Account"
      actions={
        canEdit && onEditSection ? (
          <IconButton
            label={bankAccount ? 'Edit Bank Account' : 'Add Bank Account'}
            variant="ghost"
            tooltipDirection="left"
            onClick={() => onEditSection('bank-account')}
            aria-label={bankAccount ? 'Edit bank account' : 'Add bank account'}
          >
            <BezentIcon name="edit" size={16} />
          </IconButton>
        ) : undefined
      }
    >
      {bankAccount ? (
        <Fields
          items={[
            { label: 'Account Holder Name', value: bankAccount.accountHolderName || '—' },
            { label: 'Bank Name', value: bankAccount.bankName || '—' },
            { label: 'Account Number', value: bankAccount.accountNumberMasked || '—' },
            { label: 'IFSC Code', value: bankAccount.ifscCode || '—' },
            { label: 'Branch', value: bankAccount.branchName || '—' },
            { label: 'Bank Location', value: bankAccount.bankLocation || '—' },
          ]}
        />
      ) : (
        <NothingRecorded
          title="No bank account recorded"
          description="The employee's salary bank account will appear here once recorded."
        />
      )}
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Skills
// ---------------------------------------------------------------------------

export function SkillsSection({
  skills,
  onOpenEmployee,
}: {
  skills: Skill[];
  onOpenEmployee: (employeeId: string) => void;
}) {
  if (skills.length === 0) {
    return (
      <NothingRecorded
        title="No skills recorded"
        description="Skills, proficiency and their assessment will appear here once recorded."
      />
    );
  }

  const person = (id: string | null, name: string | null) =>
    id && name ? (
      <Button variant="text" size="sm" onClick={() => onOpenEmployee(id)}>
        {name}
      </Button>
    ) : (
      '—'
    );

  return (
    <Table hoverable aria-label="Skills">
      <TableHead>
        <TableRow>
          <TableHeaderCell>Skill</TableHeaderCell>
          <TableHeaderCell>Type</TableHeaderCell>
          <TableHeaderCell>Proficiency</TableHeaderCell>
          <TableHeaderCell>Level</TableHeaderCell>
          <TableHeaderCell>Assessed On</TableHeaderCell>
          <TableHeaderCell>Experience</TableHeaderCell>
          <TableHeaderCell>Examiner</TableHeaderCell>
          <TableHeaderCell>Verified By</TableHeaderCell>
          <TableHeaderCell>Mentor</TableHeaderCell>
        </TableRow>
      </TableHead>
      <TableBody>
        {skills.map((skill) => (
          <TableRow key={skill.id}>
            <TableCell>{skill.skillName}</TableCell>
            <TableCell>{skill.skillType}</TableCell>
            <TableCell>
              <Badge variant="info" size="sm">
                {skill.proficiency}
              </Badge>
            </TableCell>
            <TableCell>{skill.level ?? '—'}</TableCell>
            <TableCell>{formatDate(skill.assessedOn)}</TableCell>
            <TableCell>
              {skill.yearsOfExperience === null ? '—' : `${skill.yearsOfExperience} yrs`}
            </TableCell>
            <TableCell>{person(skill.examinerEmployeeId, skill.examinerName)}</TableCell>
            <TableCell>{person(skill.verifiedByEmployeeId, skill.verifiedByName)}</TableCell>
            <TableCell>{person(skill.mentorEmployeeId, skill.mentorName)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

// ---------------------------------------------------------------------------
// Work
// ---------------------------------------------------------------------------

export function WorkSection({
  workSchedule,
  onChangeShift,
}: {
  workSchedule: WorkSchedule | null;
  /** Opens the Change Shift dialog; leave out when the user cannot assign shifts. */
  onChangeShift?: () => void;
}) {
  const changeShift = onChangeShift ? (
    <Button variant="secondary" size="sm" onClick={onChangeShift}>
      Change Shift
    </Button>
  ) : undefined;

  if (!workSchedule) {
    const nothing = (
      <NothingRecorded
        title="No working hours recorded"
        description="The employee's working days, hours and calendar will appear here once recorded."
      />
    );
    return changeShift ? (
      <Section title="Working Hours" actions={changeShift}>
        {nothing}
      </Section>
    ) : (
      nothing
    );
  }

  return (
    <Section title="Working Hours" actions={changeShift}>
      <Fields
        items={[
          { label: 'Work Schedule', value: workSchedule.workSchedule },
          { label: 'Working Calendar', value: workSchedule.workingCalendar },
          { label: 'Working Days', value: workSchedule.workingDays.join(', ') },
          { label: 'Hours', value: `${workSchedule.startTime} – ${workSchedule.endTime}` },
          { label: 'Break', value: `${workSchedule.breakMinutes} min` },
          { label: 'Lunch', value: `${workSchedule.lunchMinutes} min` },
          { label: 'Time Zone', value: workSchedule.timeZone },
        ]}
      />
    </Section>
  );
}

// ---------------------------------------------------------------------------
// 8 Canonical Profile Sections for the Employee Workspace
// ---------------------------------------------------------------------------

/** 1. Personal Section */
export function CanonicalPersonalSection({
  profile,
  canEdit = false,
  onEditSection,
  includeContact = true,
  onReload,
}: {
  profile: EmployeeProfile;
  canEdit?: boolean;
  onEditSection?: (section: EditableSectionType) => void;
  includeContact?: boolean;
  onReload?: () => void;
}) {
  return (
    <Stack gap="lg">
      <PersonalSection
        profile={profile}
        canEdit={canEdit}
        onEditSection={onEditSection}
        includeContact={includeContact}
        onReload={onReload}
      />
    </Stack>
  );
}

/** 2. Employment Section */
export function EmploymentSection({
  employee,
  canManageActions = false,
  onNavigateWorkflow,
}: {
  employee: EmployeeRecord;
  canManageActions?: boolean;
  onNavigateWorkflow: (path: string) => void;
}) {
  return (
    <Stack gap="lg">
      <Section
        title="Employment Status & Terms"
        actions={
          canManageActions ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onNavigateWorkflow('/hrms/workforce/promotions')}
            >
              Request Term Change
            </Button>
          ) : undefined
        }
      >
        <Fields
          items={[
            { label: 'Employee ID', value: employee.employeeNumber },
            {
              label: 'Employment Status',
              value: (
                <Badge variant={employmentStatusVariant(employee.employmentStatus)} size="sm">
                  {EMPLOYMENT_STATUS_LABELS[employee.employmentStatus]}
                </Badge>
              ),
            },
            { label: 'Employment Type', value: employmentTypeLabel(employee.employmentType) },
            { label: 'Joining Date', value: formatDate(employee.joiningDate) },
            {
              label: 'Source of Hire',
              value: employee.sourceOfHire
                ? SOURCE_OF_HIRE_LABELS[employee.sourceOfHire]
                : 'Direct',
            },
            { label: 'Notice Period', value: formatNoticePeriod(employee.noticePeriodDays) },
          ]}
        />
      </Section>

      <Section
        title="Probation & Lifecycle"
        actions={
          canManageActions && employee.employmentStatus === 'probation' ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => onNavigateWorkflow('/hrms/workforce/promotions')}
            >
              Confirm / Extend
            </Button>
          ) : undefined
        }
      >
        <Fields
          items={[
            {
              label: 'Probation End Date',
              value: employee.probationEndDate
                ? formatDate(employee.probationEndDate)
                : 'Not specified',
            },
            {
              label: 'Confirmation Date',
              value: employee.confirmationDate
                ? formatDate(employee.confirmationDate)
                : 'Pending Confirmation',
            },
            {
              label: 'Contract End Date',
              value: employee.contractEndDate
                ? formatDate(employee.contractEndDate)
                : 'Not Applicable',
            },
            {
              label: 'Last Working Date',
              value: employee.lastWorkingDate ? formatDate(employee.lastWorkingDate) : 'Not Set',
            },
          ]}
        />
      </Section>
    </Stack>
  );
}

/** 3. Organization Section */
export function OrganizationSection({
  employee,
  canEdit = false,
  canManageActions = true,
  onOpenEmployee,
  onNavigateWorkflow,
  onReload,
}: {
  employee: EmployeeRecord;
  canEdit?: boolean;
  canManageActions?: boolean;
  onOpenEmployee: (id: string) => void;
  onNavigateWorkflow: (path: string) => void;
  onReload?: () => void;
}) {
  const [isEditing, setIsEditing] = useState(false);

  return (
    <Stack gap="lg">
      {isEditing ? (
        <Section
          title="Position & Placement"
          actions={
            <Button variant="text" size="sm" onClick={() => setIsEditing(false)}>
              Cancel
            </Button>
          }
        >
          <PositionPlacementInlineForm
            employee={employee}
            onCancel={() => setIsEditing(false)}
            onSaved={() => {
              setIsEditing(false);
              onReload?.();
            }}
          />
        </Section>
      ) : (
        <Section
          title="Position & Placement"
          actions={
            <Inline gap="sm" align="center">
              {canEdit && (
                <IconButton
                  label="Edit Position & Placement"
                  variant="ghost"
                  tooltipDirection="left"
                  onClick={() => setIsEditing(true)}
                  aria-label="Edit position and placement"
                >
                  <BezentIcon name="edit" size={16} />
                </IconButton>
              )}
              {canManageActions && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => onNavigateWorkflow('/hrms/workforce/transfers')}
                >
                  Initiate Transfer
                </Button>
              )}
            </Inline>
          }
        >
          <Fields
            items={[
              { label: 'Department', value: employee.departmentName ?? 'Not assigned' },
              { label: 'Designation', value: employee.designationName ?? 'Not assigned' },
              { label: 'Work Location', value: employee.locationName ?? 'Headquarters' },
              {
                label: 'Reporting Manager',
                value:
                  employee.reportingManagerId && employee.reportingManagerName ? (
                    <Button
                      variant="text"
                      size="sm"
                      onClick={() => onOpenEmployee(employee.reportingManagerId!)}
                    >
                      {employee.reportingManagerName}
                    </Button>
                  ) : (
                    'Not assigned'
                  ),
              },
            ]}
          />
        </Section>
      )}
    </Stack>
  );
}

/** 4. Contact Section */
export function ContactSection({
  profile,
  canEdit = false,
  onEditSection,
  includeEmergency = true,
  onReload,
}: {
  profile: EmployeeProfile;
  canEdit?: boolean;
  onEditSection?: (section: EditableSectionType) => void;
  includeEmergency?: boolean;
  onReload?: () => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const { employee, personal, emergencyContacts } = profile;
  const currentAddress = personal
    ? [
        personal.addressStreet,
        personal.addressLine2,
        personal.addressCity,
        personal.addressDistrict,
        personal.addressState,
        personal.addressPostalCode,
        personal.addressCountry,
      ]
        .filter(Boolean)
        .join(', ')
    : '';

  const permanentAddress = personal
    ? personal.isPermanentSameAsCurrent
      ? currentAddress
      : [
          personal.permanentAddressStreet,
          personal.permanentAddressLine2,
          personal.permanentAddressCity,
          personal.permanentAddressDistrict,
          personal.permanentAddressState,
          personal.permanentAddressPostalCode,
          personal.permanentAddressCountry,
        ]
          .filter(Boolean)
          .join(', ')
    : '';

  return (
    <Stack gap="lg">
      {isEditing ? (
        <Section
          title="Contacts & Addresses"
          actions={
            <Button variant="text" size="sm" onClick={() => setIsEditing(false)}>
              Cancel
            </Button>
          }
        >
          <ContactDetailsInlineForm
            profile={profile}
            onCancel={() => setIsEditing(false)}
            onSaved={() => {
              setIsEditing(false);
              onReload?.();
            }}
          />
        </Section>
      ) : (
        <Section
          title="Contacts & Addresses"
          actions={
            canEdit ? (
              <IconButton
                label="Edit Contacts & Addresses"
                variant="ghost"
                tooltipDirection="left"
                onClick={() => {
                  setIsEditing(true);
                  onEditSection?.('personal-contact');
                }}
                aria-label="Edit contacts and addresses"
              >
                <BezentIcon name="edit" size={16} />
              </IconButton>
            ) : undefined
          }
        >
          <Stack gap="md">
            <Fields
              items={[
                { label: 'Work Email', value: employee.email || '—' },
                { label: 'Work Phone', value: personal?.workPhone || employee.phone || '—' },
                { label: 'Personal Email', value: personal?.personalEmail || '—' },
                { label: 'Home Phone', value: personal?.homePhone || '—' },
                { label: 'Business Phone', value: personal?.businessPhone || '—' },
              ]}
            />
            <Divider />
            <Grid columns={2} gap="md">
              <DetailItem label="Current Address">{currentAddress || 'Not recorded'}</DetailItem>
              <DetailItem label="Permanent Address">
                {permanentAddress || 'Same as current address'}
              </DetailItem>
            </Grid>
          </Stack>
        </Section>
      )}

      {includeEmergency && (
        <EmergencyContactsSection
          contacts={emergencyContacts}
          canEdit={canEdit}
          onEditSection={onEditSection}
          profile={profile}
          onReload={onReload}
        />
      )}
    </Stack>
  );
}

/** 5. Payroll Section */
export function PayrollSection({
  profile,
  canEdit = false,
  onEditSection,
  onReload,
}: {
  profile: EmployeeProfile;
  canEdit?: boolean;
  onEditSection?: (section: EditableSectionType) => void;
  onReload?: () => void;
}) {
  const [isEditing, setIsEditing] = useState(false);
  const { bankAccount } = profile;

  return (
    <Stack gap="lg">
      {isEditing ? (
        <Section
          title="Salary Bank Account"
          actions={
            <Button variant="text" size="sm" onClick={() => setIsEditing(false)}>
              Cancel
            </Button>
          }
        >
          <BankAccountInlineForm
            profile={profile}
            onCancel={() => setIsEditing(false)}
            onSaved={() => {
              setIsEditing(false);
              onReload?.();
            }}
          />
        </Section>
      ) : (
        <Section
          title="Salary Bank Account"
          actions={
            canEdit ? (
              <IconButton
                label={bankAccount ? 'Edit Bank Account' : 'Add Bank Account'}
                variant="ghost"
                tooltipDirection="left"
                onClick={() => {
                  setIsEditing(true);
                  onEditSection?.('bank-account');
                }}
                aria-label={bankAccount ? 'Edit bank account' : 'Add bank account'}
              >
                <BezentIcon name="edit" size={16} />
              </IconButton>
            ) : undefined
          }
        >
          {bankAccount ? (
            <Fields
              items={[
                { label: 'Account Holder Name', value: bankAccount.accountHolderName || '—' },
                { label: 'Bank Name', value: bankAccount.bankName || '—' },
                { label: 'Account Number', value: bankAccount.accountNumberMasked || '—' },
                { label: 'IFSC / Bank Code', value: bankAccount.ifscCode || '—' },
                { label: 'Branch Name', value: bankAccount.branchName || '—' },
                { label: 'Bank Location', value: bankAccount.bankLocation || '—' },
              ]}
            />
          ) : (
            <NothingRecorded
              title="No bank account recorded"
              description="Salary disbursement bank account will appear here once configured."
            />
          )}
        </Section>
      )}

      <Section title="Compensation, Statutory & Tax">
        <Fields
          items={[
            { label: 'Salary Structure', value: 'Not Configured' },
            { label: 'PF / ESI / PT / LWF', value: 'Not Configured' },
            { label: 'Tax Regime', value: 'Not Available' },
          ]}
        />
      </Section>
    </Stack>
  );
}

/** 6. Documents Section */
export function DocumentsSection({
  documents,
  loading,
  error,
  hasMore = false,
  loadingMore = false,
  onViewDocument,
  onRetry,
  onLoadMore,
}: {
  documents: Array<{
    id: string;
    documentName: string;
    category: string;
    status: string;
    expiryDate: string | null;
    updatedAt: string;
  }>;
  loading: boolean;
  error: string | null;
  hasMore?: boolean;
  loadingMore?: boolean;
  onViewDocument: (id: string) => void;
  onRetry: () => void;
  onLoadMore?: () => void;
}) {
  if (loading) {
    return (
      <NothingRecorded
        title="Loading documents..."
        description="Fetching employee document records."
      />
    );
  }

  if (error) {
    return (
      <Stack gap="sm">
        <Alert variant="error" title="Could not load employee documents">
          {error}
        </Alert>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </Stack>
    );
  }

  if (documents.length === 0) {
    return (
      <NothingRecorded
        title="No documents recorded"
        description="Employee identity, address proof, and qualification documents will appear here once submitted."
      />
    );
  }

  return (
    <Stack gap="md">
      <Table hoverable aria-label="Employee Documents">
        <TableHead>
          <TableRow>
            <TableHeaderCell>Document Name</TableHeaderCell>
            <TableHeaderCell>Category</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
            <TableHeaderCell>Expiry Date</TableHeaderCell>
            <TableHeaderCell>Updated</TableHeaderCell>
            <TableHeaderCell>Actions</TableHeaderCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {documents.map((doc) => (
            <TableRow key={doc.id}>
              <TableCell>{doc.documentName}</TableCell>
              <TableCell>{doc.category}</TableCell>
              <TableCell>
                <Badge variant={doc.status === 'verified' ? 'success' : 'neutral'} size="sm">
                  {doc.status}
                </Badge>
              </TableCell>
              <TableCell>{formatDate(doc.expiryDate)}</TableCell>
              <TableCell>{formatDate(doc.updatedAt)}</TableCell>
              <TableCell>
                <Button variant="text" size="sm" onClick={() => onViewDocument(doc.id)}>
                  View
                </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {hasMore && onLoadMore && (
        <Inline justify="center">
          <Button variant="outline" size="sm" loading={loadingMore} onClick={onLoadMore}>
            Load More Documents
          </Button>
        </Inline>
      )}
    </Stack>
  );
}

/** 7. Accounts & Access Section */
export function SystemAccountsSection({ employee }: { employee: EmployeeRecord }) {
  const hasLinkedUser = Boolean(employee.userId);
  const isLifecycleRestricted =
    employee.employmentStatus === 'terminated' ||
    employee.employmentStatus === 'resigned' ||
    employee.employmentStatus === 'suspended';
  const isLoginEligible = hasLinkedUser && !isLifecycleRestricted;

  return (
    <Stack gap="lg">
      <Section title="BEZENT Platform Access">
        <Fields
          items={[
            { label: 'Work Email', value: employee.email || 'Not Assigned' },
            {
              label: 'Linked User Account',
              value: (
                <Badge variant={hasLinkedUser ? 'success' : 'neutral'} size="sm">
                  {hasLinkedUser ? 'Linked' : 'Not Linked'}
                </Badge>
              ),
            },
            {
              label: 'Login Eligibility',
              value: (
                <Badge variant={isLoginEligible ? 'success' : 'warning'} size="sm">
                  {isLoginEligible
                    ? 'Eligible'
                    : hasLinkedUser
                      ? 'Restricted (Lifecycle Status)'
                      : 'Not Provisioned'}
                </Badge>
              ),
            },
            {
              label: 'Account Restrictions',
              value: isLifecycleRestricted
                ? `Blocked due to status: ${EMPLOYMENT_STATUS_LABELS[employee.employmentStatus]}`
                : hasLinkedUser
                  ? 'None'
                  : 'No user account provisioned',
            },
          ]}
        />
      </Section>
    </Stack>
  );
}
