import { useRef, useState } from 'react';
import {
  Alert,
  Actions,
  Badge,
  Button,
  Modal,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../../design-system/components';
import { createNewHire, type EmploymentType, type OrganizationMasters } from '../api/onboardingApi';

interface ParsedImportRow {
  rowNumber: number;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  departmentName: string;
  designationName: string;
  locationName: string;
  joiningDate: string;
  employmentType: EmploymentType;
  departmentId: string;
  designationId: string;
  locationId: string;
  error?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const VALID_EMP_TYPES: EmploymentType[] = ['full_time', 'part_time', 'contract', 'intern'];

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export interface OnboardingBulkImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  masters: OrganizationMasters | null;
  existingEmails: Set<string>;
  onImported: () => void;
}

export function OnboardingBulkImportModal({
  isOpen,
  onClose,
  masters,
  existingEmails,
  onImported,
}: OnboardingBulkImportModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState('');
  const [rows, setRows] = useState<ParsedImportRow[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState<string | null>(null);

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setParseError(null);
    setImportSummary(null);

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setParseError('Please upload a valid .csv file.');
      return;
    }

    setFileName(file.name);
    const text = await file.text();
    const lines = text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 2) {
      setParseError('CSV file must include a header row and at least one candidate record.');
      setRows([]);
      return;
    }

    const headers = parseCsvLine(lines[0]!).map((h) => h.toLowerCase().replace(/\s+/g, ''));
    const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));

    const firstIdx = idx(['firstname', 'first_name']);
    const lastIdx = idx(['lastname', 'last_name']);
    const emailIdx = idx(['email', 'officialemail', 'workemail']);
    const phoneIdx = idx(['phone', 'mobile']);
    const deptIdx = idx(['department', 'departmentname']);
    const desigIdx = idx(['designation', 'designationname', 'role']);
    const locIdx = idx(['location', 'worklocation', 'locationname']);
    const joinIdx = idx(['joiningdate', 'dateofjoining', 'joineddate']);
    const typeIdx = idx(['employmenttype', 'employment']);

    if (firstIdx === -1 || emailIdx === -1 || joinIdx === -1) {
      setParseError(
        'CSV header must include at least: firstName, email, joiningDate (and department, designation).',
      );
      setRows([]);
      return;
    }

    const seenEmails = new Set<string>();
    const parsed: ParsedImportRow[] = [];

    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvLine(lines[i]!);
      const firstName = cols[firstIdx] ?? '';
      const lastName = lastIdx >= 0 ? (cols[lastIdx] ?? '') : '';
      const email = (cols[emailIdx] ?? '').toLowerCase();
      const phone = phoneIdx >= 0 ? (cols[phoneIdx] ?? '') : '';
      const departmentName = deptIdx >= 0 ? (cols[deptIdx] ?? '') : '';
      const designationName = desigIdx >= 0 ? (cols[desigIdx] ?? '') : '';
      const locationName = locIdx >= 0 ? (cols[locIdx] ?? '') : '';
      const joiningDate = cols[joinIdx] ?? '';
      const rawType = (typeIdx >= 0 ? (cols[typeIdx] ?? '') : 'full_time')
        .toLowerCase()
        .replace(/\s+/g, '_') as EmploymentType;
      const employmentType = VALID_EMP_TYPES.includes(rawType) ? rawType : 'full_time';

      const deptMatch = masters?.departments.find(
        (d) =>
          d.name.toLowerCase() === departmentName.toLowerCase() ||
          d.code.toLowerCase() === departmentName.toLowerCase(),
      );
      const desigMatch = masters?.designations.find(
        (d) =>
          d.name.toLowerCase() === designationName.toLowerCase() ||
          d.code.toLowerCase() === designationName.toLowerCase(),
      );
      const locMatch = masters?.locations.find(
        (l) =>
          l.name.toLowerCase() === locationName.toLowerCase() ||
          l.code.toLowerCase() === locationName.toLowerCase(),
      );

      let error: string | undefined;
      if (!firstName) error = 'First name is required';
      else if (!email || !EMAIL_REGEX.test(email)) error = 'Valid email is required';
      else if (seenEmails.has(email)) error = 'Duplicate email in uploaded CSV';
      else if (existingEmails.has(email)) error = 'Email already exists in onboarding';
      else if (!DATE_REGEX.test(joiningDate)) error = 'Joining date must be YYYY-MM-DD';
      else if (!deptMatch) error = `Unknown department "${departmentName}"`;
      else if (!desigMatch) error = `Unknown designation "${designationName}"`;

      if (email) seenEmails.add(email);

      parsed.push({
        rowNumber: i + 1,
        firstName,
        lastName,
        email,
        phone,
        departmentName: deptMatch?.name ?? departmentName,
        designationName: desigMatch?.name ?? designationName,
        locationName: locMatch?.name ?? locationName,
        joiningDate,
        employmentType,
        departmentId: deptMatch?.id ?? '',
        designationId: desigMatch?.id ?? '',
        locationId: locMatch?.id ?? '',
        error,
      });
    }

    setRows(parsed);
  };

  const validRows = rows.filter((r) => !r.error);

  const handleImport = async () => {
    if (!masters?.company.id || validRows.length === 0) return;
    setImporting(true);
    let successCount = 0;
    const updatedRows = [...rows];

    for (const row of validRows) {
      try {
        await createNewHire({
          firstName: row.firstName,
          lastName: row.lastName || undefined,
          email: row.email,
          phone: row.phone || undefined,
          companyId: masters.company.id,
          departmentId: row.departmentId,
          designationId: row.designationId,
          locationId: row.locationId || undefined,
          joiningDate: row.joiningDate,
          employmentType: row.employmentType,
        });
        successCount++;
      } catch (err) {
        const target = updatedRows.find((r) => r.rowNumber === row.rowNumber);
        if (target) {
          target.error = err instanceof Error ? err.message : 'Import failed';
        }
      }
    }

    setRows(updatedRows);
    setImporting(false);
    setImportSummary(`Imported ${successCount} of ${validRows.length} valid record(s).`);
    if (successCount > 0) {
      onImported();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Bulk Onboarding Import (CSV)"
      description="Upload a CSV with columns: firstName, lastName, email, phone, department, designation, location, joiningDate (YYYY-MM-DD), employmentType."
      size="lg"
      footer={
        <Actions align="end" gap="sm">
          <Button variant="secondary" type="button" onClick={onClose} disabled={importing}>
            Close
          </Button>
          <Button
            variant="primary"
            type="button"
            disabled={importing || validRows.length === 0}
            onClick={() => {
              void handleImport();
            }}
          >
            {importing ? 'Importing…' : `Import ${validRows.length} Valid Record(s)`}
          </Button>
        </Actions>
      }
    >
      <Stack gap="md">
        {parseError && <Alert variant="danger">{parseError}</Alert>}
        {importSummary && <Alert variant="success">{importSummary}</Alert>}

        <div>
          <input
            ref={fileRef}
            type="file"
            hidden
            accept=".csv,text/csv"
            onChange={(e) => {
              void handleFileChange(e.target.files?.[0]);
            }}
          />
          <Button type="button" variant="secondary" onClick={() => fileRef.current?.click()}>
            {fileName ? `Selected: ${fileName}` : 'Choose CSV File'}
          </Button>
        </div>

        {rows.length > 0 && (
          <Table hoverable aria-label="Import Preview">
            <TableHead>
              <TableRow>
                <TableHeaderCell>Row</TableHeaderCell>
                <TableHeaderCell>New Hire</TableHeaderCell>
                <TableHeaderCell>Department</TableHeaderCell>
                <TableHeaderCell>Joining Date</TableHeaderCell>
                <TableHeaderCell>Validation</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.slice(0, 20).map((row) => (
                <TableRow key={row.rowNumber}>
                  <TableCell>{row.rowNumber}</TableCell>
                  <TableCell>
                    {row.firstName} {row.lastName} ({row.email || '—'})
                  </TableCell>
                  <TableCell>{row.departmentName || '—'}</TableCell>
                  <TableCell>{row.joiningDate || '—'}</TableCell>
                  <TableCell>
                    {row.error ? (
                      <Badge variant="danger" size="sm">
                        {row.error}
                      </Badge>
                    ) : (
                      <Badge variant="success" size="sm">
                        Ready
                      </Badge>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Stack>
    </Modal>
  );
}
