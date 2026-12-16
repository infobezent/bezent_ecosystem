import { useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  FormField,
  Inline,
  Input,
  Modal,
  Select,
  Stack,
} from '../../../../design-system/components';
import {
  stageResumeUpload,
  submitBulkResumeItem,
  type BulkResumeItemResponse,
  type StagedResumeUploadResponse,
} from '../api/recruitmentApi';
import type { JobOpening } from '../types/jobOpening';

export type BulkFileStatus =
  | 'queued'
  | 'uploading'
  | 'uploaded'
  | 'scanning'
  | 'parsing'
  | 'done'
  | 'failed'
  | 'duplicate-linked';

export interface BulkFileItem {
  id: string;
  file: File;
  status: BulkFileStatus;
  error?: string;
  needsReview?: boolean;
}

const MAX_BATCH_FILES = 20;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const BULK_CONCURRENCY = 3;

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.readAsDataURL(file);
  });
}

export interface BulkResumeUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  jobs: JobOpening[];
  onBatchComplete?: () => void;
  onUploadFile?: (fileName: string, contentBase64: string) => Promise<StagedResumeUploadResponse>;
  onCreateBulkItem?: (input: {
    stagedResumeUploadId: string;
    requisitionId: string;
    source?: string;
  }) => Promise<BulkResumeItemResponse>;
}

export function BulkResumeUploadModal({
  isOpen,
  onClose,
  jobs,
  onBatchComplete,
  onUploadFile = stageResumeUpload,
  onCreateBulkItem = submitBulkResumeItem,
}: BulkResumeUploadModalProps) {
  const [selectedJobId, setSelectedJobId] = useState(jobs[0]?.id ?? '');
  const [items, setItems] = useState<BulkFileItem[]>([]);
  const [running, setRunning] = useState(false);
  const [batchError, setBatchError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSelectFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    setBatchError(null);
    if (picked.length === 0) return;

    if (picked.length > MAX_BATCH_FILES) {
      setBatchError(`Maximum ${MAX_BATCH_FILES} files allowed per batch.`);
      return;
    }

    const mapped: BulkFileItem[] = picked.map((file, idx) => {
      const lower = file.name.toLowerCase();
      if (!lower.endsWith('.pdf') && !lower.endsWith('.docx')) {
        return {
          id: `${file.name}-${idx}`,
          file,
          status: 'failed',
          error: 'Only .pdf and .docx files are allowed',
        };
      }
      if (file.size > MAX_FILE_BYTES) {
        return {
          id: `${file.name}-${idx}`,
          file,
          status: 'failed',
          error: 'Exceeds 5 MB file size limit',
        };
      }
      return {
        id: `${file.name}-${idx}`,
        file,
        status: 'queued',
      };
    });

    setItems(mapped);
  };

  const processSingleItem = async (item: BulkFileItem, reqId: string) => {
    setItems((prev) =>
      prev.map((it) => (it.id === item.id ? { ...it, status: 'uploading', error: undefined } : it)),
    );
    try {
      const base64 = await readFileAsBase64(item.file);
      const staged = await onUploadFile(item.file.name, base64);
      setItems((prev) =>
        prev.map((it) => (it.id === item.id ? { ...it, status: 'scanning' } : it)),
      );
      const res = await onCreateBulkItem({
        stagedResumeUploadId: staged.uploadId,
        requisitionId: reqId,
        source: 'direct',
      });
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? {
                ...it,
                status: res.deduplicated ? 'duplicate-linked' : 'done',
                needsReview: res.needsReview,
              }
            : it,
        ),
      );
    } catch (err) {
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id
            ? {
                ...it,
                status: 'failed',
                error: err instanceof Error ? err.message : 'Upload failed',
              }
            : it,
        ),
      );
    }
  };

  const runQueue = async (targets: BulkFileItem[]) => {
    const reqId = selectedJobId || jobs[0]?.id || '';
    if (!reqId) {
      setBatchError('Please select a target Job Opening first.');
      return;
    }
    setRunning(true);
    setBatchError(null);

    const queue = [...targets];
    const workers = Array.from({ length: Math.min(BULK_CONCURRENCY, queue.length) }, async () => {
      while (queue.length > 0) {
        const next = queue.shift();
        if (!next) break;
        await processSingleItem(next, reqId);
      }
    });

    await Promise.all(workers);
    setRunning(false);
    onBatchComplete?.();
  };

  const handleStart = () => {
    const queued = items.filter((it) => it.status === 'queued');
    if (queued.length > 0) {
      void runQueue(queued);
    }
  };

  const handleRetryFailed = () => {
    const failed = items.filter((it) => it.status === 'failed' && !it.error?.includes('limit'));
    if (failed.length > 0) {
      void runQueue(failed);
    }
  };

  const doneCount = items.filter((i) => i.status === 'done').length;
  const dupCount = items.filter((i) => i.status === 'duplicate-linked').length;
  const failedCount = items.filter((i) => i.status === 'failed').length;
  const queuedCount = items.filter((i) => i.status === 'queued').length;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Bulk Resume Upload"
      description="Upload up to 20 PDF or DOCX resumes (max 5 MB each). Files are uploaded individually (3 in parallel) and scanned before parsing."
      size="lg"
      footer={
        <Inline justify="between" align="center">
          <span className="bezent-text-xs bezent-text-secondary">
            Done: {doneCount} • Linked: {dupCount} • Failed: {failedCount}
          </span>
          <Inline gap="sm">
            <Button variant="secondary" onClick={onClose} disabled={running}>
              Close
            </Button>
            {failedCount > 0 && !running && (
              <Button variant="outline" onClick={handleRetryFailed}>
                Retry Failed ({failedCount})
              </Button>
            )}
            <Button variant="primary" onClick={handleStart} disabled={running || queuedCount === 0}>
              {running ? 'Uploading Batch…' : `Upload ${queuedCount} File(s)`}
            </Button>
          </Inline>
        </Inline>
      }
    >
      <Stack gap="md">
        {batchError && <Alert variant="danger">{batchError}</Alert>}

        <FormField label="Target Job Requisition" required>
          <Select
            value={selectedJobId}
            onChange={(e) => setSelectedJobId(e.target.value)}
            options={jobs.map((j) => ({ value: j.id, label: `${j.title} (${j.jobCode})` }))}
          />
        </FormField>

        <FormField label="Select Resumes (.pdf or .docx, max 20 files, 5 MB each)">
          <Input
            type="file"
            multiple
            accept=".pdf,.docx"
            onChange={handleSelectFiles}
            disabled={running}
            aria-label="Bulk Resume Files"
          />
        </FormField>

        {items.length > 0 && (
          <Stack gap="xs">
            {items.map((item) => (
              <Inline key={item.id} justify="between" align="center">
                <span className="bezent-text-sm">{item.file.name}</span>
                <Inline gap="xs" align="center">
                  {item.needsReview && (
                    <Badge variant="warning" size="sm">
                      Needs review
                    </Badge>
                  )}
                  <Badge
                    variant={
                      item.status === 'done'
                        ? 'success'
                        : item.status === 'duplicate-linked'
                          ? 'info'
                          : item.status === 'failed'
                            ? 'danger'
                            : 'neutral'
                    }
                    size="sm"
                  >
                    {item.status}
                  </Badge>
                  {item.error && (
                    <span className="bezent-text-xs bezent-text-secondary">{item.error}</span>
                  )}
                </Inline>
              </Inline>
            ))}
          </Stack>
        )}
      </Stack>
    </Modal>
  );
}
