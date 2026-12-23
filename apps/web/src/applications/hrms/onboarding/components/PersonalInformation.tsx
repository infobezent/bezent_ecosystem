import { useState, useEffect, useRef, useMemo, type ChangeEvent } from 'react';
import {
  Alert,
  Badge,
  FormSection,
  FormGrid,
  FormField,
  Input,
  LocaleDatePicker,
  Select,
  Button,
  Inline,
  Stack,
  Card,
  CardTitle,
  Toolbar,
  Checkbox,
  CountrySelect,
  LanguageSelect,
  TimezoneSelect,
  InternationalPhoneInput,
  Switch,
} from '../../../../design-system/components';

import { RegistrationField, useRegistrationConfig } from '../registration/registrationConfig';
import { fetchEmployees } from '../../employees/api/employeesApi';
import type { RegistrationFieldConfig } from '../../settings/api/registrationSettingsApi';
import type { ResolvedFormField } from '../../settings/api/formsApi';
import { getGroupsForSection } from '../../settings/administration/forms/types';
import type {
  Chapter02PersonalState,
  Chapter05EmergencyState,
  EducationEntry,
} from '../types/registration.types';

// Comprehensive Head/GPO PIN Code & State map for major Indian cities
// Comprehensive Head/GPO PIN Code & State map for major Indian cities
const MAJOR_CITY_PIN_MAP: Record<
  string,
  { pin: string; city: string; district?: string; state: string }
