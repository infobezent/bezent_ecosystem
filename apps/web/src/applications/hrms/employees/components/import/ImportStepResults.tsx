import React, { useState } from 'react';
import {
  Card,
  Button,
  Stack,
  Inline,
  Grid,
  Badge,
  BezentIcon,
  Alert,
} from '../../../../../design-system';
import type { ProcessImportResult } from '../../api/employeeImportApi';
import { downloadErrorReport } from '../../api/employeeImportApi';

const MAX_LISTED_INVITATION_FAILURES = 10;

interface ImportStepResultsProps {
  result: ProcessImportResult;
  onReset: () => void;
  onNavigateDirectory: () => void;
  onNavigateHistory: () => void;
}

export const ImportStepResults: React.FC<ImportStepResultsProps> = ({
  result,
  onReset,
  onNavigateDirectory,
  onNavigateHistory,
}) => {
  const [isDownloading, setIsDownloading] = useState(false);

  const handleDownloadErrors = async () => {
    try {
      setIsDownloading(true);
      const blob = await downloadErrorReport(result.importId);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `error-report-${result.importId}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Failed to download error report:', err);
    } finally {
      setIsDownloading(false);
    }
  };

  const hasIssues = result.errorRecords > 0 || result.skippedRecords > 0;

  const invitationFailures = result.invitationFailures ?? [];
  const shownFailures = invitationFailures.slice(0, MAX_LISTED_INVITATION_FAILURES);
  const hiddenFailureCount = invitationFailures.length - shownFailures.length;
  const invitationBadge =
    result.invitationsFailed > 0
      ? result.invitationsSent > 0
        ? { variant: 'warning' as const, label: 'Partially Sent' }
        : { variant: 'danger' as const, label: 'Not Sent' }
      : result.invitationsSent > 0
        ? { variant: 'success' as const, label: 'Sent' }
        : { variant: 'neutral' as const, label: 'None Sent' };

  return (
    <Stack gap="xl">
      {result.status === 'completed' && !hasIssues ? (
        <Alert variant="success" title="Import Completed Successfully">
          All {result.importedRecords} employee records were created and are now active in the
          Workforce Directory!
        </Alert>
      ) : (
        <Alert variant="warning" title="Import Completed with Warnings">
          {result.importedRecords} employee records created. {result.skippedRecords} duplicate
          records were skipped. {result.errorRecords} records failed.
        </Alert>
      )}

      {/* Metrics Grid */}
      <Grid columns={4} gap="md">
        <Card variant="flat" padding="lg">
          <Stack gap="xs">
            <span className="bezent-text-secondary bezent-font-semibold">Total Records</span>
            <span className="bezent-heading-lg">{result.totalRecords}</span>
            <span className="bezent-text-muted bezent-text-sm">Processed file rows</span>
          </Stack>
        </Card>

        <Card variant="default" padding="lg">
          <Stack gap="xs">
            <Inline justify="between" align="center">
              <span className="bezent-font-semibold">Successfully Created</span>
              <Badge variant="success">Imported</Badge>
            </Inline>
            <span className="bezent-heading-lg bezent-text-success">{result.importedRecords}</span>
            <span className="bezent-text-muted bezent-text-sm">New employee profiles in DB</span>
          </Stack>
        </Card>

        <Card variant="default" padding="lg">
          <Stack gap="xs">
            <Inline justify="between" align="center">
              <span className="bezent-font-semibold">Duplicates Skipped</span>
              <Badge variant="warning">Skipped</Badge>
            </Inline>
            <span className="bezent-heading-lg bezent-text-warning">{result.skippedRecords}</span>
            <span className="bezent-text-muted bezent-text-sm">Pre-existing employees</span>
          </Stack>
        </Card>

        <Card variant="default" padding="lg">
          <Stack gap="xs">
            <Inline justify="between" align="center">
              <span className="bezent-font-semibold">Failed Records</span>
              <Badge variant="danger">Errors</Badge>
            </Inline>
            <span className="bezent-heading-lg bezent-text-danger">{result.errorRecords}</span>
            <span className="bezent-text-muted bezent-text-sm">Unresolved format/data errors</span>
          </Stack>
        </Card>
      </Grid>

      {/* Portal Invitations */}
      {result.invitationsRequested && (
        <Card variant="default" padding="lg">
          <Stack gap="md">
            <Inline justify="between" align="center">
              <span className="bezent-font-semibold">Employee Portal Invitations</span>
              <Badge variant={invitationBadge.variant}>{invitationBadge.label}</Badge>
            </Inline>

            <Inline gap="sm" align="center" wrap>
              <Badge variant="success">{result.invitationsSent} sent</Badge>
              <Badge variant={result.invitationsFailed > 0 ? 'danger' : 'neutral'}>
                {result.invitationsFailed} failed
              </Badge>
              {result.invitationsSkipped > 0 && (
                <Badge variant="neutral">
                  {result.invitationsSkipped} not invited (Pending Activation)
                </Badge>
              )}
            </Inline>

            {result.invitationsFailed > 0 && (
              <Alert variant="warning" title="Some invitations were not delivered">
                <Stack gap="xs">
                  <span>
                    These employees were imported, but did not receive a portal invitation:
                  </span>
                  {shownFailures.map((failure) => (
                    <span key={failure.employeeId} className="bezent-text-sm">
                      {failure.employeeNumber} · {failure.workEmail} — {failure.reason}
                    </span>
                  ))}
                  {hiddenFailureCount > 0 && (
                    <span className="bezent-text-sm bezent-text-muted">
                      and {hiddenFailureCount} more
                    </span>
                  )}
                </Stack>
              </Alert>
            )}

            {result.invitationsSkipped > 0 && (
              <span className="bezent-text-muted bezent-text-sm">
                Employees imported as Pending Activation cannot sign in yet, so they were not
                invited.
              </span>
            )}
          </Stack>
        </Card>
      )}

      {/* Actions */}
      <Card variant="default" padding="lg">
        <Stack align="center" gap="lg">
          <Inline gap="md" wrap>
            <Button variant="primary" size="lg" onClick={onNavigateDirectory}>
              <BezentIcon name="users" size={18} />
              View Employee Directory
            </Button>

            {hasIssues && (
              <Button
                variant="outline"
                size="lg"
                loading={isDownloading}
                onClick={handleDownloadErrors}
              >
                <BezentIcon name="download" size={18} />
                Download Error Report (CSV)
              </Button>
            )}

            <Button variant="secondary" size="lg" onClick={onReset}>
              <BezentIcon name="add" size={18} />
              Import Another File
            </Button>

            <Button variant="ghost" size="lg" onClick={onNavigateHistory}>
              <BezentIcon name="history" size={18} />
              View Import History
            </Button>
          </Inline>
        </Stack>
      </Card>
    </Stack>
  );
};
