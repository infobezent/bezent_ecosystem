import { Router } from 'express';
import { essProfileController } from '../controller/essProfile.controller.js';

/**
 * Workforce self-service endpoints, served at /api/v1/ess: the employee's own
 * profile, career history, documents and requests.
 * Mounted by the ESS router (hrms/ess/routes/ess.routes.ts), which runs
 * requirePlatformAuth and requireEssAuth first and sets req.employeeContext.
 */
export const essProfileRouter = Router();

// Profile & Profile Change Requests
essProfileRouter.get('/profile', essProfileController.getProfile);
essProfileRouter.get('/career-history', essProfileController.getCareerHistory);
essProfileRouter.put('/profile/personal', essProfileController.updateContactDetails);
essProfileRouter.put('/profile/emergency-contacts', essProfileController.updateEmergencyContacts);
essProfileRouter.put('/profile/family-members', essProfileController.updateFamilyMembers);
essProfileRouter.get('/profile/change-requests', essProfileController.getProfileChangeRequests);
essProfileRouter.post('/profile/change-requests', essProfileController.createProfileChangeRequest);

// Documents
essProfileRouter.get('/documents', essProfileController.getDocuments);
essProfileRouter.post('/documents/upload', essProfileController.submitDocument);

// Requests (Unified Ledger)
essProfileRouter.get('/requests', essProfileController.getRequests);
essProfileRouter.post('/requests', essProfileController.createRequest);
essProfileRouter.post('/requests/:id/cancel', essProfileController.cancelRequest);
