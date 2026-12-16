import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import * as sessionModule from '../../../../platform/auth';
import { JobDetailsModal, lifecycleActionsFor } from '../components/JobDetailsModal';
import { OfferDetailsModal } from '../components/OfferDetailsModal';
import { decideJobRequisitionApproval } from '../api/recruitmentApi';
import { INITIAL_JOB_OPENINGS } from './fixtures/mockJobOpenings';
import { INITIAL_OFFERS } from './fixtures/mockOffers';

describe('Hiring lifecycle actions', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const job = INITIAL_JOB_OPENINGS[0]!;

  it('offers the lifecycle steps that fit each job status', () => {
    const actions = (status: typeof job.status, live: boolean | null = null) =>
      lifecycleActionsFor({ ...job, status }, live).map((a) => a.action);

    expect(actions('draft')).toEqual(['submit', 'open', 'close']);
    expect(actions('pending_approval')).toEqual(['approve', 'return']);
    expect(actions('open', false)).toEqual(['publish', 'hold', 'close']);
    expect(actions('open', true)).toEqual(['unpublish', 'hold', 'close']);
    expect(actions('on_hold')).toEqual(['reopen', 'close']);
    expect(actions('closed')).toEqual([]);
  });

  it('shows approval actions on a job pending approval, and none when read-only', () => {
    const pending = { ...job, status: 'pending_approval' as const };
    const withActions = renderToStaticMarkup(
      <JobDetailsModal job={pending} isOpen onClose={() => {}} onLifecycleAction={() => {}} />,
    );
    expect(withActions).toContain('Approve &amp; Open');
    expect(withActions).toContain('Return to Draft');
    expect(withActions).toContain('Pending Approval');

    const readOnly = renderToStaticMarkup(
      <JobDetailsModal job={pending} isOpen onClose={() => {}} />,
    );
    expect(readOnly).not.toContain('Approve &amp; Open');
  });

  it('lets HR record the answer to a sent offer', () => {
    const sent = { ...INITIAL_OFFERS[0]!, status: 'sent' as const };
    const html = renderToStaticMarkup(
      <OfferDetailsModal
        offer={sent}
        isOpen
        onClose={() => {}}
        onRecordAcceptance={() => {}}
        onRecordDecline={() => {}}
      />,
    );
    expect(html).toContain('Record Acceptance');
    expect(html).toContain('Record Decline');

    const draft = renderToStaticMarkup(
      <OfferDetailsModal
        offer={{ ...sent, status: 'draft' }}
        isOpen
        onClose={() => {}}
        onRecordAcceptance={() => {}}
        onRecordDecline={() => {}}
      />,
    );
    expect(draft).not.toContain('Record Acceptance');
  });

  it('sends a requisition approval decision to the approval endpoint', async () => {
    const fetchSpy = vi.spyOn(sessionModule, 'authorizedFetch').mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: { id: 'req_1', status: 'open' } }),
    } as unknown as Response);

    const result = await decideJobRequisitionApproval('req_1', 'approved', 'Budgeted');
    expect(result.status).toBe('open');
    const [url, init] = fetchSpy.mock.calls.at(-1)!;
    expect(String(url)).toMatch(/\/hrms\/recruitment\/requisitions\/req_1\/approval$/);
    expect((init as RequestInit).method).toBe('POST');
    expect(JSON.parse(String((init as RequestInit).body))).toEqual({
      decision: 'approved',
      comments: 'Budgeted',
    });
  });
});
