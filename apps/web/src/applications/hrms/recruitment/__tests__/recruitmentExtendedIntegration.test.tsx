import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as sessionModule from '../../../../platform/auth';
import {
  fetchOffers,
  createOffer,
  approveOffer,
  sendOffer,
  submitOfferForApproval,
  acceptOffer,
  declineOffer,
  fetchAssessments,
  assignAssessment,
  gradeAssessment,
  fetchTalentPool,
  reEngageTalentProfile,
  addTalentTouchpoint,
  fetchHiringOverview,
  fetchHiringReports,
  fetchRecruitmentSettings,
  updateRecruitmentSettings,
  fetchHiringStageConfigs,
  updateRecruitmentStage,
} from '../api/recruitmentExtendedApi';

describe('Recruitment Extended Frontend Integration', () => {
  function mockApiResponse(data: unknown, status = 200) {
    return vi.fn().mockResolvedValue({
      ok: status >= 200 && status < 300,
      status,
      json: async () => (status >= 200 && status < 300 ? { data } : { error: { message: data } }),
    } as unknown as Response);
  }

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('fetches and adapts offers using backend hra and equityGrantValue fields', async () => {
    const backendOffer = {
      id: 'off-1',
      offerNumber: 'OFF-2026-001',
      candidateId: 'cand-1',
      candidateName: 'Meera Nair',
      candidateEmail: 'meera@example.com',
      candidateNumber: 'CND-001',
      jobRequisitionId: 'req-1',
      jobTitle: 'Staff Engineer',
      jobCode: 'REQ-001',
      department: 'Engineering',
      workLocation: 'Bengaluru',
      designationLevel: 'L6',
      employmentType: 'full_time',
      currency: 'INR',
      compensation: {
        basePay: 2200000,
        hra: 880000,
        specialAllowance: 200000,
        performanceBonus: 320000,
        equityGrantValue: 400000,
        totalCtc: 4000000,
      },
      approvalChain: [],
      status: 'approved',
      expiryDate: '2026-12-30',
      targetJoiningDate: '2027-01-15',
    };

    const authorizedFetchSpy = vi
      .spyOn(sessionModule, 'authorizedFetch')
      .mockImplementation(mockApiResponse([backendOffer]));

    const offers = await fetchOffers({ status: 'approved', search: 'Meera' });
    expect(authorizedFetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/hrms/recruitment/offers?status=approved&search=Meera'),
    );
    expect(offers[0]?.compensation.houseRentAllowance).toBe(880000);
    expect(offers[0]?.compensation.stockOptionsValue).toBe(400000);
    expect(offers[0]?.location).toBe('Bengaluru');
  });

  it('maps houseRentAllowance and stockOptionsValue on createOffer and runs offer workflow actions', async () => {
    const backendOffer = {
      id: 'off-2',
      offerNumber: 'OFF-2026-002',
      candidateId: 'cand-1',
      candidateName: 'Meera Nair',
      candidateEmail: 'meera@example.com',
      jobTitle: 'Staff Engineer',
      department: 'Engineering',
      employmentType: 'full_time',
      currency: 'INR',
      compensation: {
        basePay: 1600000,
        hra: 640000,
        specialAllowance: 220000,
        performanceBonus: 200000,
        equityGrantValue: 200000,
        totalCtc: 2860000,
      },
      approvalChain: [{ id: 's1', approverName: 'HM', approverRole: 'HM', status: 'pending' }],
      status: 'pending_approval',
      expiryDate: '2026-12-30',
      targetJoiningDate: '2027-01-15',
    };

    const authorizedFetchSpy = vi
      .spyOn(sessionModule, 'authorizedFetch')
      .mockImplementation(mockApiResponse(backendOffer, 201));

    const created = await createOffer({
      candidateId: 'cand-1',
      jobTitle: 'Staff Engineer',
      department: 'Engineering',
      currency: 'INR',
      compensation: {
        basePay: 1600000,
        houseRentAllowance: 640000,
        specialAllowance: 220000,
        statutoryBonus: 60000,
        providentFundEmployer: 80000,
        performanceBonus: 200000,
        stockOptionsValue: 200000,
        totalCtc: 2860000,
      },
      expiryDate: '2026-12-30',
      targetJoiningDate: '2027-01-15',
    });

    const postCall = authorizedFetchSpy.mock.calls[0]?.[1] as RequestInit;
    const sentBody = JSON.parse(String(postCall.body));
    expect(sentBody.compensation.hra).toBe(640000);
    expect(sentBody.compensation.equityGrantValue).toBe(200000);
    expect(created.offerNumber).toBe('OFF-2026-002');

    authorizedFetchSpy.mockImplementation(mockApiResponse({ ...backendOffer, status: 'approved' }));
    const approved = await approveOffer('off-2', 'approved', 'Approved');
    expect(approved.status).toBe('approved');

    authorizedFetchSpy.mockImplementation(
      mockApiResponse({ ...backendOffer, status: 'pending_approval' }),
    );
    expect((await submitOfferForApproval('off-2')).status).toBe('pending_approval');
    const submitCall = authorizedFetchSpy.mock.calls.at(-1);
    expect(String(submitCall?.[0])).toMatch(/\/hrms\/recruitment\/offers\/off-2\/submit$/);
    expect((submitCall?.[1] as RequestInit).method).toBe('POST');

    authorizedFetchSpy.mockImplementation(mockApiResponse({ ...backendOffer, status: 'sent' }));
    expect((await sendOffer('off-2')).status).toBe('sent');

    authorizedFetchSpy.mockImplementation(mockApiResponse({ ...backendOffer, status: 'accepted' }));
    expect((await acceptOffer('off-2')).status).toBe('accepted');

    authorizedFetchSpy.mockImplementation(mockApiResponse({ ...backendOffer, status: 'declined' }));
    expect((await declineOffer('off-2', 'Other offer')).status).toBe('declined');
  });

  it('fetches, assigns, and grades assessments', async () => {
    const backendAsmt = {
      id: 'asmt-1',
      candidateId: 'cand-1',
      candidateName: 'Meera Nair',
      candidateNumber: 'CND-001',
      candidateEmail: 'meera@example.com',
      jobRequisitionId: 'req-1',
      jobTitle: 'Staff Engineer',
      jobCode: 'REQ-001',
      title: 'Cache Challenge',
      type: 'coding_challenge',
      status: 'assigned',
      platform: 'GitHub Classroom',
      assignedDate: '2026-03-01',
      dueDate: '2026-03-05',
      maxScore: 100,
    };

    const authorizedFetchSpy = vi
      .spyOn(sessionModule, 'authorizedFetch')
      .mockImplementation(mockApiResponse([backendAsmt]));
    const list = await fetchAssessments({ status: 'assigned', type: 'coding_challenge' });
    expect(authorizedFetchSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        '/hrms/recruitment/assessments?status=assigned&type=coding_challenge',
      ),
    );
    expect(list[0]?.jobId).toBe('req-1');

    authorizedFetchSpy.mockImplementation(mockApiResponse(backendAsmt, 201));
    const assigned = await assignAssessment({
      candidateId: 'cand-1',
      title: 'Cache Challenge',
      type: 'coding_challenge',
      platform: 'GitHub Classroom',
      dueDate: '2026-03-05',
    });
    expect(assigned.id).toBe('asmt-1');

    authorizedFetchSpy.mockImplementation(
      mockApiResponse({ ...backendAsmt, status: 'evaluated', score: 95, decision: 'passed' }),
    );
    const graded = await gradeAssessment('asmt-1', {
      score: 95,
      decision: 'passed',
      feedback: 'Excellent',
    });
    expect(graded.score).toBe(95);
    expect(graded.decision).toBe('passed');
  });

  it('fetches, re-engages, and logs touchpoints for talent pool', async () => {
    const backendTalent = {
      id: 'tal-1',
      talentNumber: 'TAL-2026-001',
      fullName: 'Meera Nair',
      email: 'meera@example.com',
      experienceYears: 8,
      source: 'silver_medalist',
      status: 'available',
      primaryRole: 'Staff Engineer',
      skills: ['TypeScript'],
      tags: ['silver'],
      consentStatus: 'active_consent',
      consentGrantedDate: '2026-01-01',
      consentExpiryDate: '2027-01-01',
      engagementHistory: [],
    };

    const authorizedFetchSpy = vi
      .spyOn(sessionModule, 'authorizedFetch')
      .mockImplementation(mockApiResponse([backendTalent]));
    const pool = await fetchTalentPool({ skill: 'TypeScript' });
    expect(pool[0]?.retentionPolicy).toBe('DPDP 12-Month Consent');

    authorizedFetchSpy.mockImplementation(
      mockApiResponse({ ...backendTalent, status: 're_engaged' }),
    );
    const reEngaged = await reEngageTalentProfile({
      talentId: 'tal-1',
      targetJobId: 'req-1',
      fastTrackStage: 'screening',
      outreachChannel: 'email',
      message: 'New Staff opening',
    });
    const reEngageBody = JSON.parse(
      String((authorizedFetchSpy.mock.calls[1]?.[1] as RequestInit).body),
    );
    expect(reEngageBody.outreachMessage).toBe('New Staff opening');
    expect(reEngaged.status).toBe('re_engaged');

    authorizedFetchSpy.mockImplementation(mockApiResponse(backendTalent));
    await addTalentTouchpoint('tal-1', { type: 'note', summary: 'Spoke on phone' });
    expect(authorizedFetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/hrms/recruitment/talent-pool/tal-1/touchpoints'),
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('fetches overview, reports, settings, and updates settings/stages and propagates API errors', async () => {
    const authorizedFetchSpy = vi
      .spyOn(sessionModule, 'authorizedFetch')
      .mockImplementation(mockApiResponse({ kpis: { openRequisitions: 2 } }));
    const ov = await fetchHiringOverview({ departmentId: 'dept-1', from: '2026-01-01' });
    expect(ov.kpis.openRequisitions).toBe(2);
    expect(authorizedFetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/hrms/recruitment/overview?departmentId=dept-1&from=2026-01-01'),
    );

    authorizedFetchSpy.mockImplementation(mockApiResponse({ summary: { totalHired: 4 } }));
    expect((await fetchHiringReports()).summary.totalHired).toBe(4);

    authorizedFetchSpy.mockImplementation(
      mockApiResponse({ id: 'recset-1', offerCodePrefix: 'OFF-' }),
    );
    expect((await fetchRecruitmentSettings()).offerCodePrefix).toBe('OFF-');

    authorizedFetchSpy.mockImplementation(
      mockApiResponse({ id: 'recset-1', offerCodePrefix: 'JOB-' }),
    );
    expect((await updateRecruitmentSettings({ offerCodePrefix: 'JOB-' })).offerCodePrefix).toBe(
      'JOB-',
    );

    authorizedFetchSpy.mockImplementation(mockApiResponse([{ id: 'stg-1', name: 'Applied' }]));
    expect(await fetchHiringStageConfigs()).toHaveLength(1);
    expect(await updateRecruitmentStage('stg-1', { name: 'Applied Updated' })).toHaveLength(1);

    authorizedFetchSpy.mockImplementation(mockApiResponse('Permission denied for offers', 403));
    await expect(fetchOffers()).rejects.toThrow('Permission denied for offers');
  });
});
