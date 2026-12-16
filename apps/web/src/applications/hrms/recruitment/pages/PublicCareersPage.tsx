import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Alert,
  Badge,
  Button,
  Card,
  CardBody,
  Divider,
  EmptyState,
  FormField,
  FormGrid,
  Inline,
  Input,
  Page,
  PageHeader,
  SearchInput,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableSkeleton,
  Textarea,
} from '../../../../design-system/components';
import {
  fetchPublicCareersJobs,
  stagePublicCareersResume,
  submitPublicCareersApplication,
  type PublicApplyResponse,
  type PublicCareersPortalMeta,
  type PublicJobView,
  type PublicJobsListResponse,
  type PublicStageResumeResponse,
} from '../api/publicCareersApi';
import { CaptchaWidget } from '../components/CaptchaWidget';

const MAX_RESUME_BYTES = 5 * 1024 * 1024;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const raw = typeof reader.result === 'string' ? reader.result : '';
      const idx = raw.indexOf(',');
      resolve(idx >= 0 ? raw.slice(idx + 1) : raw);
    };
    reader.onerror = () => reject(new Error('Unable to read selected file'));
    reader.readAsDataURL(file);
  });
}

function createSessionNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `nonce_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export interface PublicCareersPageProps {
  initialData?: PublicJobsListResponse | null;
  initialPortalNotFound?: boolean;
  initialSelectedJobId?: string;
  onFetchJobs?: (slug: string) => Promise<PublicJobsListResponse>;
  onStageResume?: (
    slug: string,
    input: { fileName: string; contentBase64: string; sessionNonce: string },
  ) => Promise<PublicStageResumeResponse>;
  onSubmitApplication?: (
    slug: string,
    jobId: string,
    input: {
      firstName: string;
      lastName: string;
      email: string;
      phone?: string;
      coverNote?: string;
      consentAccepted: boolean;
      aiConsentAccepted?: boolean;
      stagingToken?: string;
      sessionNonce?: string;
      honeypot?: string;
      captchaToken?: string;
    },
  ) => Promise<PublicApplyResponse>;
}

export function PublicCareersPage({
  initialData = null,
  initialPortalNotFound = false,
  initialSelectedJobId,
  onFetchJobs = fetchPublicCareersJobs,
  onStageResume = stagePublicCareersResume,
  onSubmitApplication = submitPublicCareersApplication,
}: PublicCareersPageProps) {
  const { companySlug = '' } = useParams<{ companySlug: string }>();

  const [loading, setLoading] = useState(!initialData && !initialPortalNotFound);
  const [portalNotFound, setPortalNotFound] = useState(initialPortalNotFound);
  const [portal, setPortal] = useState<PublicCareersPortalMeta | null>(initialData?.portal ?? null);
  const [jobs, setJobs] = useState<PublicJobView[]>(initialData?.jobs ?? []);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedJob, setSelectedJob] = useState<PublicJobView | null>(() =>
    initialSelectedJobId
      ? (initialData?.jobs.find((j) => j.id === initialSelectedJobId) ?? null)
      : null,
  );

  // Application form state
  const [sessionNonce] = useState(createSessionNonce);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [coverNote, setCoverNote] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [captchaToken, setCaptchaToken] = useState('');
  const [captchaResetSignal, setCaptchaResetSignal] = useState(0);
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [aiConsentAccepted, setAiConsentAccepted] = useState(false);

  const [stagedResume, setStagedResume] = useState<PublicStageResumeResponse | null>(null);
  const [uploadingResume, setUploadingResume] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<PublicApplyResponse | null>(null);

  const loadPortal = useCallback(async () => {
    if (!companySlug) {
      setPortalNotFound(true);
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setPortalNotFound(false);
      const data = await onFetchJobs(companySlug);
      setPortal(data.portal);
      setJobs(data.jobs);
    } catch {
      setPortalNotFound(true);
    } finally {
      setLoading(false);
    }
  }, [companySlug, onFetchJobs]);

  useEffect(() => {
    if (!initialData && !initialPortalNotFound) {
      void loadPortal();
    }
  }, [initialData, initialPortalNotFound, loadPortal]);

  const filteredJobs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return jobs;
    return jobs.filter(
      (j) =>
        j.title.toLowerCase().includes(q) ||
        (j.department ?? '').toLowerCase().includes(q) ||
        (j.location ?? '').toLowerCase().includes(q),
    );
  }, [jobs, searchQuery]);

  const handleResumeChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
      setUploadError('Only .pdf and .docx resume files are allowed.');
      return;
    }
    if (file.size > MAX_RESUME_BYTES) {
      setUploadError('Resume file exceeds the 5 MB maximum size limit.');
      return;
    }

    try {
      setUploadingResume(true);
      const contentBase64 = await readFileAsBase64(file);
      const staged = await onStageResume(companySlug, {
        fileName: file.name,
        contentBase64,
        sessionNonce,
      });
      setStagedResume(staged);
    } catch (err) {
      setStagedResume(null);
      setUploadError(err instanceof Error ? err.message : 'Failed to upload resume.');
    } finally {
      setUploadingResume(false);
    }
  };

  const handleApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJob) return;
    setFormError(null);

    if (!firstName.trim() || !lastName.trim()) {
      setFormError('First name and last name are required.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Please enter a valid email address.');
      return;
    }
    if (!consentAccepted) {
      setFormError('Please accept the privacy and data retention notice to apply.');
      return;
    }
    if (portal?.aiProcessingEnabled && !aiConsentAccepted) {
      setFormError('Please accept the AI-assisted screening notice to apply.');
      return;
    }
    if (portal?.captchaRequired && !captchaToken.trim()) {
      setFormError('Please complete the CAPTCHA verification.');
      return;
    }

    try {
      setSubmitting(true);
      const res = await onSubmitApplication(companySlug, selectedJob.id, {
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        email: email.trim(),
        phone: phone.trim() || undefined,
        coverNote: coverNote.trim() || undefined,
        consentAccepted,
        aiConsentAccepted: portal?.aiProcessingEnabled ? aiConsentAccepted : false,
        stagingToken: stagedResume?.stagingToken,
        sessionNonce: stagedResume ? sessionNonce : undefined,
        honeypot: honeypot || undefined,
        captchaToken: portal?.captchaRequired ? captchaToken.trim() : undefined,
      });
      setReceipt(res);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to submit application.');
      // CAPTCHA tokens are single use; issue a fresh challenge for the retry.
      if (portal?.captchaRequired) {
        setCaptchaToken('');
        setCaptchaResetSignal((n) => n + 1);
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (portalNotFound) {
    return (
      <Page maxWidth="default">
        <EmptyState
          title="Careers portal not found"
          description="This careers page is either unavailable or not currently accepting public applications."
        />
      </Page>
    );
  }

  return (
    <Page maxWidth="default">
      <Stack gap="lg">
        <PageHeader
          title={portal ? `${portal.companyName} — Careers` : 'Careers'}
          subtitle="Explore open roles and submit your application directly."
          actions={
            portal?.logoUrl ? (
              <img src={portal.logoUrl} alt={`${portal.companyName} logo`} height={36} />
            ) : undefined
          }
        />

        {receipt ? (
          <Card variant="tint-blue" padding="lg">
            <CardBody>
              <Stack gap="md">
                <Badge variant="success" size="sm">
                  Application Submitted
                </Badge>
                <h2>{receipt.message}</h2>
                <p className="bezent-text-sm bezent-text-secondary">
                  Our hiring team will review your profile and reach out if your background matches
                  the role requirements.
                </p>
                <Inline gap="sm">
                  <Button
                    variant="secondary"
                    onClick={() => {
                      setReceipt(null);
                      setSelectedJob(null);
                      setStagedResume(null);
                      setCoverNote('');
                    }}
                  >
                    Back to Open Roles
                  </Button>
                </Inline>
              </Stack>
            </CardBody>
          </Card>
        ) : selectedJob ? (
          <Stack gap="md">
            <Inline justify="between" align="center">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setSelectedJob(null);
                  setFormError(null);
                }}
              >
                Back to Open Roles
              </Button>
            </Inline>

            <Card padding="lg">
              <CardBody>
                <Stack gap="md">
                  <Inline justify="between" align="center" wrap>
                    <Stack gap="xs">
                      <h2>{selectedJob.title}</h2>
                      <Inline gap="xs" wrap>
                        {selectedJob.department && (
                          <Badge variant="neutral" size="sm">
                            {selectedJob.department}
                          </Badge>
                        )}
                        {selectedJob.location && (
                          <Badge variant="neutral" size="sm">
                            {selectedJob.location}
                          </Badge>
                        )}
                        <Badge variant="info" size="sm">
                          {selectedJob.workplaceType}
                        </Badge>
                        <Badge variant="neutral" size="sm">
                          {selectedJob.employmentType}
                        </Badge>
                      </Inline>
                    </Stack>
                    {selectedJob.compensation && (
                      <Badge variant="success" size="sm">
                        {selectedJob.compensation.currency} {selectedJob.compensation.min ?? '—'} –{' '}
                        {selectedJob.compensation.max ?? '—'}
                      </Badge>
                    )}
                  </Inline>

                  <Divider />

                  <p className="bezent-text-sm">{selectedJob.description}</p>

                  {selectedJob.skills.length > 0 && (
                    <Stack gap="xs">
                      <h3 className="bezent-text-sm bezent-font-semibold">Key Skills</h3>
                      <Inline gap="xs" wrap>
                        {selectedJob.skills.map((s) => (
                          <Badge key={s} variant="info" size="sm">
                            {s}
                          </Badge>
                        ))}
                      </Inline>
                    </Stack>
                  )}

                  <Divider />

                  <form onSubmit={(e) => void handleApplySubmit(e)} noValidate>
                    <Stack gap="md">
                      <h3>Apply for {selectedJob.title}</h3>

                      {formError && (
                        <div role="alert" aria-live="polite">
                          <Alert variant="danger">{formError}</Alert>
                        </div>
                      )}

                      {/* Honeypot field hidden from screen readers and keyboard focus */}
                      <div className="bezent-sr-only" aria-hidden="true">
                        <label htmlFor="company-website-hp">Company Website</label>
                        <input
                          id="company-website-hp"
                          type="text"
                          tabIndex={-1}
                          autoComplete="off"
                          value={honeypot}
                          onChange={(e) => setHoneypot(e.target.value)}
                        />
                      </div>

                      <FormGrid columns={2}>
                        <FormField label="First Name" required>
                          <Input
                            value={firstName}
                            onChange={(e) => setFirstName(e.target.value)}
                            required
                            aria-label="First Name"
                          />
                        </FormField>

                        <FormField label="Last Name" required>
                          <Input
                            value={lastName}
                            onChange={(e) => setLastName(e.target.value)}
                            required
                            aria-label="Last Name"
                          />
                        </FormField>

                        <FormField label="Email Address" required>
                          <Input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            required
                            aria-label="Email Address"
                          />
                        </FormField>

                        <FormField label="Phone Number">
                          <Input
                            type="tel"
                            value={phone}
                            onChange={(e) => setPhone(e.target.value)}
                            placeholder="+91 98765 43210"
                            aria-label="Phone Number"
                          />
                        </FormField>
                      </FormGrid>

                      <FormField label="Resume (PDF or DOCX, max 5 MB)">
                        <Stack gap="xs">
                          <Input
                            type="file"
                            accept=".pdf,.docx"
                            onChange={(e) => void handleResumeChange(e)}
                            disabled={uploadingResume}
                            aria-label="Upload Resume"
                          />
                          {uploadingResume && (
                            <Badge variant="info" size="sm">
                              Uploading resume…
                            </Badge>
                          )}
                          {uploadError && (
                            <div role="alert" aria-live="polite">
                              <Alert variant="danger">{uploadError}</Alert>
                            </div>
                          )}
                          {stagedResume && !uploadingResume && (
                            <Badge variant="success" size="sm">
                              Attached: {stagedResume.fileName}
                            </Badge>
                          )}
                        </Stack>
                      </FormField>

                      <FormField label="Cover Note (optional, max 2000 chars)">
                        <Textarea
                          rows={3}
                          value={coverNote}
                          onChange={(e) => setCoverNote(e.target.value)}
                          maxLength={2000}
                          aria-label="Cover Note"
                        />
                      </FormField>

                      <Card variant="flat" padding="md">
                        <CardBody>
                          <Stack gap="xs">
                            <span className="bezent-text-xs bezent-text-secondary">
                              Privacy Notice: Your personal details and resume will be retained for
                              up to {portal?.retentionMonths ?? 12} months for recruitment
                              evaluation in accordance with company data privacy policies.
                            </span>
                            <label>
                              <Inline gap="xs" align="center">
                                <input
                                  type="checkbox"
                                  checked={consentAccepted}
                                  onChange={(e) => setConsentAccepted(e.target.checked)}
                                />
                                <span className="bezent-text-sm">
                                  I consent to the processing and retention of my application data.
                                </span>
                              </Inline>
                            </label>

                            {portal?.aiProcessingEnabled && (
                              <label>
                                <Inline gap="xs" align="center">
                                  <input
                                    type="checkbox"
                                    checked={aiConsentAccepted}
                                    onChange={(e) => setAiConsentAccepted(e.target.checked)}
                                  />
                                  <span className="bezent-text-sm">
                                    I consent to AI-assisted resume screening (advisory only;
                                    automated decisions are never made without human review).
                                  </span>
                                </Inline>
                              </label>
                            )}
                          </Stack>
                        </CardBody>
                      </Card>

                      {portal?.captchaRequired && (
                        <FormField label="Verification" required>
                          {portal.captchaProvider && portal.captchaSiteKey ? (
                            <CaptchaWidget
                              provider={portal.captchaProvider}
                              siteKey={portal.captchaSiteKey}
                              onToken={(token) => setCaptchaToken(token ?? '')}
                              resetSignal={captchaResetSignal}
                            />
                          ) : (
                            <Alert variant="warning">
                              Applications are temporarily unavailable on this portal. Please try
                              again later.
                            </Alert>
                          )}
                        </FormField>
                      )}

                      <Inline justify="end">
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={submitting || uploadingResume}
                        >
                          {submitting ? 'Submitting…' : 'Submit Application'}
                        </Button>
                      </Inline>
                    </Stack>
                  </form>
                </Stack>
              </CardBody>
            </Card>
          </Stack>
        ) : (
          <Stack gap="md">
            <SearchInput
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onClear={() => setSearchQuery('')}
              placeholder="Search open roles by title, department, or location…"
              aria-label="Search open roles"
            />

            <Card>
              <Table hoverable>
                <TableHead>
                  <TableRow>
                    <TableHeaderCell>Role</TableHeaderCell>
                    <TableHeaderCell>Department & Location</TableHeaderCell>
                    <TableHeaderCell align="right">Action</TableHeaderCell>
                  </TableRow>
                </TableHead>
                {loading ? (
                  <TableSkeleton rows={5} columns={3} label="Loading open roles…" />
                ) : filteredJobs.length === 0 ? (
                  <TableBody>
                    <TableRow>
                      <TableCell colSpan={3}>
                        <EmptyState
                          title="No open roles found"
                          description="There are currently no matching open positions. Please check back later."
                        />
                      </TableCell>
                    </TableRow>
                  </TableBody>
                ) : (
                  <TableBody>
                    {filteredJobs.map((job) => (
                      <TableRow key={job.id} onClick={() => setSelectedJob(job)}>
                        <TableCell>
                          <Stack gap="none">
                            <span className="bezent-font-semibold bezent-text-sm">{job.title}</span>
                            <Inline gap="xs">
                              <Badge variant="info" size="sm">
                                {job.workplaceType}
                              </Badge>
                              <Badge variant="neutral" size="sm">
                                {job.employmentType}
                              </Badge>
                            </Inline>
                          </Stack>
                        </TableCell>
                        <TableCell>
                          <span className="bezent-text-sm bezent-text-secondary">
                            {[job.department, job.location].filter(Boolean).join(' • ') || '—'}
                          </span>
                        </TableCell>
                        <TableCell align="right">
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedJob(job);
                            }}
                          >
                            View & Apply
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                )}
              </Table>
            </Card>
          </Stack>
        )}
      </Stack>
    </Page>
  );
}

export default PublicCareersPage;
