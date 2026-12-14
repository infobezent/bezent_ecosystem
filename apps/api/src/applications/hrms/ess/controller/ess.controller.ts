import type { Request, Response, NextFunction } from 'express';
import { EssService } from '../service/ess.service.js';
import { AppError } from '../../../../app/errors/AppError.js';

export class EssController {
  constructor(private readonly service: EssService = new EssService()) {}

  getDashboard = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getDashboardData(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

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

  getAttendance = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const month = typeof req.query.month === 'string' ? req.query.month : undefined;
      const attendance = await this.service.getAttendanceWorkspace(req.employeeContext!, month);
      res.status(200).json({ data: attendance });
    } catch (err) {
      next(err);
    }
  };

  private resolveEssClientChannel(req: Request): 'web' | 'mobile' | undefined {
    const ua = typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : '';
    // Browser indicators take precedence over x-bezent-client so browser requests cannot
    // spoof a mobile channel via custom headers.
    if (
      req.headers['sec-fetch-mode'] ||
      req.headers.origin ||
      req.headers.referer ||
      /Mozilla\/|Chrome\/|Safari\/|Firefox\/|Edg\//i.test(ua)
    ) {
      return 'web';
    }
    // Note: HTTP headers / User-Agent are not cryptographic proof of native app identity;
    // signed mobile app attestation is not yet available in this platform.
    const explicitHeader = req.headers['x-bezent-client'];
    if (typeof explicitHeader === 'string') {
      const normalized = explicitHeader.trim().toLowerCase();
      if (normalized === 'web' || normalized === 'mobile') return normalized;
    }
    if (/BezentMobile|okhttp|CFNetwork|Dart\//i.test(ua)) {
      return 'mobile';
    }
    return undefined;
  }

  checkIn = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const record = await this.service.checkIn(req.employeeContext!, {
        ...req.body,
        clientIp: req.ip,
        verifiedSource: this.resolveEssClientChannel(req),
        strictChannelValidation: true,
      });
      res.status(200).json({ data: record });
    } catch (err) {
      next(err);
    }
  };

  checkOut = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const record = await this.service.checkOut(req.employeeContext!, {
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
        source: req.body?.source,
        deviceMetadata: req.body?.deviceMetadata,
        clientIp: req.ip,
        verifiedSource: this.resolveEssClientChannel(req),
        strictChannelValidation: true,
      });
      res.status(200).json({ data: record });
    } catch (err) {
      next(err);
    }
  };

  startBreak = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.startBreak(req.employeeContext!, {
        ...req.body,
        clientIp: req.ip,
        verifiedSource: this.resolveEssClientChannel(req),
        strictChannelValidation: true,
      });
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  endBreak = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.endBreak(req.employeeContext!, {
        ...req.body,
        clientIp: req.ip,
        verifiedSource: this.resolveEssClientChannel(req),
        strictChannelValidation: true,
      });
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  regularizeAttendance = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.regularizeAttendance(
        req.employeeContext!,
        req.body,
        req.user?.id,
      );
      res.status(201).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  getAttendanceRegularizations = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getAttendanceRegularizations(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  getLeaveWorkspace = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getLeaveWorkspace(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  getLeaveTransactions = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getLeaveTransactions(req.employeeContext!, req.query);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  previewLeave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.previewLeave(req.employeeContext!, req.body, req.user?.id);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  applyLeave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const request = await this.service.applyLeave(req.employeeContext!, req.body, req.user?.id);
      res.status(201).json({ data: request });
    } catch (err) {
      next(err);
    }
  };

  getLeaveApprovals = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getLeaveApprovals(req.employeeContext!, req.user?.id);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  approveLeave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.decideLeaveApproval(
        req.employeeContext!,
        req.user?.id,
        String(req.params.approvalId),
        'approved',
        req.body?.comment,
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  rejectLeave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.decideLeaveApproval(
        req.employeeContext!,
        req.user?.id,
        String(req.params.approvalId),
        'rejected',
        req.body?.comment,
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  cancelLeave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.cancelLeave(
        req.employeeContext!,
        requireRecordId(req),
        req.user?.id,
      );
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  getTimesheets = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getTimesheetsWorkspace(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  logTimesheet = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const entry = await this.service.logTimesheet(req.employeeContext!, req.body);
      res.status(201).json({ data: entry });
    } catch (err) {
      next(err);
    }
  };

  submitTimesheets = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.submitTimesheets(req.employeeContext!, req.body?.ids);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  updateTimesheet = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const entry = await this.service.updateTimesheet(
        req.employeeContext!,
        requireRecordId(req),
        req.body,
      );
      res.status(200).json({ data: entry });
    } catch (err) {
      next(err);
    }
  };

  deleteTimesheet = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.deleteTimesheet(req.employeeContext!, requireRecordId(req));
      res.status(200).json({ data: result });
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
      const result = await this.service.cancelRequest(req.employeeContext!, requireRecordId(req));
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

  getTasks = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getTasksWorkspace(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  updateTaskStatus = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.updateTaskStatus(
        req.employeeContext!,
        requireRecordId(req),
        req.body?.status,
      );
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  getNotifications = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = await this.service.getNotificationsWorkspace(req.employeeContext!);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  markNotificationRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.markNotificationRead(
        req.employeeContext!,
        requireRecordId(req),
      );
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  markAllNotificationsRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.markAllNotificationsRead(req.employeeContext!);
      res.status(200).json({ data: result });
    } catch (err) {
      next(err);
    }
  };

  getPayslips = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const status = this.service.getPayslipsStatus(req.employeeContext!);
      res.status(200).json({ data: status });
    } catch (err) {
      next(err);
    }
  };
}

function requireRecordId(req: Request): string {
  const rawId = req.params.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!id) {
    throw new AppError('Record ID is required', 400, 'VALIDATION_ERROR');
  }
  return id;
}

export const essController = new EssController();
