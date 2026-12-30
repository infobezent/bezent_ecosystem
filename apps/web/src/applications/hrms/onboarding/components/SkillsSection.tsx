import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  FormSection,
  FormGrid,
  Input,
  LocaleDatePicker,
  Select,
  Button,
  Badge,
  Card,
  CardTitle,
  Label,
  Modal,
  Avatar,
  Stack,
  Inline,
  Grid,
  EmptyState,
} from '../../../../design-system';
import { fetchEmployees, type EmployeeRecord } from '../../employees/api/employeesApi';
import { RegistrationField, useRegistrationConfig } from '../registration/registrationConfig';
import type { RegistrationFieldConfig } from '../../settings/api/registrationSettingsApi';
import type { Chapter04SkillsState } from '../types/registration.types';

export interface SkillEntry {
  id: string;
  skillName: string;
  customSkillName?: string;
  skillType: 'Technical' | 'Functional' | 'Soft Skill' | 'Language' | 'Professional' | 'Other';
  customSkillType?: string;
  levelType: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
  level: string;
  levelDate: string;
  yearsOfExperience: string;
  examinerId: string;
  examinerName: string;
  verifiedById: string;
  verifiedByName: string;
  mentorId: string;
  mentorName: string;
}

export interface EmployeeDirectoryItem {
  id: string;
  name: string;
  initials: string;
  designation: string;
  department: string;
}

