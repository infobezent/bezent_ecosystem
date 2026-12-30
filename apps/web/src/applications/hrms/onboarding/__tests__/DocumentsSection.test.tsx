import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  DocumentsSection,
  buildDocumentItemsFromRequirements,
} from '../components/DocumentsSection';
import type {
  DocumentCategory,
  DocumentRequirement,
} from '../../settings/types/documentRequirement.types';

const makeCategory = (overrides: Partial<DocumentCategory>): DocumentCategory => ({
  id: 'cat_1',
  tenantId: 't1',
  companyId: 'c1',
  name: 'Identity Proof',
  code: 'identity_proof',
  displayOrder: 1,
  isActive: true,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  ...overrides,
});

const makeRequirement = (overrides: Partial<DocumentRequirement>): DocumentRequirement => ({
  id: 'doc_1',
  tenantId: 't1',
  companyId: 'c1',
  name: 'Aadhaar Card',
  documentType: 'id_national',
  categoryId: 'cat_1',
  isRequired: true,
  isActive: true,
  displayOrder: 1,
  uploadConfig: {
    allowedFormats: ['pdf', 'jpg'],
    maxFileSizeMb: 5,
    allowMultiple: false,
    maxFiles: 1,
    expiryApplicable: false,
    requireExpiry: false,
  },
  verificationConfig: {
    verificationRequired: true,
    verificationResponsibility: 'hr',
    allowReupload: true,
    reverificationOnExpiry: false,
  },
  applicability: {
    allEmployees: true,
    employmentTypes: [],
    departmentIds: [],
    locationIds: [],
    pipelineIds: [],
    stageKeys: [],
  },
  version: 1,
  createdAt: '2026-01-01',
  updatedAt: '2026-01-01',
  ...overrides,
});

describe('DocumentsSection — Settings-driven Required Documents', () => {
  it('includes only active documents belonging to active categories', () => {
    const categories = [
      makeCategory({ id: 'cat_id', name: 'Identity Proof', displayOrder: 1, isActive: true }),
      makeCategory({
        id: 'cat_inactive',
        name: 'Disabled Group',
        displayOrder: 2,
        isActive: false,
      }),
    ];
    const requirements = [
      makeRequirement({
        id: 'doc_aadhaar',
        name: 'Aadhaar Card',
        categoryId: 'cat_id',
        isActive: true,
        isRequired: true,
      }),
      makeRequirement({
        id: 'doc_passport',
        name: 'Passport',
        documentType: 'id_passport',
        categoryId: 'cat_id',
        isActive: false,
      }),
      makeRequirement({
        id: 'doc_hidden_cat',
        name: 'Secret Doc',
        documentType: 'custom_secret',
        categoryId: 'cat_inactive',
        isActive: true,
      }),
    ];

    const items = buildDocumentItemsFromRequirements(categories, requirements);
    expect(items).toHaveLength(1);
    expect(items[0]?.id).toBe('doc_aadhaar');
    expect(items[0]?.name).toBe('Aadhaar Card');
    expect(items[0]?.category).toBe('Identity Proof');
    expect(items[0]?.allowedFormats).toEqual(['pdf', 'jpg']);
    expect(items[0]?.maxFileSizeMb).toBe(5);
  });

  it('filters scoped documents by employmentType and departmentId applicability', () => {
    const categories = [makeCategory({ id: 'cat_id', name: 'Identity Proof' })];
    const requirements = [
      makeRequirement({
        id: 'doc_all',
        name: 'PAN Card',
        documentType: 'id_pan',
        categoryId: 'cat_id',
      }),
      makeRequirement({
        id: 'doc_contract_only',
        name: 'Contractor Agreement',
        documentType: 'contract_nda',
        categoryId: 'cat_id',
        applicability: {
          allEmployees: false,
          employmentTypes: ['contract'],
          departmentIds: [],
          locationIds: [],
          pipelineIds: [],
          stageKeys: [],
        },
      }),
    ];

    const fullTimeItems = buildDocumentItemsFromRequirements(categories, requirements, {
      employmentType: 'full_time',
    });
    expect(fullTimeItems.map((i) => i.name)).toEqual(['PAN Card']);

    const contractItems = buildDocumentItemsFromRequirements(categories, requirements, {
      employmentType: 'contract',
    });
    expect(contractItems.map((i) => i.name)).toEqual(['PAN Card', 'Contractor Agreement']);
  });

  it('renders only configured Settings documents and honors upload limits', () => {
    const categories = [makeCategory({ id: 'cat_id', name: 'Identity Proof' })];
    const requirements = [
      makeRequirement({
        id: 'doc_custom',
        name: 'Police Clearance Certificate',
        documentType: 'police_clearance',
        categoryId: 'cat_id',
        isRequired: true,
        description: 'Latest verification certificate',
        uploadConfig: {
          allowedFormats: ['pdf'],
          maxFileSizeMb: 2,
          allowMultiple: false,
          maxFiles: 1,
          expiryApplicable: false,
          requireExpiry: false,
        },
      }),
    ];
    const items = buildDocumentItemsFromRequirements(categories, requirements);

    const html = renderToStaticMarkup(<DocumentsSection documents={items} />);
    expect(html).toContain('Police Clearance Certificate');
    expect(html).toContain('Accepted: PDF (max 2 MB)');
    expect(html).toContain('Latest verification certificate');
    expect(html).not.toContain('Voter ID');
    expect(html).not.toContain('Class 10 Marksheet');
  });

  it('renders empty state when zero active documents are configured', () => {
    const html = renderToStaticMarkup(<DocumentsSection documents={[]} />);
    expect(html).toContain('No required documents configured');
  });
});
