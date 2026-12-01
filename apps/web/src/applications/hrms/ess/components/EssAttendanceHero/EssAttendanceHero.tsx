import React, { useState, useEffect, useMemo } from 'react';
import { BezentIcon } from '../../../../../design-system/icons';
import { ProgressBar } from '../../../../../design-system/components';
import type { EssShiftDetails } from '../../api/essApi';
import { getTimezoneOffsetDetails } from '../../../../../shared/globalization';
import {
  TimeOfDayIcon,
  resolveTimeOfDayPeriod,
  getGreetingForPeriod,
  getHourMinuteInTimezone,
  type TimeOfDayPeriod,
} from './TimeOfDayIcon';

export interface EssHeroEmployee {
  firstName: string;
  lastName?: string | null;
  gender?: 'male' | 'female' | 'other' | string | null;
  avatarPreference?: string | null;
  avatarUrl?: string | null;
  designationTitle?: string | null;
  departmentName?: string | null;
  employeeNumber: string;
  locationName?: string | null;
  employmentStatus?: string | null;
}

export interface EssHeroAttendance {
  date?: string;
  checkInTime?: string | null;
  checkOutTime?: string | null;
  workedMinutes?: number;
  breakMinutes?: number;
  isOnBreak?: boolean;
  currentBreakType?: string | null;
  currentBreakStartTime?: string | null;
  breakAllowanceMinutes?: number;
  scheduledBreakLabel?: string | null;
  nextScheduledBreak?: {
    label: string;
    startTime: string;
    durationMinutes: number;
  } | null;
  status?: string;
  shift?: EssShiftDetails | null;
  workLocation?: string;
}

export interface EssHeroBriefing {
  pendingActionsCount?: number;
  actionsSummary?: string;
}

export interface EssAttendanceHeroProps {
  employee: EssHeroEmployee;
  attendance: EssHeroAttendance;
  briefing?: EssHeroBriefing;
  timezone?: string;
  punchLoading?: boolean;
  canCheckIn?: boolean;
  canCheckOut?: boolean;
  checkInDisabledReason?: string;
  checkOutDisabledReason?: string;
  forcedTimePeriod?: TimeOfDayPeriod;
  onCheckIn: () => void;
  onCheckOut: () => void;
  onStartBreak?: () => void;
  onEndBreak?: () => void;
  onAvatarClick?: () => void;
  onViewProfileClick?: () => void;
  onViewActionsClick?: () => void;
  onBriefingChipClick?: (chip: string) => void;
}

function resolveIanaTimezone(tz?: string | null): string | undefined {
  if (!tz) return undefined;
  const clean = tz.trim();
  if (clean === 'IST') return 'Asia/Kolkata';
  try {
    Intl.DateTimeFormat(undefined, { timeZone: clean });
    return clean;
  } catch {
    return undefined;
  }
}

function formatDisplayTime(timeStr?: string | null): string {
  if (!timeStr) return '--:--';
  const clean = timeStr.trim();
  if (!clean || clean === '--:--' || clean === 'null' || clean === 'undefined') {
    return '--:--';
  }

  const match = clean.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?$/);
  if (match && match[1] && match[2]) {
    let hours = parseInt(match[1], 10);
    const minutes = match[2];
    const ampm = hours >= 12 ? 'PM' : 'AM';
    hours = hours % 12 || 12;
    return `${String(hours).padStart(2, '0')}:${minutes} ${ampm}`;
  }

  const parsed = new Date(clean);
  if (!isNaN(parsed.getTime())) {
    return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  return clean;
}

function parseAttendanceTimestamp(dateStr?: string | null, timeStr?: string | null): Date | null {
  if (!timeStr) return null;
  const clean = timeStr.trim();
  if (!clean || clean === '--:--' || clean === 'null' || clean === 'undefined') {
    return null;
  }

  if (clean.includes('T')) {
    const d = new Date(clean);
    return isNaN(d.getTime()) ? null : d;
  }

  const match = clean.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\s*(AM|PM))?$/i);
  if (match && match[1] && match[2]) {
    const actualDate = dateStr || new Date().toISOString().split('T')[0];
    let rawHours = parseInt(match[1], 10);
    const ampm = match[4]?.toUpperCase();
    if (ampm === 'PM' && rawHours < 12) rawHours += 12;
    if (ampm === 'AM' && rawHours === 12) rawHours = 0;
    const hours = String(rawHours).padStart(2, '0');
    const minutes = match[2];
    const seconds = match[3] || '00';
    const d = new Date(`${actualDate}T${hours}:${minutes}:${seconds}`);
    return isNaN(d.getTime()) ? null : d;
  }

  return null;
}

