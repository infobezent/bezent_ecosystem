import crypto from 'node:crypto';
import { BadRequestError, ForbiddenError } from '../../../../app/errors/AppError.js';
import {
  attendanceRepository,
  type AttendanceRepository,
} from '../repository/attendance.repository.js';
import {
  attendanceSettingsRepository,
  type AttendanceSettingsRepository,
} from '../repository/attendanceSettings.repository.js';
import type { AttendanceSecuritySettingsWithRemote } from '../types/attendance.types.js';

/**
 * Enforces the company's Location & Security settings on employee self-punches
 * (ESS web/mobile check-in and check-out).
 *
 * Unconfigured tenants keep today's behaviour: nothing blocks unless an admin
 * explicitly configured a strict geofence, an enforced IP allowlist, or a
 * throttle. Suspicious-but-allowed signals are returned as `flags` and stored
 * with the punch (`deviceMetadata.securityFlags`) for review.
 *
 * Not enforced here (no reliable data source yet): VPN/proxy detection and
 * max-devices-per-employee. Both need a client device identity / IP-intel feed.
 */

export const LOCATION_REQUIRED_CODE = 'LOCATION_REQUIRED';

/** Implied speed above which two consecutive punches are flagged as impossible travel. */
const IMPOSSIBLE_TRAVEL_KMH = 900;
const EARTH_RADIUS_METERS = 6_371_000;

export interface PunchSecurityInput {
  punchType: 'in' | 'out' | 'break_in' | 'break_out';
  workLocation?: string;
  clientIp?: string;
  deviceToken?: string;
  userAgent?: string;
  deviceMetadata?: Record<string, unknown>;
  verifiedSource?: 'web' | 'mobile' | 'biometric' | 'manual' | 'api' | 'kiosk';
  strictChannelValidation?: boolean;
  now?: Date;
}

const SELFIE_MAX_AGE_MS = 15 * 60 * 1000;
const GPS_MAX_AGE_MS = 120 * 1000;
const GPS_MAX_FUTURE_SKEW_MS = 30 * 1000;
const STRICT_30M_MAX_ACCURACY_METERS = 30;
const PLATFORM_MEDIA_PREFIX = '/api/v1/platform/media/';

function isValidImageMagicBytes(mime: string, buf: Buffer): boolean {
  if (buf.length < 64) return false;
  if (mime === 'png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mime === 'jpeg' || mime === 'jpg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

export interface PunchSecurityDecision {
  flags: string[];
  deviceMetadata: Record<string, unknown>;
  registeredDeviceToken?: string;
}

function hashDeviceToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function parseDeviceLabel(userAgent?: string, isMobile?: boolean): string {
  const ua = userAgent ?? '';
  let browser = 'Browser';
  if (/Edg\//i.test(ua)) browser = 'Edge';
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
  else if (/Firefox\//i.test(ua)) browser = 'Firefox';
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = 'Safari';
  else if (isMobile) browser = 'Mobile App';

  let os = '';
  if (/Windows/i.test(ua)) os = 'Windows';
  else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
  else if (/Android/i.test(ua)) os = 'Android';
  else if (/iPhone|iPad|iOS/i.test(ua)) os = 'iOS';
  else if (/Linux/i.test(ua)) os = 'Linux';

  return os ? `${browser} on ${os}` : browser;
}

interface Coordinates {
  latitude: number;
  longitude: number;
}

export function readCoordinates(meta?: Record<string, unknown>): Coordinates | null {
  if (!meta) return null;
  if (
    meta.latitude === undefined ||
    meta.longitude === undefined ||
    meta.latitude === null ||
    meta.longitude === null ||
    meta.latitude === '' ||
    meta.longitude === '' ||
    typeof meta.latitude === 'boolean' ||
    typeof meta.longitude === 'boolean'
  ) {
    return null;
  }
  const latitude = Number(meta.latitude);
  const longitude = Number(meta.longitude);
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) {
    return null;
  }
  return { latitude, longitude };
}

export function distanceMeters(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.min(1, Math.sqrt(h)));
}

function normalizeIp(ip: string): string {
  const trimmed = ip.trim();
  return trimmed.startsWith('::ffff:') ? trimmed.slice(7) : trimmed;
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const octet = Number(part);
    if (octet > 255) return null;
    value = value * 256 + octet;
  }
  return value;
}

function ipv6ToBigInt(rawIp: string): bigint | null {
  const ip = rawIp.split('%')[0]?.trim().toLowerCase() ?? '';
  if (!ip || !ip.includes(':')) return null;

  const doubleColonParts = ip.split('::');
  if (doubleColonParts.length > 2) return null;

  let groups: string[];
  if (doubleColonParts.length === 2) {
    const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
    const right = doubleColonParts[1] ? doubleColonParts[1].split(':') : [];
    const missing = 8 - (left.length + right.length);
    if (missing < 1) return null;
    groups = [...left, ...Array<string>(missing).fill('0'), ...right];
  } else {
    groups = ip.split(':');
    if (groups.length !== 8) return null;
  }

  let value = 0n;
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    value = (value << 16n) | BigInt(parseInt(group, 16));
  }
  return value;
}

