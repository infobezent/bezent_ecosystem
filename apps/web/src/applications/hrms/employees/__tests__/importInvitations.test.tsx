import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { ImportStepResults } from '../components/import/ImportStepResults';
import { ImportStepValidationPreview } from '../components/import/ImportStepValidationPreview';
import type { ProcessImportResult, ValidationSummary } from '../api/employeeImportApi';

/** Static markup without React's text-node separators, for plain-text assertions. */
function renderText(node: React.ReactElement): string {
  return renderToStaticMarkup(node).replace(/<!-- -->/g, '');
}

const baseResult: ProcessImportResult = {
  importId: 'imp_1',
  totalRecords: 3,
  importedRecords: 3,
  skippedRecords: 0,
  errorRecords: 0,
  status: 'completed',
  message: 'Successfully processed import.',
  invitationsRequested: false,
  invitationsSent: 0,
  invitationsFailed: 0,
  invitationsSkipped: 0,
  invitationFailures: [],
};

const renderResults = (result: ProcessImportResult) =>
  renderText(
    <ImportStepResults
      result={result}
      onReset={vi.fn()}
      onNavigateDirectory={vi.fn()}
      onNavigateHistory={vi.fn()}
    />,
  );

const baseSummary: ValidationSummary = {
  id: 'imp_1',
  fileName: 'employees.csv',
  fileFormat: 'csv',
  fileSize: 120,
  totalRecords: 1,
  validRecords: 1,
  errorRecords: 0,
  duplicateRecords: 0,
  status: 'validated',
  options: { skipDuplicates: true, sendInvitations: false, autoGenerateId: true },
  rows: [],
};

const renderPreview = (summary: ValidationSummary) =>
  renderText(
    <ImportStepValidationPreview
      summary={summary}
      onReplaceFile={vi.fn()}
      onConfirmImport={vi.fn()}
      isProcessing={false}
    />,
  );

describe('Employee import portal invitations UI', () => {
  it('hides the invitation summary when invitations were not requested', () => {
    const html = renderResults(baseResult);
    expect(html).not.toContain('Employee Portal Invitations');
  });

  it('shows sent, failed and skipped invitation counts', () => {
    const html = renderResults({
      ...baseResult,
      invitationsRequested: true,
      invitationsSent: 1,
      invitationsFailed: 1,
      invitationsSkipped: 1,
      invitationFailures: [
        {
          employeeId: 'emp_2',
          employeeNumber: 'EMP-102',
          workEmail: 'bala@example.com',
          stage: 'email',
          reason: 'Invitation email could not be delivered.',
        },
      ],
    });

    expect(html).toContain('Employee Portal Invitations');
    expect(html).toContain('Partially Sent');
    expect(html).toContain('1 sent');
    expect(html).toContain('1 failed');
    expect(html).toContain('1 not invited (Pending Activation)');
    expect(html).toContain('Some invitations were not delivered');
    expect(html).toContain('EMP-102');
    expect(html).toContain('bala@example.com');
    expect(html).toContain('Invitation email could not be delivered.');
  });

  it('caps the listed invitation failures', () => {
    const failures = Array.from({ length: 12 }, (_, i) => ({
      employeeId: `emp_${i}`,
      employeeNumber: `EMP-${i}`,
      workEmail: `e${i}@example.com`,
      stage: 'provisioning' as const,
      reason: 'Portal account could not be created.',
    }));
    const html = renderResults({
      ...baseResult,
      invitationsRequested: true,
      invitationsFailed: 12,
      invitationFailures: failures,
    });

    expect(html).toContain('Not Sent');
    expect(html).toContain('e9@example.com');
    expect(html).not.toContain('e10@example.com');
    expect(html).toContain('and 2 more');
  });

  it('tells HR in the preview whether invitations will be sent', () => {
    expect(renderPreview(baseSummary)).toContain('Portal invitations are off');

    const on = renderPreview({
      ...baseSummary,
      options: { ...baseSummary.options, sendInvitations: true },
    });
    expect(on).toContain('Portal invitations will be sent');
    expect(on).toContain('Pending Activation');
  });
});
