import { useEffect, useState, type ChangeEvent } from 'react';
import {
  Alert,
  Badge,
  Button,
  Inline,
  Modal,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../../design-system/components';
import { fetchAllEmployees } from '../api/fetchAllEmployees';
import { leaveOperationsApi } from '../api/leaveOperationsApi';
import {
  BALANCE_CSV_HEADER,
  parseBalanceCsv,
  type BalanceCsvLookup,
  type BalanceCsvRow,
} from './balanceCsv';

/** Mirrors the server's per-adjustment limit; the server still enforces it. */
const MAX_DAYS = 365;

export interface BalanceImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called after a run that applied at least one row. */
  onImported: (applied: number) => void;
  leaveTypes: BalanceCsvLookup['leaveTypes'];
  /** A date inside the leave year being adjusted; today's year when omitted. */
  effectiveDate?: string;
}

export function BalanceImportModal({
  isOpen,
  onClose,
  onImported,
  leaveTypes,
  effectiveDate,
}: BalanceImportModalProps) {
  const [rows, setRows] = useState<BalanceCsvRow[]>([]);
  /** Outcome per file line once a run has started: null is success, text is the failure. */
  const [results, setResults] = useState<Record<number, string | null>>({});
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setRows([]);
    setResults({});
    setError(null);
  }, [isOpen]);

  const read = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setRows([]);
    setResults({});
    setError(null);
    try {
      const [text, everyone] = await Promise.all([file.text(), fetchAllEmployees()]);
      setRows(
        parseBalanceCsv(text, {
          employees: everyone.map((e) => ({
            id: e.id,
            employeeNumber: e.employeeNumber ?? '',
            name: `${e.firstName} ${e.lastName ?? ''}`.trim(),
          })),
          leaveTypes,
          maxDays: MAX_DAYS,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read the file');
    }
  };

  const ready = rows.filter((r) => !r.error);
  const started = Object.keys(results).length > 0;

  const apply = async () => {
    setRunning(true);
    let applied = 0;
    // One at a time: each row is its own ledger entry and can fail on its own.
    for (const row of ready) {
      let failure: string | null = null;
      try {
        await leaveOperationsApi.adjustBalance({
          employeeId: row.employeeId!,
          leaveTypeId: row.leaveTypeId!,
          direction: row.days > 0 ? 'credit' : 'debit',
          days: Math.abs(row.days),
          reason: row.reason,
          ...(effectiveDate ? { effectiveDate } : {}),
        });
        applied++;
      } catch (err) {
        failure = err instanceof Error ? err.message : 'Failed';
      }
      setResults((current) => ({ ...current, [row.line]: failure }));
    }
    setRunning(false);
    if (applied > 0) onImported(applied);
  };

  const status = (row: BalanceCsvRow) => {
    if (row.error) return <Badge variant="danger">{row.error}</Badge>;
    const result = results[row.line];
    if (result === undefined) return <Badge variant="neutral">Ready</Badge>;
    return result === null ? (
      <Badge variant="success">Applied</Badge>
    ) : (
      <Badge variant="danger">{result}</Badge>
    );
  };

  return (
    <Modal
      isOpen={isOpen}
      // Closing mid-run would hide which rows were already applied.
      onClose={running ? () => {} : onClose}
      size="xl"
      title="Upload Balance Adjustments"
      description="Each row is added to the current balance, recorded in the ledger and notified to the employee. Uploading the same file twice applies it twice."
      footer={
        <Inline justify="end" gap="sm">
          <Button variant="secondary" type="button" onClick={onClose} disabled={running}>
            {started ? 'Close' : 'Cancel'}
          </Button>
          <Button
            variant="primary"
            type="button"
            disabled={ready.length === 0 || running || started}
            onClick={() => void apply()}
          >
            {running ? 'Applying...' : `Apply ${ready.length} row(s)`}
          </Button>
        </Inline>
      }
    >
      <Stack gap="md">
        <Alert variant="info" title="CSV format">
          First line: {BALANCE_CSV_HEADER}. Use a negative number of days to deduct.
        </Alert>
        <input
          type="file"
          accept=".csv,text/csv"
          aria-label="Choose CSV file"
          disabled={running}
          onChange={(e) => void read(e)}
        />
        {error && <Alert variant="error">{error}</Alert>}
        {rows.length > 0 && (
          <Table>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Line</TableHeaderCell>
                <TableHeaderCell>Employee</TableHeaderCell>
                <TableHeaderCell>Type</TableHeaderCell>
                <TableHeaderCell>Days</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.line}>
                  <TableCell>{row.line}</TableCell>
                  <TableCell>
                    {row.employeeName} ({row.employeeNumber})
                  </TableCell>
                  <TableCell>{row.leaveTypeCode}</TableCell>
                  <TableCell>{Number.isFinite(row.days) ? row.days : '—'}</TableCell>
                  <TableCell>{status(row)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Stack>
    </Modal>
  );
}