function toDirectoryItem(emp: EmployeeRecord): EmployeeDirectoryItem {
  const fullName = `${emp.firstName} ${emp.lastName || ''}`.trim() || emp.employeeNumber;
  const parts = fullName.split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0]![0]}${parts[parts.length - 1]![0]}`.toUpperCase()
      : fullName.slice(0, 2).toUpperCase();
  return {
    id: emp.id,
    name: fullName,
    initials,
    designation: emp.designationName || 'Employee',
    department: emp.departmentName || emp.employeeNumber,
  };
}

interface SkillMasterOption {
  name: string;
  defaultType: 'Technical' | 'Functional' | 'Soft Skill' | 'Language' | 'Professional';
}

const SKILL_MASTER: SkillMasterOption[] = [
  { name: 'TypeScript', defaultType: 'Technical' },
  { name: 'React.js', defaultType: 'Technical' },
  { name: 'Node.js', defaultType: 'Technical' },
  { name: 'Python', defaultType: 'Technical' },
  { name: 'Java', defaultType: 'Technical' },
  { name: 'SQL & Database Architecture', defaultType: 'Technical' },
  { name: 'DevOps & CI/CD', defaultType: 'Technical' },
  { name: 'Talent Acquisition', defaultType: 'Functional' },
  { name: 'HR Operations & Compliance', defaultType: 'Functional' },
  { name: 'Financial Modeling & Analysis', defaultType: 'Functional' },
  { name: 'Payroll Administration', defaultType: 'Functional' },
  { name: 'Project Management & PMP', defaultType: 'Professional' },
  { name: 'Agile & Scrum Facilitation', defaultType: 'Professional' },
  { name: 'Strategic Planning', defaultType: 'Professional' },
  { name: 'Communication & Public Speaking', defaultType: 'Soft Skill' },
  { name: 'Leadership & Mentorship', defaultType: 'Soft Skill' },
  { name: 'Problem Solving & Critical Thinking', defaultType: 'Soft Skill' },
  { name: 'English (Fluent)', defaultType: 'Language' },
  { name: 'German (Intermediate)', defaultType: 'Language' },
  { name: 'Spanish (Basic)', defaultType: 'Language' },
];

const LEVEL_OPTIONS_BY_TYPE: Record<'Beginner' | 'Intermediate' | 'Advanced' | 'Expert', string[]> =
  {
    Beginner: [
      'Level 1 — Basic Awareness',
      'Level 1 — Novice Practitioner',
      'Level 1 — Guided Application',
    ],
    Intermediate: [
      'Level 2 — Working Knowledge',
      'Level 2 — Independent Practitioner',
      'Level 2 — Proficient',
    ],
    Advanced: [
      'Level 3 — High Proficiency',
      'Level 3 — Subject Matter Specialist',
      'Level 3 — Advanced Practitioner',
    ],
    Expert: [
      'Level 4 — Master / Authority',
      'Level 4 — Lead Architect / Strategist',
      'Level 4 — Recognized Industry Expert',
    ],
  };

const KNOWN_SKILL_TYPES = new Set([
  'Technical',
  'Functional',
  'Soft Skill',
  'Language',
  'Professional',
]);

type ParentSkill = Chapter04SkillsState['skills'][number];

function fromParentSkill(
  p: ParentSkill,
  employeeMap: Record<string, EmployeeDirectoryItem>,
): SkillEntry {
  const isKnownSkillName = SKILL_MASTER.some((s) => s.name === p.skillName);
  const isKnownSkillType = KNOWN_SKILL_TYPES.has(p.skillType);
  const examiner = p.examinerEmployeeId ? employeeMap[p.examinerEmployeeId] : undefined;
  const verifiedBy = p.verifiedByEmployeeId ? employeeMap[p.verifiedByEmployeeId] : undefined;
  const mentor = p.mentorEmployeeId ? employeeMap[p.mentorEmployeeId] : undefined;
  return {
    id: p.id,
    skillName: isKnownSkillName ? p.skillName : 'Other',
    customSkillName: isKnownSkillName ? undefined : p.skillName,
    skillType: (isKnownSkillType ? p.skillType : 'Other') as SkillEntry['skillType'],
    customSkillType: isKnownSkillType ? undefined : p.skillType,
    levelType: p.proficiency,
    level: p.level || '',
    levelDate: p.assessedOn || '',
    yearsOfExperience: p.yearsOfExperience !== undefined ? String(p.yearsOfExperience) : '',
    examinerId: p.examinerEmployeeId || '',
    examinerName: examiner ? examiner.name : p.examinerEmployeeId ? p.examinerEmployeeId : '',
    verifiedById: p.verifiedByEmployeeId || '',
    verifiedByName: verifiedBy
      ? verifiedBy.name
      : p.verifiedByEmployeeId
        ? p.verifiedByEmployeeId
        : '',
    mentorId: p.mentorEmployeeId || '',
    mentorName: mentor ? mentor.name : p.mentorEmployeeId ? p.mentorEmployeeId : '',
  };
}

function toParentSkill(entry: SkillEntry): ParentSkill {
  const parsedYears =
    entry.yearsOfExperience.trim() !== '' ? Number(entry.yearsOfExperience) : undefined;
  return {
    id: entry.id,
    skillName: entry.skillName === 'Other' ? entry.customSkillName || 'Other' : entry.skillName,
    skillType: entry.skillType === 'Other' ? entry.customSkillType || 'Other' : entry.skillType,
    proficiency: entry.levelType,
    level: entry.level || undefined,
    assessedOn: entry.levelDate || undefined,
    yearsOfExperience:
      parsedYears !== undefined && Number.isFinite(parsedYears)
        ? Math.max(0, Math.min(60, Math.round(parsedYears)))
        : undefined,
    examinerEmployeeId: entry.examinerId || undefined,
    verifiedByEmployeeId: entry.verifiedById || undefined,
    mentorEmployeeId: entry.mentorId || undefined,
  };
}

export interface SkillsSectionProps {
  value?: Chapter04SkillsState;
  onChange?: (updated: Chapter04SkillsState) => void;
}

export function SkillsSection({ value, onChange }: SkillsSectionProps = {}) {
  const [employeeMap, setEmployeeMap] = useState<Record<string, EmployeeDirectoryItem>>({});
  const [directoryEmployees, setDirectoryEmployees] = useState<EmployeeDirectoryItem[]>([]);
  const [directoryLoading, setDirectoryLoading] = useState(false);

  const skillsList = useMemo(
    () => (value?.skills ?? []).map((s) => fromParentSkill(s, employeeMap)),
    [value?.skills, employeeMap],
  );

  const commitSkills = (next: SkillEntry[]) => {
    onChange?.({ skills: next.map(toParentSkill) });
  };

  // Form state for adding/editing a skill (starts clean with no hardcoded fake data)
  const [selectedSkill, setSelectedSkill] = useState('');
  const [customSkillName, setCustomSkillName] = useState('');

  const [skillType, setSkillType] = useState<
    'Technical' | 'Functional' | 'Soft Skill' | 'Language' | 'Professional' | 'Other'
  >('Technical');
  const [customSkillType, setCustomSkillType] = useState('');

  const [levelType, setLevelType] = useState<'Beginner' | 'Intermediate' | 'Advanced' | 'Expert'>(
    'Intermediate',
  );
  const [level, setLevel] = useState('');

  const [levelDate, setLevelDate] = useState('');
  const [yearsOfExperience, setYearsOfExperience] = useState('');

  const [examinerId, setExaminerId] = useState('');
  const [verifiedById, setVerifiedById] = useState('');
  const [mentorId, setMentorId] = useState('');

  const [formError, setFormError] = useState<string | null>(null);

  const [activePickerField, setActivePickerField] = useState<
    'examiner' | 'verifiedBy' | 'mentor' | null
  >(null);
  const [searchFilter, setSearchFilter] = useState('');

  const [editingId, setEditingId] = useState<string | null>(null);

  const config = useRegistrationConfig();

  // Fetch live company employees when the picker modal is open
  useEffect(() => {
    if (!activePickerField) return;
    let active = true;
    const timer = setTimeout(() => {
      setDirectoryLoading(true);
      fetchEmployees({
        search: searchFilter.trim() || undefined,
        pageSize: 20,
        employmentStatuses: ['active', 'probation'],
      })
        .then((res) => {
          if (!active) return;
          const items = (res.data || []).map(toDirectoryItem);
          setDirectoryEmployees(items);
          setEmployeeMap((prev) => {
            const next = { ...prev };
            for (const item of items) {
              next[item.id] = item;
            }
            return next;
          });
        })
        .catch(() => {
          if (active) setDirectoryEmployees([]);
        })
        .finally(() => {
          if (active) setDirectoryLoading(false);
        });
    }, 200);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [activePickerField, searchFilter]);

  const skillFields = useMemo(() => {
    const fields = config.fields.filter((f) => f.section === 'skills' && f.enabled);
    return [...fields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [config.fields]);

  const resetSkillForm = () => {
    setSelectedSkill('');
    setCustomSkillName('');
    setSkillType('Technical');
    setCustomSkillType('');
    setLevelType('Intermediate');
    setLevel('');
    setLevelDate('');
    setYearsOfExperience('');
    setExaminerId('');
    setVerifiedById('');
    setMentorId('');
    setFormError(null);
  };

  const handleSkillNameChange = (nextSkill: string) => {
    setSelectedSkill(nextSkill);
    setFormError(null);
    const master = SKILL_MASTER.find((s) => s.name === nextSkill);
    if (master) {
      setSkillType(master.defaultType);
    }
  };

  const handleLevelTypeChange = (
    newLevelType: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert',
  ) => {
    setLevelType(newLevelType);
    const availableLevels = LEVEL_OPTIONS_BY_TYPE[newLevelType];
    if (availableLevels && availableLevels.length > 0) {
      setLevel(availableLevels[0]!);
    }
  };

  const handleAddOrUpdateSkill = () => {
    const finalSkillName = selectedSkill === 'Other' ? customSkillName.trim() : selectedSkill;
    if (!finalSkillName) {
      setFormError('Please select a skill or enter a custom skill name.');
      return;
    }

    if (yearsOfExperience.trim() !== '') {
      const yrs = Number(yearsOfExperience);
      if (!Number.isInteger(yrs) || yrs < 0 || yrs > 60) {
        setFormError('Years of Experience must be a whole number between 0 and 60.');
        return;
      }
    }

    const examiner = examinerId ? employeeMap[examinerId] : undefined;
    const verifiedBy = verifiedById ? employeeMap[verifiedById] : undefined;
    const mentor = mentorId ? employeeMap[mentorId] : undefined;

    const entry: SkillEntry = {
      id: editingId || `skill-${Date.now()}`,
      skillName: selectedSkill,
      customSkillName: selectedSkill === 'Other' ? customSkillName.trim() : undefined,
      skillType,
      customSkillType: skillType === 'Other' ? customSkillType.trim() : undefined,
      levelType,
      level,
      levelDate,
      yearsOfExperience: yearsOfExperience.trim(),
      examinerId,
      examinerName: examiner ? examiner.name : examinerId || '',
      verifiedById,
      verifiedByName: verifiedBy ? verifiedBy.name : verifiedById || '',
      mentorId,
      mentorName: mentor ? mentor.name : mentorId || '',
    };

    if (editingId) {
      commitSkills(skillsList.map((item) => (item.id === editingId ? entry : item)));
      setEditingId(null);
    } else {
      commitSkills([...skillsList, entry]);
    }

    resetSkillForm();
  };

  const handleEditSkill = (entry: SkillEntry) => {
    setEditingId(entry.id);
    setSelectedSkill(entry.skillName);
    setCustomSkillName(entry.customSkillName || '');
    setSkillType(entry.skillType);
    setCustomSkillType(entry.customSkillType || '');
    setLevelType(entry.levelType);
    setLevel(entry.level);
    setLevelDate(entry.levelDate);
    setYearsOfExperience(entry.yearsOfExperience);
    setExaminerId(entry.examinerId);
    setVerifiedById(entry.verifiedById);
    setMentorId(entry.mentorId);
    setFormError(null);
  };

  const handleRemoveSkill = (id: string) => {
    commitSkills(skillsList.filter((item) => item.id !== id));
    if (editingId === id) {
      setEditingId(null);
      resetSkillForm();
    }
  };

  const getSelectedEmployee = (id: string): EmployeeDirectoryItem | null => {
    if (!id) return null;
    return (
      employeeMap[id] ?? {
        id,
        name: id,
        initials: id.slice(0, 2).toUpperCase(),
        designation: '',
        department: '',
      }
    );
  };

  const handleSelectEmployeeModal = (emp: EmployeeDirectoryItem) => {
    setEmployeeMap((prev) => ({ ...prev, [emp.id]: emp }));
    if (activePickerField === 'examiner') setExaminerId(emp.id);
    if (activePickerField === 'verifiedBy') setVerifiedById(emp.id);
    if (activePickerField === 'mentor') setMentorId(emp.id);
    setActivePickerField(null);
    setSearchFilter('');
  };

  const currentLevelOptions = (LEVEL_OPTIONS_BY_TYPE[levelType] || []).map((lvl) => ({
    value: lvl,
    label: lvl,
  }));

  const renderField = (field: RegistrationFieldConfig) => {
    const key = field.key;
    const catalogOptions = Array.isArray(field.config?.options)
      ? (field.config.options as Array<{ value: string; label: string }>)
      : undefined;

    switch (key) {
      case 'skills.skillName': {
        const options = [
          ...(catalogOptions ??
            SKILL_MASTER.map((s) => ({ value: s.name, label: `${s.name} (${s.defaultType})` }))),
          { value: 'Other', label: 'Other / Add New Skill' },
        ];
        return (
          <RegistrationField key={key} fieldKey={key} value={selectedSkill}>
            <Stack gap="xs">
              <Select
                placeholder="Select skill..."
                options={options}
                value={selectedSkill}
                onChange={(e) => handleSkillNameChange(e.target.value)}
              />
              {selectedSkill === 'Other' && (
                <Input
                  type="text"
                  placeholder="Enter Skill"
                  value={customSkillName}
                  onChange={(e) => setCustomSkillName(e.target.value)}
                />
              )}
            </Stack>
          </RegistrationField>
        );
      }
      case 'skills.skillType': {
        const options = [
          ...(catalogOptions ?? [
            { value: 'Technical', label: 'Technical' },
            { value: 'Functional', label: 'Functional' },
            { value: 'Soft Skill', label: 'Soft Skill' },
            { value: 'Language', label: 'Language' },
            { value: 'Professional', label: 'Professional' },
          ]),
          { value: 'Other', label: 'Other' },
        ];
        return (
          <RegistrationField key={key} fieldKey={key} value={skillType}>
            <Stack gap="xs">
              <Select
                options={options}
                value={skillType}
                onChange={(e) => setSkillType(e.target.value as SkillEntry['skillType'])}
              />
              {skillType === 'Other' && (
                <Input
                  type="text"
                  placeholder="Enter Skill Type"
                  value={customSkillType}
                  onChange={(e) => setCustomSkillType(e.target.value)}
                />
              )}
            </Stack>
          </RegistrationField>
        );
      }
      case 'skills.levelType':
        return (
          <RegistrationField key={key} fieldKey={key} value={levelType}>
            <Select
              options={
                catalogOptions ?? [
                  { value: 'Beginner', label: 'Beginner' },
                  { value: 'Intermediate', label: 'Intermediate' },
                  { value: 'Advanced', label: 'Advanced' },
                  { value: 'Expert', label: 'Expert' },
                ]
              }
              value={levelType}
              onChange={(e) =>
                handleLevelTypeChange(
                  e.target.value as 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert',
                )
              }
            />
          </RegistrationField>
        );
      case 'skills.level':
        return (
          <RegistrationField key={key} fieldKey={key} value={level}>
            <Select
              placeholder="Select level..."
              options={catalogOptions ?? currentLevelOptions}
              value={level}
              onChange={(e) => setLevel(e.target.value)}
            />
          </RegistrationField>
        );
      case 'skills.levelDate':
        return (
          <RegistrationField key={key} fieldKey={key} value={levelDate}>
            <LocaleDatePicker value={levelDate} onChange={(val) => setLevelDate(val)} />
          </RegistrationField>
        );
      case 'skills.yearsOfExperience':
        return (
          <RegistrationField key={key} fieldKey={key} value={yearsOfExperience}>
            <Input
              type="number"
              step="1"
              min="0"
              max="60"
              placeholder="e.g. 3"
              value={yearsOfExperience}
              onChange={(e) => {
                setYearsOfExperience(e.target.value);
                setFormError(null);
              }}
            />
          </RegistrationField>
        );
      case 'skills.examiner': {
        const selected = getSelectedEmployee(examinerId);
        return (
          <RegistrationField key={key} fieldKey={key} value={examinerId}>
            <Inline gap="xs" align="center">
              {selected ? (
                <>
                  <Avatar initials={selected.initials} size="sm" />
                  <span>{selected.name}</span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setExaminerId('')}>
                    Clear
                  </Button>
                </>
              ) : (
                <span className="bezent-card__desc">Unassigned</span>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setActivePickerField('examiner')}
              >
                {selected ? 'Change' : 'Select'}
              </Button>
            </Inline>
          </RegistrationField>
        );
      }
      case 'skills.verifiedBy': {
        const selected = getSelectedEmployee(verifiedById);
        return (
          <RegistrationField key={key} fieldKey={key} value={verifiedById}>
            <Inline gap="xs" align="center">
              {selected ? (
                <>
                  <Avatar initials={selected.initials} size="sm" />
                  <span>{selected.name}</span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setVerifiedById('')}
                  >
                    Clear
                  </Button>
                </>
              ) : (
                <span className="bezent-card__desc">Unassigned</span>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setActivePickerField('verifiedBy')}
              >
                {selected ? 'Change' : 'Select'}
              </Button>
            </Inline>
          </RegistrationField>
        );
      }
      case 'skills.mentor': {
        const selected = getSelectedEmployee(mentorId);
        return (
          <RegistrationField key={key} fieldKey={key} value={mentorId}>
            <Inline gap="xs" align="center">
              {selected ? (
                <>
                  <Avatar initials={selected.initials} size="sm" />
                  <span>{selected.name}</span>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setMentorId('')}>
                    Clear
                  </Button>
                </>
              ) : (
                <span className="bezent-card__desc">Unassigned</span>
              )}
              <Button
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => setActivePickerField('mentor')}
              >
                {selected ? 'Change' : 'Select'}
              </Button>
            </Inline>
          </RegistrationField>
        );
      }
      default:
        return null;
    }
  };

  return (
    <Stack gap="xl">
      {/* 1. Skill Entry Form */}
      <Card padding="lg">
        <FormSection title="Skill Proficiency & Assessment">
          <Card variant="flat">
            <Stack gap="md">
              <CardTitle>{editingId ? 'Edit Skill Entry' : 'Add New Skill Entry'}</CardTitle>

              <FormGrid columns={2} layout="horizontal" labelWidth="md">
                {skillFields.map((field) => renderField(field))}
              </FormGrid>

              {formError && <Alert variant="error">{formError}</Alert>}

              <Inline justify="end" gap="sm">
                {editingId && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setEditingId(null);
                      resetSkillForm();
                    }}
                  >
                    Cancel Edit
                  </Button>
                )}
                <Button type="button" variant="primary" onClick={handleAddOrUpdateSkill}>
                  {editingId ? 'Update Skill' : '+ Add Skill'}
                </Button>
              </Inline>
            </Stack>
          </Card>
        </FormSection>
      </Card>

      {/* 2. Added Skills Summary */}
      <Card padding="lg">
        <FormSection title={`Added Skills (${skillsList.length})`}>
          {skillsList.length === 0 ? (
            <EmptyState title="No skills added" description="Fill the form above to add a skill." />
          ) : (
            <Grid columns={2} gap="md">
              {skillsList.map((item) => {
                const expParts = [
                  item.yearsOfExperience ? `${item.yearsOfExperience} Yrs` : '',
                  item.levelDate ? `Assessed ${item.levelDate}` : '',
                ].filter(Boolean);
                const reviewerParts = [
                  item.examinerName ? `${item.examinerName} (Assessed)` : '',
                  item.verifiedByName ? `${item.verifiedByName} (Verified)` : '',
                  item.mentorName ? `${item.mentorName} (Mentor)` : '',
                ].filter(Boolean);
                return (
                  <Card key={item.id} variant="flat">
                    <Stack gap="sm">
                      <Inline justify="between" align="start">
                        <Stack gap="xs">
                          <CardTitle>
                            {item.skillName === 'Other' ? item.customSkillName : item.skillName}
                          </CardTitle>
                          <Badge variant="neutral" size="sm">
                            {item.skillType === 'Other' ? item.customSkillType : item.skillType}
                          </Badge>
                        </Stack>
                        <Inline gap="xs">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEditSkill(item)}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemoveSkill(item.id)}
                          >
                            Remove
                          </Button>
                        </Inline>
                      </Inline>

                      <Stack gap="xs">
                        <Inline gap="xs" align="center">
                          <Label size="sm">Proficiency:</Label>
                          <span className="bezent-card__desc">
                            {item.level ? `${item.levelType} (${item.level})` : item.levelType}
                          </span>
                        </Inline>
                        {expParts.length > 0 && (
                          <Inline gap="xs" align="center">
                            <Label size="sm">Experience:</Label>
                            <span className="bezent-card__desc">{expParts.join(' • ')}</span>
                          </Inline>
                        )}
                        {reviewerParts.length > 0 && (
                          <Inline gap="xs" align="center">
                            <Label size="sm">Reviewers:</Label>
                            <span className="bezent-card__desc">{reviewerParts.join(' • ')}</span>
                          </Inline>
                        )}
                      </Stack>
                    </Stack>
                  </Card>
                );
              })}
            </Grid>
          )}
        </FormSection>
      </Card>

      {/* 3. Employee Search Modal */}
      {activePickerField && (
        <Modal
          isOpen={!!activePickerField}
          onClose={() => {
            setActivePickerField(null);
            setSearchFilter('');
          }}
          title={`Select ${
            activePickerField === 'examiner'
              ? 'Examiner'
              : activePickerField === 'verifiedBy'
                ? 'Verified By'
                : 'Mentor'
          }`}
          size="md"
        >
          <Stack gap="md">
            <Input
              type="text"
              placeholder="Search employee by name or ID..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              autoFocus
            />

            {directoryLoading ? (
              <span className="bezent-card__desc">Loading employees...</span>
            ) : directoryEmployees.length === 0 ? (
              <EmptyState
                title="No employees found"
                description="Try searching by another name or employee number."
              />
            ) : (
              <Stack gap="xs">
                {directoryEmployees.map((emp) => (
                  <Card key={emp.id} variant="flat" onClick={() => handleSelectEmployeeModal(emp)}>
                    <Inline gap="sm" align="center">
                      <Avatar initials={emp.initials} size="md" />
                      <Stack gap="xs">
                        <strong>{emp.name}</strong>
                        <span>
                          {emp.designation} • {emp.department}
                        </span>
                      </Stack>
                    </Inline>
                  </Card>
                ))}
              </Stack>
            )}
          </Stack>
        </Modal>
      )}
    </Stack>
  );
}