/**
 * True for an allowlist entry that ipMatchesAllowlist can match: an IPv4 or
 * IPv6 address, or an IPv4 or IPv6 CIDR range (audit ATT-14).
 */
export function isValidAllowlistEntry(entry: string): boolean {
  const rule = entry.trim();
  if (!rule.includes('/')) {
    const ip = normalizeIp(rule);
    return ipv4ToInt(ip) !== null || ipv6ToBigInt(ip) !== null;
  }
  const [base, bitsRaw, extra] = rule.split('/');
  if (extra !== undefined || !/^\d{1,3}$/.test(bitsRaw ?? '')) return false;
  const bits = Number(bitsRaw);
  const ip = normalizeIp(base ?? '');
  if (ipv4ToInt(ip) !== null) return bits <= 32;
  return ipv6ToBigInt(ip) !== null && bits <= 128;
}

/** Matches IPv4 and IPv6 addresses against exact entries and CIDR ranges. */
export function ipMatchesAllowlist(clientIp: string, allowlist: string[]): boolean {
  const ip = normalizeIp(clientIp);
  const ip4Int = ipv4ToInt(ip);
  const ip6Int = ip4Int === null ? ipv6ToBigInt(ip) : null;

  return allowlist.some((entry) => {
    const rule = entry.trim();
    if (!rule) return false;

    if (!rule.includes('/')) {
      const normalizedRule = normalizeIp(rule);
      if (ip4Int !== null) {
        const rule4Int = ipv4ToInt(normalizedRule);
        return rule4Int !== null ? rule4Int === ip4Int : normalizedRule === ip;
      }
      if (ip6Int !== null) {
        const rule6Int = ipv6ToBigInt(normalizedRule);
        return rule6Int !== null
          ? rule6Int === ip6Int
          : normalizedRule.toLowerCase() === ip.toLowerCase();
      }
      return normalizedRule === ip;
    }

    const slashParts = rule.split('/');
    if (slashParts.length !== 2) return false;
    const [base, bitsRaw] = slashParts;
    if (!bitsRaw || !/^\d+$/.test(bitsRaw.trim())) return false;
    const bits = Number(bitsRaw.trim());
    const normalizedBase = normalizeIp(base ?? '');

    if (ip4Int !== null) {
      const base4Int = ipv4ToInt(normalizedBase);
      if (base4Int === null || bits < 0 || bits > 32) return false;
      if (bits === 0) return true;
      const mask = bits === 32 ? 0xffffffff : (~0 << (32 - bits)) >>> 0;
      return (ip4Int & mask) >>> 0 === (base4Int & mask) >>> 0;
    }

    if (ip6Int !== null) {
      const base6Int = ipv6ToBigInt(normalizedBase);
      if (base6Int === null || bits < 0 || bits > 128) return false;
      if (bits === 0) return true;
      const shift = BigInt(128 - bits);
      return ip6Int >> shift === base6Int >> shift;
    }

    return false;
  });
}

export class AttendanceSecurityService {
  constructor(
    private readonly settingsRepo: AttendanceSettingsRepository = attendanceSettingsRepository,
    private readonly attendanceRepo: AttendanceRepository = attendanceRepository,
  ) {}