function formatWorkedHero(mins: number): string {
  const safe = Math.max(0, Math.floor(mins));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

function formatMinutes(mins?: number): string {
  if (!mins || mins <= 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${m}m`;
}

function formatBreakTimer(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatBreakRemaining(remainingSeconds: number): string {
  const safe = Math.max(0, Math.ceil(remainingSeconds));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  if (m === 0) return `${s}s`;
  if (s === 0) return `${m}m`;
  return `${m}m ${s}s`;
}

function resolveBreakLabel(hour: number): string {
  if (hour >= 6 && hour < 11) return 'Coffee break';
  if (hour >= 15 && hour < 18) return 'Tea break';
  return 'Break';
}

const BREAK_TIPS = [
  { id: 'stretch', label: 'Stretch your legs' },
  { id: 'water', label: 'Drink some water' },
  { id: 'eyes', label: 'Rest your eyes' },
] as const;

function renderBreakTipIcon(id: (typeof BREAK_TIPS)[number]['id']) {
  if (id === 'stretch') {
    return (
      <span className="ess-hero-break-tip-tile" aria-hidden="true">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="ess-hero-break-tip-icon ess-hero-break-tip-icon--bob"
        >
          <path d="M4 15.5h16a1.5 1.5 0 0 1 0 3H4a1.5 1.5 0 0 1 0-3z" fill="#FFFFFF" />
          <path
            d="M5 15.5V10c0-.6.5-1 1-.8l3 1.5c1.2.6 2.5.4 3.5-.5l1.3-1.2c.4-.4 1-.3 1.3.2l1.4 2.4c.5.9 1.3 1.5 2.3 1.8l1 .3c.7.2 1.2.9 1.2 1.8H5z"
            fill="#F59E0B"
            fillOpacity="0.45"
          />
          <path d="M12.5 11.5l1.5 1.2" />
        </svg>
      </span>
    );
  }
  if (id === 'water') {
    return (
      <span className="ess-hero-break-tip-tile" aria-hidden="true">
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="ess-hero-break-tip-icon ess-hero-break-tip-icon--bob"
        >
          <path d="M12 10l3.5-6.5h2.5" />
          <path
            d="M6.5 8h11l-1.4 11a1.8 1.8 0 0 1-1.8 1.6H9.7A1.8 1.8 0 0 1 7.9 19z"
            fill="#FFFFFF"
          />
          <path
            d="M7.3 13h9.4l-.8 6a1.5 1.5 0 0 1-1.5 1.3H9.6A1.5 1.5 0 0 1 8.1 19z"
            fill="#38BDF8"
            stroke="none"
          />
          <path d="M6.5 8h11l-1.4 11a1.8 1.8 0 0 1-1.8 1.6H9.7A1.8 1.8 0 0 1 7.9 19z" />
        </svg>
      </span>
    );
  }
  return (
    <span className="ess-hero-break-tip-tile" aria-hidden="true">
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="ess-hero-break-tip-icon ess-hero-break-tip-icon--blink"
      >
        <path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6z" fill="#FFFFFF" />
        <circle cx="12" cy="12" r="3.4" fill="currentColor" stroke="none" />
        <circle cx="13.2" cy="10.8" r="1.1" fill="#FFFFFF" stroke="none" />
      </svg>
    </span>
  );
}

function getInitials(firstName: string, lastName?: string | null): string {
  const first = firstName?.trim().charAt(0) || '';
  const last = lastName?.trim().charAt(0) || '';
  return (first + last || 'E').toUpperCase();
}

function parseBriefingChips(summary?: string): string[] {
  if (!summary) return [];
  const cleaned = summary
    .trim()
    .replace(/^you have\s+/i, '')
    .replace(/\s+pending\.?$/i, '')
    .replace(/\.$/, '');
  const parts = cleaned
    .split(/,\s*|\s+and\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts : [summary];
}

function formatShortPendingTypes(chips: string[], fallback?: string): string {
  if (chips.length === 0) return fallback || '';
  const types = chips.map((chip, idx) => {
    const stripped = chip.replace(/^\d+\s+/, '').trim();
    const firstWord = stripped.replace(/^(assigned|pending)\s+/i, '').split(/\s+/)[0] || stripped;
    const lower = firstWord.toLowerCase();
    return idx === 0 ? lower.charAt(0).toUpperCase() + lower.slice(1) : lower;
  });
  return types.join(', ');
}

function computeShiftMinutes(shift?: EssShiftDetails | null): number {
  if (shift?.requiredHours && shift.requiredHours > 0) {
    return Math.round(shift.requiredHours * 60);
  }
  if (shift?.startTime && shift?.endTime) {
    const [sh, sm] = shift.startTime.split(':').map(Number);
    const [eh, em] = shift.endTime.split(':').map(Number);
    if (
      sh !== undefined &&
      sm !== undefined &&
      eh !== undefined &&
      em !== undefined &&
      ![sh, sm, eh, em].some(Number.isNaN)
    ) {
      let diff = eh * 60 + em - (sh * 60 + sm);
      if (diff <= 0) diff += 24 * 60;
      if (diff > 0) return diff;
    }
  }
  return 540;
}

export const EssAttendanceHero: React.FC<EssAttendanceHeroProps> = ({
  employee,
  attendance,
  briefing,
  timezone,
  punchLoading = false,
  canCheckIn = false,
  canCheckOut = false,
  checkInDisabledReason,
  checkOutDisabledReason,
  forcedTimePeriod,
  onCheckIn,
  onCheckOut,
  onStartBreak,
  onEndBreak,
  onAvatarClick,
  onViewProfileClick,
  onViewActionsClick,
  onBriefingChipClick,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const resolvedIanaTimezone = useMemo(() => resolveIanaTimezone(timezone), [timezone]);
  const displayTimezone = useMemo(
    () => getTimezoneOffsetDetails(resolvedIanaTimezone ?? 'Asia/Kolkata').abbreviation,
    [resolvedIanaTimezone],
  );

  const timePeriod = useMemo(() => {
    const { hour, minute } = getHourMinuteInTimezone(now, resolvedIanaTimezone);
    return resolveTimeOfDayPeriod(hour, minute, forcedTimePeriod);
  }, [now, resolvedIanaTimezone, forcedTimePeriod]);

  const greeting = useMemo(() => getGreetingForPeriod(timePeriod), [timePeriod]);

  // Format: "MONDAY, 30 NOVEMBER"
  const formattedDate = useMemo(() => {
    return now
      .toLocaleDateString('en-GB', {
        timeZone: resolvedIanaTimezone,
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      })
      .toUpperCase();
  }, [now, resolvedIanaTimezone]);

  const formattedClock = useMemo(() => {
    return now.toLocaleTimeString('en-US', {
      timeZone: resolvedIanaTimezone,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  }, [now, resolvedIanaTimezone]);

  const hasPunchedIn = Boolean(attendance.checkInTime);
  const hasPunchedOut = Boolean(attendance.checkOutTime);
  const isOnBreak = Boolean(attendance.isOnBreak);

  let grossMinutes = attendance.workedMinutes || 0;
  if (hasPunchedIn && attendance.checkInTime) {
    const inDate = parseAttendanceTimestamp(
      attendance.date || now.toISOString().split('T')[0],
      attendance.checkInTime,
    );
    let inTime = inDate ? inDate.getTime() : NaN;
    let endRef = now.getTime();
    if (hasPunchedOut && attendance.checkOutTime) {
      const outDate = parseAttendanceTimestamp(
        attendance.date || now.toISOString().split('T')[0],
        attendance.checkOutTime,
      );
      endRef = outDate ? outDate.getTime() : now.getTime();
      if (!isNaN(inTime) && !isNaN(endRef) && endRef < inTime) {
        endRef += 24 * 60 * 60 * 1000;
      }
    } else if (!isNaN(inTime) && endRef < inTime) {
      inTime -= 24 * 60 * 60 * 1000;
    }
    if (!isNaN(inTime) && !isNaN(endRef) && endRef >= inTime) {
      grossMinutes = Math.floor((endRef - inTime) / 60000);
    }
  }

  let liveBreakMinutes = attendance.breakMinutes || 0;
  let currentBreakElapsedSeconds = 0;
  if (isOnBreak && attendance.currentBreakStartTime) {
    const bStartDate = parseAttendanceTimestamp(
      attendance.date || now.toISOString().split('T')[0],
      attendance.currentBreakStartTime,
    );
    let bStart = bStartDate ? bStartDate.getTime() : NaN;
    if (!isNaN(bStart)) {
      if (now.getTime() < bStart) {
        bStart -= 24 * 60 * 60 * 1000;
      }
      if (now.getTime() >= bStart) {
        currentBreakElapsedSeconds = Math.floor((now.getTime() - bStart) / 1000);
        liveBreakMinutes += Math.floor(currentBreakElapsedSeconds / 60);
      }
    }
  }

  const netWorkedMinutes = Math.max(0, grossMinutes - liveBreakMinutes);
  const shiftMinutes = computeShiftMinutes(attendance.shift);
  const shiftProgress = hasPunchedIn
    ? Math.min(100, Math.max(0, Math.round((netWorkedMinutes / shiftMinutes) * 100)))
    : 0;

  const isCheckedOutState = attendance.status === 'checked_out' || (hasPunchedIn && hasPunchedOut);
  const isOnBreakState = !isCheckedOutState && (attendance.status === 'on_break' || isOnBreak);
  const isWorkingState =
    !isCheckedOutState &&
    !isOnBreakState &&
    (attendance.status === 'working' || (hasPunchedIn && !hasPunchedOut));

  const breakAllowanceMinutes =
    attendance.breakAllowanceMinutes && attendance.breakAllowanceMinutes > 0
      ? attendance.breakAllowanceMinutes
      : attendance.shift?.breakAllowanceMinutes && attendance.shift.breakAllowanceMinutes > 0
        ? attendance.shift.breakAllowanceMinutes
        : 15;
  const breakAllowanceSeconds = breakAllowanceMinutes * 60;
  const isBreakOvertime = isOnBreakState && currentBreakElapsedSeconds > breakAllowanceSeconds;
  const breakProgress = isOnBreakState
    ? Math.min(
        100,
        Math.max(0, Math.round((currentBreakElapsedSeconds / breakAllowanceSeconds) * 100)),
      )
    : 0;
  const breakLabel = useMemo(() => {
    if (attendance.scheduledBreakLabel) return attendance.scheduledBreakLabel;
    const { hour } = getHourMinuteInTimezone(now, resolvedIanaTimezone);
    return resolveBreakLabel(hour);
  }, [attendance.scheduledBreakLabel, now, resolvedIanaTimezone]);

  const workLocation = attendance.workLocation
    ? attendance.workLocation.charAt(0).toUpperCase() + attendance.workLocation.slice(1)
    : 'Office';

  const statusMeta = useMemo(() => {
    if (isWorkingState) {
      return {
        label: `Working · ${workLocation}`,
        dotClass: 'ess-hero-dot--working',
        textClass: 'ess-hero-status-text--working',
      };
    }
    if (isOnBreakState) {
      const baseLabel = attendance.currentBreakType
        ? `On break · ${attendance.currentBreakType}`
        : 'On break';
      return {
        label: attendance.currentBreakStartTime
          ? `${baseLabel} · ${formatBreakTimer(currentBreakElapsedSeconds)}`
          : baseLabel,
        dotClass: 'ess-hero-dot--break',
        textClass: 'ess-hero-status-text--break',
      };
    }
    if (isCheckedOutState) {
      return {
        label: 'Shift complete',
        dotClass: 'ess-hero-dot--complete',
        textClass: 'ess-hero-status-text--complete',
      };
    }
    return {
      label: `Not checked in · ${workLocation}`,
      dotClass: 'ess-hero-dot--idle',
      textClass: 'ess-hero-status-text--idle',
    };
  }, [
    isWorkingState,
    isOnBreakState,
    isCheckedOutState,
    workLocation,
    attendance.currentBreakType,
    attendance.currentBreakStartTime,
    currentBreakElapsedSeconds,
  ]);

  const isShiftAssigned = attendance.shift?.isAssigned !== false && Boolean(attendance.shift?.name);
  const shiftName = isShiftAssigned ? attendance.shift!.name! : 'Unassigned';
  const shiftStart =
    isShiftAssigned && attendance.shift?.startTime ? attendance.shift.startTime : '';
  const shiftEnd = isShiftAssigned && attendance.shift?.endTime ? attendance.shift.endTime : '';

  const pendingCount = briefing?.pendingActionsCount ?? 0;
  const briefingChips = useMemo(
    () => (pendingCount > 0 ? parseBriefingChips(briefing?.actionsSummary) : []),
    [pendingCount, briefing?.actionsSummary],
  );

  const initials = getInitials(employee.firstName, employee.lastName);
  const fullName = `${employee.firstName} ${employee.lastName || ''}`.trim();
  const designation = employee.designationTitle || 'Employee';
  const department = employee.departmentName || 'General';
  const currentHour = getHourMinuteInTimezone(now, resolvedIanaTimezone).hour;
  const heroTimePeriod =
    forcedTimePeriod ??
    (currentHour >= 5 && currentHour < 12
      ? 'morning'
      : currentHour >= 12 && currentHour < 17
        ? 'afternoon'
        : currentHour >= 17 && currentHour < 21
          ? 'evening'
          : 'night');

  const ringCircumference = 2 * Math.PI * 24;
  const ringOffset = ringCircumference * (1 - shiftProgress / 100);
  const bannerShiftLabel =
    isShiftAssigned && attendance.shift?.startTime && attendance.shift?.endTime
      ? `Shift: ${shiftName} • ${formatDisplayTime(attendance.shift.startTime)} - ${formatDisplayTime(attendance.shift.endTime)}`
      : 'Shift: Unassigned';
  const isNightBanner = heroTimePeriod === 'night';
  const isEveningBanner = heroTimePeriod === 'evening';
  const isAfternoonBanner = heroTimePeriod === 'afternoon';

  return (
    <section className="ess-attendance-hero" aria-label="Employee Greeting and Attendance Hero">
      {/* ── Row 1: Header ── */}
      <header className={`ess-hero-top ess-hero-top--${heroTimePeriod}`}>
        {/* Top-left subtle decorative curve */}
        <svg className="ess-hero-corner-tl" viewBox="0 0 120 96" fill="none" aria-hidden="true">
          <path d="M0 0H116C68 14 28 48 0 92V0Z" fill="var(--accent-soft)" />
        </svg>

        {/* Right-side panoramic sunrise/skyline scene */}
        <svg
          className="ess-hero-banner-scene"
          viewBox="0 0 360 132"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          preserveAspectRatio="xMaxYMax meet"
          aria-hidden="true"
        >
          <defs>
            <linearGradient
              id="essHeroDomeGrad"
              x1="230"
              y1="8"
              x2="230"
              y2="124"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="var(--primary-accent)" stopOpacity="0.18" />
              <stop offset="65%" stopColor="var(--accent-soft)" stopOpacity="0.35" />
              <stop offset="100%" stopColor="var(--bg-surface)" stopOpacity="0" />
            </linearGradient>
            <linearGradient
              id="essHeroSunGrad"
              x1="234"
              y1="38"
              x2="234"
              y2="98"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor={isEveningBanner ? '#fb923c' : '#fde047'} />
              <stop offset="100%" stopColor={isEveningBanner ? '#ea580c' : '#f59e0b'} />
            </linearGradient>
            <linearGradient
              id="essHeroCityGrad"
              x1="240"
              y1="42"
              x2="240"
              y2="112"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="var(--primary-accent)" stopOpacity="0.42" />
              <stop offset="100%" stopColor="var(--accent-soft)" stopOpacity="0.72" />
            </linearGradient>
            <linearGradient
              id="essHeroHillBack"
              x1="190"
              y1="78"
              x2="190"
              y2="132"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="var(--primary-accent)" stopOpacity="0.18" />
              <stop offset="100%" stopColor="var(--bg-surface)" stopOpacity="0.05" />
            </linearGradient>
            <linearGradient
              id="essHeroHillFront"
              x1="190"
              y1="92"
              x2="190"
              y2="132"
              gradientUnits="userSpaceOnUse"
            >
              <stop offset="0%" stopColor="var(--accent-soft)" stopOpacity="0.85" />
              <stop offset="100%" stopColor="var(--bg-surface)" stopOpacity="0.96" />
            </linearGradient>
          </defs>

          {/* Soft sky dome */}
          <circle cx="234" cy="96" r="88" fill="url(#essHeroDomeGrad)" />

          {/* Soft cloud (left of dome) */}
          <path
            d="M142 54H178C181.8 54 185 51 185 47.2C185 43.7 182.3 40.9 178.9 40.5C177.5 35.4 172.9 31.6 167.3 31.6C161.1 31.6 156 36.4 155.5 42.5C151.3 43 148 46.5 148 50.8C148 52.7 146.2 54 142 54Z"
            fill="var(--bg-surface)"
            fillOpacity="0.78"
          />

          {/* Subtle birds */}
          <path
            d="M274 34C276.5 31.5 279 31.5 281 34C283 31.5 285.5 31.5 288 34"
            stroke="var(--primary-accent)"
            strokeOpacity="0.45"
            strokeWidth="1.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M294 45C296 43 298 43 299.5 45C301 43 303 43 305 45"
            stroke="var(--primary-accent)"
            strokeOpacity="0.38"
            strokeWidth="1.35"
            strokeLinecap="round"
            strokeLinejoin="round"
          />

          {/* Sun or Moon */}
          {isNightBanner ? (
            <g>
              <circle cx="234" cy="64" r="24" fill="#6366f1" fillOpacity="0.16" />
              <path
                d="M240 46C229 46 220 55 220 66C220 77 229 86 240 86C244 86 248 84.7 251 82.5C244.5 82.2 239.5 77 239.5 70.5C239.5 64 244.5 58.8 251 58.5C248 56.3 244 46 240 46Z"
                fill="#a5b4fc"
              />
            </g>
          ) : (
            <g>
              <circle
                cx="234"
                cy={isAfternoonBanner ? 62 : isEveningBanner ? 82 : 74}
                r="32"
                fill={isEveningBanner ? '#fb923c' : '#fbbf24'}
                fillOpacity="0.16"
              />
              <g
                stroke={isEveningBanner ? '#fb923c' : '#fbbf24'}
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.82"
              >
                <line
                  x1="234"
                  y1={isAfternoonBanner ? 24 : 36}
                  x2="234"
                  y2={isAfternoonBanner ? 31 : 43}
                />
                <line
                  x1="206"
                  y1={isAfternoonBanner ? 34 : 46}
                  x2="211"
                  y2={isAfternoonBanner ? 39 : 51}
                />
                <line
                  x1="262"
                  y1={isAfternoonBanner ? 34 : 46}
                  x2="257"
                  y2={isAfternoonBanner ? 39 : 51}
                />
                <line
                  x1="194"
                  y1={isAfternoonBanner ? 62 : 74}
                  x2="201"
                  y2={isAfternoonBanner ? 62 : 74}
                />
                <line
                  x1="267"
                  y1={isAfternoonBanner ? 62 : 74}
                  x2="274"
                  y2={isAfternoonBanner ? 62 : 74}
                />
                <line
                  x1="198"
                  y1={isAfternoonBanner ? 47 : 59}
                  x2="204"
                  y2={isAfternoonBanner ? 50 : 62}
                />
                <line
                  x1="264"
                  y1={isAfternoonBanner ? 50 : 62}
                  x2="270"
                  y2={isAfternoonBanner ? 47 : 59}
                />
              </g>
              <circle
                cx="234"
                cy={isAfternoonBanner ? 62 : isEveningBanner ? 82 : 74}
                r="21"
                fill="url(#essHeroSunGrad)"
              />
            </g>
          )}

          {/* City skyline silhouettes (left & right of sun) */}
          <g fill="url(#essHeroCityGrad)" opacity="0.68">
            <rect x="148" y="80" width="9" height="24" rx="1.5" />
            <rect x="160" y="68" width="12" height="36" rx="1.5" />
            <rect x="175" y="76" width="9" height="28" rx="1.5" />

            <rect x="278" y="74" width="11" height="34" rx="1.5" />
            <rect x="292" y="62" width="14" height="46" rx="1.5" />
            <rect x="309" y="70" width="12" height="38" rx="1.5" />
            <rect x="324" y="54" width="15" height="54" rx="1.5" />
            <rect x="342" y="68" width="12" height="40" rx="1.5" />
          </g>

          {/* Rolling hills */}
          <path
            d="M72 114C128 88 184 94 238 108C288 120 328 92 360 104V132H72V114Z"
            fill="url(#essHeroHillBack)"
          />
          <path
            d="M28 122C102 98 176 106 244 120C298 130 336 108 360 116V132H28V122Z"
            fill="url(#essHeroHillFront)"
          />
        </svg>
        <div className="ess-hero-identity">
          {onAvatarClick ? (
            <button
              type="button"
              className="ess-hero-avatar"
              onClick={onAvatarClick}
              aria-label={`Customize avatar for ${fullName}`}
            >
              {employee.avatarUrl ? (
                <img src={employee.avatarUrl} alt={fullName} className="ess-hero-avatar-img" />
              ) : (
                <span>{initials}</span>
              )}
            </button>
          ) : (
            <div className="ess-hero-avatar" aria-hidden="true">
              {employee.avatarUrl ? (
                <img src={employee.avatarUrl} alt={fullName} className="ess-hero-avatar-img" />
              ) : (
                <span>{initials}</span>
              )}
            </div>
          )}

          <div className="ess-hero-identity-details">
            <span className="ess-hero-date-badge">{formattedDate}</span>
            <h1 className="ess-hero-greeting-heading">
              <span>
                {greeting}, {employee.firstName}
              </span>
              <span
                className="ess-hero-time-icon-wrap"
                title={
                  timePeriod === 'morning'
                    ? 'Morning · Local time'
                    : timePeriod === 'afternoon'
                      ? 'Afternoon · Local time'
                      : timePeriod === 'evening'
                        ? 'Evening · Local time'
                        : 'Night · Local time'
                }
                aria-label={
                  timePeriod === 'morning'
                    ? 'Morning local time'
                    : timePeriod === 'afternoon'
                      ? 'Afternoon local time'
                      : timePeriod === 'evening'
                        ? 'Evening local time'
                        : 'Night local time'
                }
              >
                <TimeOfDayIcon
                  ianaTimezone={resolvedIanaTimezone}
                  forcedPeriod={forcedTimePeriod}
                />
              </span>
            </h1>
            <div className="ess-hero-meta-row">
              <span>
                {designation} · {department}
                <span className="ess-hero-emp-id-inline"> · {employee.employeeNumber}</span>
              </span>
              {onViewProfileClick && (
                <>
                  <span className="ess-hero-profile-sep" aria-hidden="true">
                    ·
                  </span>
                  <button
                    type="button"
                    className="ess-hero-profile-link"
                    onClick={onViewProfileClick}
                  >
                    View profile
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="ess-hero-actions">
          {hasPunchedIn && !hasPunchedOut && isOnBreakState && (
            <button
              type="button"
              id="dashboard-break-btn"
              className="ess-hero-btn ess-hero-btn-primary ess-hero-btn--break-end"
              onClick={() => onEndBreak?.()}
              disabled={punchLoading}
              aria-label="End break"
            >
              <BezentIcon name="endBreak" size={18} color="currentColor" />
              <span>End break</span>
            </button>
          )}

          {hasPunchedIn && !hasPunchedOut && !isOnBreakState && (
            <>
              <button
                type="button"
                id="dashboard-break-btn"
                className="ess-hero-btn ess-hero-btn-secondary ess-hero-btn--break-start"
                onClick={() => onStartBreak?.()}
                disabled={punchLoading}
              >
                <span>Start break</span>
              </button>
              <button
                type="button"
                id="dashboard-check-out-btn"
                className="ess-hero-btn ess-hero-btn-primary ess-hero-btn--checkout"
                onClick={onCheckOut}
                disabled={!canCheckOut || punchLoading}
                title={checkOutDisabledReason}
                aria-label="Check out"
              >
                <BezentIcon name="logOut" size={18} color="currentColor" />
                <span>Check out</span>
              </button>
            </>
          )}

          {!hasPunchedIn && (
            <button
              type="button"
              id="dashboard-check-in-btn"
              className="ess-hero-btn ess-hero-btn-primary ess-hero-btn--checkin"
              onClick={onCheckIn}
              disabled={!canCheckIn || punchLoading}
              title={checkInDisabledReason}
              aria-label="Check in"
            >
              <BezentIcon name="logIn" size={18} color="currentColor" />
              <span>Check in</span>
            </button>
          )}
        </div>

        {isShiftAssigned && <span className="ess-hero-banner-shift">{bannerShiftLabel}</span>}
      </header>

      {/* ── Row 2: Status Panel ── */}
      {isOnBreakState ? (
        <div
          className={`ess-hero-status-panel ess-hero-status-panel--break ${
            isBreakOvertime ? 'ess-hero-status-panel--break-overtime' : ''
          }`.trim()}
        >
          <div className="ess-hero-status-left">
            <div className="ess-hero-status-line">
              <span className="ess-hero-dot ess-hero-dot--break" aria-hidden="true" />
              <span className="ess-hero-status-text ess-hero-status-text--break">{breakLabel}</span>
            </div>

            <div className="ess-hero-worked-row">
              <span
                className={`ess-hero-worked-value ${
                  isBreakOvertime ? 'ess-hero-worked-value--overtime' : ''
                }`.trim()}
              >
                {formatBreakTimer(currentBreakElapsedSeconds)}
              </span>
              <span className="ess-hero-worked-label">
                {isBreakOvertime
                  ? `Over by ${Math.max(
                      1,
                      Math.floor((currentBreakElapsedSeconds - breakAllowanceSeconds) / 60),
                    )}m`
                  : `Back in ${formatBreakRemaining(
                      breakAllowanceSeconds - currentBreakElapsedSeconds,
                    )}`}
              </span>
            </div>

            <div className="ess-hero-break-tips" aria-live="off">
              {isBreakOvertime ? (
                <span className="ess-hero-break-tip-static">Time to get back</span>
              ) : (
                BREAK_TIPS.map((tip, idx) => (
                  <span key={tip.id} className={`ess-hero-break-tip ess-hero-break-tip--${idx}`}>
                    {renderBreakTipIcon(tip.id)}
                    <span>{tip.label}</span>
                  </span>
                ))
              )}
            </div>

            <div className="ess-hero-shift-progress">
              <ProgressBar
                value={breakProgress}
                max={100}
                size="sm"
                className={`ess-hero-progress-bar ess-hero-progress-bar--break ${
                  isBreakOvertime ? 'ess-hero-progress-bar--overtime' : ''
                }`.trim()}
                aria-label="Break progress"
              />
              <div className="ess-hero-shift-caption">
                <span>Started {formatDisplayTime(attendance.currentBreakStartTime)}</span>
                <span>{breakAllowanceMinutes}m break</span>
              </div>
            </div>

            {/* Mobile-only 2-col metadata + full-width End break */}
            <div className="ess-mobile-break-meta">
              <div className="ess-mobile-break-meta-cell">
                <span className="ess-hero-kv-label">Worked so far</span>
                <span className="ess-hero-kv-value">{formatWorkedHero(netWorkedMinutes)}</span>
              </div>
              <div className="ess-mobile-break-meta-cell">
                <span className="ess-hero-kv-label">Checked in</span>
                <span className="ess-hero-kv-value">
                  {formatDisplayTime(attendance.checkInTime)}
                </span>
              </div>
            </div>

            <div className="ess-mobile-status-actions">
              <button
                type="button"
                className="ess-hero-btn ess-hero-btn-primary ess-hero-btn--break-end ess-mobile-btn-span"
                onClick={() => onEndBreak?.()}
                disabled={punchLoading}
                aria-label="End break"
              >
                <BezentIcon name="endBreak" size={18} color="currentColor" />
                <span>End break</span>
              </button>
            </div>
          </div>

          <div className="ess-hero-status-right">
            <div className="ess-hero-kv-row">
              <span className="ess-hero-kv-label">Worked so far</span>
              <span className="ess-hero-kv-value">{formatWorkedHero(netWorkedMinutes)}</span>
            </div>
            <div className="ess-hero-kv-row">
              <span className="ess-hero-kv-label">Checked in</span>
              <span className="ess-hero-kv-value">{formatDisplayTime(attendance.checkInTime)}</span>
            </div>
            <div className="ess-hero-kv-row">
              <span className="ess-hero-kv-label">Now</span>
              <span className="ess-hero-kv-value">
                {formattedClock} {displayTimezone}
              </span>
            </div>
          </div>
        </div>
      ) : (
        <div className="ess-hero-status-panel">
          <div className="ess-hero-status-left">
            <div className="ess-hero-status-line-row">
              <div className="ess-hero-status-line">
                <span className={`ess-hero-dot ${statusMeta.dotClass}`} aria-hidden="true" />
                <span className={`ess-hero-status-text ${statusMeta.textClass}`}>
                  {statusMeta.label}
                </span>
              </div>
              {hasPunchedIn && (
                <span className="ess-mobile-checked-in-inline">
                  <span className="ess-mobile-status-sep" aria-hidden="true">
                    |
                  </span>
                  <BezentIcon name="history" size={13} color="currentColor" />
                  <span>Checked in {formatDisplayTime(attendance.checkInTime)}</span>
                </span>
              )}
            </div>

            <div className="ess-hero-worked-row">
              {!hasPunchedIn ? (
                <span className="ess-hero-worked-value">Not started</span>
              ) : (
                <>
                  <div className="ess-hero-worked-main">
                    <div className="ess-mobile-shift-ring" aria-hidden="true">
                      <svg width="58" height="58" viewBox="0 0 58 58">
                        <circle
                          cx="29"
                          cy="29"
                          r="24"
                          fill="none"
                          stroke="currentColor"
                          strokeOpacity="0.14"
                          strokeWidth="5"
                        />
                        <circle
                          cx="29"
                          cy="29"
                          r="24"
                          fill="none"
                          stroke="var(--primary-accent)"
                          strokeWidth="5"
                          strokeLinecap="round"
                          strokeDasharray={ringCircumference}
                          strokeDashoffset={ringOffset}
                          transform="rotate(-90 29 29)"
                        />
                      </svg>
                      <span className="ess-mobile-shift-ring-pct">{shiftProgress}%</span>
                    </div>
                    <div className="ess-hero-worked-text-group">
                      <span className="ess-hero-worked-value">
                        {formatWorkedHero(netWorkedMinutes)}
                      </span>
                      <span className="ess-hero-worked-label">
                        {isCheckedOutState ? 'total worked' : 'worked today'}
                      </span>
                      {isShiftAssigned && !isCheckedOutState && shiftMinutes > netWorkedMinutes && (
                        <span className="ess-hero-worked-remaining">
                          <svg
                            width="12"
                            height="12"
                            viewBox="0 0 16 16"
                            fill="none"
                            aria-hidden="true"
                            className="ess-hero-trend-icon"
                          >
                            <path
                              d="M2.5 11.5L6.5 7.5L9.5 10.5L13.5 5.5M13.5 5.5H10M13.5 5.5V9"
                              stroke="currentColor"
                              strokeWidth="1.6"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <span>{formatWorkedHero(shiftMinutes - netWorkedMinutes)} left</span>
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="ess-mobile-shift-summary">
                    <span className="ess-mobile-shift-summary-icon" aria-hidden="true">
                      <BezentIcon name="calendar" size={14} color="currentColor" />
                    </span>
                    <div className="ess-mobile-shift-summary-text">
                      <span className="ess-mobile-shift-summary-title">
                        {isShiftAssigned && shiftStart && shiftEnd
                          ? `${shiftName} · ${shiftStart} – ${shiftEnd}`
                          : 'Unassigned · No scheduled shift'}
                      </span>
                      <span className="ess-mobile-shift-summary-break">
                        Break {formatMinutes(liveBreakMinutes)}
                      </span>
                    </div>
                  </div>
                </>
              )}
            </div>

            <div className="ess-hero-shift-progress">
              <ProgressBar
                value={shiftProgress}
                max={100}
                size="sm"
                className="ess-hero-progress-bar"
                aria-label="Shift progress"
              />
              <div className="ess-hero-shift-caption">
                {isShiftAssigned && shiftStart && shiftEnd ? (
                  <>
                    <span>{shiftStart}</span>
                    <span>
                      {shiftName}
                      <span className="ess-mobile-shift-break">
                        {' '}
                        · Break {formatMinutes(liveBreakMinutes)}
                      </span>
                    </span>
                    <span>{shiftEnd}</span>
                  </>
                ) : (
                  <span>
                    Unassigned · No scheduled shift
                    <span className="ess-mobile-shift-break">
                      {' '}
                      · Break {formatMinutes(liveBreakMinutes)}
                    </span>
                  </span>
                )}
              </div>
            </div>

            {!isOnBreakState && !isCheckedOutState && attendance.nextScheduledBreak && (
              <div className="ess-hero-next-break-pill">
                <span>
                  Next: {attendance.nextScheduledBreak.label} ·{' '}
                  {formatDisplayTime(attendance.nextScheduledBreak.startTime)} (
                  {attendance.nextScheduledBreak.durationMinutes}m)
                </span>
              </div>
            )}

            {/* Mobile-only 2-col 48px actions inside Status card */}
            {!isCheckedOutState && (
              <div className="ess-mobile-status-actions">
                {hasPunchedIn && (
                  <button
                    type="button"
                    className="ess-hero-btn ess-hero-btn-secondary ess-hero-btn--break-start"
                    onClick={() => onStartBreak?.()}
                    disabled={punchLoading}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <path
                        d="M5 10H16V15C16 17.7614 13.7614 20 11 20H10C7.23858 20 5 17.7614 5 15V10Z"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinejoin="round"
                      />
                      <path
                        d="M16 11H17.5C18.8807 11 20 12.1193 20 13.5C20 14.8807 18.8807 16 17.5 16H16"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                      <path
                        d="M4 21H17M8.5 5.5V7.5M12.5 5.5V7.5"
                        stroke="currentColor"
                        strokeWidth="1.8"
                        strokeLinecap="round"
                      />
                    </svg>
                    <span>Start break</span>
                  </button>
                )}

                {!hasPunchedIn ? (
                  <button
                    type="button"
                    className="ess-hero-btn ess-hero-btn-primary ess-hero-btn--checkin ess-mobile-btn-span"
                    onClick={onCheckIn}
                    disabled={!canCheckIn || punchLoading}
                    title={checkInDisabledReason}
                  >
                    <BezentIcon name="logIn" size={18} color="currentColor" />
                    <span>Check in</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    className="ess-hero-btn ess-hero-btn-primary ess-hero-btn--checkout"
                    onClick={onCheckOut}
                    disabled={!canCheckOut || punchLoading}
                    title={checkOutDisabledReason}
                  >
                    <BezentIcon name="logOut" size={18} color="currentColor" />
                    <span>Check out</span>
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="ess-hero-status-right">
            <div className="ess-hero-kv-row">
              <span className="ess-hero-kv-label">Checked in</span>
              <span className="ess-hero-kv-value">{formatDisplayTime(attendance.checkInTime)}</span>
            </div>
            <div className="ess-hero-kv-row">
              <span className="ess-hero-kv-label">Break time</span>
              <span className="ess-hero-kv-value">{formatMinutes(liveBreakMinutes)}</span>
            </div>
            <div className="ess-hero-kv-row">
              <span className="ess-hero-kv-label">Now</span>
              <span className="ess-hero-kv-value">
                {formattedClock} {displayTimezone}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* ── Row 3: Daily Briefing (desktop: single line; mobile: tappable "Needs you" card) ── */}
      <div
        className={`ess-hero-briefing ${pendingCount === 0 ? 'ess-hero-briefing--empty' : ''}`.trim()}
      >
        {pendingCount > 0 ? (
          <>
            <div className="ess-hero-briefing-left">
              <div className="ess-hero-briefing-heading-row">
                <span className="ess-hero-briefing-icon" aria-hidden="true">
                  <BezentIcon name="approvals" size={16} color="currentColor" />
                </span>
                <span className="ess-hero-briefing-count">
                  {pendingCount} {pendingCount === 1 ? 'thing needs you' : 'things need you'}
                </span>
              </div>
              {briefing?.actionsSummary && (
                <span className="ess-mobile-briefing-summary">
                  {formatShortPendingTypes(briefingChips, briefing.actionsSummary)}
                </span>
              )}
              <div className="ess-hero-briefing-chips">
                {briefingChips.map((chip) => (
                  <span key={chip} className="ess-hero-briefing-chip">
                    {chip}
                  </span>
                ))}
              </div>
              {briefingChips.length > 0 && (
                <div className="ess-mobile-briefing-grid">
                  {briefingChips.slice(0, 3).map((chip, idx) => {
                    const match = chip.match(/^(\d+)\s+(.+)$/);
                    const countNum = match?.[1] ? String(parseInt(match[1], 10)) : '1';
                    const cleaned = (match?.[2] ?? chip)
                      .trim()
                      .replace(/^(assigned|pending|new)\s+/i, '');
                    const raw = cleaned.split(' ')[0] ?? chip;
                    const label = raw.charAt(0).toUpperCase() + raw.slice(1);
                    const lower = chip.toLowerCase();
                    const isTraining = lower.includes('training') || lower.includes('learning');
                    const iconName = lower.includes('policy')
                      ? 'security'
                      : lower.includes('attendance') || lower.includes('leave')
                        ? 'calendar'
                        : 'tasks';
                    const chipContent = (
                      <>
                        <span className="ess-mobile-briefing-tile-icon" aria-hidden="true">
                          {isTraining ? (
                            <svg
                              width="14"
                              height="14"
                              viewBox="0 0 24 24"
                              fill="none"
                              xmlns="http://www.w3.org/2000/svg"
                            >
                              <path
                                d="M12 4L3 8.5L12 13L21 8.5L12 4Z"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinejoin="round"
                              />
                              <path
                                d="M6.5 10.5V15.5C6.5 17.2 9 18.8 12 18.8C15 18.8 17.5 17.2 17.5 15.5V10.5"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                                strokeLinejoin="round"
                              />
                              <path
                                d="M20 9.5V15"
                                stroke="currentColor"
                                strokeWidth="1.8"
                                strokeLinecap="round"
                              />
                            </svg>
                          ) : (
                            <BezentIcon name={iconName} size={14} color="currentColor" />
                          )}
                        </span>
                        <span className="ess-mobile-briefing-tile-label">{label}</span>
                        <span className="ess-mobile-briefing-tile-num">{countNum}</span>
                      </>
                    );

                    return onBriefingChipClick ? (
                      <button
                        key={chip}
                        type="button"
                        className={`ess-mobile-briefing-tile ess-mobile-briefing-tile--clickable ess-mobile-briefing-tile--${idx % 3}`}
                        onClick={() => onBriefingChipClick(chip)}
                      >
                        {chipContent}
                      </button>
                    ) : (
                      <div
                        key={chip}
                        className={`ess-mobile-briefing-tile ess-mobile-briefing-tile--${idx % 3}`}
                      >
                        {chipContent}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {onViewActionsClick && (
              <button
                type="button"
                className="ess-hero-briefing-link"
                onClick={onViewActionsClick}
                aria-label="Review pending actions"
              >
                <span className="ess-hero-briefing-link-text">Review all</span>
                <BezentIcon name="arrowRight" size={16} color="currentColor" />
              </button>
            )}
          </>
        ) : (
          <span className="ess-hero-briefing-caught-up">You&apos;re all caught up</span>
        )}
      </div>
    </section>
  );
};
