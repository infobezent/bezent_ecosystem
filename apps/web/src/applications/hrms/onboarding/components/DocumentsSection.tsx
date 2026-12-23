import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FormSection,
  FormField,
  Input,
  Button,
  IconButton,
  Badge,
  Card,
  CardTitle,
  EmptyState,
  Modal,
  Alert,
  Skeleton,
  Stack,
  Inline,
} from '../../../../design-system';
import { BezentIcon } from '../../../../design-system/icons';
import { PassportPhotoUpload } from './PassportPhotoUpload';
import type { RegistrationFieldConfig } from '../../settings/api/registrationSettingsApi';
import {
  fetchDocumentCategories,
  fetchDocumentRequirements,
} from '../../settings/api/documentRequirementApi';
import type {
  DocumentCategory,
  DocumentRequirement,
} from '../../settings/types/documentRequirement.types';

export const REQDOCS_LOCAL_STORAGE_CATS = 'bezent_reqdocs_categories_v1';
export const REQDOCS_LOCAL_STORAGE_DOCS = 'bezent_reqdocs_requirements_v1';

export interface DocumentApplicabilityContext {
  employmentType?: string | null;
  departmentId?: string | null;
  locationId?: string | null;
}

export interface DocumentItemState {
  id: string;
  category: string;
  categoryCode?: string;
  documentType?: string;
  description?: string;
  name: string;
  isRequired: boolean;
  allowedFormats?: string[];
  maxFileSizeMb?: number;
  docNumber: string;
  file: File | null;
  filePreviewUrl?: string;
  fileName?: string;
  fileSizeFormatted?: string;
  status: 'Pending' | 'Verified' | 'Rejected' | 'Not Required';
  remarks: string;
}

export interface PassportPhotoState {
  file: File | null;
  fileName: string;
  fileSizeFormatted?: string;
  previewUrl: string;
  width?: number;
  height?: number;
  status: 'Pending' | 'Verified' | 'Rejected' | 'Not Required';
}

export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

const DEFAULT_MAX_FILE_SIZE_MB = 10;
const DEFAULT_ALLOWED_FORMATS = ['pdf', 'jpg', 'jpeg', 'png'];

const FORMAT_MIME_MAP: Record<string, string[]> = {
  pdf: ['.pdf', 'application/pdf'],
  jpg: ['.jpg', '.jpeg', 'image/jpeg'],
  jpeg: ['.jpeg', '.jpg', 'image/jpeg'],
  png: ['.png', 'image/png'],
  doc: ['.doc', 'application/msword'],
  docx: ['.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
};

function buildAcceptAttribute(formats?: string[]): string {
  const list = formats && formats.length > 0 ? formats : DEFAULT_ALLOWED_FORMATS;
  const tokens = new Set<string>();
  for (const fmt of list) {
    const key = fmt.toLowerCase().replace(/^\./, '');
    const mapped = FORMAT_MIME_MAP[key];
    if (mapped) {
      mapped.forEach((m) => tokens.add(m));
    } else if (key) {
      tokens.add(`.${key}`);
    }
  }
  return Array.from(tokens).join(',');
}

function isEmploymentHistoryCategory(categoryName: string, categoryCode?: string): boolean {
  if (categoryCode === 'employment_documents') return true;
  return /professional history|employment documents/i.test(categoryName);
}

function isAadhaarDocument(doc: DocumentItemState): boolean {
  return (
    doc.id === 'documents.aadhaarFile' ||
    doc.documentType === 'id_national' ||
    /\baadhaar\b/i.test(doc.name)
  );
}

function isPanDocument(doc: DocumentItemState): boolean {
  return (
    doc.id === 'documents.panFile' || doc.documentType === 'id_pan' || /\bpan\b/i.test(doc.name)
  );
}

export function readStoredRequiredDocumentsFallback(): {
  categories: DocumentCategory[];
  requirements: DocumentRequirement[];
} | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const rawCats = window.localStorage.getItem(REQDOCS_LOCAL_STORAGE_CATS);
    const rawDocs = window.localStorage.getItem(REQDOCS_LOCAL_STORAGE_DOCS);
    if (!rawDocs) return null;
    const parsedDocs = JSON.parse(rawDocs) as DocumentRequirement[];
    const parsedCats = rawCats ? (JSON.parse(rawCats) as DocumentCategory[]) : [];
    if (!Array.isArray(parsedDocs)) return null;
    return {
      categories: Array.isArray(parsedCats) ? parsedCats : [],
      requirements: parsedDocs,
    };
  } catch {
    return null;
  }
}