  /**
   * Throws when a blocking rule is violated; otherwise returns advisory flags
   * and the device metadata to persist with the punch.
   */
  async assertPunchAllowed(
    tenantId: string,
    companyId: string,
    employeeId: string,
    input: PunchSecurityInput,
  ): Promise<PunchSecurityDecision> {
    const settings = await this.settingsRepo.getSecuritySettings(tenantId, companyId);
    const baseMetadata = { ...(input.deviceMetadata ?? {}) };
    if (!settings) {
      return { flags: [], deviceMetadata: baseMetadata };
    }

    const rawSource =
      typeof input.deviceMetadata?.source === 'string'
        ? input.deviceMetadata.source.trim().toLowerCase()
        : '';
    const rawClientType =
      typeof input.deviceMetadata?.clientType === 'string'
        ? input.deviceMetadata.clientType.trim().toLowerCase()
        : '';
    const rawPlatform =
      typeof input.deviceMetadata?.platform === 'string'
        ? input.deviceMetadata.platform.trim().toLowerCase()
        : '';

    const isWeb =
      input.verifiedSource === 'web' ||
      (!input.verifiedSource &&
        (rawSource === 'web' || rawClientType === 'web' || rawPlatform === 'web'));
    if (settings.allowWebPunch === false && isWeb) {
      throw new ForbiddenError(
        'Web punch is disabled by your organization attendance policy.',
        'WEB_PUNCH_DISABLED',
      );
    }

    const isMobile =
      input.verifiedSource === 'mobile' ||
      (!input.verifiedSource &&
        (rawSource === 'mobile' ||
          rawClientType === 'mobile' ||
          rawPlatform === 'mobile' ||
          input.deviceMetadata?.isMobile === true));
    if (settings.allowMobilePunch === false && isMobile) {
      throw new ForbiddenError(
        'Mobile app punch is disabled by your organization attendance policy.',
        'MOBILE_PUNCH_DISABLED',
      );
    }

    if (
      input.strictChannelValidation &&
      (settings.allowWebPunch === false || settings.allowMobilePunch === false) &&
      !isWeb &&
      !isMobile
    ) {
      throw new ForbiddenError(
        'Punch channel could not be verified or is not permitted for self-service attendance.',
        'UNTRUSTED_PUNCH_SOURCE',
      );
    }

    const now = input.now ?? new Date();

    if (settings.requireSelfiePunch) {
      await this.verifySelfieRequirement(
        tenantId,
        companyId,
        employeeId,
        input.deviceMetadata,
        now,
      );
    }

    const flags: string[] = [];
    const coords = readCoordinates(input.deviceMetadata);

    const locationInfo = await this.attendanceRepo.getEmployeeLocationInfo(
      tenantId,
      companyId,
      employeeId,
    );

    this.checkIpAllowlist(settings, input.clientIp, flags);
    this.checkGeofence(settings, coords, flags, locationInfo, input.deviceMetadata, now);
    await this.checkLatestPunch(
      settings,
      tenantId,
      companyId,
      employeeId,
      input,
      coords,
      now,
      flags,
    );

    if (settings.detectMockLocation && this.isMockLocation(input.deviceMetadata)) {
      flags.push('mock_location_suspected');
    }

    if (input.deviceMetadata && input.deviceMetadata.accuracy !== undefined) {
      const acc = Number(input.deviceMetadata.accuracy);
      if (!Number.isFinite(acc) || acc <= 0 || acc > 500) {
        flags.push('low_gps_accuracy');
      }
    }

    const isExcludedDeviceChannel =
      input.verifiedSource === 'biometric' ||
      input.verifiedSource === 'manual' ||
      input.verifiedSource === 'kiosk';
    const registeredDeviceToken =
      settings.enforceDeviceBinding && !isExcludedDeviceChannel
        ? await this.checkOrRegisterDevice(
            settings,
            tenantId,
            companyId,
            employeeId,
            input,
            isMobile,
          )
        : undefined;

    const deviceMetadata =
      flags.length > 0 ? { ...baseMetadata, securityFlags: flags } : baseMetadata;
    return {
      flags,
      deviceMetadata,
      ...(registeredDeviceToken ? { registeredDeviceToken } : {}),
    };
  }

