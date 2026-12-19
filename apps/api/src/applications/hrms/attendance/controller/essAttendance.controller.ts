import type { Request, Response, NextFunction } from 'express';
import { EssAttendanceService } from '../service/essAttendance.service.js';
import { attendanceOnDutyService } from '../service/attendanceOnDuty.service.js';
import { readDeviceCookie, setDeviceCookie } from '../../../../platform/auth/cookies.js';

/** ESS endpoints of the Attendance module: /attendance*. */
export class EssAttendanceController {
  constructor(private readonly service: EssAttendanceService = new EssAttendanceService()) {}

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
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;
      const record = await this.service.checkIn(req.employeeContext!, {
        ...req.body,
        clientIp: req.ip,
        deviceToken: readDeviceCookie(req),
        userAgent,
        onDeviceRegistered: (token) => setDeviceCookie(res, token),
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
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;
      const record = await this.service.checkOut(req.employeeContext!, {
        notes: typeof req.body?.notes === 'string' ? req.body.notes : undefined,
        source: req.body?.source,
        deviceMetadata: req.body?.deviceMetadata,
        clientIp: req.ip,
        deviceToken: readDeviceCookie(req),
        userAgent,
        onDeviceRegistered: (token) => setDeviceCookie(res, token),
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
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;
      const result = await this.service.startBreak(req.employeeContext!, {
        ...req.body,
        clientIp: req.ip,
        deviceToken: readDeviceCookie(req),
        userAgent,
        onDeviceRegistered: (token) => setDeviceCookie(res, token),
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
      const userAgent =
        typeof req.headers['user-agent'] === 'string' ? req.headers['user-agent'] : undefined;
      const result = await this.service.endBreak(req.employeeContext!, {
        ...req.body,
        clientIp: req.ip,
        deviceToken: readDeviceCookie(req),
        userAgent,
        onDeviceRegistered: (token) => setDeviceCookie(res, token),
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

  getOnDutyTypes = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = req.employeeContext!;
      const data = await attendanceOnDutyService.getConfiguredOdTypes(ctx.tenantId, ctx.companyId);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  submitOnDuty = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = req.employeeContext!;
      const userId = req.user?.id ?? ctx.id;
      const result = await attendanceOnDutyService.createRequest(
        ctx.tenantId,
        ctx.companyId,
        {
          ...req.body,
          employeeId: ctx.id,
        },
        userId,
      );
      res.status(201).json({ data: result });
    } catch (err) {
      next(err);
    }
  };
}

export const essAttendanceController = new EssAttendanceController();
