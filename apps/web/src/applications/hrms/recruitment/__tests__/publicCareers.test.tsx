import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { PublicCareersPage } from '../pages/PublicCareersPage';
import { CandidateProfileDrawer } from '../components/CandidateProfileDrawer';
import type { PublicJobsListResponse } from '../api/publicCareersApi';
import type { Candidate } from '../types/candidate';

function renderWithRoute(element: React.ReactElement) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={['/careers/acme-corp']}>
      <Routes>
        <Route path="/careers/:companySlug" element={element} />
      </Routes>
    </MemoryRouter>,
  );
}

const samplePortalData: PublicJobsListResponse = {
  portal: {
    companyName: 'Acme Corp',
    logoUrl: 'https://cdn.example.com/acme.png',
    retentionMonths: 18,
    aiProcessingEnabled: false,
    consentVersion: '2026-12-v1',
    captchaRequired: false,
  },
  jobs: [
    {
      id: 'post_1',
      title: 'Staff Backend Engineer',
      department: 'Engineering',
      location: 'Bengaluru',
      workplaceType: 'hybrid',
      employmentType: 'full_time',
      experienceLevel: 'senior',
      description: 'Build reliable backend platforms.',
      requirements: ['TypeScript'],
      responsibilities: ['Architecture'],
      skills: ['TypeScript', 'MySQL'],
      publishedAt: '2026-12-01T00:00:00Z',
      compensation: null,
    },
  ],
};

describe('Phase 3 Web — PublicCareersPage', () => {
  it('renders Zero-CLS TableSkeleton while loading', () => {
    const html = renderWithRoute(
      <PublicCareersPage
        onFetchJobs={vi.fn(() => new Promise<PublicJobsListResponse>(() => {}))}
      />,
    );

    expect(html).toContain('Loading open roles');
    expect(html).toContain('Role');
    expect(html).toContain('Department &amp; Location');
  });

  it('renders company branding, search, and open roles list', () => {
    const html = renderWithRoute(<PublicCareersPage initialData={samplePortalData} />);

    expect(html).toContain('Acme Corp — Careers');
    expect(html).toContain('Staff Backend Engineer');
    expect(html).toContain('Engineering • Bengaluru');
    expect(html).toContain('View &amp; Apply');
  });

  it('renders EmptyState when portal has no open roles', () => {
    const html = renderWithRoute(
      <PublicCareersPage
        initialData={{
          ...samplePortalData,
          jobs: [],
        }}
      />,
    );

    expect(html).toContain('No open roles found');
  });

  it('renders friendly not-found state when portal is disabled or slug is unknown', () => {
    const html = renderWithRoute(<PublicCareersPage initialPortalNotFound={true} />);

    expect(html).toContain('Careers portal not found');
    expect(html).not.toContain('Staff Backend Engineer');
  });

  it('escapes <script> payloads in job description and requirements (no unsanitized HTML)', () => {
    const xssData: PublicJobsListResponse = {
      ...samplePortalData,
      jobs: [
        {
          ...samplePortalData.jobs[0]!,
          description: 'Safe intro <script>window.__xss=1</script> end',
          skills: ['<script>alert(1)</script>'],
        },
      ],
    };
    const html = renderWithRoute(
      <PublicCareersPage initialData={xssData} initialSelectedJobId="post_1" />,
    );

    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;window.__xss=1&lt;/script&gt;');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('renders the provider CAPTCHA widget (no free-text token field) when required', () => {
    const captchaData: PublicJobsListResponse = {
      ...samplePortalData,
      portal: {
        ...samplePortalData.portal,
        captchaRequired: true,
        captchaProvider: 'turnstile',
        captchaSiteKey: '0x4AAAAAAAtestsitekey',
      },
    };
    const html = renderWithRoute(
      <PublicCareersPage initialData={captchaData} initialSelectedJobId="post_1" />,
    );

    expect(html).toContain('data-testid="captcha-widget"');
    expect(html).toContain('Verification');
    expect(html).not.toContain('CAPTCHA verification token');
  });

  it('tells applicants the portal is unavailable when CAPTCHA is required but has no site key', () => {
    const captchaData: PublicJobsListResponse = {
      ...samplePortalData,
      portal: {
        ...samplePortalData.portal,
        captchaRequired: true,
        captchaProvider: null,
        captchaSiteKey: null,
      },
    };
    const html = renderWithRoute(
      <PublicCareersPage initialData={captchaData} initialSelectedJobId="post_1" />,
    );

    expect(html).not.toContain('data-testid="captcha-widget"');
    expect(html).toContain('temporarily unavailable');
  });

  it('CandidateProfileDrawer renders Legal Hold and Erase candidate data controls', () => {
    const candidate: Candidate = {
      id: 'cand_1',
      candidateNumber: 'CAN-001',
      fullName: 'Alice Test',
      email: 'alice@example.com',
      phone: '+919876543210',
      location: 'Chennai',
      totalExperienceYears: 5,
      relevantExperienceYears: 4,
      source: 'career_page',
      tags: [],
      skills: ['TypeScript'],
      appliedJobId: 'req_1',
      appliedJobTitle: 'Engineer',
      appliedJobCode: 'REQ-1',
      currentStage: 'rejected',
      rating: 4,
      appliedDate: '2026-12-01',
      summary: 'Summary',
      noticePeriodDays: 30,
      experienceHistory: [],
      educationHistory: [],
      applicationHistory: [],
      legalHold: false,
    };

    const htmlNormal = renderToStaticMarkup(
      <CandidateProfileDrawer
        candidate={candidate}
        isOpen={true}
        onClose={vi.fn()}
        initialTab="actions"
      />,
    );
    expect(htmlNormal).toContain('Privacy, Legal Hold &amp; Data Erasure');
    expect(htmlNormal).toContain('Enable Legal Hold');
    expect(htmlNormal).toContain('Erase candidate data');

    const htmlHeld = renderToStaticMarkup(
      <CandidateProfileDrawer
        candidate={{ ...candidate, legalHold: true }}
        isOpen={true}
        onClose={vi.fn()}
        initialTab="actions"
      />,
    );
    expect(htmlHeld).toContain('Legal Hold Active');
    expect(htmlHeld).toContain('Remove Legal Hold');
    expect(htmlHeld).toContain(
      'Candidate is under legal hold. Remove legal hold before erasing data.',
    );
  });
});