  private async checkOrRegisterDevice(
    settings: AttendanceSecuritySettingsWithRemote,
    tenantId: string,
    companyId: string,
    employeeId: string,
    input: PunchSecurityInput,
    isMobile: boolean,
  ): Promise<string | undefined> {
    const rawToken = input.deviceToken?.trim();
    if (rawToken) {
      const tokenHash = hashDeviceToken(rawToken);
      const existing = await this.settingsRepo.findActiveRegisteredDeviceByTokenHash(
        tenantId,
        companyId,
        tokenHash,
      );
      if (existing) {
        if (existing.employeeId !== employeeId) {
          throw new ForbiddenError(
            'This system/browser is already bound to another employee. Each employee must punch from their own registered device.',
            'DEVICE_BOUND_TO_ANOTHER_EMPLOYEE',
          );
        }
        await this.settingsRepo.touchEmployeeDeviceLastUsed(existing.id);
        return undefined;
      }
    }

    const activeCount = await this.settingsRepo.countActiveRegisteredDevicesForEmployee(
      tenantId,
      companyId,
      employeeId,
    );
    const maxDevices = Math.max(1, settings.maxDevicesPerEmployee ?? 1);
    if (activeCount >= maxDevices) {
      throw new ForbiddenError(
        'Your attendance is locked to another registered device. Please contact HR to reset your device.',
        'DEVICE_LIMIT_EXCEEDED',
      );
    }

    const newToken = crypto.randomBytes(32).toString('hex');
    const newTokenHash = hashDeviceToken(newToken);
    const platform = isMobile ? 'mobile' : 'web';
    const deviceLabel = parseDeviceLabel(input.userAgent, isMobile);

    await this.settingsRepo.registerEmployeeDevice({
      tenantId,
      companyId,
      employeeId,
      deviceTokenHash: newTokenHash,
      deviceLabel,
      userAgent: input.userAgent?.slice(0, 500) ?? null,
      platform,
    });

    return newToken;
  }

  private async verifySelfieRequirement(
    tenantId: string,
    companyId: string,
    employeeId: string,
    deviceMetadata: Record<string, unknown> | undefined,
    now: Date,
  ): Promise<void> {
    const rawCandidate =
      deviceMetadata?.selfieUrl ?? deviceMetadata?.photoUrl ?? deviceMetadata?.selfieImage;
    if (typeof rawCandidate !== 'string' || rawCandidate.trim().length < 12) {
      throw new BadRequestError(
        'Selfie photo verification is required to punch attendance.',
        'SELFIE_REQUIRED',
      );
    }
    const trimmed = rawCandidate.trim();

    // 1. Reject arbitrary external HTTP/HTTPS URLs
    if (/^https?:\/\//i.test(trimmed)) {
      throw new BadRequestError(
        'External selfie URLs are not permitted. Please upload a live selfie.',
        'SELFIE_REQUIRED',
      );
    }

    // 2. Validate inline data URI with real image magic bytes & minimum payload size
    const dataUriMatch = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/i.exec(
      trimmed,
    );
    if (dataUriMatch) {
      const mime = dataUriMatch[1]!.toLowerCase();
      const b64 = dataUriMatch[2]!;
      const buf = Buffer.from(b64, 'base64');
      if (!isValidImageMagicBytes(mime, buf)) {
        throw new BadRequestError(
          'Invalid selfie image payload. Please capture a valid photo.',
          'SELFIE_REQUIRED',
        );
      }
      const alreadyUsed = await this.attendanceRepo.hasSelfieReferenceBeenUsed(
        tenantId,
        companyId,
        trimmed,
      );
      if (alreadyUsed) {
        throw new BadRequestError(
          'This selfie has already been used for an attendance punch. Please capture a new selfie.',
          'SELFIE_REPLAYED',
        );
      }
      return;
    }

    // 3. Validate platform media asset existence, tenant, employee ownership, recency, and single-use
    if (trimmed.startsWith(PLATFORM_MEDIA_PREFIX)) {
      const storageKey = trimmed.slice(PLATFORM_MEDIA_PREFIX.length);
      if (!storageKey || storageKey.includes('..') || !/^[A-Za-z0-9._\-/]+$/.test(storageKey)) {
        throw new BadRequestError('Invalid selfie media reference.', 'SELFIE_REQUIRED');
      }

      const [asset, employee] = await Promise.all([
        this.attendanceRepo.getMediaAssetByStorageKey(storageKey),
        this.attendanceRepo.getEmployeeRecord(tenantId, companyId, employeeId),
      ]);

      if (!asset || asset.status !== 'active') {
        throw new BadRequestError(
          'Selfie media asset does not exist or is no longer active.',
          'SELFIE_REQUIRED',
        );
      }
      if (asset.tenantId !== tenantId) {
        throw new ForbiddenError(
          'Selfie media asset belongs to another tenant.',
          'SELFIE_OWNERSHIP_INVALID',
        );
      }
      if (!employee?.userId || !asset.createdBy || asset.createdBy !== employee.userId) {
        throw new ForbiddenError(
          'Selfie media asset does not belong to the punching employee.',
          'SELFIE_OWNERSHIP_INVALID',
        );
      }
      if (now.getTime() - asset.createdAt.getTime() > SELFIE_MAX_AGE_MS) {
        throw new BadRequestError(
          'Selfie capture has expired. Please capture a fresh selfie.',
          'SELFIE_EXPIRED',
        );
      }

      const alreadyUsed = await this.attendanceRepo.hasSelfieReferenceBeenUsed(
        tenantId,
        companyId,
        trimmed,
      );
      if (alreadyUsed) {
        throw new BadRequestError(
          'This selfie has already been used for an attendance punch. Please capture a new selfie.',
          'SELFIE_REPLAYED',
        );
      }
      return;
    }

    throw new BadRequestError(
      'Selfie photo verification is required to punch attendance.',
      'SELFIE_REQUIRED',
    );
  }

