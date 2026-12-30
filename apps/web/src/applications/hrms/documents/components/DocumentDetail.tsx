import { useEffect, useState } from 'react';
import {
  Actions,
  Alert,
  Badge,
  Button,
  Grid,
  Input,
  LoadingState,
  LocaleDatePicker,
  Modal,
  Select,
  Stack,
} from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  fetchDocument,
  resolveDocumentAttachmentHref,
  updateDocument,
  type DocumentCategory,
  type DocumentStatus,
  type EmployeeDocument,
  type UpdateEmployeeDocumentInput,
} from '../api/documentsApi';
import { formatDate } from '../../employees/model/employeeModel';
import { DetailItem } from '../../employees/components/DetailItem';
import {
  CATEGORY_LABELS,
  EXPIRY_LABELS,
  STATUS_LABELS,
  statusVariant,
} from '../model/documentModel';
import {
  DocumentAttachmentField,
  formatFileSize,
  type SelectedDocumentAttachment,
} from './DocumentAttachmentField';

/** Document metadata and stored file attachment viewer. */
export function DocumentDetail({ document }: { document: EmployeeDocument }) {
  const fileHref = resolveDocumentAttachmentHref(document.attachmentUrl);
  const hasFile = document.fileAvailable && Boolean(fileHref);
  const isImage = Boolean(document.attachmentMimeType?.startsWith('image/'));
  const formattedSize = formatFileSize(document.attachmentSizeBytes);

  return (
    <Stack gap="lg">
      {hasFile && fileHref ? (
        <div className="bezent-rec-attachment">
          <div className="bezent-rec-attachment__header">
            <div className="bezent-rec-upload__file-info">
              <span className="bezent-rec-upload__icon-badge" aria-hidden="true">
                <BezentIcon name="documents" size={18} />
              </span>
              <div className="bezent-rec-upload__file-meta">
                <span className="bezent-rec-upload__file-name">
                  {document.attachmentName ?? document.documentName}
                </span>
                <span className="bezent-rec-upload__file-size">
                  {[document.attachmentMimeType, formattedSize].filter(Boolean).join(' · ')}
                </span>
              </div>
            </div>
            <div className="bezent-rec-attachment__actions">
              <a
                href={fileHref}
                target="_blank"
                rel="noopener noreferrer"
                className="bezent-rec-attachment__link"
              >
                <BezentIcon name="open_in_new" size={16} />
                <span>Preview</span>
              </a>
              <a
                href={fileHref}
                download={document.attachmentName ?? document.documentName}
                className="bezent-rec-attachment__link"
              >
                <BezentIcon name="download" size={16} />
                <span>Download</span>
              </a>
            </div>
          </div>
          {isImage && (
            <div className="bezent-rec-attachment__preview">
              <img
                src={fileHref}
                alt={document.attachmentName ?? document.documentName}
                className="bezent-rec-attachment__preview-img"
              />
            </div>
          )}
        </div>
      ) : (
        <Alert variant="info" title="No file stored">
          No file was uploaded with this record. This entry holds the document details and
          verification status only.
        </Alert>
      )}
      <Grid columns={2} gap="md">
        <DetailItem label="Employee">{`${document.employeeName} (${document.employeeNumber})`}</DetailItem>
        <DetailItem label="Department">{document.departmentName ?? '—'}</DetailItem>
        <DetailItem label="Document">{document.documentName}</DetailItem>
        <DetailItem label="Category">{CATEGORY_LABELS[document.category]}</DetailItem>
        <DetailItem label="Document Number">{document.documentNumber ?? '—'}</DetailItem>
        <DetailItem label="Status">
          <Badge variant={statusVariant(document.status)} size="sm">
            {STATUS_LABELS[document.status]}
          </Badge>
        </DetailItem>
        <DetailItem label="Expiry Date">
          {document.expiryDate ? formatDate(document.expiryDate) : 'No expiry'}
          {document.expiryState === 'expired' || document.expiryState === 'expiring'
            ? ` · ${EXPIRY_LABELS[document.expiryState]}`
            : ''}
        </DetailItem>
        <DetailItem label="Last Updated">{formatDate(document.updatedAt)}</DetailItem>
      </Grid>
      {document.verificationRemarks && (
        <DetailItem label="Verification Remarks">{document.verificationRemarks}</DetailItem>
      )}
    </Stack>
  );
}

export interface DocumentDetailModalProps {
  documentId: string | null;
  initialMode?: 'view' | 'edit';
  onUpdated?: (updated: EmployeeDocument) => void;
  onClose: () => void;
}