/**
 * Builds the checklist strictly from Settings → Workforce → Required Documents.
 * Only active requirements whose category is active and applicability matches
 * the registration profile are included.
 */
export function buildDocumentItemsFromRequirements(
  categories: readonly DocumentCategory[],
  requirements: readonly DocumentRequirement[],
  context?: DocumentApplicabilityContext,
  existingItems?: readonly DocumentItemState[],
): DocumentItemState[] {
  const activeCategories = [...categories]
    .filter((c) => c.isActive !== false)
    .sort((a, b) => (a.displayOrder ?? 999) - (b.displayOrder ?? 999));

  const catById = new Map(activeCategories.map((c) => [c.id, c]));

  const existingById = new Map<string, DocumentItemState>();
  const existingByType = new Map<string, DocumentItemState>();
  const existingByName = new Map<string, DocumentItemState>();
  for (const item of existingItems ?? []) {
    existingById.set(item.id, item);
    if (item.documentType) {
      existingByType.set(item.documentType, item);
    }
    existingByName.set(item.name.trim().toLowerCase(), item);
  }

  return requirements
    .filter((req) => {
      if (!req.isActive) return false;
      const cat = catById.get(req.categoryId);
      if (!cat) return false;

      const app = req.applicability;
      if (app && !app.allEmployees) {
        if (app.employmentTypes && app.employmentTypes.length > 0) {
          if (!context?.employmentType || !app.employmentTypes.includes(context.employmentType)) {
            return false;
          }
        }
        if (app.departmentIds && app.departmentIds.length > 0) {
          if (!context?.departmentId || !app.departmentIds.includes(context.departmentId)) {
            return false;
          }
        }
        if (app.locationIds && app.locationIds.length > 0) {
          if (!context?.locationId || !app.locationIds.includes(context.locationId)) {
            return false;
          }
        }
      }
      return true;
    })
    .sort((a, b) => {
      const catA = catById.get(a.categoryId)?.displayOrder ?? 999;
      const catB = catById.get(b.categoryId)?.displayOrder ?? 999;
      if (catA !== catB) return catA - catB;
      return (a.displayOrder ?? 999) - (b.displayOrder ?? 999);
    })
    .map((req) => {
      const cat = catById.get(req.categoryId)!;
      const matched =
        existingById.get(req.id) ??
        (req.documentType ? existingByType.get(req.documentType) : undefined) ??
        existingByName.get(req.name.trim().toLowerCase());

      return {
        id: req.id,
        category: cat.name,
        categoryCode: cat.code,
        documentType: req.documentType,
        description: req.description ?? undefined,
        name: req.name,
        isRequired: Boolean(req.isRequired),
        allowedFormats:
          req.uploadConfig?.allowedFormats && req.uploadConfig.allowedFormats.length > 0
            ? req.uploadConfig.allowedFormats
            : DEFAULT_ALLOWED_FORMATS,
        maxFileSizeMb: req.uploadConfig?.maxFileSizeMb ?? DEFAULT_MAX_FILE_SIZE_MB,
        docNumber: matched?.docNumber ?? '',
        file: matched?.file ?? null,
        filePreviewUrl: matched?.filePreviewUrl,
        fileName: matched?.fileName ?? '',
        fileSizeFormatted: matched?.fileSizeFormatted ?? '',
        status: matched?.status ?? ('Pending' as const),
        remarks: matched?.remarks ?? '',
      };
    });
}

/**
 * Legacy Form Engine fallback builder retained only for explicit config helpers.
 */
