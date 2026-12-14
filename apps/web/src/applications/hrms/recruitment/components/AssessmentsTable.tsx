import {
  Avatar,
  Badge,
  Button,
  Card,
  EmptyState,
  Inline,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  TableSkeleton,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import type {
  AssessmentAssignment,
  AssessmentDecision,
  AssessmentStatus,
  AssessmentType,
} from '../types/assessment';

export interface AssessmentsTableProps {
  assessments: AssessmentAssignment[];
  loading?: boolean;
  onSelectAssessment: (assessment: AssessmentAssignment) => void;
  onGradeAssessment?: (assessment: AssessmentAssignment) => void;
}

export function formatAssessmentTypeLabel(type: AssessmentType): string {
  switch (type) {
    case 'coding_challenge':
      return 'Coding Challenge';
    case 'design_project':
      return 'Design Project';
    case 'take_home_assignment':
      return 'Take-Home Project';
    case 'aptitude_cognitive':
      return 'Aptitude / Cognitive';
    case 'domain_case_study':
      return 'Case Study';
    default:
      return type;
  }
}

export function formatAssessmentStatusBadge(status: AssessmentStatus) {
  switch (status) {
    case 'assigned':
      return (
        <Badge variant="neutral" showDot>
          Assigned
        </Badge>
      );
    case 'in_progress':
      return (
        <Badge variant="info" showDot>
          In Progress
        </Badge>
      );
    case 'submitted':
      return (
        <Badge variant="warning" showDot>
          Submitted
        </Badge>
      );
    case 'under_review':
      return (
        <Badge variant="warning" showDot>
          Under Review
        </Badge>
      );
    case 'evaluated':
      return (
        <Badge variant="success" showDot>
          Evaluated
        </Badge>
      );
    case 'expired':
      return (
        <Badge variant="danger" showDot>
          Expired
        </Badge>
      );
    default:
      return (
        <Badge variant="neutral" showDot>
          {status}
        </Badge>
      );
  }
}

export function formatDecisionBadge(decision?: AssessmentDecision) {
  if (!decision) return null;
  switch (decision) {
    case 'passed':
      return <Badge variant="success">Passed</Badge>;
    case 'failed':
      return <Badge variant="danger">Failed</Badge>;
    case 'needs_follow_up':
      return <Badge variant="warning">Follow-up</Badge>;
    default:
      return <Badge variant="neutral">{decision}</Badge>;
  }
}

export function AssessmentsTable({
  assessments,
  loading = false,
  onSelectAssessment,
  onGradeAssessment,
}: AssessmentsTableProps) {
  return (
    <Card>
      <Table hoverable>
        <TableHead>
          <TableRow>
            <TableHeaderCell>Candidate</TableHeaderCell>
            <TableHeaderCell>Assessment</TableHeaderCell>
            <TableHeaderCell>Job Role</TableHeaderCell>
            <TableHeaderCell>Due &amp; Timeline</TableHeaderCell>
            <TableHeaderCell>Status</TableHeaderCell>
            <TableHeaderCell>Score &amp; Result</TableHeaderCell>
            <TableHeaderCell>Evaluator</TableHeaderCell>
            <TableHeaderCell align="right">Actions</TableHeaderCell>
          </TableRow>
        </TableHead>
        {loading ? (
          <TableSkeleton rows={8} columns={8} label="Loading assessments…" />
        ) : assessments.length === 0 ? (
          <TableBody>
            <TableRow>
              <TableCell colSpan={8}>
                <EmptyState
                  title="No assessments found"
                  description="Try adjusting your status tab, job filter, or search query."
                  variant="recruitment"
                />
              </TableCell>
            </TableRow>
          </TableBody>
        ) : (
          <TableBody>
            {assessments.map((item) => {
              const initials = item.candidateName
                .split(' ')
                .map((n) => n[0])
                .join('')
                .slice(0, 2);

              return (
                <TableRow key={item.id}>
                  {/* Candidate Info */}
                  <TableCell>
                    <Inline align="center" gap="sm">
                      <Avatar
                        initials={initials}
                        size="md"
                        color={item.candidateAvatarColor || 'blue'}
                      />
                      <Stack gap="none">
                        <span className="bezent-font-semibold bezent-text-sm">
                          {item.candidateName}
                        </span>
                        <span className="bezent-text-xs bezent-text-secondary">
                          {item.candidateNumber}
                        </span>
                      </Stack>
                    </Inline>
                  </TableCell>

                  {/* Assessment Title & Platform */}
                  <TableCell>
                    <Stack gap="xs">
                      <span className="bezent-font-semibold bezent-text-sm">{item.title}</span>
                      <Inline align="center" gap="xs">
                        <Badge variant="neutral" size="sm">
                          {formatAssessmentTypeLabel(item.type)}
                        </Badge>
                        <span className="bezent-text-xs bezent-text-secondary">
                          via {item.platform}
                        </span>
                      </Inline>
                      {item.submissionUrl && (
                        <a
                          href={item.submissionUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="bezent-text-xs bezent-hiring-link"
                        >
                          <BezentIcon name="documents" size={12} />
                          <span>View Submission Link</span>
                        </a>
                      )}
                    </Stack>
                  </TableCell>

                  {/* Job Role */}
                  <TableCell>
                    <Stack gap="none">
                      <span className="bezent-font-medium bezent-text-sm">{item.jobTitle}</span>
                      <span className="bezent-text-xs bezent-text-secondary">{item.jobCode}</span>
                    </Stack>
                  </TableCell>

                  {/* Due & Timeline */}
                  <TableCell>
                    <Stack gap="none">
                      <span className="bezent-text-xs bezent-font-semibold">
                        Due: {item.dueDate}
                      </span>
                      <span className="bezent-text-xs bezent-text-secondary">
                        Assigned: {item.assignedDate}
                      </span>
                      {item.submittedDate && (
                        <span className="bezent-text-xs bezent-hiring-success-text">
                          Submitted: {item.submittedDate}
                        </span>
                      )}
                    </Stack>
                  </TableCell>

                  {/* Status */}
                  <TableCell>{formatAssessmentStatusBadge(item.status)}</TableCell>

                  {/* Score & Result */}
                  <TableCell>
                    {item.score !== undefined ? (
                      <Stack gap="none">
                        <Inline align="center" gap="xs">
                          <span className="bezent-font-bold bezent-text-base">
                            {item.score}{' '}
                            <span className="bezent-text-xs bezent-text-secondary">
                              / {item.maxScore}
                            </span>
                          </span>
                          {formatDecisionBadge(item.decision)}
                        </Inline>
                        {item.evaluatedDate && (
                          <span className="bezent-text-xs bezent-text-secondary">
                            Evaluated {item.evaluatedDate}
                          </span>
                        )}
                      </Stack>
                    ) : item.status === 'submitted' || item.status === 'under_review' ? (
                      <Badge variant="warning" size="sm">
                        Awaiting Grading
                      </Badge>
                    ) : (
                      <span className="bezent-text-xs bezent-text-secondary">—</span>
                    )}
                  </TableCell>

                  {/* Evaluator */}
                  <TableCell>
                    {item.evaluatorName ? (
                      <Stack gap="none">
                        <span className="bezent-text-xs bezent-font-medium">
                          {item.evaluatorName}
                        </span>
                        {item.evaluatorRole && (
                          <span className="bezent-text-xs bezent-text-secondary">
                            {item.evaluatorRole}
                          </span>
                        )}
                      </Stack>
                    ) : (
                      <span className="bezent-text-xs bezent-text-secondary">Unassigned</span>
                    )}
                  </TableCell>

                  {/* Actions */}
                  <TableCell align="right">
                    <Inline gap="xs" align="center" justify="end">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => onSelectAssessment(item)}
                      >
                        View Details
                      </Button>
                      {(item.status === 'submitted' || item.status === 'under_review') &&
                        onGradeAssessment && (
                          <Button
                            size="sm"
                            variant="primary"
                            onClick={() => onGradeAssessment(item)}
                          >
                            Grade
                          </Button>
                        )}
                    </Inline>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        )}
      </Table>
    </Card>
  );
}
