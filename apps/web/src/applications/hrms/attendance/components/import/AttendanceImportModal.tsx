import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal, Button, BezentIcon, Inline } from '../../../../../design-system';
import { AttendanceImportStepUpload } from './AttendanceImportStepUpload';
import { AttendanceImportStepValidationPreview } from './AttendanceImportStepValidationPreview';
import { AttendanceImportStepProcessing } from './AttendanceImportStepProcessing';
import { AttendanceImportStepResults } from './AttendanceImportStepResults';
import {
  validatePunchImportFile,
  processPunchImport,
  type PunchValidationSummary,
  type ProcessPunchImportResult,
  type PunchImportOptions,
} from '../../api/attendanceImportApi';

export interface AttendanceImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSuccess?: (result: ProcessPunchImportResult) => void;
}

type StepId = 'upload' | 'preview' | 'processing' | 'results';

export const AttendanceImportModal: React.FC<AttendanceImportModalProps> = ({
  isOpen,
  onClose,
  onImportSuccess,
}) => {
  const navigate = useNavigate();
  const [step, setStep] = useState<StepId>('upload');
  const [isValidating, setIsValidating] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [summary, setSummary] = useState<PunchValidationSummary | null>(null);
  const [result, setResult] = useState<ProcessPunchImportResult | null>(null);
  const [options, setOptions] = useState<PunchImportOptions | undefined>(undefined);
  const [canProceedUpload, setCanProceedUpload] = useState(false);
  const uploadNextRef = useRef<(() => void) | null>(null);

  const handleClose = () => {
    // Reset state on modal close
    setStep('upload');
    setValidationError(null);
    setSummary(null);
    setResult(null);
    setOptions(undefined);
    setCanProceedUpload(false);
    onClose();
  };

  const handleFileValidated = async (file: File, opts?: PunchImportOptions) => {
    try {
      setIsValidating(true);
      setValidationError(null);
      setOptions(opts);
      const res = await validatePunchImportFile(file, opts);
      setSummary(res);
      setStep('preview');
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : 'Validation failed. Please verify file format.';
      setValidationError(msg);
    } finally {
      setIsValidating(false);
    }
  };

  const handleConfirmImport = async () => {
    if (!summary) return;
    try {
      setIsProcessing(true);
      setStep('processing');
      const res = await processPunchImport(summary.fileName, summary.rows, options);
      setResult(res);
      setStep('results');
      onImportSuccess?.(res);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Import failed during processing.';
      setValidationError(msg);
      setStep('preview');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReset = () => {
    setSummary(null);
    setResult(null);
    setValidationError(null);
    setStep('upload');
  };

  const getTitle = () => {
    switch (step) {
      case 'upload':
        return 'Import Attendance Punches';
      case 'preview':
        return 'Punch Import — Data Validation & Preview';
      case 'processing':
        return 'Importing Attendance Punches...';
      case 'results':
        return 'Punch Import Results & Summary';
    }
  };

  const getDescription = () => {
    switch (step) {
      case 'upload':
        return 'Upload biometric terminal logs or attendance punch spreadsheets to reconcile workforce attendance.';
      case 'preview':
        return 'Review automated validation results, punch directions, and verify records before importing.';
      case 'processing':
        return 'Ingesting verified biometric punches and updating daily attendance in organization database.';
      case 'results':
        return 'Summary of synchronized punch logs and automatically reconciled daily attendance.';
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={getTitle()}
      description={getDescription()}
      size="2xl"
      headerActions={
        step === 'preview' ? (
          <Button variant="ghost" size="sm" onClick={() => setStep('upload')}>
            <BezentIcon name="chevronLeft" size={14} />
            Back
          </Button>
        ) : undefined
      }
      footer={
        step === 'upload' ? (
          <Inline justify="between" align="center">
            <Button variant="outline" onClick={handleClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              shape="rounded"
              disabled={!canProceedUpload || isValidating}
              onClick={() => uploadNextRef.current?.()}
            >
              {isValidating ? 'Validating File...' : 'Next'}
            </Button>
          </Inline>
        ) : step === 'preview' && summary ? (
          <Inline justify="between" align="center">
            <Button variant="ghost" size="md" onClick={handleReset} disabled={isProcessing}>
              ← Choose Different File
            </Button>
            <Button
              variant="primary"
              size="md"
              shape="rounded"
              disabled={summary.validRecords <= 0 || isProcessing}
              onClick={handleConfirmImport}
            >
              {isProcessing
                ? 'Importing Records...'
                : `Import ${summary.validRecords} Valid ${summary.validRecords === 1 ? 'Punch' : 'Punches'}`}
            </Button>
          </Inline>
        ) : undefined
      }
    >
      {step === 'upload' && (
        <AttendanceImportStepUpload
          onFileValidated={handleFileValidated}
          isValidating={isValidating}
          error={validationError}
          onCancel={handleClose}
          nextTriggerRef={uploadNextRef}
          onCanProceedChange={setCanProceedUpload}
        />
      )}

      {step === 'preview' && summary && (
        <AttendanceImportStepValidationPreview
          summary={summary}
          onReplaceFile={handleReset}
          onConfirmImport={handleConfirmImport}
          isProcessing={isProcessing}
          hideFooter
        />
      )}

      {step === 'processing' && summary && (
        <AttendanceImportStepProcessing validCount={summary.validRecords} />
      )}

      {step === 'results' && result && (
        <AttendanceImportStepResults
          result={result}
          onReset={handleReset}
          onNavigateDaily={() => {
            handleClose();
            navigate('/hrms/attendance/daily');
          }}
          onNavigatePunchLogs={() => {
            handleClose();
            navigate('/hrms/attendance/punch-logs');
          }}
        />
      )}
    </Modal>
  );
};
