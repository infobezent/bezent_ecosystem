import { useState } from 'react';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardBody,
  Divider,
  EmptyState,
  FormField,
  Grid,
  IconButton,
  Inline,
  Modal,
  Select,
  Stack,
  Tabs,
  Textarea,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  eraseCandidateData,
  getCandidateResumeLinks,
  rescanCandidateResume,
  retryCandidateParse,
  setCandidateLegalHold,
  type SignedResumeLinksResponse,
} from '../api/recruitmentApi';
import type { Candidate, CandidateStage } from '../types/candidate';
import { formatSourceLabel, formatStageBadge } from './CandidatesTable';

function formatBytes(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return 'File on record';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export interface CandidateProfileDrawerProps {
  candidate: Candidate | null;
  isOpen: boolean;
  onClose: () => void;
  /** `reason` is required when `newStage` is 'rejected'. */
  onStageChange?: (candidateId: string, newStage: CandidateStage, reason?: string) => void;
  onHandoffToOnboarding?: (candidate: Candidate) => void;
  onGetResumeLinks?: (candidateId: string) => Promise<SignedResumeLinksResponse>;
  onRescanResume?: (candidateId: string) => Promise<{ scanStatus: string; engine: string }>;
  onRetryParse?: (candidateId: string) => Promise<{ candidateId: string; parseStatus: string }>;
  onToggleLegalHold?: (
    candidateId: string,
    legalHold: boolean,
  ) => Promise<{ candidateId: string; legalHold: boolean }>;
  onEraseCandidateData?: (
    candidateId: string,
  ) => Promise<{ anonymized: boolean; candidateId: string; anonymizedAt: string }>;
  onCandidateMutated?: () => void;
  initialTab?: 'profile' | 'resume' | 'history' | 'actions';
}

export function CandidateProfileDrawer({
  candidate,
  isOpen,
  onClose,
  onStageChange,
  onHandoffToOnboarding,
  onGetResumeLinks = getCandidateResumeLinks,
  onRescanResume = rescanCandidateResume,
  onRetryParse = retryCandidateParse,
  onToggleLegalHold = setCandidateLegalHold,
  onEraseCandidateData = eraseCandidateData,
  onCandidateMutated,
  initialTab = 'profile',
}: CandidateProfileDrawerProps) {
  const [activeTab, setActiveTab] = useState<'profile' | 'resume' | 'history' | 'actions'>(
    initialTab,
  );
  const [targetStage, setTargetStage] = useState<CandidateStage>('interview');
  const [rejectionReason, setRejectionReason] = useState('');
  const [resumeLoading, setResumeLoading] = useState(false);
  const [resumeError, setResumeError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);
  const [confirmingErase, setConfirmingErase] = useState(false);
  const [localLegalHold, setLocalLegalHold] = useState<boolean | null>(null);
  const [localAnonymizedAt, setLocalAnonymizedAt] = useState<string | null>(null);

  if (!candidate) return null;

  const hasResume = Boolean(candidate.resumeFileName || candidate.resumeStorageKey);
  const scanStatus = candidate.scanStatus ?? (candidate.resumeStorageKey ? 'pending' : 'clean');
  const isResumeDownloadable = hasResume && scanStatus === 'clean';

  const handleOpenResume = async (mode: 'download' | 'inline') => {
    try {
      setResumeLoading(true);
      setResumeError(null);
      const links = await onGetResumeLinks(candidate.id);
      const targetUrl = mode === 'inline' ? links.inlineUrl : links.downloadUrl;
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setResumeError(err instanceof Error ? err.message : 'Unable to open resume');
    } finally {
      setResumeLoading(false);
    }
  };

  const initials = candidate.fullName
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2);

  const tabItems = [
    { id: 'profile', label: 'Profile & Contact' },
    { id: 'resume', label: `Resume & Experience (${candidate.experienceHistory.length})` },
    { id: 'history', label: `Application History (${candidate.applicationHistory.length})` },
    { id: 'actions', label: 'Stage Actions' },
  ];

  const needsReason = targetStage === 'rejected';
  const handleAdvanceStage = () => {
    if (!onStageChange) return;
    if (needsReason && !rejectionReason.trim()) return;
    onStageChange(candidate.id, targetStage, needsReason ? rejectionReason.trim() : undefined);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      variant="drawer"
      size="drawer"
      className="bezent-hiring-drawer"
      title={
        <Inline align="center" gap="sm">
          <Avatar initials={initials} size="md" color="blue" />
          <Stack gap="none">
            <Inline align="center" gap="xs">
              <span className="bezent-font-bold bezent-text-lg">{candidate.fullName}</span>
              {formatStageBadge(candidate.currentStage)}
            </Inline>
            <span className="bezent-text-xs bezent-text-secondary">
              {candidate.candidateNumber} •{' '}
              {candidate.currentCompany ? `${candidate.currentCompany} • ` : ''}
              {candidate.location}
            </span>
          </Stack>
        </Inline>
      }
      description={
        <Inline align="center" gap="md" wrap>
          <span>
            Applied for: <strong>{candidate.appliedJobTitle}</strong> ({candidate.appliedJobCode})
          </span>
          <span>•</span>
          <span>Source: {formatSourceLabel(candidate.source)}</span>
          <span>•</span>
          <span>Rating: ★ {candidate.rating.toFixed(1)} / 5</span>
        </Inline>
      }
      footer={
        <Inline justify="between" align="center">
          <span className="bezent-text-xs bezent-text-secondary">
            Applied on: {candidate.appliedDate}
          </span>
          <Inline gap="sm">
            {candidate.currentStage === 'hired' && onHandoffToOnboarding && (
              <IconButton
                variant="solid"
                tooltipDirection="up"
                label="Convert to Onboarding"
                onClick={() => {
                  onClose();
                  onHandoffToOnboarding(candidate);
                }}
              >
                <BezentIcon name="onboarding" size={18} />
              </IconButton>
            )}
            <IconButton variant="ghost" tooltipDirection="up" label="Close" onClick={onClose}>
              <BezentIcon name="close" size={18} />
            </IconButton>
          </Inline>
        </Inline>
      }
    >
      <Stack gap="lg">
        {/* Navigation Tabs */}
        <Tabs
          items={tabItems}
          activeId={activeTab}
          onChange={(id) => setActiveTab(id as typeof activeTab)}
        />

        {/* Tab 1: Profile & Contact Details */}
        {activeTab === 'profile' && (
          <Stack gap="md">
            {/* Quick Metrics */}
            <Grid columns={4} gap="sm">
              <Card
                variant="default"
                padding="none"
                className="bezent-clay-card bezent-clay-card--compact"
              >
                <CardBody>
                  <Stack gap="none">
                    <span className="bezent-text-xs bezent-text-secondary">Experience</span>
                    <span className="bezent-font-semibold bezent-text-sm">
                      {candidate.totalExperienceYears} yrs ({candidate.relevantExperienceYears} yrs
                      rel.)
                    </span>
                  </Stack>
                </CardBody>
              </Card>

              <Card
                variant="default"
                padding="none"
                className="bezent-clay-card bezent-clay-card--compact"
              >
                <CardBody>
                  <Stack gap="none">
                    <span className="bezent-text-xs bezent-text-secondary">Current Company</span>
                    <span className="bezent-font-semibold bezent-text-sm">
                      {candidate.currentCompany || '—'}
                    </span>
                  </Stack>
                </CardBody>
              </Card>

              <Card
                variant="default"
                padding="none"
                className="bezent-clay-card bezent-clay-card--compact"
              >
                <CardBody>
                  <Stack gap="none">
                    <span className="bezent-text-xs bezent-text-secondary">Notice Period</span>
                    <span className="bezent-font-semibold bezent-text-sm">
                      {candidate.noticePeriodDays === 0
                        ? 'Immediate'
                        : `${candidate.noticePeriodDays} days`}
                    </span>
                  </Stack>
                </CardBody>
              </Card>

              <Card
                variant="default"
                padding="none"
                className="bezent-clay-card bezent-clay-card--compact"
              >
                <CardBody>
                  <Stack gap="none">
                    <span className="bezent-text-xs bezent-text-secondary">
                      CTC (Current / Exp.)
                    </span>
                    <span className="bezent-font-semibold bezent-text-sm">
                      ₹{candidate.currentCtcLpa || '—'} / ₹{candidate.expectedCtcLpa || '—'} LPA
                    </span>
                  </Stack>
                </CardBody>
              </Card>
            </Grid>

            {/* Contact Details */}
            <Card variant="flat" padding="md">
              <CardBody>
                <Stack gap="xs">
                  <h4 className="bezent-font-semibold bezent-text-sm">Contact Information</h4>
                  <Grid columns={3} gap="sm">
                    <Stack gap="none">
                      <span className="bezent-text-xs bezent-text-secondary">Email</span>
                      <span className="bezent-text-sm bezent-font-medium">{candidate.email}</span>
                    </Stack>
                    <Stack gap="none">
                      <span className="bezent-text-xs bezent-text-secondary">Phone</span>
                      <span className="bezent-text-sm bezent-font-medium">{candidate.phone}</span>
                    </Stack>
                    <Stack gap="none">
                      <span className="bezent-text-xs bezent-text-secondary">Current Location</span>
                      <span className="bezent-text-sm bezent-font-medium">
                        {candidate.location}
                      </span>
                    </Stack>
                  </Grid>
                </Stack>
              </CardBody>
            </Card>

            {/* Summary */}
            <Stack gap="xs">
              <h4 className="bezent-font-semibold bezent-text-sm">Candidate Pitch & Summary</h4>
              <p className="bezent-text-sm bezent-text-secondary leading-relaxed">
                {candidate.summary}
              </p>
            </Stack>

            {/* Skills & Tags */}
            <Grid columns={2} gap="md">
              <Stack gap="xs">
                <h4 className="bezent-font-semibold bezent-text-sm">Verified Skills</h4>
                <Inline gap="xs" wrap>
                  {candidate.skills.map((skill, idx) => (
                    <Badge key={idx} variant="info" size="sm">
                      {skill}
                    </Badge>
                  ))}
                </Inline>
              </Stack>

              <Stack gap="xs">
                <h4 className="bezent-font-semibold bezent-text-sm">Candidate Tags</h4>
                <Inline gap="xs" wrap>
                  {candidate.tags.map((tag, idx) => (
                    <Badge key={idx} variant="neutral" size="sm">
                      {tag}
                    </Badge>
                  ))}
                </Inline>
              </Stack>
            </Grid>
          </Stack>
        )}

        {/* Tab 2: Resume & Experience History */}
        {activeTab === 'resume' && (
          <Stack gap="md">
            {/* Resume File Banner */}
            {!hasResume ? (
              <EmptyState
                title="No resume on file"
                description="This candidate profile does not have an uploaded resume yet."
              />
            ) : (
              <Card variant="tint-blue" padding="md">
                <CardBody>
                  <Stack gap="sm">
                    <Inline justify="between" align="center">
                      <Inline align="center" gap="sm">
                        <BezentIcon name="documents" size="action" color="#0d9488" />
                        <Stack gap="none">
                          <Inline gap="xs" align="center">
                            <span className="bezent-font-semibold bezent-text-sm">
                              {candidate.resumeFileName ?? 'Resume'}
                            </span>
                            <Badge
                              variant={
                                scanStatus === 'clean'
                                  ? 'success'
                                  : scanStatus === 'infected'
                                    ? 'danger'
                                    : 'warning'
                              }
                              size="sm"
                            >
                              {scanStatus === 'clean'
                                ? 'Verified Clean'
                                : scanStatus === 'infected'
                                  ? 'Quarantined'
                                  : scanStatus === 'scan_failed'
                                    ? 'Scan Failed'
                                    : 'Pending Scan'}
                            </Badge>
                          </Inline>
                          <span className="bezent-text-xs bezent-text-secondary">
                            {formatBytes(candidate.resumeSizeBytes)} • Uploaded on{' '}
                            {candidate.appliedDate}
                          </span>
                        </Stack>
                      </Inline>
                      <Inline gap="xs">
                        <Button
                          size="sm"
                          variant="secondary"
                          disabled={!isResumeDownloadable || resumeLoading}
                          onClick={() => void handleOpenResume('inline')}
                        >
                          View Resume
                        </Button>
                        <Button
                          size="sm"
                          variant="primary"
                          disabled={!isResumeDownloadable || resumeLoading}
                          onClick={() => void handleOpenResume('download')}
                        >
                          Download
                        </Button>
                      </Inline>
                    </Inline>
                    {!isResumeDownloadable && (
                      <Alert variant={scanStatus === 'infected' ? 'danger' : 'warning'}>
                        <Inline justify="between" align="center">
                          <span>
                            {scanStatus === 'infected'
                              ? 'This file was quarantined by malware scanning and cannot be downloaded.'
                              : 'Resume download is blocked until malware scanning marks the file clean.'}
                          </span>
                          {(scanStatus === 'scan_failed' || scanStatus === 'pending') && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={resumeLoading}
                              onClick={() => {
                                setResumeLoading(true);
                                void onRescanResume(candidate.id)
                                  .then((r) => setActionNotice(`Re-scan status: ${r.scanStatus}`))
                                  .catch((err) =>
                                    setResumeError(
                                      err instanceof Error ? err.message : 'Re-scan failed',
                                    ),
                                  )
                                  .finally(() => setResumeLoading(false));
                              }}
                            >
                              Re-scan
                            </Button>
                          )}
                        </Inline>
                      </Alert>
                    )}
                    {resumeError && <Alert variant="danger">{resumeError}</Alert>}
                    {actionNotice && <Alert variant="info">{actionNotice}</Alert>}
                  </Stack>
                </CardBody>
              </Card>
            )}

            {/* ATS Parse Failure / Manual-Entry Fallback */}
            {(candidate.parseStatus === 'failed' || candidate.parseStatus === 'failed_no_text') && (
              <Alert variant="warning" title="Resume parsing did not complete">
                <Stack gap="xs">
                  <span>
                    {candidate.parseStatus === 'failed_no_text'
                      ? 'No extractable text was found (scanned/image-only PDF). Please enter or verify candidate skills and experience manually.'
                      : candidate.lastParseError ||
                        'Resume parsing failed after retries. Please enter or verify candidate details manually.'}
                  </span>
                  <Inline gap="xs">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        void onRetryParse(candidate.id)
                          .then(() => setActionNotice('Parse retry queued.'))
                          .catch((err) =>
                            setResumeError(
                              err instanceof Error ? err.message : 'Parse retry failed',
                            ),
                          );
                      }}
                    >
                      Retry Parse
                    </Button>
                  </Inline>
                </Stack>
              </Alert>
            )}

            {/* Advisory ATS Score & Extracted Insights */}
            {(typeof candidate.jdMatchScore === 'number' || candidate.parsedResumeData) && (
              <Card variant="flat" padding="md">
                <CardBody>
                  <Stack gap="sm">
                    <Inline justify="between" align="center">
                      <Inline gap="xs" align="center">
                        <h4 className="bezent-font-semibold bezent-text-sm">ATS Match Insights</h4>
                        <Badge variant="info" size="sm">
                          Advisory Only
                        </Badge>
                      </Inline>
                      <Inline gap="xs" align="center">
                        {candidate.scoreSource && (
                          <Badge variant="neutral" size="sm">
                            Source: {candidate.scoreSource === 'gemini' ? 'Gemini' : 'Local'}
                          </Badge>
                        )}
                        {typeof candidate.jdMatchScore === 'number' && (
                          <Badge
                            variant={candidate.jdMatchScore >= 75 ? 'success' : 'info'}
                            size="sm"
                          >
                            {candidate.jdMatchScore}% Match
                          </Badge>
                        )}
                      </Inline>
                    </Inline>

                    {candidate.parsedResumeData?.experienceYears != null && (
                      <span className="bezent-text-xs bezent-text-secondary">
                        Extracted Experience: {candidate.parsedResumeData.experienceYears} years
                        {candidate.parsedResumeData.summary
                          ? ` • ${candidate.parsedResumeData.summary}`
                          : ''}
                      </span>
                    )}

                    {candidate.parsedResumeData?.skills &&
                      candidate.parsedResumeData.skills.length > 0 && (
                        <Stack gap="xs">
                          <span className="bezent-text-xs bezent-font-semibold">
                            Extracted Skills
                          </span>
                          <Inline gap="xs" wrap>
                            {candidate.parsedResumeData.skills.map((s) => (
                              <Badge key={s} variant="neutral" size="sm">
                                {s}
                              </Badge>
                            ))}
                          </Inline>
                        </Stack>
                      )}

                    {candidate.matchedSkills && candidate.matchedSkills.length > 0 && (
                      <Stack gap="xs">
                        <span className="bezent-text-xs bezent-font-semibold">Matched Skills</span>
                        <Inline gap="xs" wrap>
                          {candidate.matchedSkills.map((s) => (
                            <Badge key={s} variant="success" size="sm">
                              {s}
                            </Badge>
                          ))}
                        </Inline>
                      </Stack>
                    )}

                    {candidate.missingSkills && candidate.missingSkills.length > 0 && (
                      <Stack gap="xs">
                        <span className="bezent-text-xs bezent-font-semibold">Missing Skills</span>
                        <Inline gap="xs" wrap>
                          {candidate.missingSkills.map((s) => (
                            <Badge key={s} variant="warning" size="sm">
                              {s}
                            </Badge>
                          ))}
                        </Inline>
                      </Stack>
                    )}
                  </Stack>
                </CardBody>
              </Card>
            )}

            <Divider />

            {/* Experience History */}
            <Stack gap="xs">
              <h4 className="bezent-font-semibold bezent-text-sm">Work Experience Timeline</h4>
              <Stack gap="sm">
                {candidate.experienceHistory.map((exp, idx) => (
                  <Card key={idx} variant="flat" padding="sm">
                    <CardBody>
                      <Inline justify="between" align="center">
                        <Stack gap="none">
                          <span className="bezent-font-semibold bezent-text-sm">{exp.role}</span>
                          <span className="bezent-text-xs bezent-text-secondary">
                            {exp.company}
                          </span>
                        </Stack>
                        <Inline align="center" gap="xs">
                          {exp.current && (
                            <Badge variant="success" size="sm">
                              Current
                            </Badge>
                          )}
                          <span className="bezent-text-xs bezent-text-secondary">
                            {exp.duration}
                          </span>
                        </Inline>
                      </Inline>
                    </CardBody>
                  </Card>
                ))}
              </Stack>
            </Stack>

            <Divider />

            {/* Education History */}
            <Stack gap="xs">
              <h4 className="bezent-font-semibold bezent-text-sm">Education</h4>
              <Stack gap="sm">
                {candidate.educationHistory.map((edu, idx) => (
                  <Card key={idx} variant="flat" padding="sm">
                    <CardBody>
                      <Inline justify="between" align="center">
                        <Stack gap="none">
                          <span className="bezent-font-semibold bezent-text-sm">{edu.degree}</span>
                          <span className="bezent-text-xs bezent-text-secondary">
                            {edu.institution}
                          </span>
                        </Stack>
                        <span className="bezent-text-xs bezent-text-secondary">
                          Class of {edu.year}
                        </span>
                      </Inline>
                    </CardBody>
                  </Card>
                ))}
              </Stack>
            </Stack>
          </Stack>
        )}

        {/* Tab 3: Application History & Evaluator Notes */}
        {activeTab === 'history' && (
          <Stack gap="md">
            <h4 className="bezent-font-semibold bezent-text-sm">Applications to BEZENT</h4>
            <Stack gap="sm">
              {candidate.applicationHistory.map((app) => (
                <Card key={app.id} variant="flat" padding="md">
                  <CardBody>
                    <Stack gap="xs">
                      <Inline justify="between" align="center">
                        <Stack gap="none">
                          <span className="bezent-font-semibold bezent-text-sm">
                            {app.jobTitle}
                          </span>
                          <span className="bezent-text-xs bezent-text-secondary">
                            {app.jobCode} • {app.department} • Applied on {app.appliedDate}
                          </span>
                        </Stack>
                        <Inline align="center" gap="xs">
                          {formatStageBadge(app.stage)}
                          {app.rating && (
                            <Badge variant="neutral" size="sm">
                              ★ {app.rating.toFixed(1)}
                            </Badge>
                          )}
                        </Inline>
                      </Inline>
                      {app.feedbackNotes && (
                        <p className="bezent-text-xs bezent-text-secondary bezent-hiring-note-box">
                          <strong>Feedback:</strong> {app.feedbackNotes}
                        </p>
                      )}
                    </Stack>
                  </CardBody>
                </Card>
              ))}
            </Stack>

            {candidate.hiringNotes && candidate.hiringNotes.length > 0 && (
              <>
                <Divider />
                <Stack gap="xs">
                  <h4 className="bezent-font-semibold bezent-text-sm">Internal Hiring Notes</h4>
                  <ul className="bezent-text-xs bezent-text-secondary bezent-hiring-list">
                    {candidate.hiringNotes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </Stack>
              </>
            )}
          </Stack>
        )}

        {/* Tab 4: Stage Action */}
        {activeTab === 'actions' && (
          <Stack gap="md">
            <Card variant="flat" padding="md">
              <CardBody>
                <Stack gap="md">
                  <Stack gap="xs">
                    <span className="bezent-font-semibold bezent-text-sm">
                      Transition Candidate Stage
                    </span>
                    <span className="bezent-text-xs bezent-text-secondary">
                      Current stage: <strong>{candidate.currentStage.toUpperCase()}</strong>. Select
                      a target stage to advance this applicant.
                    </span>
                  </Stack>

                  <Inline align="center" gap="sm">
                    <Select
                      value={targetStage}
                      onChange={(e) => setTargetStage(e.target.value as CandidateStage)}
                      options={[
                        { value: 'screening', label: 'Screening' },
                        { value: 'shortlisted', label: 'Shortlisted' },
                        { value: 'interview', label: 'Interview' },
                        { value: 'assessment', label: 'Assessment' },
                        { value: 'selected', label: 'Selected' },
                        { value: 'offer', label: 'Offer Extended' },
                        { value: 'hired', label: 'Hired' },
                        { value: 'rejected', label: 'Rejected' },
                      ]}
                    />
                    <Button
                      variant="primary"
                      onClick={handleAdvanceStage}
                      disabled={needsReason && !rejectionReason.trim()}
                    >
                      Update Stage
                    </Button>
                  </Inline>
                  {needsReason && (
                    <FormField label="Rejection reason" required>
                      <Textarea
                        rows={2}
                        maxLength={500}
                        value={rejectionReason}
                        onChange={(e) => setRejectionReason(e.target.value)}
                      />
                    </FormField>
                  )}
                </Stack>
              </CardBody>
            </Card>

            {candidate.currentStage === 'hired' && onHandoffToOnboarding && (
              <Card variant="tint-green" padding="md">
                <CardBody>
                  <Stack gap="xs">
                    <Inline align="center" gap="xs">
                      <BezentIcon name="onboarding" size="action" color="#16A34A" />
                      <span className="bezent-font-semibold bezent-text-sm">
                        Ready for Onboarding Handoff
                      </span>
                    </Inline>
                    <p className="bezent-text-xs bezent-text-secondary">
                      This candidate is marked as Hired. You can directly convert them into an
                      Onboarding Case in BEZENT HRMS without re-entering their data.
                    </p>
                    <Button
                      variant="primary"
                      onClick={() => {
                        onClose();
                        onHandoffToOnboarding(candidate);
                      }}
                    >
                      Begin Employee Onboarding
                    </Button>
                  </Stack>
                </CardBody>
              </Card>
            )}

            <Card variant="flat" padding="md">
              <CardBody>
                <Stack gap="sm">
                  <Inline justify="between" align="center">
                    <span className="bezent-font-semibold bezent-text-sm">
                      Privacy, Legal Hold &amp; Data Erasure
                    </span>
                    <Badge
                      variant={(localLegalHold ?? candidate.legalHold) ? 'warning' : 'neutral'}
                      size="sm"
                    >
                      {(localLegalHold ?? candidate.legalHold)
                        ? 'Legal Hold Active'
                        : 'No Legal Hold'}
                    </Badge>
                  </Inline>
                  <p className="bezent-text-xs bezent-text-secondary">
                    Place a candidate under legal hold to exempt them from automated retention
                    sweeps and manual erasure, or erase their PII on request.
                  </p>

                  {privacyError && <Alert variant="danger">{privacyError}</Alert>}
                  {actionNotice && <Alert variant="info">{actionNotice}</Alert>}

                  <Inline gap="sm" align="center">
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={privacyBusy}
                      onClick={() => {
                        const nextHold = !(localLegalHold ?? candidate.legalHold);
                        setPrivacyBusy(true);
                        setPrivacyError(null);
                        void onToggleLegalHold(candidate.id, nextHold)
                          .then((res) => {
                            setLocalLegalHold(res.legalHold);
                            setActionNotice(
                              res.legalHold ? 'Legal hold enabled.' : 'Legal hold removed.',
                            );
                            onCandidateMutated?.();
                          })
                          .catch((err) =>
                            setPrivacyError(
                              err instanceof Error ? err.message : 'Failed to update legal hold',
                            ),
                          )
                          .finally(() => setPrivacyBusy(false));
                      }}
                    >
                      {(localLegalHold ?? candidate.legalHold)
                        ? 'Remove Legal Hold'
                        : 'Enable Legal Hold'}
                    </Button>

                    {!(localAnonymizedAt ?? candidate.anonymizedAt) && !confirmingErase && (
                      <Button
                        variant="danger"
                        size="sm"
                        disabled={privacyBusy || Boolean(localLegalHold ?? candidate.legalHold)}
                        onClick={() => setConfirmingErase(true)}
                      >
                        Erase candidate data
                      </Button>
                    )}
                  </Inline>

                  {(localLegalHold ?? candidate.legalHold) && (
                    <Alert variant="warning">
                      Candidate is under legal hold. Remove legal hold before erasing data.
                    </Alert>
                  )}

                  {(localAnonymizedAt ?? candidate.anonymizedAt) && (
                    <Alert variant="info">Candidate PII has been anonymized.</Alert>
                  )}

                  {confirmingErase && !(localLegalHold ?? candidate.legalHold) && (
                    <Alert variant="danger" title="Confirm Permanent Erasure">
                      <Stack gap="xs">
                        <span>
                          This permanently anonymizes name, email, phone, resume file, parsed ATS
                          data, and notes. This cannot be undone.
                        </span>
                        <Inline gap="xs">
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={privacyBusy}
                            onClick={() => {
                              setPrivacyBusy(true);
                              setPrivacyError(null);
                              void onEraseCandidateData(candidate.id)
                                .then((res) => {
                                  setLocalAnonymizedAt(res.anonymizedAt);
                                  setConfirmingErase(false);
                                  setActionNotice('Candidate data erased.');
                                  onCandidateMutated?.();
                                })
                                .catch((err) =>
                                  setPrivacyError(
                                    err instanceof Error ? err.message : 'Failed to erase data',
                                  ),
                                )
                                .finally(() => setPrivacyBusy(false));
                            }}
                          >
                            Confirm Erase
                          </Button>
                          <Button
                            variant="outline"
                            size="sm"
                            disabled={privacyBusy}
                            onClick={() => setConfirmingErase(false)}
                          >
                            Cancel
                          </Button>
                        </Inline>
                      </Stack>
                    </Alert>
                  )}
                </Stack>
              </CardBody>
            </Card>
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