> = {
  // Tamil Nadu
  chennai: { pin: '600001', city: 'Chennai', district: 'Chennai', state: 'Tamil Nadu' },
  madras: { pin: '600001', city: 'Chennai', district: 'Chennai', state: 'Tamil Nadu' },
  coimbatore: { pin: '641001', city: 'Coimbatore', district: 'Coimbatore', state: 'Tamil Nadu' },
  madurai: { pin: '625001', city: 'Madurai', district: 'Madurai', state: 'Tamil Nadu' },
  trichy: {
    pin: '620001',
    city: 'Tiruchirappalli',
    district: 'Tiruchirappalli',
    state: 'Tamil Nadu',
  },
  tiruchirappalli: {
    pin: '620001',
    city: 'Tiruchirappalli',
    district: 'Tiruchirappalli',
    state: 'Tamil Nadu',
  },
  salem: { pin: '636001', city: 'Salem', district: 'Salem', state: 'Tamil Nadu' },
  tirupur: { pin: '641601', city: 'Tirupur', district: 'Tirupur', state: 'Tamil Nadu' },
  vellore: { pin: '632001', city: 'Vellore', district: 'Vellore', state: 'Tamil Nadu' },
  erode: { pin: '638001', city: 'Erode', district: 'Erode', state: 'Tamil Nadu' },
  thanjavur: { pin: '613001', city: 'Thanjavur', district: 'Thanjavur', state: 'Tamil Nadu' },
  tirunelveli: { pin: '627001', city: 'Tirunelveli', district: 'Tirunelveli', state: 'Tamil Nadu' },
  thoothukudi: { pin: '628001', city: 'Thoothukudi', district: 'Thoothukudi', state: 'Tamil Nadu' },
  tuticorin: { pin: '628001', city: 'Thoothukudi', district: 'Thoothukudi', state: 'Tamil Nadu' },
  dindigul: { pin: '624001', city: 'Dindigul', district: 'Dindigul', state: 'Tamil Nadu' },
  kanchipuram: { pin: '631501', city: 'Kanchipuram', district: 'Kanchipuram', state: 'Tamil Nadu' },
  hosur: { pin: '635109', city: 'Hosur', district: 'Krishnagiri', state: 'Tamil Nadu' },
  krishnagiri: { pin: '635001', city: 'Krishnagiri', district: 'Krishnagiri', state: 'Tamil Nadu' },
  cuddalore: { pin: '607001', city: 'Cuddalore', district: 'Cuddalore', state: 'Tamil Nadu' },
  karur: { pin: '639001', city: 'Karur', district: 'Karur', state: 'Tamil Nadu' },
  nagercoil: { pin: '629001', city: 'Nagercoil', district: 'Kanyakumari', state: 'Tamil Nadu' },

  // Karnataka
  bengaluru: { pin: '560001', city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka' },
  bangalore: { pin: '560001', city: 'Bengaluru', district: 'Bengaluru Urban', state: 'Karnataka' },
  mysuru: { pin: '570001', city: 'Mysuru', district: 'Mysuru', state: 'Karnataka' },
  mysore: { pin: '570001', city: 'Mysuru', district: 'Mysuru', state: 'Karnataka' },
  mangaluru: { pin: '575001', city: 'Mangaluru', district: 'Dakshina Kannada', state: 'Karnataka' },
  mangalore: { pin: '575001', city: 'Mangaluru', district: 'Dakshina Kannada', state: 'Karnataka' },
  hubballi: { pin: '580020', city: 'Hubballi', district: 'Dharwad', state: 'Karnataka' },
  hubli: { pin: '580020', city: 'Hubballi', district: 'Dharwad', state: 'Karnataka' },
  belagavi: { pin: '590001', city: 'Belagavi', district: 'Belagavi', state: 'Karnataka' },
  belgaum: { pin: '590001', city: 'Belagavi', district: 'Belagavi', state: 'Karnataka' },
  davangere: { pin: '577001', city: 'Davangere', district: 'Davangere', state: 'Karnataka' },
  ballari: { pin: '583101', city: 'Ballari', district: 'Ballari', state: 'Karnataka' },
  bellary: { pin: '583101', city: 'Ballari', district: 'Ballari', state: 'Karnataka' },
  shivamogga: { pin: '577201', city: 'Shivamogga', district: 'Shivamogga', state: 'Karnataka' },
  shimoga: { pin: '577201', city: 'Shivamogga', district: 'Shivamogga', state: 'Karnataka' },

  // Maharashtra
  mumbai: { pin: '400001', city: 'Mumbai', district: 'Mumbai City', state: 'Maharashtra' },
  bombay: { pin: '400001', city: 'Mumbai', district: 'Mumbai City', state: 'Maharashtra' },
  pune: { pin: '411001', city: 'Pune', district: 'Pune', state: 'Maharashtra' },
  nagpur: { pin: '440001', city: 'Nagpur', district: 'Nagpur', state: 'Maharashtra' },
  nashik: { pin: '422001', city: 'Nashik', district: 'Nashik', state: 'Maharashtra' },
  thane: { pin: '400601', city: 'Thane', district: 'Thane', state: 'Maharashtra' },
  aurangabad: {
    pin: '431001',
    city: 'Chhatrapati Sambhajinagar',
    district: 'Chhatrapati Sambhajinagar',
    state: 'Maharashtra',
  },
  chhatrapatisambhajinagar: {
    pin: '431001',
    city: 'Chhatrapati Sambhajinagar',
    district: 'Chhatrapati Sambhajinagar',
    state: 'Maharashtra',
  },
  solapur: { pin: '413001', city: 'Solapur', district: 'Solapur', state: 'Maharashtra' },
  kolhapur: { pin: '416001', city: 'Kolhapur', district: 'Kolhapur', state: 'Maharashtra' },
  navimumbai: { pin: '400703', city: 'Navi Mumbai', district: 'Thane', state: 'Maharashtra' },

  // Delhi NCR
  delhi: { pin: '110001', city: 'Delhi', district: 'Central Delhi', state: 'Delhi' },
  newdelhi: { pin: '110001', city: 'New Delhi', district: 'Central Delhi', state: 'Delhi' },
  noida: { pin: '201301', city: 'Noida', district: 'Gautam Buddha Nagar', state: 'Uttar Pradesh' },
  gurugram: { pin: '122001', city: 'Gurugram', district: 'Gurugram', state: 'Haryana' },
  gurgaon: { pin: '122001', city: 'Gurugram', district: 'Gurugram', state: 'Haryana' },
  faridabad: { pin: '121001', city: 'Faridabad', district: 'Faridabad', state: 'Haryana' },
  ghaziabad: { pin: '201001', city: 'Ghaziabad', district: 'Ghaziabad', state: 'Uttar Pradesh' },

  // Telangana & Andhra Pradesh
  hyderabad: { pin: '500001', city: 'Hyderabad', district: 'Hyderabad', state: 'Telangana' },
  secunderabad: { pin: '500003', city: 'Secunderabad', district: 'Hyderabad', state: 'Telangana' },
  warangal: { pin: '506001', city: 'Warangal', district: 'Warangal', state: 'Telangana' },
  visakhapatnam: {
    pin: '530001',
    city: 'Visakhapatnam',
    district: 'Visakhapatnam',
    state: 'Andhra Pradesh',
  },
  vizag: {
    pin: '530001',
    city: 'Visakhapatnam',
    district: 'Visakhapatnam',
    state: 'Andhra Pradesh',
  },
  vijayawada: { pin: '520001', city: 'Vijayawada', district: 'NTR', state: 'Andhra Pradesh' },
  guntur: { pin: '522001', city: 'Guntur', district: 'Guntur', state: 'Andhra Pradesh' },
  tirupati: { pin: '517501', city: 'Tirupati', district: 'Tirupati', state: 'Andhra Pradesh' },
  kakinada: { pin: '533001', city: 'Kakinada', district: 'Kakinada', state: 'Andhra Pradesh' },
  rajahmundry: {
    pin: '533101',
    city: 'Rajahmundry',
    district: 'East Godavari',
    state: 'Andhra Pradesh',
  },
  nellore: { pin: '524001', city: 'Nellore', district: 'SPSR Nellore', state: 'Andhra Pradesh' },
  kurnool: { pin: '518001', city: 'Kurnool', district: 'Kurnool', state: 'Andhra Pradesh' },

  // West Bengal
  kolkata: { pin: '700001', city: 'Kolkata', district: 'Kolkata', state: 'West Bengal' },
  calcutta: { pin: '700001', city: 'Kolkata', district: 'Kolkata', state: 'West Bengal' },
  howrah: { pin: '711101', city: 'Howrah', district: 'Howrah', state: 'West Bengal' },
  siliguri: { pin: '734001', city: 'Siliguri', district: 'Darjeeling', state: 'West Bengal' },
  durgapur: {
    pin: '713201',
    city: 'Durgapur',
    district: 'Paschim Bardhaman',
    state: 'West Bengal',
  },

  // Gujarat
  ahmedabad: { pin: '380001', city: 'Ahmedabad', district: 'Ahmedabad', state: 'Gujarat' },
  surat: { pin: '395001', city: 'Surat', district: 'Surat', state: 'Gujarat' },
  vadodara: { pin: '390001', city: 'Vadodara', district: 'Vadodara', state: 'Gujarat' },
  baroda: { pin: '390001', city: 'Vadodara', district: 'Vadodara', state: 'Gujarat' },
  rajkot: { pin: '360001', city: 'Rajkot', district: 'Rajkot', state: 'Gujarat' },
  bhavnagar: { pin: '364001', city: 'Bhavnagar', district: 'Bhavnagar', state: 'Gujarat' },
  jamnagar: { pin: '361001', city: 'Jamnagar', district: 'Jamnagar', state: 'Gujarat' },

  // Kerala
  kochi: { pin: '682001', city: 'Kochi', district: 'Ernakulam', state: 'Kerala' },
  cochin: { pin: '682001', city: 'Kochi', district: 'Ernakulam', state: 'Kerala' },
  ernakulam: { pin: '682001', city: 'Kochi', district: 'Ernakulam', state: 'Kerala' },
  thiruvananthapuram: {
    pin: '695001',
    city: 'Thiruvananthapuram',
    district: 'Thiruvananthapuram',
    state: 'Kerala',
  },
  trivandrum: {
    pin: '695001',
    city: 'Thiruvananthapuram',
    district: 'Thiruvananthapuram',
    state: 'Kerala',
  },
  kozhikode: { pin: '673001', city: 'Kozhikode', district: 'Kozhikode', state: 'Kerala' },
  calicut: { pin: '673001', city: 'Kozhikode', district: 'Kozhikode', state: 'Kerala' },
  thrissur: { pin: '680001', city: 'Thrissur', district: 'Thrissur', state: 'Kerala' },
  kollam: { pin: '691001', city: 'Kollam', district: 'Kollam', state: 'Kerala' },
  kottayam: { pin: '686001', city: 'Kottayam', district: 'Kottayam', state: 'Kerala' },
  kannur: { pin: '670001', city: 'Kannur', district: 'Kannur', state: 'Kerala' },

  // Uttar Pradesh
  lucknow: { pin: '226001', city: 'Lucknow', district: 'Lucknow', state: 'Uttar Pradesh' },
  kanpur: { pin: '208001', city: 'Kanpur', district: 'Kanpur Nagar', state: 'Uttar Pradesh' },
  agra: { pin: '282001', city: 'Agra', district: 'Agra', state: 'Uttar Pradesh' },
  varanasi: { pin: '221001', city: 'Varanasi', district: 'Varanasi', state: 'Uttar Pradesh' },
  banaras: { pin: '221001', city: 'Varanasi', district: 'Varanasi', state: 'Uttar Pradesh' },
  meerut: { pin: '250001', city: 'Meerut', district: 'Meerut', state: 'Uttar Pradesh' },
  prayagraj: { pin: '211001', city: 'Prayagraj', district: 'Prayagraj', state: 'Uttar Pradesh' },
  allahabad: { pin: '211001', city: 'Prayagraj', district: 'Prayagraj', state: 'Uttar Pradesh' },

  // Other States / Capitals
  jaipur: { pin: '302001', city: 'Jaipur', district: 'Jaipur', state: 'Rajasthan' },
  jodhpur: { pin: '342001', city: 'Jodhpur', district: 'Jodhpur', state: 'Rajasthan' },
  udaipur: { pin: '313001', city: 'Udaipur', district: 'Udaipur', state: 'Rajasthan' },
  chandigarh: { pin: '160001', city: 'Chandigarh', district: 'Chandigarh', state: 'Chandigarh' },
  indore: { pin: '452001', city: 'Indore', district: 'Indore', state: 'Madhya Pradesh' },
  bhopal: { pin: '462001', city: 'Bhopal', district: 'Bhopal', state: 'Madhya Pradesh' },
  patna: { pin: '800001', city: 'Patna', district: 'Patna', state: 'Bihar' },
  ranchi: { pin: '834001', city: 'Ranchi', district: 'Ranchi', state: 'Jharkhand' },
  bhubaneswar: { pin: '751001', city: 'Bhubaneswar', district: 'Khurda', state: 'Odisha' },
  guwahati: { pin: '781001', city: 'Guwahati', district: 'Kamrup Metropolitan', state: 'Assam' },
  ludhiana: { pin: '141001', city: 'Ludhiana', district: 'Ludhiana', state: 'Punjab' },
  amritsar: { pin: '143001', city: 'Amritsar', district: 'Amritsar', state: 'Punjab' },
  dehradun: { pin: '248001', city: 'Dehradun', district: 'Dehradun', state: 'Uttarakhand' },
  shimla: { pin: '171001', city: 'Shimla', district: 'Shimla', state: 'Himachal Pradesh' },
  jammu: { pin: '180001', city: 'Jammu', district: 'Jammu', state: 'Jammu & Kashmir' },
  srinagar: { pin: '190001', city: 'Srinagar', district: 'Srinagar', state: 'Jammu & Kashmir' },
  puducherry: { pin: '605001', city: 'Puducherry', district: 'Puducherry', state: 'Puducherry' },
  pondicherry: { pin: '605001', city: 'Puducherry', district: 'Puducherry', state: 'Puducherry' },
  raipur: { pin: '492001', city: 'Raipur', district: 'Raipur', state: 'Chhattisgarh' },
  panaji: { pin: '403001', city: 'Panaji', district: 'North Goa', state: 'Goa' },
};

export interface FamilyMemberRecord {
  id: string;
  name: string;
  relationship: string;
  otherRelationship?: string;
  dob: string;
  countryCode: string;
  phone: string;
}

export interface NomineeRecord {
  id: string;
  name: string;
  relationship: string;
  otherRelationship?: string;
  sharePercentage: number | '';
}

export type ParentGuardianRelationship = 'Father' | 'Mother' | 'Legal Guardian' | 'Other';

export interface PersonalInformationProps {
  employeeId?: string;
  data?: Partial<Chapter02PersonalState>;
  timeZone?: string;
  onTimeZoneChange?: (tz: string) => void;
  officialEmail?: string;
  onOfficialEmailChange?: (email: string) => void;
  emergency?: Chapter05EmergencyState;
  onEmergencyChange?: (updated: Chapter05EmergencyState) => void;
  onChange?: (updated: Partial<Chapter02PersonalState>) => void;
}

export function PersonalInformation({
  employeeId,
  data,
  timeZone: timeZoneProp,
  onTimeZoneChange,
  officialEmail: officialEmailProp,
  onOfficialEmailChange,
  emergency,
  onEmergencyChange,
  onChange,
}: PersonalInformationProps) {
  // 3-6. Name fields
  const [firstName, setFirstName] = useState(data?.firstName ?? '');
  const [middleName, setMiddleName] = useState(data?.middleName ?? '');
  const [lastName, setLastName] = useState(data?.lastName ?? '');
  const [preferredName, setPreferredName] = useState(data?.preferredName ?? '');

  // 7. Gender
  const [gender, setGender] = useState(data?.gender ?? '');
  const [otherGender, setOtherGender] = useState('');

  // 8. Date of Birth
  const [dob, setDob] = useState(data?.dob ?? '');

  // 9. Marital Status
  const [maritalStatus, setMaritalStatus] = useState(data?.maritalStatus ?? '');
  const [otherMaritalStatus, setOtherMaritalStatus] = useState('');

  // 10. Blood Group
  const [bloodGroup, setBloodGroup] = useState(data?.bloodGroup ?? '');

  // 11. Nationality
  const [nationality, setNationality] = useState(data?.nationality ?? '');
  const [otherNationality, setOtherNationality] = useState('');

  // 12. Native Language
  const [nativeLanguage, setNativeLanguage] = useState(data?.nativeLanguage ?? '');
  const [otherNativeLanguage, setOtherNativeLanguage] = useState('');

  // Date of birth error validation
  const [dobError, setDobError] = useState<string | null>(null);

  // 13-14. Parent / Guardian Details (Structured Repeatable)
  const [parentGuardians, setParentGuardians] = useState<
    Array<{ id: string; relationship: ParentGuardianRelationship; name: string }>
  >(() => {
    if (data?.parentGuardians && data.parentGuardians.length > 0) {
      return data.parentGuardians.map((pg, idx) => ({
        id: pg.id || `pg_${idx + 1}`,
        relationship: (pg.relationship as ParentGuardianRelationship) || 'Father',
        name: pg.name || '',
      }));
    }
    return [];
  });

  const handleDobChange = (val: string) => {
    setDob(val);
    if (val) {
      const selected = new Date(val);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      if (selected > today) {
        setDobError('Date of birth cannot be in the future');
      } else {
        setDobError(null);
      }
    } else {
      setDobError(null);
    }
  };

  // 15. Family Members (Repeatable)
  const [familyMembers, setFamilyMembers] = useState<FamilyMemberRecord[]>(() => {
    if (data?.familyMembers && data.familyMembers.length > 0) {
      return data.familyMembers.map((f, idx) => ({
        id: f.id || `fam_${idx + 1}`,
        name: f.name || '',
        relationship: f.relationship || 'Spouse',
        otherRelationship:
          f.relationship !== 'Spouse' && f.relationship !== 'Child' && f.relationship !== 'Parent'
            ? f.relationship
            : '',
        dob: f.dob || '',
        countryCode: '+91',
        phone: f.phone || '',
      }));
    }
    return [];
  });

  // 16. Nomination Details (Repeatable)
  const [nominees, setNominees] = useState<NomineeRecord[]>(() => {
    if (data?.nominationDetails && data.nominationDetails.length > 0) {
      return data.nominationDetails.map((n, idx) => ({
        id: n.id || `nom_${idx + 1}`,
        name: n.nomineeName || '',
        relationship: n.relationship || 'Spouse',
        otherRelationship:
          n.relationship !== 'Spouse' && n.relationship !== 'Child' && n.relationship !== 'Parent'
            ? n.relationship
            : '',
        sharePercentage: n.percentage ?? 100,
      }));
    }
    return [];
  });

  // 16b. Education Details (Repeatable)
  const [educationDetails, setEducationDetails] = useState<EducationEntry[]>(() =>
    Array.isArray(data?.educationDetails) ? data.educationDetails : [],
  );
  const [editingEducationId, setEditingEducationId] = useState<string | null>(null);
  const [eduForm, setEduForm] = useState<Omit<EducationEntry, 'id'>>({
    qualificationLevel: '',
    degreeCourse: '',
    specialisation: '',
    institution: '',
    yearOfPassing: '',
    score: '',
  });
  const [eduError, setEduError] = useState<string | null>(null);
  const [showEduForm, setShowEduForm] = useState(
    () => !(Array.isArray(data?.educationDetails) && data.educationDetails.length > 0),
  );

  const yearOptions = useMemo(() => {
    const maxYear = new Date().getFullYear() + 6;
    const opts: Array<{ value: string; label: string }> = [];
    for (let y = maxYear; y >= 1950; y -= 1) {
      opts.push({ value: String(y), label: String(y) });
    }
    return opts;
  }, []);

  const resetEduForm = () => {
    setEditingEducationId(null);
    setEduForm({
      qualificationLevel: '',
      degreeCourse: '',
      specialisation: '',
      institution: '',
      yearOfPassing: '',
      score: '',
    });
  };

  const validateAndSaveEduForm = (keepOpenAfterSave: boolean): boolean => {
    if (!eduForm.qualificationLevel.trim() || !eduForm.institution.trim()) {
      setEduError('Qualification Level and Institution / University are required.');
      return false;
    }
    if (eduForm.yearOfPassing) {
      const y = Number(eduForm.yearOfPassing);
      const maxY = new Date().getFullYear() + 6;
      if (!Number.isInteger(y) || y < 1950 || y > maxY) {
        setEduError(`Year of Passing must be between 1950 and ${maxY}.`);
        return false;
      }
    }
    if (eduForm.score.trim()) {
      const cleaned = eduForm.score.trim().replace(/%$/, '');
      const num = Number(cleaned);
      if (Number.isNaN(num) || num < 0 || num > 100) {
        setEduError('Percentage / CGPA must be a valid number between 0 and 100.');
        return false;
      }
    }
    const norm = (s: string) => s.trim().toLowerCase();
    const isDuplicate = educationDetails.some(
      (item) =>
        item.id !== editingEducationId &&
        norm(item.qualificationLevel) === norm(eduForm.qualificationLevel) &&
        norm(item.degreeCourse) === norm(eduForm.degreeCourse) &&
        norm(item.institution) === norm(eduForm.institution) &&
        norm(item.yearOfPassing) === norm(eduForm.yearOfPassing),
    );
    if (isDuplicate) {
      setEduError('This education record has already been added.');
      return false;
    }

    setEduError(null);
    if (editingEducationId) {
      setEducationDetails((prev) =>
        prev.map((item) =>
          item.id === editingEducationId ? { id: editingEducationId, ...eduForm } : item,
        ),
      );
    } else {
      setEducationDetails((prev) => [...prev, { id: `edu_${Date.now()}`, ...eduForm }]);
    }
    resetEduForm();
    setShowEduForm(keepOpenAfterSave);
    return true;
  };

  const handleSaveEducation = () => {
    validateAndSaveEduForm(false);
  };

  const handleAddEducationClick = () => {
    if (showEduForm) {
      // Save the active form if valid before opening a new blank one; otherwise show validation.
      validateAndSaveEduForm(true);
      return;
    }
    resetEduForm();
    setEduError(null);
    setShowEduForm(true);
  };

  const handleEditEducation = (entry: EducationEntry) => {
    setEditingEducationId(entry.id);
    setEduForm({
      qualificationLevel: entry.qualificationLevel,
      degreeCourse: entry.degreeCourse,
      specialisation: entry.specialisation,
      institution: entry.institution,
      yearOfPassing: entry.yearOfPassing,
      score: entry.score,
    });
    setEduError(null);
    setShowEduForm(true);
  };

  const handleRemoveEducation = (entryId: string) => {
    setEducationDetails((prev) => prev.filter((item) => item.id !== entryId));
    if (editingEducationId === entryId) {
      setEditingEducationId(null);
      setShowEduForm(false);
    }
  };

  // 17. Time Zone (persisted via workSchedule.timeZone)
  const [localTimeZone, setLocalTimeZone] = useState(timeZoneProp ?? '');
  const timeZone = timeZoneProp !== undefined ? timeZoneProp : localTimeZone;

  // 17b. Work / Official Email (persisted via employees.email & ESS invite)
  const [localOfficialEmail, setLocalOfficialEmail] = useState(officialEmailProp ?? '');
  const officialEmail = officialEmailProp !== undefined ? officialEmailProp : localOfficialEmail;
  const [workEmailTouched, setWorkEmailTouched] = useState(false);
  const [duplicateWorkEmailError, setDuplicateWorkEmailError] = useState<string | null>(null);

  // 18. Mobile Phone
  const [mobileCountryCode, setMobileCountryCode] = useState('+91');
  const [mobilePhone, setMobilePhone] = useState(data?.mobilePhone ?? '');

  // 22. Personal Email
  const [email, setEmail] = useState(data?.personalEmail ?? '');
  const [emailError, setEmailError] = useState<string | null>(null);

  // 23-28. Address Details (Current and Permanent)
  const [street, setStreet] = useState(data?.currentStreet ?? '');
  const [addressLine2, setAddressLine2] = useState(data?.currentAddressLine2 ?? '');
  const [city, setCity] = useState(data?.currentCity ?? '');
  const [district, setDistrict] = useState(data?.currentDistrict ?? '');
  const [state, setState] = useState(data?.currentState ?? '');
  const [pinCode, setPinCode] = useState(data?.currentPin ?? '');
  const [country, setCountry] = useState(data?.currentCountry ?? '');
  const [postalStatus, setPostalStatus] = useState<string | null>(null);
  const [postalLoading, setPostalLoading] = useState(false);

  // Permanent Address
  const [isPermanentSameAsCurrent, setIsPermanentSameAsCurrent] = useState(
    data?.isPermanentSameAsCurrent ?? true,
  );
  const [permanentStreet, setPermanentStreet] = useState(data?.permanentStreet ?? '');
  const [permanentAddressLine2, setPermanentAddressLine2] = useState(
    data?.permanentAddressLine2 ?? '',
  );
  const [permanentCity, setPermanentCity] = useState(data?.permanentCity ?? '');
  const [permanentDistrict, setPermanentDistrict] = useState(data?.permanentDistrict ?? '');
  const [permanentState, setPermanentState] = useState(data?.permanentState ?? '');
  const [permanentPinCode, setPermanentPinCode] = useState(data?.permanentPin ?? '');
  const [permanentCountry, setPermanentCountry] = useState(data?.permanentCountry ?? '');
  const [permanentPostalStatus, setPermanentPostalStatus] = useState<string | null>(null);
  const [permanentPostalLoading, setPermanentPostalLoading] = useState(false);

  // Sync state back to centralized store
  const isFirstRender = useRef(true);
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    const updated: Partial<Chapter02PersonalState> = {
      firstName,
      middleName,
      lastName,
      preferredName,
      gender: gender === 'Other' || gender === 'other' ? otherGender || 'Other' : gender,
      dob,
      maritalStatus:
        maritalStatus === 'Other' || maritalStatus === 'other'
          ? otherMaritalStatus || 'Other'
          : maritalStatus,
      bloodGroup,
      nationality,
      nativeLanguage,
      personalEmail: email,
      mobilePhone,
      currentStreet: street,
      currentAddressLine2: addressLine2,
      currentCity: city,
      currentDistrict: district,
      currentState: state,
      currentPin: pinCode,
      currentCountry: country,
      isPermanentSameAsCurrent,
      permanentStreet: isPermanentSameAsCurrent ? street : permanentStreet,
      permanentAddressLine2: isPermanentSameAsCurrent ? addressLine2 : permanentAddressLine2,
      permanentCity: isPermanentSameAsCurrent ? city : permanentCity,
      permanentDistrict: isPermanentSameAsCurrent ? district : permanentDistrict,
      permanentState: isPermanentSameAsCurrent ? state : permanentState,
      permanentPin: isPermanentSameAsCurrent ? pinCode : permanentPinCode,
      permanentCountry: isPermanentSameAsCurrent ? country : permanentCountry,
      familyMembers: familyMembers.map((f) => ({
        id: f.id,
        name: f.name,
        relationship:
          f.relationship === 'Other' || f.relationship === 'other'
            ? f.otherRelationship || 'Other'
            : f.relationship,
        dob: f.dob,
        phone: f.phone,
      })),
      parentGuardians: parentGuardians.map((pg) => ({
        id: pg.id,
        relationship: pg.relationship,
        name: pg.name,
      })),
      nominationDetails: nominees.map((n) => ({
        id: n.id,
        nomineeName: n.name,
        relationship:
          n.relationship === 'Other' || n.relationship === 'other'
            ? n.otherRelationship || 'Other'
            : n.relationship,
        percentage: Number(n.sharePercentage) || 0,
      })),
      educationDetails,
    };

    if (data && JSON.stringify(updated) === JSON.stringify(data)) {
      return;
    }

    onChange?.(updated);
  }, [
    firstName,
    middleName,
    lastName,
    preferredName,
    gender,
    otherGender,
    dob,
    maritalStatus,
    otherMaritalStatus,
    bloodGroup,
    nationality,
    otherNationality,
    nativeLanguage,
    otherNativeLanguage,
    email,
    mobilePhone,
    street,
    addressLine2,
    city,
    district,
    state,
    pinCode,
    country,
    isPermanentSameAsCurrent,
    permanentStreet,
    permanentAddressLine2,
    permanentCity,
    permanentDistrict,
    permanentState,
    permanentPinCode,
    permanentCountry,
    familyMembers,
    parentGuardians,
    nominees,
    educationDetails,
    data,
    onChange,
  ]);

  const [cityStatus, setCityStatus] = useState<string | null>(null);
  const [cityLoading, setCityLoading] = useState(false);
  const [availablePincodes, setAvailablePincodes] = useState<
    Array<{ name: string; pincode: string; state: string }>
  >([]);

  const cityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cityFetchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      if (cityTimerRef.current) clearTimeout(cityTimerRef.current);
      cityFetchAbortRef.current?.abort();
    };
  }, []);

  // 1. Real Postal API Lookup by 6-digit PIN Code
  useEffect(() => {
    const cleanPin = pinCode.trim();
    if (/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setPostalLoading(true);
      setPostalStatus('Fetching location details...');
      fetch(`https://api.postalpincode.in/pincode/${cleanPin}`)
        .then((res) => res.json())
        .then((data) => {
          setPostalLoading(false);
          if (data && data[0] && data[0].Status === 'Success' && data[0].PostOffice?.length > 0) {
            const po = data[0].PostOffice[0];
            const fetchedDistrict = po.District || '';
            const fetchedState = po.State;
            const fetchedCountry = po.Country || 'India';

            setPostalStatus(
              `Verified: ${po.District || po.Name}, ${fetchedState}, ${fetchedCountry}`,
            );
            if (fetchedDistrict) setDistrict(fetchedDistrict);
            // Only set city if city is currently empty (prevent overwriting user-typed city with District)
            if (!city) {
              const cityCandidate =
                po.Block && po.Block !== 'NA'
                  ? po.Block
                  : po.Name !== po.District
                    ? po.Name
                    : po.District;
              setCity(cityCandidate);
            }
            setState(fetchedState);
            setCountry(fetchedCountry);
          } else {
            setPostalStatus('PIN code not found in official registry.');
          }
        })
        .catch(() => {
          setPostalLoading(false);
          setPostalStatus(null);
        });
    } else {
      setPostalStatus(null);
    }
  }, [pinCode, city]);

  // Permanent Postal API Lookup by 6-digit PIN Code
  useEffect(() => {
    if (isPermanentSameAsCurrent) return;
    const cleanPin = permanentPinCode.trim();
    if (/^[1-9][0-9]{5}$/.test(cleanPin)) {
      setPermanentPostalLoading(true);
      setPermanentPostalStatus('Fetching location details...');
      fetch(`https://api.postalpincode.in/pincode/${cleanPin}`)
        .then((res) => res.json())
        .then((data) => {
          setPermanentPostalLoading(false);
          if (data && data[0] && data[0].Status === 'Success' && data[0].PostOffice?.length > 0) {
            const po = data[0].PostOffice[0];
            const fetchedDistrict = po.District || '';
            const fetchedState = po.State;
            const fetchedCountry = po.Country || 'India';

            setPermanentPostalStatus(
              `Verified: ${po.District || po.Name}, ${fetchedState}, ${fetchedCountry}`,
            );
            if (fetchedDistrict) setPermanentDistrict(fetchedDistrict);
            if (!permanentCity) {
              const cityCandidate =
                po.Block && po.Block !== 'NA'
                  ? po.Block
                  : po.Name !== po.District
                    ? po.Name
                    : po.District;
              setPermanentCity(cityCandidate);
            }
            setPermanentState(fetchedState);
            setPermanentCountry(fetchedCountry);
          } else {
            setPermanentPostalStatus('PIN code not found in official registry.');
          }
        })
        .catch(() => {
          setPermanentPostalLoading(false);
          setPermanentPostalStatus(null);
        });
    } else {
      setPermanentPostalStatus(null);
    }
  }, [permanentPinCode, isPermanentSameAsCurrent, permanentCity]);

  // 2. City Name Lookup -> Auto-generates PIN Code & State
  const handleCityChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setCity(val);

    const normalized = val
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');

    if (cityTimerRef.current) {
      clearTimeout(cityTimerRef.current);
    }
    if (cityFetchAbortRef.current) {
      cityFetchAbortRef.current.abort();
      cityFetchAbortRef.current = null;
    }

    // Direct match in local dictionary for 100% instant accuracy on major Indian cities
    if (MAJOR_CITY_PIN_MAP[normalized]) {
      const match = MAJOR_CITY_PIN_MAP[normalized]!;
      setPinCode(match.pin);
      setDistrict(match.district || match.city);
      setState(match.state);
      setCountry('India');
      setCityStatus(`Auto-generated PIN: ${match.pin} (${match.state})`);
      setAvailablePincodes([]);
      setCityLoading(false);
      return;
    }

    // Debounced API search for other cities/towns in India
    const cleanCity = val.trim();
    if (cleanCity.length >= 3) {
      setCityLoading(true);
      setCityStatus('Fetching PIN code for city...');

      cityTimerRef.current = setTimeout(() => {
        const controller = new AbortController();
        cityFetchAbortRef.current = controller;

        fetch(`https://api.postalpincode.in/postoffice/${encodeURIComponent(cleanCity)}`, {
          signal: controller.signal,
        })
          .then((res) => res.json())
          .then((data) => {
            if (controller.signal.aborted) return;
            setCityLoading(false);
            if (data && data[0] && data[0].Status === 'Success' && data[0].PostOffice?.length > 0) {
              const offices: Array<{
                Name: string;
                Pincode: string;
                State: string;
                District: string;
                BranchType?: string;
              }> = data[0].PostOffice;

              // Rank post offices: Head/GPO/Sub offices and exact city/district matches outrank village branches
              const lowerCity = cleanCity.toLowerCase();
              const scoreOffice = (o: {
                Name: string;
                District: string;
                BranchType?: string;
              }): number => {
                const nameLower = o.Name.toLowerCase();
                const branchLower = (o.BranchType ?? '').toLowerCase();
                const distLower = (o.District ?? '').toLowerCase();
                let score = 0;
                if (
                  branchLower.includes('head') ||
                  nameLower.includes('g.p.o') ||
                  nameLower.includes('gpo') ||
                  nameLower.includes('h.o')
                ) {
                  score += 100;
                } else if (branchLower.includes('sub')) {
                  score += 60;
                }
                if (nameLower === lowerCity) score += 50;
                else if (nameLower.startsWith(lowerCity)) score += 30;
                if (distLower === lowerCity) score += 40;
                return score;
              };

              const rankedOffices = [...offices].sort((a, b) => scoreOffice(b) - scoreOffice(a));
              const bestMatch = rankedOffices[0]!;

              setPinCode(bestMatch.Pincode);
              if (bestMatch.District) setDistrict(bestMatch.District);
              if (bestMatch.State) setState(bestMatch.State);
              setCountry('India');
              setCityStatus(`Auto-generated PIN: ${bestMatch.Pincode} (${bestMatch.State})`);

              // Extract unique PIN codes in ranked order for area selector dropdown
              const uniquePins = new Map<
                string,
                { name: string; pincode: string; state: string }
              >();
              rankedOffices.forEach((o) => {
                if (!uniquePins.has(o.Pincode)) {
                  uniquePins.set(o.Pincode, {
                    name: o.Name,
                    pincode: o.Pincode,
                    state: o.State,
                  });
                }
              });
              setAvailablePincodes(Array.from(uniquePins.values()).slice(0, 15));
            } else {
              setCityStatus(null);
              setAvailablePincodes([]);
            }
          })
          .catch(() => {
            if (controller.signal.aborted) return;
            setCityLoading(false);
            setCityStatus(null);
          });
      }, 400);
    } else {
      setCityLoading(false);
      setCityStatus(null);
      setAvailablePincodes([]);
    }
  };

  // Email Validation
  const handleEmailChange = (e: ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setEmail(val);
    if (val && !/\S+@\S+\.\S+/.test(val)) {
      setEmailError('Please enter a valid email address (e.g. user@example.com)');
    } else {
      setEmailError(null);
    }
  };

  // Family Member Operations
  const addFamilyMember = () => {
    setFamilyMembers([
      ...familyMembers,
      {
        id: `fam_${Date.now()}`,
        name: '',
        relationship: 'Spouse',
        dob: '',
        countryCode: '+91',
        phone: '',
      },
    ]);
  };

  const removeFamilyMember = (id: string) => {
    setFamilyMembers(familyMembers.filter((f) => f.id !== id));
  };

  const updateFamilyMember = (id: string, field: keyof FamilyMemberRecord, value: string) => {
    setFamilyMembers(familyMembers.map((f) => (f.id === id ? { ...f, [field]: value } : f)));
  };

  // Nominee Operations
  const addNominee = () => {
    setNominees([
      ...nominees,
      {
        id: `nom_${Date.now()}`,
        name: '',
        relationship: 'Spouse',
        sharePercentage: 0,
      },
    ]);
  };

  const removeNominee = (id: string) => {
    setNominees(nominees.filter((n) => n.id !== id));
  };

  const updateNominee = (id: string, field: keyof NomineeRecord, value: string | number) => {
    setNominees(nominees.map((n) => (n.id === id ? { ...n, [field]: value } : n)));
  };

  // Custom field values state for dynamic custom fields
  const [customValues, setCustomValues] = useState<Record<string, unknown>>({});

  const config = useRegistrationConfig();

  // Sort and filter enabled fields for the personal section
  const personalFields = useMemo(() => {
    const fields = config.fields.filter((f) => f.section === 'personal' && f.enabled);
    return [...fields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  }, [config.fields]);

  // Group fields using canonical Form Editor definition + company metadata
  const groups = useMemo(() => {
    return getGroupsForSection(
      'personal',
      personalFields as unknown as ResolvedFormField[],
      config.metadata,
    );
  }, [personalFields, config.metadata]);

  const renderDynamicFieldInput = (field: RegistrationFieldConfig) => {
    const fType = field.type;
    const fKey = field.key;
    const val = (customValues[fKey] as string) ?? '';
    const setVal = (newVal: string) => {
      setCustomValues((prev) => ({ ...prev, [fKey]: newVal }));
    };

    switch (fType) {
      case 'dropdown':
      case 'select': {
        const opts = (field.config?.options as Array<{ value: string; label: string }>) || [];
        return (
          <Select
            id={`field-${fKey}`}
            value={val}
            onChange={(e) => setVal(e.target.value)}
            options={[{ value: '', label: `Select ${field.label}` }, ...opts]}
          />
        );
      }
      case 'checkbox':
        return (
          <Checkbox
            id={`field-${fKey}`}
            label={field.label}
            checked={Boolean(val)}
            onChange={(e) => setVal(e.target.checked ? 'true' : '')}
          />
        );
      case 'date':
        return (
          <LocaleDatePicker id={`field-${fKey}`} value={val} onChange={(val2) => setVal(val2)} />
        );
      case 'number':
      case 'decimal':
        return (
          <Input
            id={`field-${fKey}`}
            type="number"
            placeholder={(field.config?.placeholder as string) || undefined}
            value={val}
            onChange={(e) => setVal(e.target.value)}
          />
        );
      default:
        return (
          <Input
            id={`field-${fKey}`}
            type={fType === 'email' ? 'email' : fType === 'phone' ? 'tel' : 'text'}
            placeholder={(field.config?.placeholder as string) || undefined}
            value={val}
            onChange={(e) => setVal(e.target.value)}
          />
        );
    }
  };

  const renderField = (field: RegistrationFieldConfig) => {
    const { key, label, width, config: fConfig } = field;
    const isFullWidth = width === 'full';
    const span = isFullWidth ? 'full' : undefined;
    const configuredPlaceholder = (fConfig?.placeholder as string) || undefined;

    switch (key) {
      case 'personal.firstName':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={firstName}
            htmlFor="pers-first-name"
            span={span}
          >
            <Input
              id="pers-first-name"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.middleName':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={middleName}
            htmlFor="pers-middle-name"
            span={span}
          >
            <Input
              id="pers-middle-name"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={middleName}
              onChange={(e) => setMiddleName(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.lastName':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={lastName}
            htmlFor="pers-last-name"
            span={span}
          >
            <Input
              id="pers-last-name"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.preferredName':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={preferredName}
            htmlFor="pers-preferred-name"
            span={span}
          >
            <Input
              id="pers-preferred-name"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={preferredName}
              onChange={(e) => setPreferredName(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.gender':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={gender}
            htmlFor="pers-gender"
            span={span}
          >
            <Stack gap="xs">
              <Select
                id="pers-gender"
                value={gender}
                onChange={(e) => setGender(e.target.value)}
                options={[
                  { value: 'Male', label: 'Male' },
                  { value: 'Female', label: 'Female' },
                  { value: 'Non-binary', label: 'Non-binary' },
                  { value: 'Prefer not to say', label: 'Prefer not to say' },
                  { value: 'Other', label: 'Other' },
                ]}
              />
              {gender === 'Other' && (
                <Input
                  placeholder="Enter Gender..."
                  value={otherGender}
                  onChange={(e) => setOtherGender(e.target.value)}
                />
              )}
            </Stack>
          </RegistrationField>
        );

      case 'personal.dateOfBirth':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={dob}
            htmlFor="pers-dob"
            helperText={dobError || undefined}
            error={dobError || undefined}
            span={span}
          >
            <LocaleDatePicker
              id="pers-dob"
              value={dob}
              maxDate={new Date().toISOString().slice(0, 10)}
              onChange={handleDobChange}
              error={dobError || undefined}
            />
          </RegistrationField>
        );

      case 'personal.maritalStatus':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={maritalStatus}
            htmlFor="pers-marital-status"
            span={span}
          >
            <Stack gap="xs">
              <Select
                id="pers-marital-status"
                value={maritalStatus}
                onChange={(e) => setMaritalStatus(e.target.value)}
                options={[
                  { value: 'Single', label: 'Single' },
                  { value: 'Married', label: 'Married' },
                  { value: 'Divorced', label: 'Divorced' },
                  { value: 'Widowed', label: 'Widowed' },
                  { value: 'Other', label: 'Other' },
                ]}
              />
              {maritalStatus === 'Other' && (
                <Input
                  placeholder="Enter Marital Status..."
                  value={otherMaritalStatus}
                  onChange={(e) => setOtherMaritalStatus(e.target.value)}
                />
              )}
            </Stack>
          </RegistrationField>
        );

      case 'personal.bloodGroup':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={bloodGroup}
            htmlFor="pers-blood-group"
            span={span}
          >
            <Select
              id="pers-blood-group"
              value={bloodGroup}
              onChange={(e) => setBloodGroup(e.target.value)}
              options={[
                { value: 'A+', label: 'A+' },
                { value: 'A-', label: 'A-' },
                { value: 'B+', label: 'B+' },
                { value: 'B-', label: 'B-' },
                { value: 'AB+', label: 'AB+' },
                { value: 'AB-', label: 'AB-' },
                { value: 'O+', label: 'O+' },
                { value: 'O-', label: 'O-' },
              ]}
            />
          </RegistrationField>
        );

      case 'personal.nationality':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={nationality}
            htmlFor="pers-nationality"
            span={span}
          >
            <CountrySelect
              id="pers-nationality"
              value={nationality}
              placeholder={configuredPlaceholder || 'Select country / nationality...'}
              onChange={(code, info) => setNationality(info?.name || code)}
            />
          </RegistrationField>
        );

      case 'personal.nativeLanguage':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={nativeLanguage}
            htmlFor="pers-native-language"
            span={span}
          >
            <LanguageSelect
              id="pers-native-language"
              value={nativeLanguage}
              placeholder={configuredPlaceholder || 'Select native language...'}
              onChange={(code, info) => setNativeLanguage(info?.name || code)}
            />
          </RegistrationField>
        );

      case 'personal.parentGuardians':
        return (
          <>
            <RegistrationField
              key={key}
              fieldKey={key}
              value={parentGuardians[0]?.name ?? ''}
              htmlFor="pers-pg-rel"
            >
              <Select
                id="pers-pg-rel"
                aria-label="Parent or Guardian Relationship"
                value={parentGuardians[0]?.relationship ?? 'Father'}
                onChange={(e) => {
                  const nextRel = e.target.value as ParentGuardianRelationship;
                  setParentGuardians((prev) => {
                    if (prev.length === 0) {
                      return [{ id: 'pg_1', relationship: nextRel, name: '' }];
                    }
                    return prev.map((item, idx) =>
                      idx === 0 ? { ...item, relationship: nextRel } : item,
                    );
                  });
                }}
                options={[
                  { value: 'Father', label: 'Father' },
                  { value: 'Mother', label: 'Mother' },
                  { value: 'Legal Guardian', label: 'Legal Guardian' },
                  { value: 'Other', label: 'Other' },
                ]}
              />
            </RegistrationField>
            <FormField key={`${key}-name`} label="Parent / Guardian Name" htmlFor="pers-pg-name">
              <Input
                id="pers-pg-name"
                type="text"
                placeholder="Enter parent or guardian full name"
                value={parentGuardians[0]?.name ?? ''}
                onChange={(e) => {
                  const nextName = e.target.value;
                  setParentGuardians((prev) => {
                    if (!nextName.trim() && prev.length <= 1) {
                      return [];
                    }
                    if (prev.length === 0) {
                      return [{ id: 'pg_1', relationship: 'Father', name: nextName }];
                    }
                    return prev.map((item, idx) =>
                      idx === 0 ? { ...item, name: nextName } : item,
                    );
                  });
                }}
              />
            </FormField>
          </>
        );

      case 'personal.mobilePhone':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={mobilePhone}
            htmlFor="pers-mobile-phone"
            span={span}
          >
            <InternationalPhoneInput
              id="pers-mobile-phone"
              countryCode={mobileCountryCode.replace('+', '')}
              defaultCountry="IN"
              onCountryCodeChange={(code) => setMobileCountryCode(`+${code}`)}
              placeholder={configuredPlaceholder || undefined}
              value={mobilePhone}
              onChange={(val, parsed) => {
                const fullPhone =
                  parsed.e164 ||
                  (parsed.callingCode && parsed.nationalNumber
                    ? `${parsed.callingCode}${parsed.nationalNumber}`
                    : parsed.nationalNumber || val);
                setMobilePhone(fullPhone);
                if (parsed.callingCode) {
                  setMobileCountryCode(parsed.callingCode);
                }
              }}
            />
          </RegistrationField>
        );

      case 'personal.email':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={email}
            htmlFor="pers-email"
            error={emailError || undefined}
            span={span}
          >
            <Input
              id="pers-email"
              type="email"
              placeholder={configuredPlaceholder || undefined}
              value={email}
              onChange={handleEmailChange}
              error={emailError || undefined}
            />
          </RegistrationField>
        );

      case 'personal.timeZone': {
        const trimmedWorkEmail = officialEmail.trim();
        const workEmailError =
          workEmailTouched && !trimmedWorkEmail
            ? 'Work email is required.'
            : trimmedWorkEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedWorkEmail)
              ? 'Please enter a valid work email address.'
              : (duplicateWorkEmailError ?? undefined);

        const handleWorkEmailBlur = async () => {
          setWorkEmailTouched(true);
          if (!trimmedWorkEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedWorkEmail)) {
            setDuplicateWorkEmailError(null);
            return;
          }
          try {
            const res = await fetchEmployees({ search: trimmedWorkEmail, pageSize: 20 });
            const dup = res.data.find(
              (emp) =>
                emp.email?.toLowerCase() === trimmedWorkEmail.toLowerCase() &&
                (!employeeId || (emp.id !== employeeId && emp.employeeNumber !== employeeId)),
            );
            setDuplicateWorkEmailError(
              dup ? 'This work email is already assigned to another employee.' : null,
            );
          } catch {
            setDuplicateWorkEmailError(null);
          }
        };

        return (
          <>
            <RegistrationField
              key={key}
              fieldKey={key}
              value={timeZone}
              htmlFor="pers-timezone"
              span={span}
            >
              <TimezoneSelect
                id="pers-timezone"
                value={timeZone.includes('Asia/Kolkata') ? 'Asia/Kolkata' : timeZone}
                onChange={(tz) => {
                  setLocalTimeZone(tz);
                  onTimeZoneChange?.(tz);
                }}
              />
            </RegistrationField>
            <FormField
              key="pers-work-email-field"
              label="Work Email"
              htmlFor="pers-work-email"
              required
              error={workEmailError}
              helperText="Used for ESS portal login & system notifications"
            >
              <Input
                id="pers-work-email"
                type="email"
                placeholder="e.g. name@company.com"
                value={officialEmail}
                onChange={(e) => {
                  setDuplicateWorkEmailError(null);
                  setLocalOfficialEmail(e.target.value);
                  onOfficialEmailChange?.(e.target.value);
                }}
                onBlur={() => {
                  void handleWorkEmailBlur();
                }}
              />
            </FormField>
          </>
        );
      }

      case 'personal.street':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={street}
            htmlFor="pers-street"
            span={span ?? 'full'}
          >
            <Input
              id="pers-street"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={street}
              onChange={(e) => setStreet(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.addressLine2':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={addressLine2}
            htmlFor="pers-address-line-2"
            span={span ?? 'full'}
          >
            <Input
              id="pers-address-line-2"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={addressLine2}
              onChange={(e) => setAddressLine2(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.pinCode':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={pinCode}
            htmlFor="pers-pincode"
            helperText={
              postalStatus
                ? `✓ ${postalStatus}`
                : postalLoading
                  ? 'Looking up PIN code...'
                  : undefined
            }
            span={span}
          >
            <Input
              id="pers-pincode"
              type="text"
              maxLength={6}
              placeholder={configuredPlaceholder || undefined}
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.city':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={city}
            htmlFor="pers-city"
            helperText={
              cityStatus
                ? `✓ ${cityStatus}`
                : cityLoading
                  ? 'Searching postal PIN code...'
                  : undefined
            }
            span={span}
          >
            <Stack gap="xs">
              <Input
                id="pers-city"
                type="text"
                placeholder={configuredPlaceholder || undefined}
                value={city}
                onChange={handleCityChange}
              />
              {availablePincodes.length > 1 && (
                <Select
                  value={pinCode}
                  onChange={(e) => {
                    setPinCode(e.target.value);
                    const sel = availablePincodes.find((p) => p.pincode === e.target.value);
                    if (sel) {
                      setCityStatus(`Selected PIN: ${sel.pincode} (${sel.name})`);
                    }
                  }}
                  options={[
                    { value: '', label: 'Select specific area PIN code...' },
                    ...availablePincodes.map((p) => ({
                      value: p.pincode,
                      label: `${p.pincode} - ${p.name}`,
                    })),
                  ]}
                />
              )}
            </Stack>
          </RegistrationField>
        );

      case 'personal.district':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={district}
            htmlFor="pers-district"
            span={span}
          >
            <Input
              id="pers-district"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.state':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={state}
            htmlFor="pers-state"
            span={span}
          >
            <Input
              id="pers-state"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={state}
              onChange={(e) => setState(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.country':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={country}
            htmlFor="pers-country"
            span={span}
          >
            <CountrySelect
              id="pers-country"
              value={country}
              onChange={(code, c) => setCountry(c?.name || code)}
            />
          </RegistrationField>
        );

      case 'personal.isPermanentSameAsCurrent':
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={isPermanentSameAsCurrent}
            hideLabel
            orientation="vertical"
            span="full"
          >
            <Checkbox
              id="pers-same-address"
              label={label}
              checked={isPermanentSameAsCurrent}
              onChange={(e) => setIsPermanentSameAsCurrent(e.target.checked)}
            />
          </RegistrationField>
        );

      case 'personal.permanentStreet':
        if (isPermanentSameAsCurrent) return null;
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={permanentStreet}
            htmlFor="pers-perm-street"
            span={span ?? 'full'}
          >
            <Input
              id="pers-perm-street"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={permanentStreet}
              onChange={(e) => setPermanentStreet(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.permanentAddressLine2':
        if (isPermanentSameAsCurrent) return null;
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={permanentAddressLine2}
            htmlFor="pers-perm-address-line-2"
            span={span ?? 'full'}
          >
            <Input
              id="pers-perm-address-line-2"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={permanentAddressLine2}
              onChange={(e) => setPermanentAddressLine2(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.permanentPinCode':
        if (isPermanentSameAsCurrent) return null;
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={permanentPinCode}
            htmlFor="pers-perm-pincode"
            helperText={
              permanentPostalStatus
                ? `✓ ${permanentPostalStatus}`
                : permanentPostalLoading
                  ? 'Looking up PIN code...'
                  : undefined
            }
            span={span}
          >
            <Input
              id="pers-perm-pincode"
              type="text"
              maxLength={6}
              placeholder={configuredPlaceholder || undefined}
              value={permanentPinCode}
              onChange={(e) => setPermanentPinCode(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.permanentCity':
        if (isPermanentSameAsCurrent) return null;
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={permanentCity}
            htmlFor="pers-perm-city"
            span={span}
          >
            <Input
              id="pers-perm-city"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={permanentCity}
              onChange={(e) => setPermanentCity(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.permanentDistrict':
        if (isPermanentSameAsCurrent) return null;
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={permanentDistrict}
            htmlFor="pers-perm-district"
            span={span}
          >
            <Input
              id="pers-perm-district"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={permanentDistrict}
              onChange={(e) => setPermanentDistrict(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.permanentState':
        if (isPermanentSameAsCurrent) return null;
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={permanentState}
            htmlFor="pers-perm-state"
            span={span}
          >
            <Input
              id="pers-perm-state"
              type="text"
              placeholder={configuredPlaceholder || undefined}
              value={permanentState}
              onChange={(e) => setPermanentState(e.target.value)}
            />
          </RegistrationField>
        );

      case 'personal.permanentCountry':
        if (isPermanentSameAsCurrent) return null;
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={permanentCountry}
            htmlFor="pers-perm-country"
            span={span}
          >
            <CountrySelect
              id="pers-perm-country"
              value={permanentCountry}
              onChange={(code, c) => setPermanentCountry(c?.name || code)}
            />
          </RegistrationField>
        );

      default:
        // Custom or extended field
        return (
          <RegistrationField
            key={key}
            fieldKey={key}
            value={customValues[key] ?? ''}
            htmlFor={`field-${key}`}
            hideLabel={field.type === 'checkbox'}
            span={span}
          >
            {renderDynamicFieldInput(field)}
          </RegistrationField>
        );
    }
  };

  return (
    <Stack gap="xl">
      {/* Dynamic Canonical Form Groups */}
      {groups.map((group) => {
        if (group.fields.length === 0) return null;

        return (
          <Card key={group.key} padding="lg">
            <FormSection title={group.title}>
              <Stack gap="lg">
                <FormGrid columns={2} layout="horizontal" labelWidth="md">
                  {group.fields.map((field) =>
                    renderField(field as unknown as RegistrationFieldConfig),
                  )}
                </FormGrid>
              </Stack>
            </FormSection>
          </Card>
        );
      })}

      {/* Education Details (Repeatable) */}
      <Card padding="lg">
        <FormSection title="Education Details">
          <Stack gap="md">
            <span className="bezent-card__desc">
              Add academic qualifications. Saved records are stored on the employee&apos;s profile.
            </span>

            {showEduForm && (
              <Card variant="flat" padding="md">
                <Stack gap="md">
                  <FormGrid columns={2} layout="horizontal" labelWidth="md">
                    <FormField label="Qualification Level" htmlFor="edu-qual-level" required>
                      <Select
                        id="edu-qual-level"
                        placeholder="Select qualification..."
                        value={eduForm.qualificationLevel}
                        onChange={(e) =>
                          setEduForm((prev) => ({ ...prev, qualificationLevel: e.target.value }))
                        }
                        options={[
                          { value: 'SSLC (10th)', label: 'SSLC (10th)' },
                          { value: 'HSC (12th)', label: 'HSC (12th)' },
                          { value: 'Diploma', label: 'Diploma' },
                          { value: "UG (Bachelor's Degree)", label: "UG (Bachelor's Degree)" },
                          { value: "PG (Master's Degree)", label: "PG (Master's Degree)" },
                          { value: 'PhD (Doctorate)', label: 'PhD (Doctorate)' },
                          {
                            value: 'Professional Certification',
                            label: 'Professional Certification',
                          },
                        ]}
                      />
                    </FormField>
                    <FormField label="Degree / Course" htmlFor="edu-degree-course">
                      <Input
                        id="edu-degree-course"
                        placeholder="e.g. B.Tech, MBA, B.Sc"
                        value={eduForm.degreeCourse}
                        onChange={(e) =>
                          setEduForm((prev) => ({ ...prev, degreeCourse: e.target.value }))
                        }
                      />
                    </FormField>
                    <FormField label="Specialisation / Branch" htmlFor="edu-specialisation">
                      <Input
                        id="edu-specialisation"
                        placeholder="e.g. Computer Science, Finance"
                        value={eduForm.specialisation}
                        onChange={(e) =>
                          setEduForm((prev) => ({ ...prev, specialisation: e.target.value }))
                        }
                      />
                    </FormField>
                    <FormField label="Institution / University" htmlFor="edu-institution" required>
                      <Input
                        id="edu-institution"
                        placeholder="University or Board name"
                        value={eduForm.institution}
                        onChange={(e) =>
                          setEduForm((prev) => ({ ...prev, institution: e.target.value }))
                        }
                      />
                    </FormField>
                    <FormField label="Year of Passing" htmlFor="edu-year-passing">
                      <Select
                        id="edu-year-passing"
                        placeholder="Select year..."
                        value={eduForm.yearOfPassing}
                        onChange={(e) =>
                          setEduForm((prev) => ({ ...prev, yearOfPassing: e.target.value }))
                        }
                        options={yearOptions}
                      />
                    </FormField>
                    <FormField label="Percentage / CGPA" htmlFor="edu-score">
                      <Input
                        id="edu-score"
                        placeholder="e.g. 85.5% or 8.7"
                        value={eduForm.score}
                        onChange={(e) => setEduForm((prev) => ({ ...prev, score: e.target.value }))}
                      />
                    </FormField>
                  </FormGrid>

                  {eduError && (
                    <span className="bezent-input-feedback is-error" role="alert">
                      {eduError}
                    </span>
                  )}

                  <Inline justify="end" gap="sm">
                    {educationDetails.length > 0 && (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setEditingEducationId(null);
                          setEduError(null);
                          setShowEduForm(false);
                        }}
                      >
                        Cancel
                      </Button>
                    )}
                    <Button type="button" variant="primary" size="sm" onClick={handleSaveEducation}>
                      {editingEducationId ? 'Update Education' : 'Save Education'}
                    </Button>
                  </Inline>
                </Stack>
              </Card>
            )}

            {educationDetails.length > 0 && (
              <Stack gap="sm">
                {educationDetails.map((edu) => (
                  <Card key={edu.id} variant="flat" padding="sm">
                    <Toolbar
                      left={
                        <Stack gap="xs">
                          <strong>
                            {edu.qualificationLevel}
                            {edu.degreeCourse ? ` — ${edu.degreeCourse}` : ''}
                          </strong>
                          <span className="bezent-card__desc">
                            {[
                              edu.specialisation,
                              edu.institution,
                              edu.yearOfPassing ? `Class of ${edu.yearOfPassing}` : '',
                              edu.score ? `Score: ${edu.score}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        </Stack>
                      }
                      right={
                        <Inline gap="xs">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleEditEducation(edu)}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleRemoveEducation(edu.id)}
                          >
                            Remove
                          </Button>
                        </Inline>
                      }
                    />
                  </Card>
                ))}
              </Stack>
            )}

            {!showEduForm && (
              <Toolbar
                left={
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={handleAddEducationClick}
                  >
                    + Add Education
                  </Button>
                }
              />
            )}
          </Stack>
        </FormSection>
      </Card>

      {/* SECTION: FAMILY & NOMINATION (Dedicated repeatable collections) */}
      <Card padding="lg">
        <FormSection title="Family & Nomination Details">
          <Stack gap="lg">
            {/* Family Members (Repeatable) */}
            <Card variant="flat" padding="md">
              <Stack gap="md">
                <Toolbar
                  left={
                    <Stack gap="xs">
                      <CardTitle>Family Members</CardTitle>
                      <span className="bezent-card__desc">
                        Add spouse, parents, or dependents for HR and insurance records.
                      </span>
                    </Stack>
                  }
                  right={
                    <Button variant="secondary" size="sm" type="button" onClick={addFamilyMember}>
                      + Add Family Member
                    </Button>
                  }
                />
                {familyMembers.length === 0 && (
                  <span className="bezent-card__desc">
                    No family members added yet. Click &ldquo;+ Add Family Member&rdquo; to add one.
                  </span>
                )}
                {familyMembers.map((fam, idx) => (
                  <Card key={fam.id} padding="md">
                    <Stack gap="md">
                      <Toolbar
                        left={<CardTitle>Member #{idx + 1}</CardTitle>}
                        right={
                          <Button
                            variant="secondary"
                            size="sm"
                            type="button"
                            onClick={() => removeFamilyMember(fam.id)}
                          >
                            Remove
                          </Button>
                        }
                      />
                      <FormGrid columns={2} layout="horizontal" labelWidth="md">
                        <FormField label="Name" htmlFor={`fam-name-${fam.id}`}>
                          <Input
                            id={`fam-name-${fam.id}`}
                            type="text"
                            placeholder="Full Name"
                            value={fam.name}
                            onChange={(e) => updateFamilyMember(fam.id, 'name', e.target.value)}
                          />
                        </FormField>
                        <FormField label="Relationship" htmlFor={`fam-rel-${fam.id}`}>
                          <Stack gap="xs">
                            <Select
                              id={`fam-rel-${fam.id}`}
                              value={fam.relationship}
                              onChange={(e) =>
                                updateFamilyMember(fam.id, 'relationship', e.target.value)
                              }
                              options={[
                                { value: 'Spouse', label: 'Spouse' },
                                { value: 'Father', label: 'Father' },
                                { value: 'Mother', label: 'Mother' },
                                { value: 'Son', label: 'Son' },
                                { value: 'Daughter', label: 'Daughter' },
                                { value: 'Brother', label: 'Brother' },
                                { value: 'Sister', label: 'Sister' },
                                { value: 'Other', label: 'Other' },
                              ]}
                            />
                            {fam.relationship === 'Other' && (
                              <Input
                                placeholder="Enter Relationship..."
                                value={fam.otherRelationship || ''}
                                onChange={(e) =>
                                  updateFamilyMember(fam.id, 'otherRelationship', e.target.value)
                                }
                              />
                            )}
                          </Stack>
                        </FormField>
                        <FormField label="Date of Birth" htmlFor={`fam-dob-${fam.id}`}>
                          <LocaleDatePicker
                            id={`fam-dob-${fam.id}`}
                            value={fam.dob}
                            onChange={(val) => updateFamilyMember(fam.id, 'dob', val)}
                          />
                        </FormField>
                        <FormField label="Phone" htmlFor={`fam-phone-${fam.id}`}>
                          <InternationalPhoneInput
                            id={`fam-phone-${fam.id}`}
                            countryCode={(fam.countryCode || '+91').replace('+', '')}
                            defaultCountry="IN"
                            onCountryCodeChange={(code) =>
                              updateFamilyMember(fam.id, 'countryCode', `+${code}`)
                            }
                            placeholder="Phone Number"
                            value={fam.phone}
                            onChange={(val, parsed) => {
                              updateFamilyMember(fam.id, 'phone', parsed.nationalNumber || val);
                              if (parsed.callingCode) {
                                updateFamilyMember(fam.id, 'countryCode', parsed.callingCode);
                              }
                            }}
                          />
                        </FormField>
                      </FormGrid>
                    </Stack>
                  </Card>
                ))}
              </Stack>
            </Card>

            {/* Nomination Details (Repeatable) */}
            {(() => {
              const totalNomineeShare = nominees.reduce(
                (sum, n) => sum + (Number(n.sharePercentage) || 0),
                0,
              );
              const namedFamily = familyMembers.filter((f) => f.name.trim().length > 0);
              return (
                <Card variant="flat" padding="md">
                  <Stack gap="md">
                    <Toolbar
                      left={
                        <Stack gap="xs">
                          <Inline gap="sm" align="center">
                            <CardTitle>Nomination Details</CardTitle>
                            <Badge
                              variant={
                                totalNomineeShare > 100
                                  ? 'danger'
                                  : totalNomineeShare === 100
                                    ? 'success'
                                    : 'neutral'
                              }
                            >
                              {`Allocated: ${totalNomineeShare}% / 100%`}
                            </Badge>
                          </Inline>
                          <span className="bezent-card__desc">
                            Assign PF, gratuity, or insurance nominees (total share up to 100%).
                          </span>
                        </Stack>
                      }
                      right={
                        <Button variant="secondary" size="sm" type="button" onClick={addNominee}>
                          + Add Nominee
                        </Button>
                      }
                    />
                    {namedFamily.length > 0 && (
                      <Inline gap="xs" align="center" wrap>
                        <span className="bezent-card__desc">Quick add from family:</span>
                        {namedFamily.map((fam) => {
                          const mappedRel =
                            fam.relationship === 'Brother' || fam.relationship === 'Sister'
                              ? 'Sibling'
                              : fam.relationship;
                          return (
                            <Button
                              key={fam.id}
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setNominees((prev) => [
                                  ...prev,
                                  {
                                    id: `nom_${Date.now()}_${fam.id}`,
                                    name: fam.name.trim(),
                                    relationship: mappedRel,
                                    otherRelationship: fam.otherRelationship || '',
                                    sharePercentage: Math.max(1, 100 - totalNomineeShare),
                                  },
                                ])
                              }
                            >
                              {`+ ${fam.name.trim()} (${fam.relationship})`}
                            </Button>
                          );
                        })}
                      </Inline>
                    )}
                    {totalNomineeShare > 100 && (
                      <Alert variant="error">
                        Total nominee share percentage cannot exceed 100%. Please adjust share
                        values.
                      </Alert>
                    )}
                    {nominees.length === 0 && (
                      <span className="bezent-card__desc">
                        No nominees added yet. Click &ldquo;+ Add Nominee&rdquo; to assign benefit
                        shares.
                      </span>
                    )}
                    {nominees.map((nom, idx) => (
                      <Card key={nom.id} padding="md">
                        <Stack gap="md">
                          <Toolbar
                            left={<CardTitle>Nominee #{idx + 1}</CardTitle>}
                            right={
                              <Button
                                variant="secondary"
                                size="sm"
                                type="button"
                                onClick={() => removeNominee(nom.id)}
                              >
                                Remove
                              </Button>
                            }
                          />
                          <FormGrid columns={2} layout="horizontal" labelWidth="md">
                            <FormField label="Nominee Name" htmlFor={`nom-name-${nom.id}`}>
                              <Input
                                id={`nom-name-${nom.id}`}
                                type="text"
                                placeholder="Full Name"
                                value={nom.name}
                                onChange={(e) => updateNominee(nom.id, 'name', e.target.value)}
                              />
                            </FormField>
                            <FormField label="Relationship" htmlFor={`nom-rel-${nom.id}`}>
                              <Stack gap="xs">
                                <Select
                                  id={`nom-rel-${nom.id}`}
                                  value={nom.relationship}
                                  onChange={(e) =>
                                    updateNominee(nom.id, 'relationship', e.target.value)
                                  }
                                  options={[
                                    { value: 'Spouse', label: 'Spouse' },
                                    { value: 'Father', label: 'Father' },
                                    { value: 'Mother', label: 'Mother' },
                                    { value: 'Son', label: 'Son' },
                                    { value: 'Daughter', label: 'Daughter' },
                                    { value: 'Sibling', label: 'Sibling' },
                                    { value: 'Other', label: 'Other' },
                                  ]}
                                />
                                {nom.relationship === 'Other' && (
                                  <Input
                                    placeholder="Enter Relationship..."
                                    value={nom.otherRelationship || ''}
                                    onChange={(e) =>
                                      updateNominee(nom.id, 'otherRelationship', e.target.value)
                                    }
                                  />
                                )}
                              </Stack>
                            </FormField>
                            <FormField label="Share % (1-100)" htmlFor={`nom-share-${nom.id}`}>
                              <Input
                                id={`nom-share-${nom.id}`}
                                type="number"
                                min="1"
                                max="100"
                                placeholder="100"
                                value={nom.sharePercentage}
                                onChange={(e) =>
                                  updateNominee(
                                    nom.id,
                                    'sharePercentage',
                                    Number(e.target.value) || '',
                                  )
                                }
                              />
                            </FormField>
                          </FormGrid>
                        </Stack>
                      </Card>
                    ))}
                  </Stack>
                </Card>
              );
            })()}
          </Stack>
        </FormSection>
      </Card>

      {/* SECTION: EMERGENCY CONTACT (Compact & Smart) */}
      {(() => {
        const primary = emergency?.primaryContact ?? {
          name: '',
          relationship: '',
          phone: '',
          email: '',
          address: '',
          isPrivate: true,
        };
        const secondary = emergency?.secondaryContact ?? null;
        const namedFamily = familyMembers.filter((f) => f.name.trim().length > 0);
        const relationshipOptions = [
          { value: 'Spouse', label: 'Spouse' },
          { value: 'Father', label: 'Father' },
          { value: 'Mother', label: 'Mother' },
          { value: 'Brother', label: 'Brother' },
          { value: 'Sister', label: 'Sister' },
          { value: 'Son', label: 'Son' },
          { value: 'Daughter', label: 'Daughter' },
          { value: 'Relative', label: 'Relative' },
          { value: 'Friend', label: 'Friend' },
          { value: 'Other', label: 'Other' },
        ];
        const updatePrimary = (
          patch: Partial<NonNullable<Chapter05EmergencyState['primaryContact']>>,
        ) => {
          onEmergencyChange?.({
            primaryContact: { ...primary, ...patch },
            secondaryContact: secondary,
          });
        };
        const updateSecondary = (
          patch: Partial<NonNullable<Chapter05EmergencyState['secondaryContact']>>,
        ) => {
          onEmergencyChange?.({
            primaryContact: emergency?.primaryContact ?? primary,
            secondaryContact: {
              name: secondary?.name ?? '',
              relationship: secondary?.relationship ?? '',
              phone: secondary?.phone ?? '',
              email: secondary?.email ?? '',
              ...patch,
            },
          });
        };

        return (
          <Card padding="lg">
            <FormSection title="Emergency Contact">
              <Stack gap="md">
                <Toolbar
                  left={
                    <span className="bezent-card__desc">
                      Add a primary contact for workplace emergencies.
                    </span>
                  }
                  right={
                    !secondary ? (
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          onEmergencyChange?.({
                            primaryContact: emergency?.primaryContact ?? primary,
                            secondaryContact: {
                              name: '',
                              relationship: '',
                              phone: '',
                              email: '',
                            },
                          })
                        }
                      >
                        + Add Secondary Contact
                      </Button>
                    ) : undefined
                  }
                />

                {namedFamily.length > 0 && (
                  <Inline gap="xs" align="center" wrap>
                    <span className="bezent-card__desc">Quick fill from family:</span>
                    {namedFamily.map((fam) => (
                      <Button
                        key={fam.id}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          updatePrimary({
                            name: fam.name.trim(),
                            relationship:
                              fam.relationship === 'Other'
                                ? fam.otherRelationship || 'Other'
                                : fam.relationship,
                            phone: fam.phone
                              ? `${fam.countryCode || '+91'} ${fam.phone}`.trim()
                              : primary.phone,
                          })
                        }
                      >
                        {`Use ${fam.name.trim()} (${fam.relationship})`}
                      </Button>
                    ))}
                  </Inline>
                )}

                <Card variant="flat" padding="md">
                  <Stack gap="md">
                    <Toolbar
                      left={<CardTitle>Primary Contact</CardTitle>}
                      right={
                        <Inline gap="xs" align="center">
                          <span className="bezent-card__desc">Private (HR only)</span>
                          <Switch
                            checked={primary.isPrivate ?? true}
                            onChange={(e) => updatePrimary({ isPrivate: e.target.checked })}
                            aria-label="Keep emergency contact private"
                          />
                        </Inline>
                      }
                    />
                    <FormGrid columns={2} layout="horizontal" labelWidth="md">
                      <FormField label="Contact Name" htmlFor="pers-emg-name">
                        <Input
                          id="pers-emg-name"
                          type="text"
                          placeholder="Full Name"
                          value={primary.name}
                          onChange={(e) => updatePrimary({ name: e.target.value })}
                        />
                      </FormField>
                      <FormField label="Relationship" htmlFor="pers-emg-rel">
                        <Select
                          id="pers-emg-rel"
                          placeholder="Select relationship..."
                          value={primary.relationship}
                          onChange={(e) => updatePrimary({ relationship: e.target.value })}
                          options={relationshipOptions}
                        />
                      </FormField>
                      <FormField label="Phone Number" htmlFor="pers-emg-phone">
                        <InternationalPhoneInput
                          id="pers-emg-phone"
                          defaultCountry="IN"
                          placeholder="Phone Number"
                          value={primary.phone}
                          onChange={(val) => updatePrimary({ phone: val })}
                        />
                      </FormField>
                      <FormField label="Email (Optional)" htmlFor="pers-emg-email">
                        <Input
                          id="pers-emg-email"
                          type="email"
                          placeholder="name@example.com"
                          value={primary.email || ''}
                          onChange={(e) => updatePrimary({ email: e.target.value })}
                        />
                      </FormField>
                    </FormGrid>
                  </Stack>
                </Card>

                {secondary && (
                  <Card variant="flat" padding="md">
                    <Stack gap="md">
                      <Toolbar
                        left={<CardTitle>Secondary Contact (Optional)</CardTitle>}
                        right={
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              onEmergencyChange?.({
                                primaryContact: emergency?.primaryContact ?? primary,
                                secondaryContact: null,
                              })
                            }
                          >
                            Remove
                          </Button>
                        }
                      />
                      <FormGrid columns={2} layout="horizontal" labelWidth="md">
                        <FormField label="Contact Name" htmlFor="pers-emg2-name">
                          <Input
                            id="pers-emg2-name"
                            type="text"
                            placeholder="Full Name"
                            value={secondary.name}
                            onChange={(e) => updateSecondary({ name: e.target.value })}
                          />
                        </FormField>
                        <FormField label="Relationship" htmlFor="pers-emg2-rel">
                          <Select
                            id="pers-emg2-rel"
                            placeholder="Select relationship..."
                            value={secondary.relationship}
                            onChange={(e) => updateSecondary({ relationship: e.target.value })}
                            options={relationshipOptions}
                          />
                        </FormField>
                        <FormField label="Phone Number" htmlFor="pers-emg2-phone">
                          <InternationalPhoneInput
                            id="pers-emg2-phone"
                            defaultCountry="IN"
                            placeholder="Phone Number"
                            value={secondary.phone}
                            onChange={(val) => updateSecondary({ phone: val })}
                          />
                        </FormField>
                        <FormField label="Email (Optional)" htmlFor="pers-emg2-email">
                          <Input
                            id="pers-emg2-email"
                            type="email"
                            placeholder="name@example.com"
                            value={secondary.email || ''}
                            onChange={(e) => updateSecondary({ email: e.target.value })}
                          />
                        </FormField>
                      </FormGrid>
                    </Stack>
                  </Card>
                )}
              </Stack>
            </FormSection>
          </Card>
        );
      })()}
    </Stack>
  );
}