const DOCUMENT_CATEGORY_BY_KEY: Record<string, string> = {
  'documents.aadhaarFile': 'Identity & Government Documents',
  'documents.panFile': 'Identity & Government Documents',
  'documents.passportFile': 'Identity & Government Documents',
  'documents.voterIdFile': 'Identity & Government Documents',
  'documents.drivingLicenseFile': 'Address Proof Documents',
  'documents.class10File': 'Educational Records',
  'documents.class12File': 'Educational Records',
  'documents.degreeFile': 'Educational Records',
  'documents.semesterMarksheetsFile': 'Educational Records',
  'documents.postGraduationFile': 'Educational Records',
  'documents.certificationsFile': 'Educational Records',
  'documents.previousAppointmentLetterFile': 'Professional History',
  'documents.experienceCertificateFile': 'Professional History',
  'documents.relievingLetterFile': 'Professional History',
  'documents.salarySlipsFile': 'Professional History',
  'documents.form16File': 'Professional History',
  'documents.resignationLetterFile': 'Professional History',
  'documents.noDuesCertificateFile': 'Professional History',
  'documents.panDocumentScanFile': 'Financial & Tax Documents',
  'documents.cancelledCheque': 'Financial & Tax Documents',
  'documents.uanDetailsFile': 'Financial & Tax Documents',
};

/** Builds the checklist from the resolved form's `documents` fields (company-customizable). */
export function buildDocumentItemsFromConfig(
  fields: readonly RegistrationFieldConfig[],
): DocumentItemState[] {
  return fields
    .filter((f) => f.section === 'documents' && f.enabled && DOCUMENT_CATEGORY_BY_KEY[f.key])
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((f) => ({
      id: f.key,
      category: DOCUMENT_CATEGORY_BY_KEY[f.key]!,
      name: f.label,
      isRequired: f.required,
      docNumber: '',
      file: null,
      fileName: '',
      fileSizeFormatted: '',
      status: 'Pending' as const,
      remarks: '',
    }));
}

export interface DocumentsSectionProps {
  documents?: DocumentItemState[];
  loading?: boolean;
  error?: string | null;
  onRetryLoad?: () => void;
  isExperiencedHire?: boolean;
  passportPhoto?: PassportPhotoState;
  onDocumentsChange?: (docs: DocumentItemState[]) => void;
  onClassificationChange?: (isExperienced: boolean) => void;
  onPassportPhotoChange?: (photo: PassportPhotoState) => void;
}

