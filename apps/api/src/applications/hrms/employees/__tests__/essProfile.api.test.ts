import { describe, it, expect, beforeAll } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../../../../app/server/createApp.js';
import { isDatabaseConfigured, getDb } from '../../../../db/connection.js';
import { employeeActions, employeeBankAccounts, employeeDocuments } from '../../../../db/schema.js';
import { essFixture, seedEssApiFixture } from '../../ess/__tests__/support/essApiFixture.js';

describe('ESS Workforce API: profile, career history, documents and requests (Phase 3)', () => {
  const app = createApp();

  const { tenantId, companyId, employeeId } = essFixture;

  let employeeToken: string;
  let nonEmployeeToken: string;

  beforeAll(async () => {
    if (!isDatabaseConfigured) return;
    ({ employeeToken, nonEmployeeToken } = await seedEssApiFixture());
  });

  describe('My Profile & Profile Change Requests', () => {
    it('returns full employee profile with masked bank details', async () => {
      const res = await request(app)
        .get('/api/v1/ess/profile')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      expect(res.body.data.employee.email).toBe('ess_emp@test.example');
      expect(res.body.data.employee.employmentStatus).toBe('active');
      expect(res.body.data.employee.workPhone).toBe('+91 9988776655');
      expect(res.body.data.employee.probationEndDate).toBe('2024-06-30');
      expect(res.body.data.employee.confirmationDate).toBe('2024-07-01');
      expect(res.body.data.employee.noticePeriodDays).toBe(60);
      expect(res.body.data.employee.departmentCode).toBe('ENG');
      expect(res.body.data.employee.designationCode).toBe('SFE');
      expect(res.body.data.employee.reportingManagerDesignation).toBe('Engineering Director');
      expect(Array.isArray(res.body.data.careerHistory)).toBe(true);
    });

    it('submits a valid profile change request', async () => {
      const res = await request(app)
        .post('/api/v1/ess/profile/change-requests')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          subject: 'Update Emergency Contact Address',
          section: 'emergency_contact',
          reason: 'Relocated to new apartment',
          changes: {
            phone: '+91 9876543210',
            address: '42 MG Road, Bengaluru',
          },
        });

      expect(res.status).toBe(201);
      expect(res.body.data.id).toBeDefined();
      expect(res.body.data.status).toBe('pending');
      expect(res.body.data.requestType).toBe('profile_change');
    });

    it('updates contact details directly via self-service', async () => {
      const res = await request(app)
        .put('/api/v1/ess/profile/personal')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          personalEmail: 'alex.doe.personal@gmail.com',
          homePhone: '+91 9123456789',
          addressStreet: '123 Residency Road',
          addressCity: 'Bengaluru',
          addressState: 'Karnataka',
          addressPostalCode: '560025',
          addressCountry: 'India',
          isPermanentSameAsCurrent: true,
        });

      expect(res.status).toBe(200);
      expect(res.body.data.personal.personalEmail).toBe('alex.doe.personal@gmail.com');
      expect(res.body.data.personal.addressCity).toBe('Bengaluru');
    });

    it('updates emergency contacts with valid primary uniqueness', async () => {
      const res = await request(app)
        .put('/api/v1/ess/profile/emergency-contacts')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send([
          {
            priority: 'primary',
            name: 'Pooja Doe',
            relationship: 'Spouse',
            phone: '+91 9988776655',
            email: 'pooja.doe@example.com',
            address: '123 Residency Road, Bengaluru',
          },
        ]);

      expect(res.status).toBe(200);
      expect(res.body.data.emergencyContacts).toHaveLength(1);
      expect(res.body.data.emergencyContacts[0].name).toBe('Pooja Doe');
      expect(res.body.data.emergencyContacts[0].priority).toBe('primary');
    });

    it('rejects emergency contacts without a primary contact', async () => {
      const res = await request(app)
        .put('/api/v1/ess/profile/emergency-contacts')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send([
          {
            priority: 'secondary',
            name: 'Rohan Doe',
            relationship: 'Brother',
            phone: '+91 9988776654',
          },
        ]);

      expect(res.status).toBe(400);
      expect(res.body.error.message).toContain('primary emergency contact is required');
    });

    it('updates family members and retrieves profile change requests', async () => {
      const famRes = await request(app)
        .put('/api/v1/ess/profile/family-members')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send([
          {
            name: 'Aarav Doe',
            relationship: 'Son',
            dateOfBirth: '2020-05-15',
            phone: '+91 9988776655',
          },
        ]);

      expect(famRes.status).toBe(200);
      expect(famRes.body.data.familyMembers).toHaveLength(1);
      expect(famRes.body.data.familyMembers[0].name).toBe('Aarav Doe');

      const reqRes = await request(app)
        .get('/api/v1/ess/profile/change-requests')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(reqRes.status).toBe(200);
      expect(Array.isArray(reqRes.body.data)).toBe(true);
      expect(reqRes.body.data.length).toBeGreaterThan(0);
    });
  });

  describe('Documents', () => {
    it('uploads an employee personal document', async () => {
      const res = await request(app)
        .post('/api/v1/ess/documents/upload')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          category: 'personal_identity',
          documentName: 'Aadhaar Card',
          documentNumber: 'XXXX-XXXX-1234',
        });

      expect(res.status).toBe(201);
      expect(res.body.data.status).toBe('pending');
      expect(res.body.data.documentName).toBe('Aadhaar Card');
    });

    it('retrieves employee documents', async () => {
      const res = await request(app)
        .get('/api/v1/ess/documents')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      expect(res.body.data.documents.length).toBeGreaterThan(0);
    });
  });

  describe('Unknown record ids', () => {
    it.each([['post', '/api/v1/ess/requests/missing-id/cancel']] as const)(
      '%s %s answers 404 instead of 500',
      async (method, url) => {
        const res = await request(app)
          [method](url)
          .set('Authorization', `Bearer ${employeeToken}`)
          .set('X-Company-Id', companyId)
          .send({});

        expect(res.status).toBe(404);
      },
    );
  });

  describe('Secure Career History (/api/v1/ess/career-history)', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app).get('/api/v1/ess/career-history');
      expect(res.status).toBe(401);
    });

    it('rejects non-employee users with 403', async () => {
      const res = await request(app)
        .get('/api/v1/ess/career-history')
        .set('Authorization', `Bearer ${nonEmployeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(403);
    });

    it('retrieves only authenticated employee finalized career events in deterministic order', async () => {
      const res = await request(app)
        .get('/api/v1/ess/career-history')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      const events = res.body.data;
      expect(Array.isArray(events)).toBe(true);

      // Exactly 2 applied career events should be present (designation_change and department_change)
      expect(events.length).toBe(2);

      // Deterministic order: 2024-06-01 first, then 2024-03-01
      expect(events[0].id).toBe('act_test_desig_01');
      expect(events[0].eventType).toBe('designation_change');
      expect(events[0].eventLabel).toBe('Designation Change');
      expect(events[0].effectiveDate).toBe('2024-06-01');
      expect(events[0].previousValue).toBe('Junior Frontend Engineer');
      expect(events[0].newValue).toBe('Senior Frontend Engineer');

      expect(events[1].id).toBe('act_test_dept_01');
      expect(events[1].eventType).toBe('department_change');
      expect(events[1].eventLabel).toBe('Department Transfer');
      expect(events[1].effectiveDate).toBe('2024-03-01');
      expect(events[1].previousValue).toBe('Quality Assurance');
      expect(events[1].newValue).toBe('Engineering');
    });

    it('sanitizes display values: never leaks raw surrogate IDs or UUIDs when labels are absent', async () => {
      // Insert an action where from/to are raw IDs and fromLabel/toLabel are missing or IDs
      await getDb()
        .insert(employeeActions)
        .values({
          id: 'act_test_raw_ids_01',
          tenantId,
          companyId,
          employeeId,
          actionType: 'designation_change',
          status: 'applied',
          effectiveDate: '2025-01-01',
          reason: 'Internal test role adjustment',
          requestedBy: 'usr_test_admin',
          changeData: {
            changes: [
              {
                field: 'designationId',
                from: 'desig_raw_surrogate_old',
                to: 'c8f78d91-49b0-4f51-b844-0b4458d9241b',
                fromLabel: null,
                toLabel: 'desig_surrogate_new',
              },
            ],
          },
          appliedAt: new Date(),
        });

      const res = await request(app)
        .get('/api/v1/ess/career-history')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      const rawIdAction = res.body.data.find((e: { id: string }) => e.id === 'act_test_raw_ids_01');
      expect(rawIdAction).toBeDefined();
      // Safe label validation returns null rather than exposing raw surrogate ID or UUID
      expect(rawIdAction.previousValue).toBeNull();
      expect(rawIdAction.newValue).toBeNull();
    });

    it('strictly excludes pending, cancelled, non-career, and other employees actions', async () => {
      const res = await request(app)
        .get('/api/v1/ess/career-history')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      const eventIds = res.body.data.map((e: { id: string }) => e.id);

      // Excludes pending action
      expect(eventIds).not.toContain('act_test_pending_01');
      // Excludes cancelled action
      expect(eventIds).not.toContain('act_test_cancelled_01');
      // Excludes termination action (non-career action type)
      expect(eventIds).not.toContain('act_test_term_01');
      // Excludes another employee's action
      expect(eventIds).not.toContain('act_test_other_emp_01');
    });

    it('never exposes confidential HR fields (reason, requestedBy, raw change_data)', async () => {
      const res = await request(app)
        .get('/api/v1/ess/career-history')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      for (const item of res.body.data) {
        expect(item.reason).toBeUndefined();
        expect(item.requestedBy).toBeUndefined();
        expect(item.cancellationReason).toBeUndefined();
        expect(item.changeData).toBeUndefined();
        expect(item.changes).toBeUndefined();
      }
    });

    it('returns empty array when employee has no applied career actions', async () => {
      await getDb().delete(employeeActions).where(eq(employeeActions.employeeId, employeeId));

      const res = await request(app)
        .get('/api/v1/ess/career-history')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBe(0);
    });
  });

  describe('Bank & ID Tab Data Security, Masking & Confidentiality', () => {
    it('masks salary bank account numbers and exposes bankLocation in full profile', async () => {
      const db = getDb();
      await db
        .insert(employeeBankAccounts)
        .values({
          employeeId,
          tenantId,
          companyId,
          accountHolderName: 'Rahul Dravid',
          accountNumber: '50100456789012',
          ifscCode: 'HDFC0001234',
          bankName: 'HDFC Bank',
          branchName: 'MG Road Branch',
          bankLocation: 'Bengaluru, Karnataka',
        })
        .onDuplicateKeyUpdate({
          set: {
            accountNumber: '50100456789012',
            bankName: 'HDFC Bank',
            branchName: 'MG Road Branch',
            bankLocation: 'Bengaluru, Karnataka',
          },
        });

      const res = await request(app)
        .get('/api/v1/ess/profile')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      const bank = res.body.data.bankAccount;
      expect(bank).toBeDefined();
      expect(bank.bankName).toBe('HDFC Bank');
      expect(bank.accountHolderName).toBe('Rahul Dravid');
      expect(bank.ifscCode).toBe('HDFC0001234');
      expect(bank.branchName).toBe('MG Road Branch');
      expect(bank.bankLocation).toBe('Bengaluru, Karnataka');
      expect(bank.maskedAccountNumber).toBe('••••••••9012');
      // Ensure raw accountNumber is NOT exposed as a property
      expect(bank.accountNumber).toBeUndefined();
      // Ensure full account number does not leak anywhere in HTTP response
      expect(res.text).not.toContain('50100456789012');
    });

    it('masks short bank account numbers (<=4 characters) without leaking raw digits', async () => {
      const db = getDb();
      await db
        .insert(employeeBankAccounts)
        .values({
          employeeId,
          tenantId,
          companyId,
          accountHolderName: 'Rahul Dravid',
          accountNumber: '4321',
          ifscCode: 'SBIN0001234',
          bankName: 'State Bank of India',
          branchName: 'Main Branch',
          bankLocation: 'Bengaluru',
        })
        .onDuplicateKeyUpdate({
          set: {
            accountNumber: '4321',
          },
        });

      const res = await request(app)
        .get('/api/v1/ess/profile')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      const bank = res.body.data.bankAccount;
      expect(bank).toBeDefined();
      // Masking edge-case fix: 4-digit number must be fully masked, never returned raw
      expect(bank.maskedAccountNumber).toBe('••••••••');
      expect(bank.accountNumber).toBeUndefined();
    });

    it('masks sensitive document identifiers in GET /api/v1/ess/documents', async () => {
      const db = getDb();
      // Clean up test documents
      await db.delete(employeeDocuments).where(eq(employeeDocuments.employeeId, employeeId));

      // Insert PAN, Aadhaar, Passport, UAN test documents
      for (const doc of [
        {
          id: 'doc_sec_pan_01',
          tenantId,
          companyId,
          employeeId,
          category: 'personal_identity' as const,
          documentType: 'pan',
          documentName: 'PAN Card',
          documentNumber: 'ABCDE1234F',
          status: 'verified' as const,
          fileKey: 'docs/test-pan.pdf',
          fileName: 'pan.pdf',
          fileSize: 1024,
          mimeType: 'application/pdf',
        },
        {
          id: 'doc_sec_aadhaar_01',
          tenantId,
          companyId,
          employeeId,
          category: 'personal_identity' as const,
          documentType: 'aadhaar',
          documentName: 'Aadhaar Card',
          documentNumber: '987654321098',
          status: 'verified' as const,
          fileKey: 'docs/test-aadhaar.pdf',
          fileName: 'aadhaar.pdf',
          fileSize: 2048,
          mimeType: 'application/pdf',
        },
        {
          id: 'doc_sec_passport_01',
          tenantId,
          companyId,
          employeeId,
          category: 'personal_identity' as const,
          documentType: 'passport',
          documentName: 'Passport',
          documentNumber: 'K1234567',
          status: 'verified' as const,
          fileKey: 'docs/test-passport.pdf',
          fileName: 'passport.pdf',
          fileSize: 3072,
          mimeType: 'application/pdf',
        },
        {
          id: 'doc_sec_uan_01',
          tenantId,
          companyId,
          employeeId,
          category: 'tax_other' as const,
          documentType: 'uan',
          documentName: 'UAN Card',
          documentNumber: '100987654321',
          status: 'verified' as const,
          fileKey: 'docs/test-uan.pdf',
          fileName: 'uan.pdf',
          fileSize: 1500,
          mimeType: 'application/pdf',
        },
      ]) {
        await db.insert(employeeDocuments).values(doc);
      }

      const res = await request(app)
        .get('/api/v1/ess/documents')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      const docs = res.body.data.documents;
      expect(Array.isArray(docs)).toBe(true);

      const panDoc = docs.find((d: { id: string }) => d.id === 'doc_sec_pan_01');
      expect(panDoc).toBeDefined();
      expect(panDoc.documentNumber).toBe('••••••234F');

      const aadhaarDoc = docs.find((d: { id: string }) => d.id === 'doc_sec_aadhaar_01');
      expect(aadhaarDoc).toBeDefined();
      expect(aadhaarDoc.documentNumber).toBe('•••• •••• 1098');

      const passportDoc = docs.find((d: { id: string }) => d.id === 'doc_sec_passport_01');
      expect(passportDoc).toBeDefined();
      expect(passportDoc.documentNumber).toBe('K••••567');

      const uanDoc = docs.find((d: { id: string }) => d.id === 'doc_sec_uan_01');
      expect(uanDoc).toBeDefined();
      expect(uanDoc.documentNumber).toBe('••••••••4321');

      // Ensure raw sensitive strings do not leak anywhere in JSON output
      expect(res.text).not.toContain('ABCDE1234F');
      expect(res.text).not.toContain('987654321098');
      expect(res.text).not.toContain('100987654321');
    });

    it('omits internal verification remarks unless resubmission or correction is required', async () => {
      const db = getDb();
      await db.delete(employeeDocuments).where(eq(employeeDocuments.employeeId, employeeId));

      for (const doc of [
        {
          id: 'doc_remarks_verified',
          tenantId,
          companyId,
          employeeId,
          category: 'personal_identity' as const,
          documentName: 'Verified Govt ID',
          documentNumber: 'ID99998888',
          status: 'verified' as const,
          verificationRemarks: 'Confidential Internal HR remark: NSDL audit approved',
          fileKey: 'docs/test-v.pdf',
          fileName: 'v.pdf',
          fileSize: 1024,
          mimeType: 'application/pdf',
        },
        {
          id: 'doc_remarks_resubmit',
          tenantId,
          companyId,
          employeeId,
          category: 'personal_identity' as const,
          documentName: 'Rejected ID',
          documentNumber: 'ID77776666',
          status: 'resubmission_required' as const,
          verificationRemarks: 'Document copy is blurry; please re-upload clear color scan.',
          fileKey: 'docs/test-r.pdf',
          fileName: 'r.pdf',
          fileSize: 1024,
          mimeType: 'application/pdf',
        },
      ]) {
        await db.insert(employeeDocuments).values(doc);
      }

      const res = await request(app)
        .get('/api/v1/ess/documents')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      const docs = res.body.data.documents;
      expect(Array.isArray(docs)).toBe(true);

      const verifiedDoc = docs.find((d: { id: string }) => d.id === 'doc_remarks_verified');
      expect(verifiedDoc.verificationRemarks).toBeNull();
      expect(res.text).not.toContain('Confidential Internal HR remark');

      const resubmitDoc = docs.find((d: { id: string }) => d.id === 'doc_remarks_resubmit');
      expect(resubmitDoc.verificationRemarks).toBe(
        'Document copy is blurry; please re-upload clear color scan.',
      );
    });

    it('strictly isolates documents: non-employee or another employee cannot read records', async () => {
      // Attempt to access documents without auth
      const noAuthRes = await request(app)
        .get('/api/v1/ess/documents')
        .set('X-Company-Id', companyId);
      expect(noAuthRes.status).toBe(401);

      // Attempt to access with non-employee token
      const nonEmpRes = await request(app)
        .get('/api/v1/ess/documents')
        .set('Authorization', `Bearer ${nonEmployeeToken}`)
        .set('X-Company-Id', companyId);
      expect(nonEmpRes.status).toBe(403);
    });
  });

  describe('ESS Profile Change Requests (Tab V1 API)', () => {
    it('blocks generic bank account modification with a clear statutory verification error', async () => {
      const res = await request(app)
        .post('/api/v1/ess/profile/change-requests')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          subject: 'Change salary account',
          section: 'bank_account',
          reason: 'Switched primary salary bank',
          changes: {
            field: 'accountNumber',
            proposedValue: '123456789012',
          },
        });

      expect(res.status).toBe(400);
      expect(res.body.error?.message || res.body.message).toContain(
        'Bank account modifications cannot be submitted through generic change requests',
      );
    });

    it('rejects disallowed field keys for specified section', async () => {
      const res = await request(app)
        .post('/api/v1/ess/profile/change-requests')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          subject: 'Arbitrary modification',
          section: 'personal',
          reason: 'Testing validation',
          changes: {
            field: 'unauthorized_internal_field',
            proposedValue: 'bad_value',
          },
        });

      expect(res.status).toBe(400);
      expect(res.body.error?.message || res.body.message).toContain('Invalid field key');
    });

    it('successfully creates a valid personal profile change request', async () => {
      const res = await request(app)
        .post('/api/v1/ess/profile/change-requests')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          subject: 'Correction Request: Legal Full Name',
          section: 'personal',
          reason: 'Correcting legal name to match passport',
          changes: {
            field: 'name',
            fieldLabel: 'Legal Full Name',
            proposedValue: 'Arjun M. Mehta',
          },
        });

      expect(res.status).toBe(201);
      const reqData = res.body.data;
      expect(reqData.id).toBeDefined();
      expect(reqData.status).toBe('pending');
      expect(reqData.subject).toBe('Correction Request: Legal Full Name');
      expect(reqData.section).toBe('personal');
      expect(reqData.reason).toBe('Correcting legal name to match passport');
      expect(reqData.changes?.proposedValue).toBe('Arjun M. Mehta');
    });

    it('returns safe projected DTOs on GET change-requests without internal database IDs', async () => {
      const res = await request(app)
        .get('/api/v1/ess/profile/change-requests')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(res.status).toBe(200);
      const list = res.body.data;
      expect(Array.isArray(list)).toBe(true);
      expect(list.length).toBeGreaterThan(0);

      const firstItem = list[0];
      expect(firstItem.id).toBeDefined();
      expect(firstItem.status).toBeDefined();
      expect(firstItem.subject).toBeDefined();

      // Ensure internal DB metadata is stripped from egress
      expect(firstItem).not.toHaveProperty('tenantId');
      expect(firstItem).not.toHaveProperty('companyId');
      expect(firstItem).not.toHaveProperty('employeeId');
      expect(firstItem).not.toHaveProperty('reviewedByUserId');
    });

    it('cancels a pending change request and rejects cancelling an already cancelled request', async () => {
      // 1. Create a request to cancel
      const createRes = await request(app)
        .post('/api/v1/ess/profile/change-requests')
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId)
        .send({
          subject: 'Correction Request: Residential Street Address',
          section: 'address',
          reason: 'Moving to new apartment next month',
          changes: {
            field: 'addressStreet',
            proposedValue: 'Flat 402, Green Meadows',
          },
        });

      expect(createRes.status).toBe(201);
      const requestId = createRes.body.data.id;

      // 2. Cancel it
      const cancelRes = await request(app)
        .post(`/api/v1/ess/requests/${requestId}/cancel`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(cancelRes.status).toBe(200);
      expect(cancelRes.body.data.status).toBe('cancelled');

      // 3. Attempting to cancel again should fail
      const cancelAgainRes = await request(app)
        .post(`/api/v1/ess/requests/${requestId}/cancel`)
        .set('Authorization', `Bearer ${employeeToken}`)
        .set('X-Company-Id', companyId);

      expect(cancelAgainRes.status).toBe(409);
      expect(cancelAgainRes.body.error?.message || cancelAgainRes.body.message).toContain(
        "Cannot cancel request with status 'cancelled'",
      );
    });

    it('enforces isolation: rejects unauthenticated or non-employee requests', async () => {
      const noAuthRes = await request(app)
        .get('/api/v1/ess/profile/change-requests')
        .set('X-Company-Id', companyId);
      expect(noAuthRes.status).toBe(401);

      const nonEmpRes = await request(app)
        .get('/api/v1/ess/profile/change-requests')
        .set('Authorization', `Bearer ${nonEmployeeToken}`)
        .set('X-Company-Id', companyId);
      expect(nonEmpRes.status).toBe(403);
    });
  });
});
