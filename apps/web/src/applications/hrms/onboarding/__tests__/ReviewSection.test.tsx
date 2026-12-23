import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { ReviewSection, type ReviewSectionData } from '../components/ReviewSection';

const baseData: ReviewSectionData = {
  general: {
    employeeId: 'EMP-1015',
    employmentType: 'full_time',
    employmentStatus: 'pending_activation',
    department: 'Engineering',
    team: 'Platform',
    designation: 'Software Engineer',
    gradeLevel: 'L2 - Mid Level',
    reportingManager: 'Alex Doe',
    organisationUnit: 'Tech',
    officeLocation: 'Chennai',
    joiningDate: '2026-04-01',
    confirmedJoiningDate: '2026-07-01',
    endDate: '',
    sourceOfHire: 'direct_applicant',
    probationPeriod: '3 months',
    noticePeriod: '30 days',
    shiftPattern: 'General Shift (GS001)',
  },
  personal: {
    fullName: '',
    gender: 'male',
    dob: '',
    maritalStatus: 'single',
    nationality: 'Indian',
    bloodGroup: 'O+',
    differentlyAbled: 'No',
    aadhaarNumber: '',
    panNumber: '',
    personalEmail: '',
    mobilePhone: '',
    emergencyPhone: '',
    currentStreet: '',
    currentCity: '',
    currentState: '',
    currentPin: '',
    currentCountry: '',
    permanentStreet: '',
    permanentCity: '',
    permanentState: '',
    permanentPin: '',
    permanentCountry: '',
    familyMembers: [],
    nominationDetails: [],
    educationDetails: [
      {
        id: 'edu-1',
        qualificationLevel: "Bachelor's Degree",
        degreeCourse: 'B.Tech',
        specialisation: 'Computer Science',
        institution: 'Anna University',
        yearOfPassing: '2022',
        score: '8.5',
      },
    ],
  },
  onboarding: { tasks: [], assets: [] },
  skills: [],
  emergency: { primaryContact: null, secondaryContact: null },
  accounts: null,
  onlineAccess: { username: '', officialEmail: 'emp1015@bezent.com' },
  workingHours: {
    workSchedule: 'General Shift',
    workingDays: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
    startTime: '09:00',
    endTime: '18:00',
    timeZone: 'Asia/Kolkata',
  },
  documents: { isExperiencedHire: false, passportPhoto: null, items: [] },
};

describe('ReviewSection compact card layout', () => {
  it('renders 8 section summary cards without Working Hours, including Shift Pattern and Education Details', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter>
        <ReviewSection data={baseData} onEditSection={vi.fn()} />
      </MemoryRouter>,
    );

    expect(html).toContain('reg-review-grid');
    expect(html).toContain('1. General Information');
    expect(html).toContain('Shift Pattern');
    expect(html).toContain('General Shift (GS001)');
    expect(html).toContain('2. Personal Information');
    expect(html).toContain('3. Onboarding');
    expect(html).not.toContain('Skills &amp; Qualifications');
    expect(html).toContain('4. Emergency Contact');
    expect(html).toContain('5. Accounts');
    expect(html).toContain('6. Online Access');
    expect(html).not.toContain('Working Hours');
    expect(html).toContain('7. Documents');
    expect(html).toContain('Complete');
    expect(html).toContain('Action Required');
    expect(html).toContain('Not Configured');
    expect(html).not.toContain('View All');
    expect((html.match(/>Review</g) ?? []).length).toBe(7);
    expect(html).toContain('Pending Work Summary (3)');
  });
});
