import type { Request, Response, NextFunction } from 'express';
import { EssProfileService } from '../service/essProfile.service.js';
import { requireRecordId } from '../../ess/shared/essRecordId.js';

/** ESS endpoints of the Workforce module: /profile*, /career-history, /documents*, /requests*. */
export class EssProfileController {
  constructor(private readonly service: EssProfileService = new EssProfileService()) {}

  getProfile = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = await this.service.getFullProfile(req.employeeContext!);
      res.status(200).json({ data: profile });
    } catch (err) {
      next(err);
    }
  };

  getCareerHistory = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getCareerHistory(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  createProfileChangeRequest = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.createProfileChangeRequest(req.employeeContext!, req.body);
      res.status(201).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  updateContactDetails = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = await this.service.updateContactDetails(req.employeeContext!, req.body);
      res.status(200).json({ data: profile });
    } catch (err) {
      next(err);
    }
  };

  updateEmergencyContacts = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = await this.service.updateEmergencyContacts(req.employeeContext!, req.body);
      res.status(200).json({ data: profile });
    } catch (err) {
      next(err);
    }
  };

  updateFamilyMembers = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const profile = await this.service.updateFamilyMembers(req.employeeContext!, req.body);
      res.status(200).json({ data: profile });
    } catch (err) {
      next(err);
    }
  };

  getProfileChangeRequests = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const requests = await this.service.getProfileChangeRequests(req.employeeContext!);
      res.status(200).json({ data: requests });
    } catch (err) {
      next(err);
    }
  };

  getDocuments = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getDocumentsWorkspace(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  submitDocument = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const doc = await this.service.submitDocument(req.employeeContext!, req.body);
      res.status(201).json({ data: doc });
    } catch (err) {
      next(err);
    }
  };

  getRequests = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getRequestsWorkspace(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  cancelRequest = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.cancelRequest(
        req.employeeContext!,
        requireRecordId(req),
        req.user?.id,
      );
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  createRequest = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.createServiceRequest(req.employeeContext!, req.body);
      res.status(201).json({ data: result });
    } catch (err) {
      next(err);
    }
  };
}

export const essProfileController = new EssProfileController();