  private checkIpAllowlist(
    settings: AttendanceSecuritySettingsWithRemote,
    clientIp: string | undefined,
    flags: string[],
  ): void {
    const allowlist = (settings.ipAllowlist ?? []).filter(Boolean);
    if (allowlist.length === 0) return;
    const allowed = clientIp ? ipMatchesAllowlist(clientIp, allowlist) : false;
    if (allowed) return;
    if (settings.enforceIpRestriction) {
      throw new ForbiddenError(
        `Attendance can only be punched from an approved office network. (Detected IP: ${clientIp ?? 'unknown'})`,
        'IP_NOT_ALLOWED',
      );
    }
    flags.push('ip_outside_allowlist');
  }

  private checkGeofence(
    settings: AttendanceSecuritySettingsWithRemote,
    coords: Coordinates | null,
    flags: string[],
    locationInfo?: { locationId: string | null; locationType: string | null } | null,
    deviceMetadata?: Record<string, unknown>,
    now: Date = new Date(),
  ): void {
    if (!settings.enableGps) return;
    const fences = settings.geofenceConfigs ?? [];
    if (fences.length === 0) return;

    // 1. Only bypass physical office geofence if employee's authoritative DB location is 'remote'.
    // Never trust client-supplied workLocation strings (wfh/field/on_duty) to bypass geofencing.
    if (locationInfo?.locationType === 'remote') {
      return;
    }

    // 2. Look for the geofence boundary matching the employee's assigned work location
    const assignedFence = locationInfo?.locationId
      ? fences.find((f) => f.locationId === locationInfo.locationId)
      : null;

    // 3. Target fences: assigned work location fence if configured; otherwise fall back to company fences
    const targetFences = assignedFence ? [assignedFence] : fences;
    const hasStrictFence = targetFences.some((f) => f.enforceStrict);

    if (!coords) {
      if (hasStrictFence) {
        throw new BadRequestError(
          'Your location is required to punch attendance. Please allow location access.',
          LOCATION_REQUIRED_CODE,
        );
      }
      if (settings.enableGps) flags.push('location_missing');
      return;
    }

    if (hasStrictFence && !settings.allowPunchOutsideGeofence) {
      // Validate GPS capture timestamp freshness when provided
      if (
        deviceMetadata?.capturedAt !== undefined &&
        deviceMetadata?.capturedAt !== null &&
        deviceMetadata?.capturedAt !== ''
      ) {
        const capturedAtMs = Number(deviceMetadata.capturedAt);
        if (
          !Number.isFinite(capturedAtMs) ||
          capturedAtMs > now.getTime() + GPS_MAX_FUTURE_SKEW_MS
        ) {
          throw new BadRequestError('Invalid GPS capture timestamp.', 'GPS_TIMESTAMP_INVALID');
        }
        if (now.getTime() - capturedAtMs > GPS_MAX_AGE_MS) {
          throw new BadRequestError(
            'Your location reading has expired. Please capture a fresh GPS location and try again.',
            'GPS_TIMESTAMP_STALE',
          );
        }
      }

      // Validate GPS accuracy (reject negative/invalid always; reject >30m for 30m strict geofences)
      if (
        deviceMetadata?.accuracy !== undefined &&
        deviceMetadata?.accuracy !== null &&
        deviceMetadata?.accuracy !== ''
      ) {
        const acc = Number(deviceMetadata.accuracy);
        if (!Number.isFinite(acc) || acc <= 0) {
          throw new BadRequestError('Invalid GPS accuracy value.', 'INVALID_GPS_ACCURACY');
        }
        const has30mStrictFence = targetFences.some(
          (f) => f.enforceStrict && f.radiusMeters <= STRICT_30M_MAX_ACCURACY_METERS,
        );
        if (has30mStrictFence && acc > STRICT_30M_MAX_ACCURACY_METERS) {
          throw new BadRequestError(
            `Your GPS signal accuracy is too low (${Math.round(acc)}m). Accuracy must be within ${STRICT_30M_MAX_ACCURACY_METERS}m to verify office presence.`,
            'POOR_GPS_ACCURACY',
          );
        }
      }
    }

    let nearestFence = targetFences[0]!;
    let nearestDistanceMeters = Number.POSITIVE_INFINITY;
    for (const f of targetFences) {
      const dist = distanceMeters(coords, { latitude: f.latitude, longitude: f.longitude });
      if (dist < nearestDistanceMeters) {
        nearestDistanceMeters = dist;
        nearestFence = f;
      }
      if (dist <= f.radiusMeters) {
        return;
      }
    }

    if (hasStrictFence) {
      if (settings.allowPunchOutsideGeofence) {
        flags.push('outside_geofence_allowed');
        return;
      }
      const roundedDist = Math.round(nearestDistanceMeters);
      const excessMeters = Math.max(1, roundedDist - nearestFence.radiusMeters);
      throw new ForbiddenError(
        `You are ${roundedDist}m away from ${nearestFence.name} (allowed: ${nearestFence.radiusMeters}m). Move ${excessMeters}m closer to punch attendance.`,
        'OUTSIDE_GEOFENCE',
      );
    }
    flags.push('outside_geofence');
  }

