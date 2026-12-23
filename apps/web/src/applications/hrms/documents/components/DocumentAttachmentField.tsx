import { useRef, useState } from 'react';
import { Button, Stack } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import { readFileAsDocumentAttachment, type SelectedDocumentAttachment } from '../api/documentsApi';

export type { SelectedDocumentAttachment };

export function formatFileSize(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function stemFromFileName(fileName: string): string {
  return fileName
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

export interface DocumentAttachmentFieldProps {
  id: string;
  label?: string;
  required?: boolean;
  selectedAttachment: SelectedDocumentAttachment | null;
  existingFileName?: string | null;
  existingFileSizeBytes?: number | null;
  removedExisting?: boolean;
  error?: string | null;
  onSelect: (attachment: SelectedDocumentAttachment | null) => void;
  onError: (error: string | null) => void;
  onRemoveExisting?: () => void;
  onRestoreExisting?: () => void;
}

/** Shared drag-and-drop / click file input for employee document create & update modals. */
export function DocumentAttachmentField({
  id,
  label = 'Document File',
  required = false,
  selectedAttachment,
  existingFileName,
  existingFileSizeBytes,
  removedExisting = false,
  error,
  onSelect,
  onError,
  onRemoveExisting,
  onRestoreExisting,
}: DocumentAttachmentFieldProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const handleFilePick = (file: File | undefined) => {
    onError(null);
    if (!file) {
      onSelect(null);
      return;
    }
    void readFileAsDocumentAttachment(file)
      .then((parsed) => onSelect(parsed))
      .catch((err: unknown) => {
        onError(err instanceof Error ? err.message : 'Could not read the selected file.');
      });
  };

  const clearSelection = () => {
    onSelect(null);
    onError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const showExisting = !selectedAttachment && existingFileName && !removedExisting;

  return (
    <Stack gap="xs">
      <label htmlFor={id} className="bezent-filter-label">
        {label}
        {required && (
          <>
            {' '}
            <span className="bezent-label__required" aria-hidden="true">
              *
            </span>
          </>
        )}
      </label>
      <input
        ref={fileInputRef}
        id={id}
        type="file"
        aria-label="Upload Document File"
        accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
        className="bezent-rec-upload__input"
        onChange={(e) => handleFilePick(e.target.files?.[0])}
      />
      {selectedAttachment ? (
        <div className="bezent-rec-upload__file">
          <div className="bezent-rec-upload__file-info">
            <span className="bezent-rec-upload__icon-badge" aria-hidden="true">
              <BezentIcon name="documents" size={18} />
            </span>
            <div className="bezent-rec-upload__file-meta">
              <span className="bezent-rec-upload__file-name">{selectedAttachment.fileName}</span>
              <span className="bezent-rec-upload__file-size">
                {formatFileSize(selectedAttachment.sizeBytes)}
              </span>
            </div>
          </div>
          <Button
            type="button"
            variant="text"
            size="sm"
            onClick={clearSelection}
            aria-label="Remove selected file"
          >
            Remove
          </Button>
        </div>
      ) : showExisting ? (
        <div className="bezent-rec-upload__file">
          <div className="bezent-rec-upload__file-info">
            <span className="bezent-rec-upload__icon-badge" aria-hidden="true">
              <BezentIcon name="documents" size={18} />
            </span>
            <div className="bezent-rec-upload__file-meta">
              <span className="bezent-rec-upload__file-name">{existingFileName}</span>
              <span className="bezent-rec-upload__file-size">
                {formatFileSize(existingFileSizeBytes) || 'Stored file'}
              </span>
            </div>
          </div>
          <div className="bezent-rec-attachment__actions">
            <Button
              type="button"
              variant="text"
              size="sm"
              onClick={() => fileInputRef.current?.click()}
            >
              Replace
            </Button>
            {onRemoveExisting && (
              <Button type="button" variant="text" size="sm" onClick={onRemoveExisting}>
                Remove
              </Button>
            )}
          </div>
        </div>
      ) : (
        <Stack gap="xs">
          <button
            type="button"
            className={`bezent-rec-upload__dropzone${isDraggingFile ? ' is-dragging' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDraggingFile(false);
              handleFilePick(e.dataTransfer.files?.[0]);
            }}
          >
            <span className="bezent-rec-upload__icon-badge" aria-hidden="true">
              <BezentIcon name="upload" size={18} />
            </span>
            <span className="bezent-rec-upload__copy">
              <span className="bezent-rec-upload__title">
                <span className="bezent-rec-upload__accent">Click to upload</span> or drag and drop
              </span>
              <span className="bezent-rec-upload__hint">PDF, PNG, JPG, or WEBP (max 5 MB)</span>
            </span>
          </button>
          {removedExisting && existingFileName && onRestoreExisting && (
            <Button type="button" variant="text" size="sm" onClick={onRestoreExisting}>
              Keep existing file ({existingFileName})
            </Button>
          )}
        </Stack>
      )}
      {error && (
        <p className="bezent-rec-upload__error" role="alert">
          {error}
        </p>
      )}
    </Stack>
  );
}
