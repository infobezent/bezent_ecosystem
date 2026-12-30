import {
  createDocument,
  readFileAsDocumentAttachment,
  type CreateEmployeeDocumentInput,
  type DocumentCategory,
  type EmployeeDocumentAttachmentInput,
} from '../../documents/api/documentsApi';
import type { RegistrationFormData } from '../types/registration.types';

/** Maps the registration form's document groups onto the Records document categories. */
export function toRecordCategory(group: string, name: string): DocumentCategory {
  switch (group) {
    case 'Identity & Government Documents':
    case 'Identity Proof':
      return 'personal_identity';
    case 'Address Proof Documents':
    case 'Address Proof':
      return 'address_proof';
    case 'Educational Records':
    case 'Educational Certificates':
      return 'education';
    case 'Professional History':
    case 'Employment Documents':
      return 'previous_employment';
    case 'Bank Documents':
    case 'Financial & Tax Documents':
      return /tax|pan|form\s*16|tds/i.test(name) ? 'tax_other' : 'bank_payroll';
    default: {
      if (/identity|gov|kyc|aadhaar|passport|voter/i.test(group)) return 'personal_identity';
      if (/address|residence/i.test(group)) return 'address_proof';
      if (/edu|academic|degree|certificate/i.test(group)) return 'education';
      if (/employ|experience|professional/i.test(group)) return 'previous_employment';
      if (/bank|payroll|salary/i.test(group)) return 'bank_payroll';
      return /tax|pan|form\s*16|tds|nda|medical|other/i.test(`${group} ${name}`)
        ? 'tax_other'
        : 'bank_payroll';
    }
  }
}

function attachmentFromDataUrl(
  fileName: string,
  previewUrl?: string,
): EmployeeDocumentAttachmentInput | null {
  if (!previewUrl) return null;
  const match = /^data:(image\/(?:png|jpeg|webp)|application\/pdf);base64,(.+)$/i.exec(previewUrl);
  if (!match || !match[1] || !match[2]) return null;
  return {
    fileName: fileName || 'passport-photo.jpg',
    mimeType: match[1].toLowerCase(),
    dataBase64: match[2],
  };
}

/**
 * After an employee is created or updated during registration/edit, uploads and
 * files every attached document into that employee's Records folder. Returns
 * how many could not be saved (the employee itself is already saved).
 */
export async function syncRegistrationDocuments(
  employeeId: string,
  formData: RegistrationFormData,
): Promise<number> {
  const pending: Array<{
    category: DocumentCategory;
    documentName: string;
    documentNumber: string | null;
    file?: File | null;
    attachment?: EmployeeDocumentAttachmentInput | null;
  }> = [];

  for (const item of formData.documents.items) {
    const file = (item as { file?: File | null }).file;
    if (file instanceof File) {
      pending.push({
        category: toRecordCategory(item.category, item.name),
        documentName: item.name,
        documentNumber: item.docNumber.trim() || null,
        file,
      });
    }
  }

  const photo = formData.documents.passportPhoto;
  if (photo?.file instanceof File) {
    pending.push({
      category: 'personal_identity',
      documentName: 'Passport-Size Photograph',
      documentNumber: null,
      file: photo.file,
    });
  } else if (photo?.fileName && photo?.previewUrl) {
    const parsed = attachmentFromDataUrl(photo.fileName, photo.previewUrl);
    if (parsed) {
      pending.push({
        category: 'personal_identity',
        documentName: 'Passport-Size Photograph',
        documentNumber: null,
        attachment: parsed,
      });
    }
  }

  if (pending.length === 0) return 0;

  const results = await Promise.allSettled(
    pending.map(async (entry) => {
      const attachment =
        entry.attachment ?? (entry.file ? await readFileAsDocumentAttachment(entry.file) : null);
      if (!attachment) return;
      const payload: CreateEmployeeDocumentInput = {
        employeeId,
        category: entry.category,
        documentName: entry.documentName,
        documentNumber: entry.documentNumber,
        attachment: {
          fileName: attachment.fileName,
          mimeType: attachment.mimeType,
          dataBase64: attachment.dataBase64,
        },
      };
      return createDocument(payload);
    }),
  );
  return results.filter((r) => r.status === 'rejected').length;
}
