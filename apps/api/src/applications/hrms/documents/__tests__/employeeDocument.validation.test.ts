import { describe, it, expect } from 'vitest';
import {
  validateCreateEmployeeDocument,
  validateListEmployeeDocumentsQuery,
  validateUpdateEmployeeDocument,
} from '../validation/employeeDocument.schema.js';
import { expiryStateOf, expiryWindow } from '../service/employeeDocument.service.js';
import { ValidationError } from '../../../../app/errors/AppError.js';

function detailsOf(fn: () => unknown): Record<string, string> {
  try {
    fn();
  } catch (err) {
    expect(err).toBeInstanceOf(ValidationError);
    return (err as ValidationError).details ?? {};
  }
  throw new Error('Expected ValidationError');
}

describe('Employee document validation', () => {
  const base = {
    employeeId: 'emp_1',
    category: 'personal_identity',
    documentName: ' PAN Card ',
    documentNumber: ' ABCDE1234F ',
  };

  it('accepts metadata and trims values', () => {
    expect(validateCreateEmployeeDocument({ ...base, expiryDate: '2030-01-31' })).toEqual({
      employeeId: 'emp_1',
      category: 'personal_identity',
      documentName: 'PAN Card',
      documentNumber: 'ABCDE1234F',
      expiryDate: '2030-01-31',
    });
  });

  it('accepts only the approved categories', () => {
    for (const category of [
      'personal_identity',
      'address_proof',
      'education',
      'previous_employment',
      'bank_payroll',
      'tax_other',
    ]) {
      expect(validateCreateEmployeeDocument({ ...base, category }).category).toBe(category);
    }
    expect(
      detailsOf(() => validateCreateEmployeeDocument({ ...base, category: 'medical' })).category,
    ).toBeDefined();
  });

  it('requires employee and document name and a real expiry date', () => {
    const details = detailsOf(() =>
      validateCreateEmployeeDocument({ category: 'education', expiryDate: '2030-02-30' }),
    );
    expect(details.employeeId).toBeDefined();
    expect(details.documentName).toBeDefined();
    expect(details.expiryDate).toBeDefined();
  });

  it('does not accept status or verificationRemarks on creation', () => {
    const details = detailsOf(() =>
      validateCreateEmployeeDocument({
        ...base,
        status: 'verified',
        verificationRemarks: 'ok',
      }),
    );
    expect(details.status).toContain('Pending');
    expect(details.verificationRemarks).toBeDefined();
  });

  it('validates optional file attachment payload', () => {
    const samplePdf = Buffer.from('%PDF-1.4\nsample').toString('base64');
    const parsed = validateCreateEmployeeDocument({
      ...base,
      attachment: {
        fileName: 'dir/sub\\pan.pdf',
        mimeType: 'application/pdf',
        dataBase64: `data:application/pdf;base64,${samplePdf}`,
      },
    });
    expect(parsed.attachment).toEqual({
      fileName: 'dirsubpan.pdf',
      mimeType: 'application/pdf',
      dataBase64: samplePdf,
    });

    const badMime = detailsOf(() =>
      validateCreateEmployeeDocument({
        ...base,
        attachment: {
          fileName: 'bad.exe',
          mimeType: 'application/x-msdownload',
          dataBase64: 'abc',
        },
      }),
    );
    expect(badMime.attachment).toContain('PDF, PNG, JPG, or WEBP');

    const tooLarge = detailsOf(() =>
      validateCreateEmployeeDocument({
        ...base,
        attachment: {
          fileName: 'huge.pdf',
          mimeType: 'application/pdf',
          dataBase64: Buffer.alloc(5 * 1024 * 1024 + 1, 65).toString('base64'),
        },
      }),
    );
    expect(tooLarge.attachment).toContain('5 MB');
  });

  it('validates partial updates for manual entries and verification fields', () => {
    const sampleImg = Buffer.from('fake-png-bytes').toString('base64');
    expect(
      validateUpdateEmployeeDocument({
        documentName: ' Updated PAN ',
        documentNumber: ' NEW123 ',
        expiryDate: '',
        status: 'verified',
        verificationRemarks: ' Checked ',
        attachment: { fileName: 'pan.png', mimeType: 'image/png', dataBase64: sampleImg },
      }),
    ).toEqual({
      documentName: 'Updated PAN',
      documentNumber: 'NEW123',
      expiryDate: null,
      status: 'verified',
      verificationRemarks: 'Checked',
      attachment: { fileName: 'pan.png', mimeType: 'image/png', dataBase64: sampleImg },
    });

    const invalid = detailsOf(() =>
      validateUpdateEmployeeDocument({ documentName: '', status: 'bogus', expiryDate: 'bad' }),
    );
    expect(invalid.documentName).toBeDefined();
    expect(invalid.status).toBeDefined();
    expect(invalid.expiryDate).toBeDefined();
  });

  it('sanitizes list parameters', () => {
    expect(
      validateListEmployeeDocumentsQuery({
        page: '0',
        pageSize: '500',
        view: 'bogus',
        category: 'education',
        status: 'nope',
        search: '  pan ',
        departmentId: ' dept_1 ',
      }),
    ).toEqual({
      page: 1,
      pageSize: 25,
      view: 'all',
      category: 'education',
      search: 'pan',
      departmentId: 'dept_1',
    });
  });
});

describe('Expiry derivation', () => {
  const window = expiryWindow('2026-09-25');

  it('uses a 30-day warning window', () => {
    expect(window).toEqual({ today: '2026-09-25', warningUntil: '2026-10-25' });
  });

  it('derives state only from a real expiry date', () => {
    expect(expiryStateOf(null, window)).toBeNull();
    expect(expiryStateOf('2026-09-24', window)).toBe('expired');
    expect(expiryStateOf('2026-09-25', window)).toBe('expiring');
    expect(expiryStateOf('2026-10-25', window)).toBe('expiring');
    expect(expiryStateOf('2026-10-26', window)).toBe('valid');
  });
});