export function DocumentDetailModal({
  documentId,
  initialMode = 'view',
  onUpdated,
  onClose,
}: DocumentDetailModalProps) {
  const [document, setDocument] = useState<EmployeeDocument | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isEditing, setIsEditing] = useState(initialMode === 'edit');

  // Edit form fields
  const [category, setCategory] = useState<DocumentCategory>('personal_identity');
  const [documentName, setDocumentName] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [status, setStatus] = useState<DocumentStatus>('pending');
  const [verificationRemarks, setVerificationRemarks] = useState('');
  const [attachment, setAttachment] = useState<SelectedDocumentAttachment | null>(null);
  const [removeExisting, setRemoveExisting] = useState(false);
  const [attachmentError, setAttachmentError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const hydrateEditFields = (doc: EmployeeDocument) => {
    setCategory(doc.category);
    setDocumentName(doc.documentName);
    setDocumentNumber(doc.documentNumber ?? '');
    setExpiryDate(doc.expiryDate ?? '');
    setStatus(doc.status);
    setVerificationRemarks(doc.verificationRemarks ?? '');
    setAttachment(null);
    setRemoveExisting(false);
    setAttachmentError(null);
    setSaveError(null);
  };

  useEffect(() => {
    if (!documentId) return;
    let active = true;
    setDocument(null);
    setError(null);
    setSaveError(null);
    setIsEditing(initialMode === 'edit');
    fetchDocument(documentId)
      .then((data) => {
        if (!active) return;
        setDocument(data);
        hydrateEditFields(data);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load document');
      });
    return () => {
      active = false;
    };
  }, [documentId, initialMode]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!document) return;
    if (!documentName.trim()) {
      setSaveError('Document name is required.');
      return;
    }
    if (!document.fileAvailable && !attachment) {
      setSaveError(
        'Please upload a document file. Every record must include an uploaded document.',
      );
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const payload: UpdateEmployeeDocumentInput = {
        category,
        documentName: documentName.trim(),
        documentNumber: documentNumber.trim() || null,
        expiryDate: expiryDate.trim() || null,
        status,
        verificationRemarks: verificationRemarks.trim() || null,
        ...(attachment
          ? {
              attachment: {
                fileName: attachment.fileName,
                mimeType: attachment.mimeType,
                dataBase64: attachment.dataBase64,
              },
            }
          : removeExisting
            ? { removeAttachment: true }
            : {}),
      };

      const updated = await updateDocument(document.id, payload);
      setDocument(updated);
      hydrateEditFields(updated);
      setIsEditing(false);
      onUpdated?.(updated);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to update document');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={documentId !== null}
      onClose={onClose}
      size="lg"
      title={
        document
          ? isEditing
            ? `Update · ${document.documentName}`
            : document.documentName
          : 'Document'
      }
      footer={
        isEditing && document ? (
          <Actions align="end">
            <Button
              variant="secondary"
              onClick={() => {
                hydrateEditFields(document);
                setIsEditing(false);
              }}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button variant="primary" onClick={handleSave} disabled={saving}>
              {saving ? 'Saving…' : 'Save Changes'}
            </Button>
          </Actions>
        ) : (
          <Actions align="end">
            {document && (
              <Button
                variant="outline"
                onClick={() => {
                  hydrateEditFields(document);
                  setIsEditing(true);
                }}
              >
                Edit Record
              </Button>
            )}
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </Actions>
        )
      }
    >
      {error ? (
        <Alert variant="error" title="The document could not be loaded">
          {error}
        </Alert>
      ) : !document ? (
        <LoadingState label="Loading document…" minHeight="sm" />
      ) : isEditing ? (
        <form onSubmit={handleSave}>
          <Stack gap="md">
            {saveError && (
              <Alert variant="error" title="Update Failed">
                {saveError}
              </Alert>
            )}

            <Grid columns={2} gap="md">
              <DetailItem label="Employee">{`${document.employeeName} (${document.employeeNumber})`}</DetailItem>
              <DetailItem label="Department">{document.departmentName ?? '—'}</DetailItem>
            </Grid>

            <Grid columns={2} gap="md">
              <Stack gap="xs">
                <label htmlFor="edit-doc-category" className="bezent-filter-label">
                  Record Category
                </label>
                <Select
                  id="edit-doc-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as DocumentCategory)}
                  options={(Object.keys(CATEGORY_LABELS) as DocumentCategory[]).map((cat) => ({
                    value: cat,
                    label: CATEGORY_LABELS[cat],
                  }))}
                />
              </Stack>

              <Stack gap="xs">
                <label htmlFor="edit-doc-status" className="bezent-filter-label">
                  Verification Status
                </label>
                <Select
                  id="edit-doc-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as DocumentStatus)}
                  options={(Object.keys(STATUS_LABELS) as DocumentStatus[]).map((st) => ({
                    value: st,
                    label: STATUS_LABELS[st],
                  }))}
                />
              </Stack>
            </Grid>

            <Stack gap="xs">
              <label htmlFor="edit-doc-name" className="bezent-filter-label">
                Document / Record Name{' '}
                <span className="bezent-label__required" aria-hidden="true">
                  *
                </span>
              </label>
              <Input
                id="edit-doc-name"
                value={documentName}
                onChange={(e) => setDocumentName(e.target.value)}
                required
              />
            </Stack>

            <Grid columns={2} gap="md">
              <Stack gap="xs">
                <label htmlFor="edit-doc-number" className="bezent-filter-label">
                  Document Number / Ref
                </label>
                <Input
                  id="edit-doc-number"
                  value={documentNumber}
                  onChange={(e) => setDocumentNumber(e.target.value)}
                />
              </Stack>

              <Stack gap="xs">
                <LocaleDatePicker
                  id="edit-doc-expiry"
                  label="Expiry Date"
                  value={expiryDate}
                  onChange={(val) => setExpiryDate(val)}
                />
              </Stack>
            </Grid>

            <Stack gap="xs">
              <label htmlFor="edit-doc-remarks" className="bezent-filter-label">
                Verification Remarks / Notes
              </label>
              <Input
                id="edit-doc-remarks"
                placeholder="Add compliance notes or verification remarks"
                value={verificationRemarks}
                onChange={(e) => setVerificationRemarks(e.target.value)}
              />
            </Stack>

            <DocumentAttachmentField
              id="edit-doc-file"
              label="Document File"
              required
              selectedAttachment={attachment}
              existingFileName={document.attachmentName}
              existingFileSizeBytes={document.attachmentSizeBytes}
              removedExisting={removeExisting}
              error={attachmentError}
              onSelect={(next) => {
                setAttachment(next);
                if (next) setRemoveExisting(false);
              }}
              onError={setAttachmentError}
            />
          </Stack>
        </form>
      ) : (
        <DocumentDetail document={document} />
      )}
    </Modal>
  );
}
