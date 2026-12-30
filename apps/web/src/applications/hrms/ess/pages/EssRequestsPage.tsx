import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Page,
  PageHeader,
  Section,
  Card,
  Grid,
  Stack,
  Inline,
  Badge,
  Button,
  Alert,
  LoadingState,
  Toolbar,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  Modal,
  FormSection,
  FormGrid,
  EmptyState,
  Select,
  Input,
  LocaleDatePicker,
  Divider,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { useToast } from '../../../../platform/toast';
import {
  essAttendanceApi,
  type EssCompOffClaim,
  type EssCompOffEligibility,
} from '../api/essAttendanceApi';
import { essProfileApi, type EssRequest } from '../api/essProfileApi';

const STATUS_FILTER_OPTIONS = [
  { value: 'all', label: 'All Statuses' },
  { value: 'pending', label: 'Pending Review' },
  { value: 'approved', label: 'Approved' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'cancelled', label: 'Cancelled' },
];

const TYPE_FILTER_OPTIONS = [
  { value: 'all', label: 'All Request Types' },
  { value: 'attendance_regularization', label: 'Attendance Regularization' },
  { value: 'on_duty', label: 'On-Duty' },
  { value: 'overtime', label: 'Overtime' },
  { value: 'comp_off', label: 'Comp-Off' },
  { value: 'profile_change', label: 'Profile Change' },
  { value: 'document_request', label: 'Document / Letter Request' },
  { value: 'general_service', label: 'General HR Service' },
];

const NEW_REQUEST_TYPES = [
  { value: 'attendance_regularization', label: 'Attendance Regularization' },
  { value: 'on_duty', label: 'On-Duty (Client Visit / Field Work)' },
  { value: 'comp_off', label: 'Comp-Off (worked on a day off)' },
  { value: 'document_request', label: 'Document / Letter Request' },
  { value: 'general_service', label: 'General HR Helpdesk / Service' },
];

const DOCUMENT_LETTER_PRESETS = [
  { value: 'bonafide', label: 'Bonafide Certificate (Bank / Loan / Address Proof)' },
  { value: 'salary_cert', label: 'Salary Certificate' },
  { value: 'employment_verif', label: 'Employment Verification Letter' },
  { value: 'visa_support', label: 'Visa Support / Travel Letter' },
  { value: 'experience_letter', label: 'Experience / Relieving Certificate' },
  { value: 'custom_doc', label: 'Other Document Request' },
];

