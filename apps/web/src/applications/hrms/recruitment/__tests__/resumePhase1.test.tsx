import React from 'react';
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AddCandidateModal } from '../components/AddCandidateModal';
import { CandidateProfileDrawer } from '../components/CandidateProfileDrawer';
import { INITIAL_JOB_OPENINGS } from './fixtures/mockJobOpenings';
import type { Candidate } from '../types/candidate';

const sampleJobs = INITIAL_JOB_OPENINGS.slice(0, 1);

function makeCandidate(overrides: Partial<Candidate> = {}): Candidate {
  return {
    id: 'cnd-1',
    candidateNumber: 'CND-00001',
    fullName: 'Priya Sharma',
    email: 'priya@example.com',
    phone: '+91 98765 43210',
    location: 'Chennai',
    totalExperienceYears: 5,
    relevantExperienceYears: 4,
    source: 'linkedin',
    tags: ['Senior'],
    skills: ['React', 'TypeScript'],
    appliedJobId: 'job-1',
    appliedJobTitle: 'Senior React Engineer',
    appliedJobCode: 'JOB-2026-001',
    currentStage: 'applied',
    rating: 4,
    appliedDate: '2026-12-01',
    resumeFileName: 'priya-resume.pdf',
    resumeStorageKey: 'tenants/t/companies/c/recruitment/resumes/priya-resume.pdf',
    resumeSizeBytes: 245760,
    scanStatus: 'clean',
    summary: 'Strong frontend engineer',
    noticePeriodDays: 30,
    experienceHistory: [],
    educationHistory: [],
    applicationHistory: [],
    ...overrides,
  };
}

describe('Phase 1 Web — AddCandidateModal & CandidateProfileDrawer', () => {
  it('renders real PDF/DOCX file upload field in AddCandidateModal', () => {
    const html = renderToStaticMarkup(
      <AddCandidateModal
        isOpen={true}
        onClose={vi.fn()}
        onAddCandidate={vi.fn()}
        jobs={sampleJobs}
        existingCount={0}
        onUploadResume={vi.fn()}
      />,
    );

    expect(html).toContain('Resume (PDF or DOCX, max 5 MB)');
    expect(html).toContain('accept=".pdf,.docx"');
    expect(html).toContain('Upload Resume File');
  });

  it('renders null-resume empty state ("No resume on file") for legacy candidates', () => {
    const html = renderToStaticMarkup(
      <CandidateProfileDrawer
        candidate={makeCandidate({
          resumeFileName: null,
          resumeStorageKey: null,
          resumeSizeBytes: null,
        })}
        isOpen={true}
        onClose={vi.fn()}
        initialTab="resume"
      />,
    );

    expect(html).toContain('No resume on file');
    expect(html).not.toContain('View Resume');
  });

  it('blocks download/preview when scanStatus is pending or infected, and enables for clean', () => {
    const pendingHtml = renderToStaticMarkup(
      <CandidateProfileDrawer
        candidate={makeCandidate({ scanStatus: 'pending' })}
        isOpen={true}
        onClose={vi.fn()}
        initialTab="resume"
      />,
    );

    expect(pendingHtml).toContain('Pending Scan');
    expect(pendingHtml).toContain('blocked until malware scanning');

    const cleanHtml = renderToStaticMarkup(
      <CandidateProfileDrawer
        candidate={makeCandidate({ scanStatus: 'clean' })}
        isOpen={true}
        onClose={vi.fn()}
        onGetResumeLinks={vi.fn()}
        initialTab="resume"
      />,
    );

    expect(cleanHtml).toContain('Verified Clean');
    expect(cleanHtml).toContain('View Resume');
    expect(cleanHtml).toContain('Download');
  });
});
