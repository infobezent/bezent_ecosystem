import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AddCandidateModal } from '../components/AddCandidateModal';
import { BulkResumeUploadModal } from '../components/BulkResumeUploadModal';
import { CandidatesTable } from '../components/CandidatesTable';
import { CandidateProfileDrawer } from '../components/CandidateProfileDrawer';
import { INITIAL_JOB_OPENINGS } from './fixtures/mockJobOpenings';
import type { Candidate } from '../types/candidate';

const sampleJobs = INITIAL_JOB_OPENINGS.slice(0, 1);

function makeCandidate(overrides: Partial<Candidate> = {}): Candidate {
  return {
    id: 'cnd-p2-1',
    candidateNumber: 'CND-00099',
    fullName: 'Arjun Mehta',
    email: 'arjun@example.com',
    phone: '+91 98765 43210',
    location: 'Bengaluru',
    totalExperienceYears: 6,
    relevantExperienceYears: 5,
    source: 'direct',
    tags: ['Backend'],
    skills: ['TypeScript', 'React'],
    appliedJobId: sampleJobs[0]!.id,
    appliedJobTitle: sampleJobs[0]!.title,
    appliedJobCode: sampleJobs[0]!.jobCode,
    currentStage: 'applied',
    rating: 4,
    appliedDate: '2026-12-15',
    resumeFileName: 'arjun-cv.pdf',
    resumeStorageKey: 'tenants/t/companies/c/recruitment/resumes/arjun-cv.pdf',
    resumeSizeBytes: 180000,
    scanStatus: 'clean',
    parseStatus: 'done',
    jdMatchScore: 82,
    matchedSkills: ['TypeScript', 'React'],
    missingSkills: ['Kubernetes'],
    matchReasons: ['Matched 2 of 3 required skills.'],
    scoreSource: 'local',
    parsedResumeData: {
      experienceYears: 6,
      skills: ['TypeScript', 'React', 'Node.js'],
      summary: 'Strong fullstack engineer.',
    },
    summary: 'Strong fullstack engineer.',
    noticePeriodDays: 30,
    experienceHistory: [],
    educationHistory: [],
    applicationHistory: [],
    ...overrides,
  };
}

describe('Phase 2 Web — Bulk Upload, Auto-fill, Advisory ATS Badges & Parse Fallbacks', () => {
  it('renders BulkResumeUploadModal with dropzone, concurrency note, and summary counters', () => {
    const html = renderToStaticMarkup(
      <BulkResumeUploadModal isOpen={true} onClose={vi.fn()} jobs={sampleJobs} />,
    );

    expect(html).toContain('Bulk Resume Upload');
    expect(html).toContain('max 20 files, 5 MB each');
    expect(html).toContain('3 in parallel');
    expect(html).toContain('Done: 0');
  });

  it('renders Auto-fill from Resume button in AddCandidateModal when parsed data is available', () => {
    const html = renderToStaticMarkup(
      <AddCandidateModal
        isOpen={true}
        onClose={vi.fn()}
        onAddCandidate={vi.fn()}
        jobs={sampleJobs}
        existingCount={0}
        initialParsedData={{
          email: 'parsed@example.com',
          skills: ['TypeScript', 'React'],
          experienceYears: 5,
        }}
      />,
    );

    expect(html).toContain('Auto-fill from Resume');
  });

  it('renders Advisory ATS Score and parseStatus badges in CandidatesTable without hiding low scores', () => {
    const html = renderToStaticMarkup(
      <CandidatesTable
        candidates={[
          makeCandidate({ id: 'c1', jdMatchScore: 82, parseStatus: 'done' }),
          makeCandidate({ id: 'c2', jdMatchScore: 20, parseStatus: 'failed_no_text' }),
        ]}
        onSelectCandidate={vi.fn()}
      />,
    );

    expect(html).toContain('ATS (Advisory)');
    expect(html).toContain('82% Advisory');
    expect(html).toContain('20% Advisory');
    expect(html).toContain('No Text');
  });

  it('renders Advisory Only label, scoreSource, matched/missing skills, parse failure fallback, and Re-scan in CandidateProfileDrawer', () => {
    const doneHtml = renderToStaticMarkup(
      <CandidateProfileDrawer
        candidate={makeCandidate()}
        isOpen={true}
        onClose={vi.fn()}
        initialTab="resume"
      />,
    );

    expect(doneHtml).toContain('Advisory Only');
    expect(doneHtml).toContain('Source: Local');
    expect(doneHtml).toContain('82% Match');
    expect(doneHtml).toContain('Matched Skills');
    expect(doneHtml).toContain('Missing Skills');
    expect(doneHtml).toContain('Kubernetes');

    const failedHtml = renderToStaticMarkup(
      <CandidateProfileDrawer
        candidate={makeCandidate({
          scanStatus: 'scan_failed',
          parseStatus: 'failed',
          lastParseError: 'Corrupt PDF xref',
        })}
        isOpen={true}
        onClose={vi.fn()}
        initialTab="resume"
      />,
    );

    expect(failedHtml).toContain('Re-scan');
    expect(failedHtml).toContain('Retry Parse');
    expect(failedHtml).toContain('Corrupt PDF xref');
  });
});