export function EssRequestsPage() {
  const toast = useToast();
  const [requests, setRequests] = useState<EssRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  // Modals
  const [createOpen, setCreateOpen] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [requestType, setRequestType] = useState<
    'attendance_regularization' | 'on_duty' | 'comp_off' | 'document_request' | 'general_service'
  >('attendance_regularization');
  const [documentPreset, setDocumentPreset] = useState('bonafide');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');

  // Regularization specific fields
  const [regWorkday, setRegWorkday] = useState(() => new Date().toISOString().slice(0, 10));
  const [regCheckIn, setRegCheckIn] = useState('09:00');
  const [regCheckOut, setRegCheckOut] = useState('18:00');
  const [regReason, setRegReason] = useState('');

  // Comp-off claim fields
  const [coWorkDate, setCoWorkDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [coDays, setCoDays] = useState('1');
  const [coReason, setCoReason] = useState('');
  const [coEligibility, setCoEligibility] = useState<EssCompOffEligibility | null>(null);
  const [coChecking, setCoChecking] = useState(false);

  // On-Duty request fields
  const [odStartDate, setOdStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [odEndDate, setOdEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [odDurationType, setOdDurationType] = useState<'full_day' | 'half_day'>('full_day');
  const [odTypes, setOdTypes] = useState<Array<{ id: string; name: string }>>([]);
  const [odTypeId, setOdTypeId] = useState('');
  const [odLocation, setOdLocation] = useState('');
  const [odReason, setOdReason] = useState('');

  // Claims waiting on me as a manager
  const [approvals, setApprovals] = useState<EssCompOffClaim[]>([]);
  const [decision, setDecision] = useState<{
    claim: EssCompOffClaim;
    decision: 'approved' | 'rejected';
  } | null>(null);
  const [decisionNotes, setDecisionNotes] = useState('');
  const [deciding, setDeciding] = useState(false);

  // Selected & Cancel
  const [selectedRequest, setSelectedRequest] = useState<EssRequest | null>(null);
  const [confirmCancelRequest, setConfirmCancelRequest] = useState<EssRequest | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await essProfileApi.getRequests();
      setRequests(data.requests);
      // Only managers have anything here; for everyone else it is simply empty.
      setApprovals(await essAttendanceApi.getCompOffApprovals().catch(() => []));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!createOpen || requestType !== 'on_duty' || odTypes.length > 0) return;
    essAttendanceApi
      .getOnDutyTypes()
      .then((types) => {
        if (Array.isArray(types) && types.length > 0) {
          setOdTypes(types);
          setOdTypeId((prev) => prev || types[0]!.id);
        }
      })
      .catch(() => {});
  }, [createOpen, requestType, odTypes.length]);

  // Tell the employee straight away whether the day they pick can earn comp-off.
  useEffect(() => {
    if (!createOpen || requestType !== 'comp_off' || !coWorkDate) return;
    let stale = false;
    setCoChecking(true);
    essAttendanceApi
      .getCompOffEligibility(coWorkDate)
      .then((result) => {
        if (stale) return;
        setCoEligibility(result);
        if (result.isEligible && Number(coDays) > result.eligibleCreditDays) {
          setCoDays(String(result.eligibleCreditDays));
        }
      })
      .catch((err: unknown) => {
        if (stale) return;
        setCoEligibility({
          isEligible: false,
          eligibleCreditDays: 0,
          reason: err instanceof Error ? err.message : 'Could not check this day',
        });
      })
      .finally(() => {
        if (!stale) setCoChecking(false);
      });
    return () => {
      stale = true;
    };
  }, [createOpen, requestType, coWorkDate]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCreateRequest = async () => {
    setCreateLoading(true);
    setCreateError(null);
    try {
      if (requestType === 'attendance_regularization') {
        if (!regWorkday || !regReason.trim()) {
          setCreateError('Workday date and reason are mandatory for regularization.');
          setCreateLoading(false);
          return;
        }
        await essAttendanceApi.regularizeAttendance({
          date: regWorkday,
          workday: regWorkday,
          checkInTime: regCheckIn,
          checkOutTime: regCheckOut,
          proposedCheckIn: regCheckIn,
          proposedCheckOut: regCheckOut,
          reason: regReason.trim(),
          requestType: 'punch_correction',
        });
        toast.success('Attendance regularization request submitted successfully.');
        setCreateOpen(false);
        setRegReason('');
        await load();
        return;
      }

      if (requestType === 'on_duty') {
        if (!odStartDate || !odEndDate || !odReason.trim()) {
          setCreateError('Start date, end date, and reason are mandatory for On-Duty requests.');
          setCreateLoading(false);
          return;
        }
        const selectedOd = odTypes.find((t) => t.id === odTypeId);
        await essAttendanceApi.submitOnDuty({
          startDate: odStartDate,
          endDate: odEndDate,
          durationType: odDurationType,
          odTypeId: odTypeId || undefined,
          odTypeName: selectedOd?.name,
          locationOrSite: odLocation.trim() || undefined,
          reason: odReason.trim(),
        });
        toast.success('On-Duty request submitted successfully.');
        setCreateOpen(false);
        setOdLocation('');
        setOdReason('');
        await load();
        return;
      }

      if (requestType === 'comp_off') {
        if (!coWorkDate || !coReason.trim()) {
          setCreateError('The day you worked and a reason are required for a comp-off claim.');
          setCreateLoading(false);
          return;
        }
        await essAttendanceApi.submitCompOff({
          workDate: coWorkDate,
          requestedCreditDays: Number(coDays),
          reason: coReason.trim(),
        });
        toast.success('Comp-off claim submitted. Your manager will review it.');
        setCreateOpen(false);
        setCoReason('');
        await load();
        return;
      }

      const finalSubject =
        subject.trim() ||
        (requestType === 'document_request'
          ? `Request for ${documentPreset.replace(/_/g, ' ')}`
          : 'General HR Request');
      await essProfileApi.createRequest({
        requestType,
        subject: finalSubject,
        details: {
          preset: documentPreset,
          description: description.trim(),
          submittedAt: new Date().toISOString(),
        },
      });
      toast.success('Your request has been submitted successfully.');
      setCreateOpen(false);
      setSubject('');
      setDescription('');
      await load();
    } catch (err: unknown) {
      setCreateError(err instanceof Error ? err.message : 'Failed to create request');
    } finally {
      setCreateLoading(false);
    }
  };

  const handleDecision = async () => {
    if (!decision) return;
    setDeciding(true);
    try {
      await essAttendanceApi.decideCompOff(decision.claim.id, {
        decision: decision.decision,
        reviewNotes: decisionNotes.trim() || undefined,
      });
      toast.success(
        decision.decision === 'approved'
          ? `Comp-off approved for ${decision.claim.employeeName}.`
          : `Comp-off rejected for ${decision.claim.employeeName}.`,
      );
      setDecision(null);
      setDecisionNotes('');
      await load();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Could not record the decision');
    } finally {
      setDeciding(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!confirmCancelRequest) return;
    setCancellingId(confirmCancelRequest.id);
    try {
      await essProfileApi.cancelRequest(confirmCancelRequest.id);
      toast.success('Request cancelled successfully.');
      setConfirmCancelRequest(null);
      await load();
    } catch (err: unknown) {
      toast.danger(err instanceof Error ? err.message : 'Failed to cancel request');
    } finally {
      setCancellingId(null);
    }
  };

  // Metrics
  const totalCount = requests.length;
  const pendingCount = requests.filter((r) => r.status === 'pending').length;
  const approvedCount = requests.filter((r) => r.status === 'approved').length;
  const rejectedCount = requests.filter(
    (r) => r.status === 'rejected' || r.status === 'cancelled',
  ).length;

  // Filtered List
  const filteredRequests = useMemo(() => {
    return requests.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (typeFilter !== 'all' && r.requestType !== typeFilter) return false;
      return true;
    });
  }, [requests, statusFilter, typeFilter]);

  if (loading) return <LoadingState label="Loading requests..." />;
  if (error)
    return (
      <Alert variant="error" title="Error">
        {error}
      </Alert>
    );

  const typeLabel = (t: EssRequest['requestType']): string =>
    t.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <Page>
      <PageHeader
        title="My Requests"
        subtitle="Unified request ledger for letter requests, profile corrections, attendance regularizations, and HR service tickets"
        actions={
          <Button
            id="ess-raise-request-btn"
            variant="primary"
            leftIcon={<BezentIcon name="plus" size={16} />}
            onClick={() => setCreateOpen(true)}
          >
            Raise Request
          </Button>
        }
      />

      {/* ── Summary Counters Strip ─────────────────────────────────── */}
      <Section title="Requests Overview">
        <Grid columns={4} gap="md">
          <Card variant="default">
            <Stack gap="xs">
              <span>Total Requests</span>
              <strong>{totalCount}</strong>
              <span>Submitted across all categories</span>
            </Stack>
          </Card>

          <Card variant="flat">
            <Stack gap="xs">
              <span>Pending Review</span>
              <strong>{pendingCount}</strong>
              <span>Awaiting HR / Manager action</span>
            </Stack>
          </Card>

          <Card variant="flat">
            <Stack gap="xs">
              <span>Approved</span>
              <strong>{approvedCount}</strong>
              <span>Resolved and finalized</span>
            </Stack>
          </Card>

          <Card variant="flat">
            <Stack gap="xs">
              <span>Rejected / Cancelled</span>
              <strong>{rejectedCount}</strong>
              <span>Closed without fulfillment</span>
            </Stack>
          </Card>
        </Grid>
      </Section>

      {/* ── Team comp-off approvals (managers only) ─────────────── */}
      {approvals.length > 0 && (
        <Section title="Team Comp-Off Approvals">
          <Card>
            <Table>
              <TableHead>
                <TableRow>
                  <TableHeaderCell>Employee</TableHeaderCell>
                  <TableHeaderCell>Day worked</TableHeaderCell>
                  <TableHeaderCell>Days</TableHeaderCell>
                  <TableHeaderCell>Reason</TableHeaderCell>
                  <TableHeaderCell>Actions</TableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {approvals.map((claim) => (
                  <TableRow key={claim.id}>
                    <TableCell>
                      <Stack gap="xs">
                        <strong>{claim.employeeName}</strong>
                        <span>{claim.employeeCode}</span>
                      </Stack>
                    </TableCell>
                    <TableCell>{claim.workDate}</TableCell>
                    <TableCell>{claim.requestedCreditDays}</TableCell>
                    <TableCell>{claim.reason}</TableCell>
                    <TableCell>
                      <Inline gap="sm">
                        <Button
                          size="sm"
                          variant="primary"
                          onClick={() => setDecision({ claim, decision: 'approved' })}
                        >
                          Approve
                        </Button>
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setDecision({ claim, decision: 'rejected' })}
                        >
                          Reject
                        </Button>
                      </Inline>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
        </Section>
      )}

      {/* ── Requests Table ────────────────────────────────────────── */}
      <Section title="Request Ledger">
        <Stack gap="md">
          <Toolbar
            left={
              <Inline gap="sm" align="center" wrap={false} className="ess-requests-filter-row">
                <Select
                  size="sm"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  options={STATUS_FILTER_OPTIONS}
                />
                <Select
                  size="sm"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  options={TYPE_FILTER_OPTIONS}
                />
              </Inline>
            }
            right={
              <span>
                Showing <strong>{filteredRequests.length}</strong> request(s)
              </span>
            }
          />

          {filteredRequests.length === 0 ? (
            <EmptyState
              title="No Requests Found"
              description={
                totalCount === 0
                  ? 'All your HR requests will appear here. Click "Raise Request" to submit a new service or document request.'
                  : 'No requests match your selected filters.'
              }
              primaryAction={{ label: 'Raise Request', onClick: () => setCreateOpen(true) }}
            />
          ) : (
            <Card>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Category</TableHeaderCell>
                    <TableHeaderCell>Subject</TableHeaderCell>
                    <TableHeaderCell>Status</TableHeaderCell>
                    <TableHeaderCell>Submitted Date</TableHeaderCell>
                    <TableHeaderCell>Actions</TableHeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {filteredRequests.map((req) => (
                    <TableRow key={req.id}>
                      <TableCell>
                        <Badge
                          variant={
                            req.requestType === 'attendance_regularization' ||
                            req.requestType === 'on_duty'
                              ? 'info'
                              : req.requestType === 'overtime' || req.requestType === 'comp_off'
                                ? 'success'
                                : req.requestType === 'profile_change'
                                  ? 'warning'
                                  : 'neutral'
                          }
                          size="sm"
                        >
                          {typeLabel(req.requestType)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        <strong>{req.subject}</strong>
                      </TableCell>
                      <TableCell>
                        <Badge
                          variant={
                            req.status === 'approved'
                              ? 'success'
                              : req.status === 'rejected'
                                ? 'danger'
                                : req.status === 'cancelled'
                                  ? 'neutral'
                                  : 'warning'
                          }
                        >
                          {req.status.charAt(0).toUpperCase() + req.status.slice(1)}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {new Date(req.createdAt).toLocaleDateString([], {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                        })}
                      </TableCell>
                      <TableCell>
                        <Inline gap="xs" align="center">
                          <Button variant="ghost" size="sm" onClick={() => setSelectedRequest(req)}>
                            Details
                          </Button>
                          {req.status === 'pending' && (
                            <Button
                              id={`cancel-req-${req.id}`}
                              variant="danger"
                              size="sm"
                              onClick={() => setConfirmCancelRequest(req)}
                            >
                              Cancel
                            </Button>
                          )}
                        </Inline>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          )}
        </Stack>
      </Section>

      {/* ── Raise Request Modal ───────────────────────────────────── */}
      <Modal
        isOpen={createOpen}
        title="Raise New Request"
        onClose={() => setCreateOpen(false)}
        footer={
          <Inline gap="sm" justify="end">
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleCreateRequest} loading={createLoading}>
              Submit Request
            </Button>
          </Inline>
        }
      >
        <Stack gap="md">
          {createError && (
            <Alert variant="error" title="Error">
              {createError}
            </Alert>
          )}
          <FormSection title="Request Category">
            <FormGrid columns={1}>
              <Select
                label="Request Type"
                value={requestType}
                onChange={(e) =>
                  setRequestType(
                    e.target.value as
                      | 'attendance_regularization'
                      | 'on_duty'
                      | 'comp_off'
                      | 'document_request'
                      | 'general_service',
                  )
                }
                options={NEW_REQUEST_TYPES}
              />

              {requestType === 'attendance_regularization' && (
                <>
                  <LocaleDatePicker
                    label="Workday Date"
                    value={regWorkday}
                    onChange={(val) => setRegWorkday(val)}
                  />
                  <Inline gap="md">
                    <Input
                      label="Proposed Check-In"
                      type="time"
                      value={regCheckIn}
                      onChange={(e) => setRegCheckIn(e.target.value)}
                    />
                    <Input
                      label="Proposed Check-Out"
                      type="time"
                      value={regCheckOut}
                      onChange={(e) => setRegCheckOut(e.target.value)}
                    />
                  </Inline>
                  <Input
                    label="Reason for Regularization"
                    placeholder="e.g., Biometric device unread, official field duty, unexpected client meeting"
                    value={regReason}
                    onChange={(e) => setRegReason(e.target.value)}
                  />
                </>
              )}

              {requestType === 'on_duty' && (
                <>
                  <Inline gap="md">
                    <LocaleDatePicker
                      label="Start Date"
                      value={odStartDate}
                      onChange={(val) => {
                        setOdStartDate(val);
                        if (val > odEndDate) setOdEndDate(val);
                      }}
                    />
                    <LocaleDatePicker
                      label="End Date"
                      value={odEndDate}
                      onChange={(val) => setOdEndDate(val)}
                    />
                  </Inline>
                  <Inline gap="md">
                    <Select
                      label="Duration Type"
                      value={odDurationType}
                      onChange={(e) => setOdDurationType(e.target.value as 'full_day' | 'half_day')}
                      options={[
                        { value: 'full_day', label: 'Full Day' },
                        { value: 'half_day', label: 'Half Day' },
                      ]}
                    />
                    {odTypes.length > 0 && (
                      <Select
                        label="On-Duty Type"
                        value={odTypeId}
                        onChange={(e) => setOdTypeId(e.target.value)}
                        options={odTypes.map((t) => ({ value: t.id, label: t.name }))}
                      />
                    )}
                  </Inline>
                  <Input
                    label="Location / Client (Optional)"
                    placeholder="e.g., Acme Corp HQ, Client Site"
                    value={odLocation}
                    onChange={(e) => setOdLocation(e.target.value)}
                  />
                  <Input
                    label="Reason for On-Duty"
                    placeholder="e.g., Client onboarding workshop and site inspection"
                    value={odReason}
                    onChange={(e) => setOdReason(e.target.value)}
                  />
                </>
              )}

              {requestType === 'comp_off' && (
                <>
                  <LocaleDatePicker
                    label="Day you worked"
                    value={coWorkDate}
                    onChange={(val) => setCoWorkDate(val)}
                  />
                  {coEligibility && !coChecking && (
                    <Alert
                      variant={coEligibility.isEligible ? 'success' : 'warning'}
                      title={
                        coEligibility.isEligible
                          ? `You can claim up to ${coEligibility.eligibleCreditDays} day(s) for this day`
                          : 'This day is not eligible for comp-off'
                      }
                    >
                      {coEligibility.isEligible
                        ? 'Your manager approves the claim before the days are added to your balance.'
                        : (coEligibility.reason ?? 'The comp-off policy is not met for this day.')}
                    </Alert>
                  )}
                  <Select
                    label="Days to claim"
                    value={coDays}
                    onChange={(e) => setCoDays(e.target.value)}
                    options={[
                      { value: '0.5', label: 'Half day (0.5)' },
                      { value: '1', label: 'Full day (1)' },
                    ]}
                  />
                  <Input
                    label="Reason"
                    placeholder="e.g., Worked Saturday to support the production release"
                    value={coReason}
                    onChange={(e) => setCoReason(e.target.value)}
                  />
                </>
              )}

              {requestType === 'document_request' && (
                <>
                  <Select
                    label="Document Type Preset"
                    value={documentPreset}
                    onChange={(e) => setDocumentPreset(e.target.value)}
                    options={DOCUMENT_LETTER_PRESETS}
                  />
                  <Input
                    label="Subject / Purpose"
                    placeholder="e.g., Bonafide letter for Home Loan application"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                  <Input
                    label="Additional Details / Notes"
                    placeholder="Provide any specific requirements, deadlines, or remarks for HR..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </>
              )}

              {requestType === 'general_service' && (
                <>
                  <Input
                    label="Subject / Purpose"
                    placeholder="e.g., Request for second monitor / IT Helpdesk"
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                  />
                  <Input
                    label="Additional Details / Notes"
                    placeholder="Provide any specific requirements, deadlines, or remarks for HR..."
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                  />
                </>
              )}
            </FormGrid>
          </FormSection>
        </Stack>
      </Modal>

      {/* ── Comp-off decision modal ──────────────────────────────── */}
      {decision && (
        <Modal
          isOpen={true}
          title={decision.decision === 'approved' ? 'Approve comp-off' : 'Reject comp-off'}
          onClose={() => setDecision(null)}
          footer={
            <Inline gap="sm" justify="end">
              <Button variant="secondary" onClick={() => setDecision(null)}>
                Cancel
              </Button>
              <Button
                variant={decision.decision === 'approved' ? 'primary' : 'danger'}
                onClick={handleDecision}
                loading={deciding}
                disabled={decision.decision === 'rejected' && !decisionNotes.trim()}
              >
                {decision.decision === 'approved' ? 'Approve' : 'Reject'}
              </Button>
            </Inline>
          }
        >
          <Stack gap="md">
            <span>
              {decision.claim.employeeName} worked on <strong>{decision.claim.workDate}</strong> and
              is claiming <strong>{decision.claim.requestedCreditDays} day(s)</strong>.
            </span>
            <Input
              label={decision.decision === 'rejected' ? 'Reason (required)' : 'Note (optional)'}
              value={decisionNotes}
              onChange={(e) => setDecisionNotes(e.target.value)}
            />
          </Stack>
        </Modal>
      )}

      {/* ── Detail Modal ─────────────────────────────────────────── */}
      {selectedRequest && (
        <Modal
          isOpen={true}
          title={`Request Details — ${selectedRequest.subject}`}
          onClose={() => setSelectedRequest(null)}
          footer={
            <Button variant="secondary" onClick={() => setSelectedRequest(null)}>
              Close
            </Button>
          }
        >
          <Stack gap="md">
            <Grid columns={2} gap="md">
              <Stack gap="xs">
                <span>Category</span>
                <Badge variant="neutral">{typeLabel(selectedRequest.requestType)}</Badge>
              </Stack>
              <Stack gap="xs">
                <span>Status</span>
                <Badge
                  variant={
                    selectedRequest.status === 'approved'
                      ? 'success'
                      : selectedRequest.status === 'rejected'
                        ? 'danger'
                        : selectedRequest.status === 'cancelled'
                          ? 'neutral'
                          : 'warning'
                  }
                >
                  {selectedRequest.status.toUpperCase()}
                </Badge>
              </Stack>
              <Stack gap="xs">
                <span>Submitted At</span>
                <strong>{new Date(selectedRequest.createdAt).toLocaleString()}</strong>
              </Stack>
              <Stack gap="xs">
                <span>Last Updated</span>
                <span>{new Date(selectedRequest.updatedAt).toLocaleString()}</span>
              </Stack>
            </Grid>

            {selectedRequest.reviewerNotes && (
              <Card variant="flat" padding="sm">
                <Stack gap="xs">
                  <span>Reviewer Remarks</span>
                  <p>{selectedRequest.reviewerNotes}</p>
                </Stack>
              </Card>
            )}

            <Divider />
            <Stack gap="sm">
              <span className="ess-detail-section-label">Request Details</span>
              {selectedRequest.details && Object.keys(selectedRequest.details).length > 0 ? (
                <Grid columns={2} gap="sm">
                  {Object.entries(selectedRequest.details).map(([key, value]) => {
                    const label = key
                      .replace(/([A-Z])/g, ' $1')
                      .replace(/_/g, ' ')
                      .replace(/^\w/, (c) => c.toUpperCase())
                      .trim();
                    const displayValue =
                      value === null || value === undefined || value === ''
                        ? '—'
                        : typeof value === 'object'
                          ? Object.entries(value as Record<string, unknown>)
                              .map(([k, v]) => `${k}: ${String(v ?? '—')}`)
                              .join(', ')
                          : String(value);
                    return (
                      <Card key={key} variant="flat" padding="sm">
                        <Stack gap="xs">
                          <span className="ess-detail-field-label">{label}</span>
                          <strong className="ess-detail-field-value">{displayValue}</strong>
                        </Stack>
                      </Card>
                    );
                  })}
                </Grid>
              ) : (
                <span className="ess-section-subtitle">No additional details provided.</span>
              )}
            </Stack>
          </Stack>
        </Modal>
      )}

      {/* ── Cancel Confirmation Modal ─────────────────────────────── */}
      {confirmCancelRequest && (
        <Modal
          isOpen={true}
          title="Confirm Request Cancellation"
          onClose={() => setConfirmCancelRequest(null)}
          footer={
            <Inline gap="sm" justify="end">
              <Button variant="secondary" onClick={() => setConfirmCancelRequest(null)}>
                Keep Request
              </Button>
              <Button
                variant="danger"
                onClick={handleConfirmCancel}
                loading={cancellingId === confirmCancelRequest.id}
              >
                Yes, Cancel Request
              </Button>
            </Inline>
          }
        >
          <Stack gap="md">
            <span>
              Are you sure you want to cancel the request:{' '}
              <strong>{confirmCancelRequest.subject}</strong>?
            </span>
            <span>Once cancelled, this request will be archived and cannot be reopened.</span>
          </Stack>
        </Modal>
      )}
    </Page>
  );
}
