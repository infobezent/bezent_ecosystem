import { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Avatar,
  Badge,
  Button,
  EmptyState,
  Grid,
  Inline,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  resolveDocumentAttachmentHref,
  type EmployeeDocument,
} from '../../documents/api/documentsApi';
import { fetchEmployeeProfile, type EmployeeProfile } from '../../employees/api/employeesApi';
import {
  EMPLOYMENT_STATUS_LABELS,
  employmentStatusVariant,
  employmentTypeLabel,
  formatDate,
  getAvatarColor,
  getInitials,
} from '../../employees/model/employeeModel';
import { DetailItem } from '../../employees/components/DetailItem';
import {
  CATEGORY_LABELS,
  EXPIRY_LABELS,
  STATUS_LABELS,
  statusVariant,
} from '../../documents/model/documentModel';

export interface EmployeeFolder {
  employeeId: string;
  employeeNumber: string;
  employeeName: string;
  departmentName: string | null;
  documents: EmployeeDocument[];
  verified: number;
  needsReview: number;
  expiryIssues: number;
}

/**
 * Builds one folder per employee with stored documents, sorted by employee ID
 * (EMP-0002 before EMP-0010).
 */
export function groupDocumentsByEmployee(documents: EmployeeDocument[]): EmployeeFolder[] {
  const map = new Map<string, EmployeeFolder>();

  for (const doc of documents) {
    const key = doc.employeeId || doc.employeeNumber;
    let folder = map.get(key);
    if (!folder) {
      folder = {
        employeeId: doc.employeeId,
        employeeNumber: doc.employeeNumber,
        employeeName: doc.employeeName,
        departmentName: doc.departmentName,
        documents: [],
        verified: 0,
        needsReview: 0,
        expiryIssues: 0,
      };
      map.set(key, folder);
    }
    folder.documents.push(doc);
    if (doc.status === 'verified') folder.verified += 1;
    if (doc.status === 'pending' || doc.status === 'under_review') folder.needsReview += 1;
    if (doc.expiryState === 'expired' || doc.expiryState === 'expiring') folder.expiryIssues += 1;
  }

  return [...map.values()].sort((a, b) =>
    a.employeeNumber.localeCompare(b.employeeNumber, undefined, { numeric: true }),
  );
}

export interface RecordsFolderViewProps {
  status: 'loading' | 'error' | 'ready';
  documents: EmployeeDocument[];
  error?: string | null;
  filtered?: boolean;
  openFolderId: string | null;
  onOpenFolder: (employeeId: string | null) => void;
  onRetry: () => void;
  onView: (documentId: string) => void;
  onEdit?: (documentId: string) => void;
  onAddForEmployee?: (employeeId: string) => void;
  onOpenEmployee: (employeeId: string) => void;
  onEditEmployee?: (employeeId: string) => void;
}