export function DocumentsSection({
  documents: externalDocs,
  loading: externalLoading = false,
  error: externalError = null,
  onRetryLoad,
  isExperiencedHire: externalExperienced,
  passportPhoto: externalPhoto,
  onDocumentsChange,
  onClassificationChange,
  onPassportPhotoChange,
}: DocumentsSectionProps) {
  const [internalDocs, setInternalDocs] = useState<DocumentItemState[]>([]);
  const [internalLoading, setInternalLoading] = useState(externalDocs === undefined);
  const [internalError, setInternalError] = useState<string | null>(null);
  const [internalExperienced, setInternalExperienced] = useState(true);
  const [showAadhaarNumber, setShowAadhaarNumber] = useState(false);
  const [internalPhoto, setInternalPhoto] = useState<PassportPhotoState>({
    file: null,
    fileName: '',
    fileSizeFormatted: '',
    previewUrl: '',
    status: 'Pending',
  });

  useEffect(() => {
    if (externalDocs !== undefined) return;
    let active = true;
    setInternalLoading(true);
    setInternalError(null);

    Promise.all([fetchDocumentCategories(), fetchDocumentRequirements()])
      .then(([cats, reqs]) => {
        if (!active) return;
        setInternalDocs((prev) => buildDocumentItemsFromRequirements(cats, reqs, undefined, prev));
      })
      .catch((err) => {
        if (!active) return;
        const fallback = readStoredRequiredDocumentsFallback();
        if (fallback) {
          setInternalDocs((prev) =>
            buildDocumentItemsFromRequirements(
              fallback.categories,
              fallback.requirements,
              undefined,
              prev,
            ),
          );
        } else {
          setInternalError(
            err instanceof Error ? err.message : 'Failed to load required document settings',
          );
        }
      })
      .finally(() => {
        if (active) setInternalLoading(false);
      });

    return () => {
      active = false;
    };
  }, [externalDocs]);

  const loading = externalDocs !== undefined ? externalLoading : internalLoading;
  const loadError = externalDocs !== undefined ? externalError : internalError;

  const docFileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  const [uploadErrorMsg, setUploadErrorMsg] = useState<string | null>(null);
  const [previewingDoc, setPreviewingDoc] = useState<{
    name: string;
    url?: string;
    fileName?: string;
  } | null>(null);

  const documents = externalDocs ?? internalDocs;
  const isExperiencedHire = externalExperienced ?? internalExperienced;
  const passportPhoto = externalPhoto ?? internalPhoto;

  const updateDocuments = (newDocs: DocumentItemState[]) => {
    setInternalDocs(newDocs);
    if (onDocumentsChange) onDocumentsChange(newDocs);
  };

  const updateClassification = (exp: boolean) => {
    setInternalExperienced(exp);
    if (onClassificationChange) onClassificationChange(exp);
  };

  const updatePassportPhoto = (newPhoto: PassportPhotoState) => {
    setInternalPhoto(newPhoto);
    if (onPassportPhotoChange) onPassportPhotoChange(newPhoto);
  };

  const handleFileUpload = (id: string, file: File) => {
    setUploadErrorMsg(null);
    const targetDoc = documents.find((d) => d.id === id);
    const maxMb = targetDoc?.maxFileSizeMb ?? DEFAULT_MAX_FILE_SIZE_MB;
    if (file.size > maxMb * 1024 * 1024) {
      setUploadErrorMsg(
        `File "${file.name}" size exceeds the maximum allowed limit of ${maxMb} MB.`,
      );
      return;
    }

    const nextDocs = documents.map((doc) => {
      if (doc.id === id) {
        const previewUrl = file.type.startsWith('image/') ? URL.createObjectURL(file) : undefined;
        return {
          ...doc,
          file,
          fileName: file.name,
          fileSizeFormatted: formatFileSize(file.size),
          filePreviewUrl: previewUrl,
          status: 'Pending' as const,
        };
      }
      return doc;
    });
    updateDocuments(nextDocs);
  };

  const handleVerifyDocument = (id: string) => {
    const nextDocs = documents.map((doc) => {
      if (doc.id === id) {
        return {
          ...doc,
          status: 'Verified' as const,
          remarks: doc.remarks || 'Document verified by HR',
        };
      }
      return doc;
    });
    updateDocuments(nextDocs);
  };

  const handleRejectDocument = (id: string) => {
    const nextDocs = documents.map((doc) => {
      if (doc.id === id) {
        return {
          ...doc,
          status: 'Rejected' as const,
          remarks: doc.remarks || 'Rejected: document image unclear or incomplete',
        };
      }
      return doc;
    });
    updateDocuments(nextDocs);
  };

  const handleUpdateDocField = (id: string, field: keyof DocumentItemState, value: unknown) => {
    const nextDocs = documents.map((doc) => (doc.id === id ? { ...doc, [field]: value } : doc));
    updateDocuments(nextDocs);
  };

  const visibleDocuments = useMemo(
    () =>
      isExperiencedHire
        ? documents
        : documents.filter((d) => !isEmploymentHistoryCategory(d.category, d.categoryCode)),
    [documents, isExperiencedHire],
  );

  const summaryStats = useMemo(() => {
    const total = visibleDocuments.length;
    const uploaded = visibleDocuments.filter((d) => Boolean(d.fileName)).length;
    const verified = visibleDocuments.filter((d) => d.status === 'Verified').length;
    const requiredRemaining = visibleDocuments.filter((d) => d.isRequired && !d.fileName).length;
    return { total, uploaded, verified, requiredRemaining };
  }, [visibleDocuments]);

  const categories = useMemo(
    () => Array.from(new Set(visibleDocuments.map((d) => d.category))),
    [visibleDocuments],
  );

  const renderedCategoryGroups = useMemo(() => {
    const groups = categories
      .map((cat) => ({
        cat,
        catDocs: visibleDocuments.filter((d) => d.category === cat),
      }))
      .filter((g) => g.catDocs.length > 0);

    let colCursor = 0;
    return groups.map((group, idx) => {
      const nextGroup = groups[idx + 1];
      let isWideCategory = false;

      if (group.catDocs.length > 1) {
        isWideCategory = true;
        colCursor = 0;
      } else if (colCursor === 0 && (!nextGroup || nextGroup.catDocs.length > 1)) {
        isWideCategory = true;
        colCursor = 0;
      } else {
        colCursor = colCursor === 0 ? 1 : 0;
      }

      return { ...group, isWideCategory };
    });
  }, [categories, visibleDocuments]);

  const getDocStatusBadge = (status: DocumentItemState['status']) => {
    switch (status) {
      case 'Verified':
        return (
          <Badge variant="success" size="sm">
            Verified
          </Badge>
        );
      case 'Rejected':
        return (
          <Badge variant="danger" size="sm">
            Rejected
          </Badge>
        );
      case 'Pending':
        return (
          <Badge variant="warning" size="sm">
            Pending
          </Badge>
        );
      case 'Not Required':
        return (
          <Badge variant="neutral" size="sm">
            Not Required
          </Badge>
        );
    }
  };

  return (
    <Stack gap="lg" className="reg-docs-workspace">
      {/* Upload Error Banner */}
      {uploadErrorMsg && (
        <Alert variant="danger">
          <Inline justify="between" align="center">
            <span>{uploadErrorMsg}</span>
            <Button type="button" variant="ghost" size="sm" onClick={() => setUploadErrorMsg(null)}>
              ✕
            </Button>
          </Inline>
        </Alert>
      )}

      {/* 1, 2 & 3. TOP SUMMARY ROW: PASSPORT PHOTOGRAPH + HIRING CLASSIFICATION + SUMMARY */}
      <div className="reg-docs-top-grid">
        <Card padding="md" className="reg-docs-top-card">
          <FormSection title="Passport-Size Photograph">
            <PassportPhotoUpload value={passportPhoto} onChange={updatePassportPhoto} />
          </FormSection>
        </Card>

        <Card padding="md" className="reg-docs-top-card">
          <FormSection title="Hiring Classification">
            <div className="reg-docs-classification">
              <div
                className="reg-docs-classification__pills"
                role="group"
                aria-label="Hiring classification"
              >
                <Button
                  type="button"
                  variant={isExperiencedHire ? 'primary' : 'ghost'}
                  size="sm"
                  className={isExperiencedHire ? 'is-selected' : ''}
                  onClick={() => updateClassification(true)}
                >
                  Experienced Hire
                </Button>
                <Button
                  type="button"
                  variant={!isExperiencedHire ? 'primary' : 'ghost'}
                  size="sm"
                  className={!isExperiencedHire ? 'is-selected' : ''}
                  onClick={() => updateClassification(false)}
                >
                  Fresher
                </Button>
              </div>
              <p className="reg-docs-classification__hint">
                {isExperiencedHire
                  ? 'Showing full professional history & previous employer checklist.'
                  : 'Hiding previous employment history documents.'}
              </p>
            </div>
          </FormSection>
        </Card>

        <Card padding="md" className="reg-docs-top-card reg-docs-top-card--summary">
          <FormSection title="Checklist Summary">
            <div className="reg-docs-summary-stats">
              <div className="reg-docs-stat-tile">
                <span className="reg-docs-stat-value">
                  {summaryStats.uploaded}
                  <span className="reg-docs-stat-total">/{summaryStats.total}</span>
                </span>
                <span className="reg-docs-stat-label">Uploaded</span>
              </div>
              <div className="reg-docs-stat-tile">
                <span className="reg-docs-stat-value reg-docs-stat-value--success">
                  {summaryStats.verified}
                </span>
                <span className="reg-docs-stat-label">Verified</span>
              </div>
              <div className="reg-docs-stat-tile">
                <span className="reg-docs-stat-value">{summaryStats.requiredRemaining}</span>
                <span className="reg-docs-stat-label">Required Left</span>
              </div>
            </div>
          </FormSection>
        </Card>
      </div>

      {/* 3. DOCUMENT CHECKLIST BY CATEGORY */}
      {loadError && documents.length === 0 ? (
        <Alert variant="danger">
          <Inline justify="between" align="center">
            <span>{loadError}</span>
            {onRetryLoad && (
              <Button type="button" variant="secondary" size="sm" onClick={onRetryLoad}>
                Retry
              </Button>
            )}
          </Inline>
        </Alert>
      ) : loading && documents.length === 0 ? (
        <Card padding="md" className="reg-docs-category-card">
          <div className="reg-docs-category-header">
            <Skeleton width="180px" height="16px" />
            <Skeleton width="90px" height="22px" />
          </div>
          <div className="reg-docs-checklist">
            <Skeleton height="190px" />
            <Skeleton height="190px" />
          </div>
        </Card>
      ) : categories.length === 0 ? (
        <Card padding="lg">
          <EmptyState
            title="No required documents configured"
            description="Only active documents configured in Settings → Workforce → Required Documents appear here."
          />
        </Card>
      ) : (
        <div className="reg-docs-categories-grid">
          {renderedCategoryGroups.map(({ cat, catDocs, isWideCategory }) => {
            const uploadedCount = catDocs.filter((d) => Boolean(d.fileName)).length;

            return (
              <Card
                key={cat}
                padding="md"
                className={`reg-docs-category-card${isWideCategory ? ' reg-docs-category-card--wide' : ''}`}
              >
                <div className="reg-docs-category-header">
                  <span className="reg-docs-category-title">{cat}</span>
                  <span className="reg-docs-category-count">
                    {uploadedCount} / {catDocs.length} uploaded
                  </span>
                </div>
                <div
                  className={`reg-docs-checklist${catDocs.length === 1 ? ' reg-docs-checklist--single' : ''}`}
                >
                  {catDocs.map((doc, docIdx) => {
                    const formats =
                      doc.allowedFormats && doc.allowedFormats.length > 0
                        ? doc.allowedFormats
                        : DEFAULT_ALLOWED_FORMATS;
                    const maxSizeMb = doc.maxFileSizeMb ?? DEFAULT_MAX_FILE_SIZE_MB;
                    const isWideItem =
                      isWideCategory &&
                      (catDocs.length === 1 ||
                        (catDocs.length % 2 === 1 && docIdx === catDocs.length - 1));

                    return (
                      <div
                        key={doc.id}
                        className={`reg-doc-item-card${doc.fileName ? ' is-uploaded' : ''}${isWideItem ? ' reg-doc-item-card--wide' : ''}`}
                      >
                        <div className="reg-doc-item-card__header">
                          <div className="reg-doc-item-card__title-group">
                            <span className="reg-doc-item-card__icon" aria-hidden="true">
                              <BezentIcon name="documents" size={16} />
                            </span>
                            <CardTitle>{doc.name}</CardTitle>
                            {doc.isRequired ? (
                              <Badge variant="warning" size="sm">
                                Required
                              </Badge>
                            ) : (
                              <Badge variant="neutral" size="sm">
                                Optional
                              </Badge>
                            )}
                          </div>

                          <div className="reg-doc-item-card__actions">
                            {getDocStatusBadge(doc.status)}
                            {doc.status !== 'Verified' && (
                              <Button
                                type="button"
                                variant="secondary"
                                size="sm"
                                onClick={() => handleVerifyDocument(doc.id)}
                              >
                                Approve
                              </Button>
                            )}
                            {doc.status !== 'Rejected' && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleRejectDocument(doc.id)}
                              >
                                Reject
                              </Button>
                            )}
                          </div>
                        </div>

                        {doc.description && (
                          <p className="reg-doc-item-card__desc">{doc.description}</p>
                        )}

                        <div className="reg-doc-fields-grid">
                          {/* Document Number */}
                          <div className="reg-doc-field-slot">
                            {isAadhaarDocument(doc) ? (
                              <FormField
                                label="Aadhaar Card Number"
                                helperText="12-digit UIDAI number (Confidential & Masked)"
                                error={
                                  doc.docNumber && doc.docNumber.length !== 12
                                    ? 'Aadhaar must be exactly 12 numeric digits'
                                    : undefined
                                }
                              >
                                <Input
                                  type={showAadhaarNumber ? 'text' : 'password'}
                                  placeholder="Enter 12-digit Aadhaar"
                                  maxLength={12}
                                  value={doc.docNumber}
                                  onChange={(e) => {
                                    const digitsOnly = e.target.value
                                      .replace(/\D/g, '')
                                      .slice(0, 12);
                                    handleUpdateDocField(doc.id, 'docNumber', digitsOnly);
                                  }}
                                  rightIcon={
                                    <IconButton
                                      type="button"
                                      label={
                                        showAadhaarNumber
                                          ? 'Hide Aadhaar number'
                                          : 'Show Aadhaar number'
                                      }
                                      onClick={() => setShowAadhaarNumber((prev) => !prev)}
                                    >
                                      <BezentIcon
                                        name={showAadhaarNumber ? 'eyeOff' : 'eye'}
                                        size={16}
                                      />
                                    </IconButton>
                                  }
                                />
                              </FormField>
                            ) : isPanDocument(doc) ? (
                              <FormField
                                label="PAN Card Number"
                                helperText="Standard 10-character format: 5 letters, 4 digits, 1 letter"
                                error={
                                  doc.docNumber &&
                                  !/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(
                                    doc.docNumber.trim().toUpperCase(),
                                  )
                                    ? 'Valid 10-character PAN format required (e.g. ABCDE1234F)'
                                    : undefined
                                }
                              >
                                <Input
                                  type="text"
                                  placeholder="e.g. ABCDE1234F"
                                  maxLength={10}
                                  value={doc.docNumber}
                                  onChange={(e) =>
                                    handleUpdateDocField(
                                      doc.id,
                                      'docNumber',
                                      e.target.value.toUpperCase().slice(0, 10),
                                    )
                                  }
                                />
                              </FormField>
                            ) : (
                              <FormField label="Document Number">
                                <Input
                                  type="text"
                                  placeholder="Enter document or reference number"
                                  value={doc.docNumber}
                                  onChange={(e) =>
                                    handleUpdateDocField(doc.id, 'docNumber', e.target.value)
                                  }
                                />
                              </FormField>
                            )}
                          </div>

                          {/* File Upload Control */}
                          <div className="reg-doc-field-slot">
                            <FormField
                              label="Document File"
                              helperText={
                                doc.fileSizeFormatted
                                  ? `Size: ${doc.fileSizeFormatted}`
                                  : `Accepted: ${formats.map((f) => f.toUpperCase()).join(', ')} (max ${maxSizeMb} MB)`
                              }
                            >
                              <div
                                className={`reg-doc-file-control${doc.fileName ? ' has-file' : ''}`}
                              >
                                <input
                                  ref={(el) => {
                                    docFileInputRefs.current[doc.id] = el;
                                  }}
                                  type="file"
                                  hidden
                                  accept={buildAcceptAttribute(formats)}
                                  onChange={(e) => {
                                    if (e.target.files?.[0]) {
                                      handleFileUpload(doc.id, e.target.files[0]);
                                    }
                                  }}
                                />
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  onClick={() => docFileInputRefs.current[doc.id]?.click()}
                                >
                                  Choose File
                                </Button>
                                <span
                                  className={`reg-doc-file-control__name${doc.fileName ? ' has-file' : ''}`}
                                  title={doc.fileName || undefined}
                                >
                                  {doc.fileName || 'No file selected'}
                                </span>
                                {doc.fileName && (
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() =>
                                      setPreviewingDoc({
                                        name: doc.name,
                                        url: doc.filePreviewUrl,
                                        fileName: doc.fileName,
                                      })
                                    }
                                  >
                                    View
                                  </Button>
                                )}
                              </div>
                            </FormField>
                          </div>

                          {/* Remarks */}
                          <div className="reg-doc-field-slot reg-doc-field-slot--full">
                            <FormField label="Remarks">
                              <Input
                                type="text"
                                placeholder="Optional notes or verification remarks..."
                                value={doc.remarks}
                                onChange={(e) =>
                                  handleUpdateDocField(doc.id, 'remarks', e.target.value)
                                }
                              />
                            </FormField>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* DOCUMENT PREVIEW MODAL */}
      {previewingDoc && (
        <Modal
          isOpen={!!previewingDoc}
          onClose={() => setPreviewingDoc(null)}
          title={`Preview: ${previewingDoc.name}`}
          size="md"
        >
          <Stack gap="md" align="center">
            {previewingDoc.url ? (
              <img
                src={previewingDoc.url}
                alt={previewingDoc.name}
                className="bezent-photo-preview"
              />
            ) : (
              <Card variant="flat">
                <Stack gap="sm" align="center">
                  <BezentIcon name="documents" size={48} />
                  <strong>{previewingDoc.fileName}</strong>
                  <span className="bezent-card__desc">
                    Document file ready for review &amp; archiving.
                  </span>
                </Stack>
              </Card>
            )}

            <Button type="button" variant="secondary" onClick={() => setPreviewingDoc(null)}>
              Close Preview
            </Button>
          </Stack>
        </Modal>
      )}
    </Stack>
  );
}
