import React, { useEffect, useRef, useState } from 'react';
import {
  Card,
  Button,
  Stack,
  Inline,
  Grid,
  Badge,
  BezentIcon,
  Checkbox,
  Select,
  Alert,
  Modal,
  Table,
  TableHead,
  TableBody,
  TableRow,
  TableHeaderCell,
  TableCell,
  Divider,
} from '../../../../../design-system';
import { downloadPunchTemplate, type PunchImportOptions } from '../../api/attendanceImportApi';

interface AttendanceImportStepUploadProps {
  onFileValidated: (file: File, options?: PunchImportOptions) => void;
  isValidating: boolean;
  error?: string | null;
  onCancel?: () => void;
  nextTriggerRef?: React.MutableRefObject<(() => void) | null>;
  onCanProceedChange?: (canProceed: boolean) => void;
}

/**
 * Enterprise SVG illustration representing stacked punch cards and biometric
 * device logs with XLSX and CSV badges + download indicator matching BEZENT Employee Import.
 */
function PunchImportIllustration() {
  return (
    <svg
      width="240"
      height="145"
      viewBox="0 0 240 145"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      {/* Background shadow glow */}
      <ellipse cx="120" cy="138" rx="85" ry="7" fill="rgba(0, 0, 0, 0.04)" />

      {/* Left Card: XLSX Punch Log */}
      <g transform="translate(18, 20) rotate(-7 45 60)">
        <rect
          x="0"
          y="0"
          width="85"
          height="110"
          rx="8"
          fill="#FFFFFF"
          stroke="#E2E8F0"
          strokeWidth="1.5"
        />
        {/* Biometric badge sketch */}
        <circle cx="42.5" cy="38" r="14" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.2" />
        <path
          d="M38 38 L41 41 L47 35"
          stroke="#0D9488"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <rect x="20" y="60" width="45" height="3" rx="1.5" fill="#E2E8F0" />
        <rect x="24" y="68" width="37" height="3" rx="1.5" fill="#E2E8F0" />
        <rect x="18" y="76" width="49" height="3" rx="1.5" fill="#E2E8F0" />
        {/* XLSX Pill */}
        <rect x="22" y="85" width="41" height="16" rx="4" fill="#FFEDD5" />
        <text
          x="42.5"
          y="97"
          textAnchor="middle"
          fill="#EA580C"
          fontSize="9"
          fontWeight="700"
          fontFamily="system-ui, sans-serif"
        >
          XLSX
        </text>
      </g>

      {/* Right Card: CSV Timesheet */}
      <g transform="translate(138, 22) rotate(6 45 60)">
        <rect
          x="0"
          y="0"
          width="85"
          height="110"
          rx="8"
          fill="#FFFFFF"
          stroke="#E2E8F0"
          strokeWidth="1.5"
        />
        {/* Clock sketch */}
        <circle cx="42.5" cy="38" r="14" fill="#F8FAFC" stroke="#94A3B8" strokeWidth="1.2" />
        <path d="M42.5 30 V38 H46.5" stroke="#64748B" strokeWidth="1.3" strokeLinecap="round" />
        <rect x="20" y="60" width="45" height="3" rx="1.5" fill="#E2E8F0" />
        <rect x="24" y="68" width="37" height="3" rx="1.5" fill="#E2E8F0" />
        <rect x="18" y="76" width="49" height="3" rx="1.5" fill="#E2E8F0" />
        {/* CSV Pill */}
        <rect x="25" y="85" width="35" height="16" rx="4" fill="#DCFCE7" />
        <text
          x="42.5"
          y="97"
          textAnchor="middle"
          fill="#16A34A"
          fontSize="9"
          fontWeight="700"
          fontFamily="system-ui, sans-serif"
        >
          CSV
        </text>
      </g>

      {/* Center Card: Primary Terminal Punch Log */}
      <g transform="translate(75, 12)">
        <rect
          x="0"
          y="0"
          width="90"
          height="116"
          rx="8"
          fill="#FFFFFF"
          stroke="#CBD5E1"
          strokeWidth="1.5"
        />
        {/* Biometric Card Graphic */}
        <circle cx="45" cy="38" r="16" fill="#F0FDFA" stroke="#0D9488" strokeWidth="1.2" />
        {/* Fingerprint / Scanner wave glyph */}
        <path
          d="M40 38 Q45 33 50 38 Q45 43 40 38"
          stroke="#0D9488"
          strokeWidth="1.3"
          strokeLinecap="round"
          fill="none"
        />
        <circle cx="45" cy="38" r="3" fill="#0D9488" />
        <rect x="20" y="62" width="50" height="3" rx="1.5" fill="#E2E8F0" />
        <rect x="25" y="70" width="40" height="3" rx="1.5" fill="#E2E8F0" />
        <rect x="18" y="78" width="54" height="3" rx="1.5" fill="#E2E8F0" />
        {/* Live Pill */}
        <rect x="27" y="88" width="36" height="17" rx="4" fill="#0D9488" />
        <text
          x="45"
          y="100"
          textAnchor="middle"
          fill="#FFFFFF"
          fontSize="9"
          fontWeight="700"
          fontFamily="system-ui, sans-serif"
        >
          PUNCH
        </text>

        {/* Download circle badge */}
        <circle cx="78" cy="12" r="12" fill="#FFFFFF" stroke="#0D9488" strokeWidth="1.5" />
        <path
          d="M78 7 V15 M74 12 L78 16 L82 12"
          stroke="#0D9488"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

export const AttendanceImportStepUpload: React.FC<AttendanceImportStepUploadProps> = ({
  onFileValidated,
  isValidating,
  error,
  onCancel,
  nextTriggerRef,
  onCanProceedChange,
}) => {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [isGuidelinesOpen, setIsGuidelinesOpen] = useState(false);

  // Configuration options (matching BEZENT Employee Import)
  const [importBasedOn, setImportBasedOn] = useState<'auto' | 'employee_id' | 'device_id'>('auto');
  const [skipDuplicates, setSkipDuplicates] = useState(true);
  const [reconcileAttendance, setReconcileAttendance] = useState(true);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDownloadSample = (format: 'csv' | 'xlsx') => {
    try {
      setIsDownloading(true);
      const blob = downloadPunchTemplate(format);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `bezent-attendance-punches-template.${format === 'xlsx' ? 'xlsx' : 'csv'}`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download error:', err);
    } finally {
      setIsDownloading(false);
    }
  };

  const handleFileChange = (file: File | null) => {
    setLocalError(null);
    if (!file) return;

    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'csv' && ext !== 'xlsx' && ext !== 'xls') {
      setLocalError(
        'Unsupported file format. Please upload an official CSV or Excel (.xlsx) file.',
      );
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setLocalError('File size exceeds the maximum allowed limit of 10 MB.');
      return;
    }

    if (file.size === 0) {
      setLocalError('The uploaded file contains no data (empty file).');
      return;
    }

    setSelectedFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      handleFileChange(e.dataTransfer.files[0] ?? null);
    }
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleNext = () => {
    if (!selectedFile) {
      setLocalError('Please upload a punch log spreadsheet to continue.');
      return;
    }

    onFileValidated(selectedFile, {
      importBasedOn,
      skipDuplicates,
      reconcileAttendance,
    });
  };

  useEffect(() => {
    if (nextTriggerRef) {
      nextTriggerRef.current = handleNext;
    }
  });

  useEffect(() => {
    onCanProceedChange?.(Boolean(selectedFile));
  }, [selectedFile, onCanProceedChange]);

  const combinedError = error || localError;

  return (
    <Stack gap="md">
      {/* Top Configuration Bar (Matches Employee Import Clean Header Row) */}
      <Card variant="flat" padding="sm">
        <Stack gap="sm">
          <Grid columns={2} gap="md">
            <Select
              label="Import data for:"
              value="punches"
              disabled
              options={[{ value: 'punches', label: 'Attendance Punches & Biometric Logs' }]}
            />

            <Select
              label="Import based on:"
              value={importBasedOn}
              onChange={(e) =>
                setImportBasedOn(e.target.value as 'auto' | 'employee_id' | 'device_id')
              }
              options={[
                { value: 'auto', label: 'Auto Detect (Employee ID or Biometric Badge ID)' },
                { value: 'employee_id', label: 'Employee ID (EMP-xxxx)' },
                { value: 'device_id', label: 'Biometric Machine Terminal ID' },
              ]}
            />
          </Grid>

          <Inline gap="lg" align="center" wrap>
            <Checkbox
              label="Skip validation of duplicate punch records (recommended)"
              checked={skipDuplicates}
              onChange={(e) => setSkipDuplicates(e.target.checked)}
            />
            <Checkbox
              label="Reconcile daily attendance automatically upon import"
              checked={reconcileAttendance}
              onChange={(e) => setReconcileAttendance(e.target.checked)}
            />
          </Inline>
        </Stack>
      </Card>

      {combinedError && (
        <Alert variant="danger" dismissible onDismiss={() => setLocalError(null)}>
          {combinedError}
        </Alert>
      )}

      {/* Hero Drag & Drop Area (Zoho People Clean Central Card) */}
      <Card
        variant={isDragOver ? 'interactive' : 'flat'}
        padding="md"
        onDragOver={(e: React.DragEvent<HTMLDivElement>) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
      >
        <Stack align="center" gap="md">
          {!selectedFile ? (
            <>
              {/* Stacked Cards Illustration */}
              <PunchImportIllustration />

              <Stack align="center" gap="xs">
                <h4 className="bezent-heading-sm">Drag and drop attachment here</h4>
                <p className="bezent-text-secondary bezent-text-sm">
                  [only xls, xlsx and csv formats are supported]
                </p>
              </Stack>

              <Button
                variant="primary"
                size="md"
                shape="rounded"
                onClick={() => fileInputRef.current?.click()}
              >
                <BezentIcon name="upload" size={16} />
                Upload File
              </Button>

              <Stack align="center" gap="xs">
                <span className="bezent-text-muted bezent-text-xs">
                  Maximum upload file size is 10 MB (up to 5,000 punch rows).
                </span>

                <Inline gap="sm" align="center">
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isDownloading}
                    onClick={() => handleDownloadSample('xlsx')}
                  >
                    <BezentIcon name="download" size={14} />
                    Download sample template
                  </Button>
                  <span className="bezent-text-muted">•</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={isDownloading}
                    onClick={() => handleDownloadSample('csv')}
                  >
                    CSV format
                  </Button>
                  <span className="bezent-text-muted">•</span>
                  <Button variant="ghost" size="sm" onClick={() => setIsGuidelinesOpen(true)}>
                    <BezentIcon name="documents" size={14} />
                    View instructions & guidelines
                  </Button>
                </Inline>
              </Stack>
            </>
          ) : (
            /* Selected File State */
            <Stack align="center" gap="md">
              <BezentIcon name="documents" size={48} />
              <Stack align="center" gap="none">
                <h4 className="bezent-heading-sm">{selectedFile.name}</h4>
                <p className="bezent-text-secondary bezent-text-sm">
                  {formatFileSize(selectedFile.size)} •{' '}
                  {selectedFile.name.endsWith('.csv') ? 'CSV Document' : 'Excel Workbook'}
                </p>
              </Stack>

              <Badge variant="success">File Ready for Validation</Badge>

              <Inline gap="sm">
                <Button
                  variant="outline"
                  size="sm"
                  shape="rounded"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <BezentIcon name="edit" size={14} />
                  Replace File
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedFile(null);
                    setLocalError(null);
                    if (fileInputRef.current) fileInputRef.current.value = '';
                  }}
                >
                  <BezentIcon name="trash" size={14} />
                  Remove
                </Button>
              </Inline>
            </Stack>
          )}

          {/* Hidden File Input */}
          <input
            ref={fileInputRef}
            type="file"
            hidden
            accept=".csv, .xlsx, .xls"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                handleFileChange(e.target.files[0] ?? null);
              }
            }}
          />
        </Stack>
      </Card>

      {/* Fallback Action Bar only when not hosted in Modal sticky footer */}
      {!nextTriggerRef && (
        <Card variant="flat" padding="sm">
          <Inline justify="between" align="center">
            <Button variant="outline" onClick={onCancel}>
              Cancel
            </Button>

            <Button
              variant="primary"
              size="md"
              shape="rounded"
              disabled={!selectedFile || isValidating}
              onClick={handleNext}
            >
              {isValidating ? (
                <Inline gap="xs" align="center">
                  <BezentIcon name="loader" size={16} />
                  <span>Validating File...</span>
                </Inline>
              ) : (
                'Next'
              )}
            </Button>
          </Inline>
        </Card>
      )}

      {/* Template Reference Guidelines Modal */}
      <Modal
        isOpen={isGuidelinesOpen}
        onClose={() => setIsGuidelinesOpen(false)}
        title="BEZENT Punch Log Import Reference & Guidelines"
        description="Official column definitions, mandatory rules, and accepted timestamp formats."
        size="lg"
        footer={
          <Inline justify="between" align="center">
            <Inline gap="xs">
              <Button
                variant="outline"
                size="sm"
                disabled={isDownloading}
                onClick={() => handleDownloadSample('xlsx')}
              >
                <BezentIcon name="download" size={14} />
                Download XLSX
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={isDownloading}
                onClick={() => handleDownloadSample('csv')}
              >
                Download CSV
              </Button>
            </Inline>
            <Button variant="primary" size="sm" onClick={() => setIsGuidelinesOpen(false)}>
              Got it
            </Button>
          </Inline>
        }
      >
        <Stack gap="lg">
          <Stack gap="xs">
            <h4 className="bezent-heading-xs">Required Punch Columns</h4>
            <p className="bezent-text-secondary bezent-text-sm">
              Each row in your file represents a single biometric punch entry:
            </p>
          </Stack>

          <Table hoverable compact>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Column Name</TableHeaderCell>
                <TableHeaderCell>Required?</TableHeaderCell>
                <TableHeaderCell>Accepted Values & Format</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              <TableRow>
                <TableCell>
                  <code>employee_id</code>
                </TableCell>
                <TableCell>
                  <Badge variant="danger">Mandatory</Badge>
                </TableCell>
                <TableCell>
                  Company employee number (e.g. <code>EMP-0001</code>) or Biometric Badge ID.
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell>
                  <code>punch_time</code>
                </TableCell>
                <TableCell>
                  <Badge variant="danger">Mandatory</Badge>
                </TableCell>
                <TableCell>
                  Standard timestamp: <code>YYYY-MM-DD HH:mm:ss</code> (e.g.{' '}
                  <code>2026-11-25 09:00:00</code>).
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell>
                  <code>punch_type</code>
                </TableCell>
                <TableCell>
                  <Badge variant="danger">Mandatory</Badge>
                </TableCell>
                <TableCell>
                  Direction: <code>IN</code> (entry) or <code>OUT</code> (exit). Also accepts{' '}
                  <code>CHECK_IN</code> / <code>CHECK_OUT</code>.
                </TableCell>
              </TableRow>
              <TableRow>
                <TableCell>
                  <code>device_id</code>
                </TableCell>
                <TableCell>
                  <Badge variant="neutral">Optional</Badge>
                </TableCell>
                <TableCell>
                  Terminal identifier or location (e.g. <code>MAIN-GATE-01</code>,{' '}
                  <code>LOBBY-BIO</code>).
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>

          <Divider />

          <Stack gap="xs">
            <h4 className="bezent-heading-xs">Validation & Reconciliation Notes</h4>
            <p className="bezent-text-secondary bezent-text-sm">
              • <strong>Duplicate Suppression:</strong> Identical punches for the same employee,
              timestamp, and direction are automatically detected and skipped.
            </p>
            <p className="bezent-text-secondary bezent-text-sm">
              • <strong>Daily Attendance Calculation:</strong> Upon successful import, BEZENT
              automatically re-derives workday status (Present, Late, Half-day) without modifying
              manually finalized or payroll-locked summaries.
            </p>
          </Stack>
        </Stack>
      </Modal>
    </Stack>
  );
};