  private async checkLatestPunch(
    settings: AttendanceSecuritySettingsWithRemote,
    tenantId: string,
    companyId: string,
    employeeId: string,
    input: PunchSecurityInput,
    coords: Coordinates | null,
    now: Date,
    flags: string[],
  ): Promise<void> {
    const needsLatest =
      settings.rapidPunchThrottlingSeconds > 0 || (settings.detectImpossibleTravel && coords);
    if (!needsLatest) return;

    const latest = await this.attendanceRepo.getLatestPunch(tenantId, companyId, employeeId);
    if (!latest) return;
    // Punch times are stored with 1s precision and may round slightly ahead of `now`.
    const elapsedSeconds = Math.max(0, (now.getTime() - latest.punchTime.getTime()) / 1000);

    if (
      settings.rapidPunchThrottlingSeconds > 0 &&
      latest.punchType === input.punchType &&
      elapsedSeconds < settings.rapidPunchThrottlingSeconds
    ) {
      throw new BadRequestError(
        `Please wait ${Math.ceil(settings.rapidPunchThrottlingSeconds - elapsedSeconds)} seconds before punching again.`,
        'PUNCH_THROTTLED',
      );
    }

    if (settings.detectImpossibleTravel && coords) {
      const previous = readCoordinates(latest.deviceMetadata ?? undefined);
      if (previous) {
        const hours = Math.max(elapsedSeconds, 1) / 3600;
        const kmh = distanceMeters(previous, coords) / 1000 / hours;
        if (kmh > IMPOSSIBLE_TRAVEL_KMH) flags.push('impossible_travel');
      }
    }
  }

  private isMockLocation(meta?: Record<string, unknown>): boolean {
    if (!meta) return false;
    return meta.mockLocation === true || meta.isMock === true || meta.mocked === true;
  }
}

export const attendanceSecurityService = new AttendanceSecurityService();