function formatLocationSummary(profile: EmployeeProfile | null): string {
  const details = profile?.personal;
  if (!details) return '—';
  const parts = [
    details.addressStreet,
    details.addressCity,
    details.addressState,
    details.addressCountry,
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : '—';
}

export function RecordsFolderView({
  status,
  documents,
  error,
  filtered,
  openFolderId,
  onOpenFolder,
  onRetry,
  onView,
  onEdit,
  onAddForEmployee,
  onOpenEmployee,
  onEditEmployee,
}: RecordsFolderViewProps) {
  const folders = useMemo(() => groupDocumentsByEmployee(documents), [documents]);

  const openFolder = openFolderId
    ? folders.find((f) => (f.employeeId || f.employeeNumber) === openFolderId)
    : undefined;

  const [profile, setProfile] = useState<EmployeeProfile | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);

  useEffect(() => {
    const empId = openFolder?.employeeId;
    if (!empId) {
      setProfile(null);
      return;
    }
    let active = true;
    setProfileLoading(true);
    fetchEmployeeProfile(empId)
      .then((data) => {
        if (active) setProfile(data);
      })
      .catch(() => {
        if (active) setProfile(null);
      })
      .finally(() => {
        if (active) setProfileLoading(false);
      });
    return () => {
      active = false;
    };
  }, [openFolder?.employeeId]);

  if (status === 'loading') {
    return (
      <div
        className="bezent-rec-folder-grid"
        aria-busy="true"
        aria-label="Loading employee folders…"
      >
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="bezent-rec-folder bezent-rec-folder--skeleton" />
        ))}
        <span className="bezent-sr-only">Loading employee folders…</span>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <Stack gap="sm" align="start">
        <Alert variant="error" title="Employee records could not be loaded">
          {error ?? 'An unexpected error occurred while loading records.'}
        </Alert>
        <Button variant="outline" size="sm" onClick={onRetry}>
          Retry
        </Button>
      </Stack>
    );
  }

  if (folders.length === 0) {
    return (
      <EmptyState
        size="compact"
        variant="documents"
        title={filtered ? 'No matching employee records' : 'No employee records yet'}
        description={
          filtered
            ? 'No employee records match the current search or filters. Try clearing them.'
            : 'An employee folder appears here once at least one document is uploaded for that employee.'
        }
      />
    );
  }

  // ── Inside one employee's folder ───────────────────────────────────────────
  if (openFolder) {
    const emp = profile?.employee;
    const bank = profile?.bankAccount;
    const details = profile?.personal;

    return (
      <div className="bezent-rec-open" aria-label={`Documents of ${openFolder.employeeName}`}>
        <div className="bezent-rec-open__bar">
          <nav className="bezent-rec-crumbs" aria-label="Folder path">
            <button
              type="button"
              className="bezent-rec-crumbs__link"
              onClick={() => onOpenFolder(null)}
            >
              All folders
            </button>
            <BezentIcon name="chevron_right" size={14} />
            <span className="bezent-rec-crumbs__current">
              {openFolder.employeeNumber} · {openFolder.employeeName}
            </span>
          </nav>
          <Inline gap="xs" align="center">
            <span className="bezent-records-badge">
              {openFolder.documents.length}{' '}
              {openFolder.documents.length === 1 ? 'document' : 'documents'}
            </span>
            {onAddForEmployee && (
              <Button
                variant="primary"
                size="sm"
                shape="rounded"
                onClick={() => onAddForEmployee(openFolder.employeeId)}
              >
                Add / Upload Record
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              shape="rounded"
              onClick={() => onOpenEmployee(openFolder.employeeId)}
            >
              Open profile
            </Button>
          </Inline>
        </div>

        {/* Stored individual employee record summary */}
        <section className="bezent-rec-profile-card" aria-label="Stored Employee Record">
          <div className="bezent-rec-profile-card__header">
            <div className="bezent-rec-profile-card__title-group">
              <Avatar
                initials={getInitials(openFolder.employeeName)}
                color={getAvatarColor(openFolder.employeeId || openFolder.employeeNumber)}
                size="md"
                alt={openFolder.employeeName}
              />
              <div>
                <h2 className="bezent-rec-profile-card__title">
                  {openFolder.employeeName} ({openFolder.employeeNumber})
                </h2>
                <p className="bezent-rec-profile-card__subtitle">
                  {[
                    emp?.designationName ?? null,
                    emp?.departmentName ?? openFolder.departmentName ?? 'No department',
                    emp?.locationName ?? null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
            </div>
            <Inline gap="xs" align="center">
              {emp?.employmentStatus && (
                <Badge variant={employmentStatusVariant(emp.employmentStatus)} size="sm">
                  {EMPLOYMENT_STATUS_LABELS[emp.employmentStatus] ?? emp.employmentStatus}
                </Badge>
              )}
              <Button
                variant="outline"
                size="sm"
                shape="rounded"
                onClick={() => (onEditEmployee ?? onOpenEmployee)(openFolder.employeeId)}
              >
                Update Employee Details
              </Button>
            </Inline>
          </div>

          <Grid columns={4} gap="md">
            <DetailItem label="Work Email">{emp?.email ?? '—'}</DetailItem>
            <DetailItem label="Phone">{emp?.phone ?? '—'}</DetailItem>
            <DetailItem label="Joining Date">
              {emp?.joiningDate ? formatDate(emp.joiningDate) : '—'}
            </DetailItem>
            <DetailItem label="Employment Type">
              {emp?.employmentType ? employmentTypeLabel(emp.employmentType) : '—'}
            </DetailItem>
            <DetailItem label="Reporting Manager">{emp?.reportingManagerName ?? '—'}</DetailItem>
            <DetailItem label="Date of Birth">
              {profileLoading
                ? 'Loading…'
                : details?.dateOfBirth
                  ? formatDate(details.dateOfBirth)
                  : emp?.dateOfBirth
                    ? formatDate(emp.dateOfBirth)
                    : '—'}
            </DetailItem>
            <DetailItem label="Bank Record">
              {profileLoading
                ? 'Loading…'
                : bank
                  ? `${bank.bankName} · ${bank.accountNumberMasked}`
                  : '—'}
            </DetailItem>
            <DetailItem label="Address">
              {profileLoading ? 'Loading…' : formatLocationSummary(profile)}
            </DetailItem>
          </Grid>
        </section>

        {/* Employee documents & manual entries */}
        {openFolder.documents.length === 0 ? (
          <EmptyState
            size="compact"
            variant="documents"
            title="No additional records or documents yet"
            description={`Upload compliance files or add manual record entries for ${openFolder.employeeName}.`}
            primaryAction={
              onAddForEmployee
                ? {
                    label: 'Add / Upload Record',
                    onClick: () => onAddForEmployee(openFolder.employeeId),
                  }
                : undefined
            }
          />
        ) : (
          <Table hoverable aria-label={`Documents of ${openFolder.employeeName}`}>
            <TableHead>
              <TableRow>
                <TableHeaderCell>Document / Record</TableHeaderCell>
                <TableHeaderCell>Category</TableHeaderCell>
                <TableHeaderCell>Uploaded</TableHeaderCell>
                <TableHeaderCell>Expiry</TableHeaderCell>
                <TableHeaderCell>Status</TableHeaderCell>
                <TableHeaderCell>Actions</TableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {openFolder.documents.map((doc) => (
                <TableRow key={doc.id}>
                  <TableCell>
                    <div className="bezent-table-cell--avatar-meta">
                      <Avatar
                        icon={<BezentIcon name="documents" size={16} />}
                        size="sm"
                        color="default"
                        alt={doc.documentName}
                      />
                      <div className="bezent-table-meta-group">
                        <button
                          type="button"
                          className="bezent-table-meta-title"
                          onClick={() => onView(doc.id)}
                          aria-label={`View document ${doc.documentName}`}
                        >
                          {doc.documentName}
                        </button>
                        {doc.documentNumber ? (
                          <span className="bezent-table-meta-subtitle font-mono">
                            Ref: {doc.documentNumber}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>{CATEGORY_LABELS[doc.category] ?? doc.category}</TableCell>
                  <TableCell>{formatDate(doc.createdAt)}</TableCell>
                  <TableCell>
                    {doc.expiryDate ? (
                      <Inline gap="xs" align="center">
                        <span>{formatDate(doc.expiryDate)}</span>
                        {doc.expiryState === 'expired' || doc.expiryState === 'expiring' ? (
                          <Badge
                            variant={doc.expiryState === 'expired' ? 'danger' : 'warning'}
                            size="sm"
                          >
                            {EXPIRY_LABELS[doc.expiryState]}
                          </Badge>
                        ) : null}
                      </Inline>
                    ) : (
                      '—'
                    )}
                  </TableCell>
                  <TableCell>
                    <span
                      className={`bezent-status-pill bezent-status-pill--${statusVariant(doc.status)}`}
                    >
                      <span className="bezent-status-pill__dot" aria-hidden="true" />
                      <span>{STATUS_LABELS[doc.status] ?? doc.status}</span>
                    </span>
                  </TableCell>
                  <TableCell>
                    <Inline gap="xs" align="center">
                      <Button
                        variant="text"
                        size="sm"
                        onClick={() => onView(doc.id)}
                        aria-label={`View record details for ${doc.documentName}`}
                      >
                        View
                      </Button>
                      {onEdit && (
                        <Button
                          variant="text"
                          size="sm"
                          onClick={() => onEdit(doc.id)}
                          aria-label={`Edit record ${doc.documentName}`}
                        >
                          Edit
                        </Button>
                      )}
                      {doc.fileAvailable && resolveDocumentAttachmentHref(doc.attachmentUrl) && (
                        <a
                          href={resolveDocumentAttachmentHref(doc.attachmentUrl)!}
                          download={doc.attachmentName ?? doc.documentName}
                          className="bezent-rec-attachment__link"
                          aria-label={`Download ${doc.attachmentName ?? doc.documentName}`}
                        >
                          Download
                        </a>
                      )}
                    </Inline>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
    );
  }

  // ── Folder grid: one folder per employee, in employee ID order ────────────
  return (
    <div className="bezent-rec-folder-grid" role="list" aria-label="Employee record folders">
      {folders.map((folder) => {
        const key = folder.employeeId || folder.employeeNumber;
        return (
          <button
            key={key}
            type="button"
            role="listitem"
            className="bezent-rec-folder"
            onClick={() => onOpenFolder(key)}
            aria-label={`Open folder ${folder.employeeNumber} ${folder.employeeName}, ${folder.documents.length} documents`}
          >
            <span className="bezent-rec-folder__icon" aria-hidden="true">
              <BezentIcon name="folder" size={26} />
            </span>
            <span className="bezent-rec-folder__text">
              <span className="bezent-rec-folder__id">{folder.employeeNumber}</span>
              <span className="bezent-rec-folder__name" title={folder.employeeName}>
                {folder.employeeName}
              </span>
              <span className="bezent-rec-folder__meta">
                {folder.departmentName ?? 'No department'} · {folder.documents.length}{' '}
                {folder.documents.length === 1 ? 'document' : 'documents'}
              </span>
            </span>
            <span className="bezent-rec-folder__chips">
              {folder.verified > 0 && (
                <span className="bezent-status-pill bezent-status-pill--success">
                  <span className="bezent-status-pill__dot" aria-hidden="true" />
                  {folder.verified} verified
                </span>
              )}
              {folder.needsReview > 0 && (
                <span className="bezent-status-pill bezent-status-pill--info">
                  <span className="bezent-status-pill__dot" aria-hidden="true" />
                  {folder.needsReview} in review
                </span>
              )}
              {folder.expiryIssues > 0 && (
                <span className="bezent-status-pill bezent-status-pill--warning">
                  <span className="bezent-status-pill__dot" aria-hidden="true" />
                  {folder.expiryIssues} expiring
                </span>
              )}
            </span>
            <span className="bezent-rec-folder__avatar" aria-hidden="true">
              <Avatar
                initials={getInitials(folder.employeeName)}
                color={getAvatarColor(folder.employeeId || folder.employeeNumber)}
                size="sm"
                alt={folder.employeeName}
              />
            </span>
          </button>
        );
      })}
    </div>
  );
}
