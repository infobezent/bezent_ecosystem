import { useEffect, useState } from 'react';
import { Modal } from '../../../../../design-system/components';
import { BezentIcon } from '../../../../../design-system/icons';
import type { EssShiftDetails } from '../../api/essAttendanceApi';

const WELCOME_STORAGE_PREFIX = 'bezent:ess:welcome_seen:';
const WELCOME_SUBTITLE = 'A fresh start. A new opportunity. Make today count.';

export type WelcomeGreetingPeriod = 'morning' | 'afternoon' | 'evening' | 'night';

export interface WelcomeGreetingInfo {
  period: WelcomeGreetingPeriod;
  greeting: string;
  subtitle: string;
}

export interface EssWelcomeModalProps {
  isOpen: boolean;
  firstName: string;
  timezone?: string | null;
  shift?: EssShiftDetails | null;
  pendingActionsCount?: number;
  /** Optional reference time override (defaults to current local time). */
  now?: Date;
  onClose: () => void;
}

/**
 * Resolves common timezone shorthands (such as 'IST') to a valid IANA timezone,
 * or returns undefined so callers fall back to the browser's local timezone.
 */
export function resolveWelcomeTimezone(tz?: string | null): string | undefined {
  if (!tz) return undefined;
  const clean = tz.trim();
  if (!clean) return undefined;
  const normalized = clean === 'IST' ? 'Asia/Kolkata' : clean;
  try {
    Intl.DateTimeFormat(undefined, { timeZone: normalized });
    return normalized;
  } catch {
    return undefined;
  }
}

/**
 * Returns the hour (0-23) and minute (0-59) in the employee's timezone
 * (or browser local timezone when no IANA timezone is provided).
 */
export function getHourMinuteInWelcomeTimezone(
  date: Date = new Date(),
  timezone?: string | null,
): { hour: number; minute: number } {
  const iana = resolveWelcomeTimezone(timezone);
  if (iana) {
    try {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: iana,
        hour: 'numeric',
        minute: 'numeric',
        hour12: false,
      }).formatToParts(date);
      const rawHour = parseInt(parts.find((p) => p.type === 'hour')?.value ?? '', 10);
      const rawMinute = parseInt(parts.find((p) => p.type === 'minute')?.value ?? '', 10);
      return {
        hour: Number.isNaN(rawHour) ? date.getHours() : rawHour % 24,
        minute: Number.isNaN(rawMinute) ? date.getMinutes() : rawMinute,
      };
    } catch {
      // Fall through to browser local time
    }
  }
  return { hour: date.getHours(), minute: date.getMinutes() };
}

/**
 * Resolves the dynamic greeting and period from the employee's local time:
 * - 05:00-11:59 -> Good Morning
 * - 12:00-16:59 -> Good Afternoon
 * - 17:00-20:59 -> Good Evening
 * - 21:00-04:59 -> Welcome Back
 */
export function resolveWelcomeGreeting(
  date: Date = new Date(),
  timezone?: string | null,
): WelcomeGreetingInfo {
  const { hour } = getHourMinuteInWelcomeTimezone(date, timezone);

  if (hour >= 5 && hour < 12) {
    return {
      period: 'morning',
      greeting: 'Good Morning',
      subtitle: WELCOME_SUBTITLE,
    };
  }

  if (hour >= 12 && hour < 17) {
    return {
      period: 'afternoon',
      greeting: 'Good Afternoon',
      subtitle: WELCOME_SUBTITLE,
    };
  }

  if (hour >= 17 && hour < 21) {
    return {
      period: 'evening',
      greeting: 'Good Evening',
      subtitle: WELCOME_SUBTITLE,
    };
  }

  return {
    period: 'night',
    greeting: 'Welcome Back',
    subtitle: WELCOME_SUBTITLE,
  };
}

/**
 * Returns the local calendar date string (YYYY-MM-DD) in the employee's timezone
 * (or browser local timezone when no IANA timezone is provided).
 */
export function getLocalCalendarDateKey(date: Date = new Date(), timezone?: string | null): string {
  const iana = resolveWelcomeTimezone(timezone);
  if (iana) {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: iana,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).formatToParts(date);
      const year = parts.find((p) => p.type === 'year')?.value;
      const month = parts.find((p) => p.type === 'month')?.value;
      const day = parts.find((p) => p.type === 'day')?.value;
      if (year && month && day) {
        return `${year}-${month}-${day}`;
      }
    } catch {
      // Fall through to browser local date
    }
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Formats the current date for display in the employee's local timezone.
 */
export function formatWelcomeDate(date: Date = new Date(), timezone?: string | null): string {
  const iana = resolveWelcomeTimezone(timezone);
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  };
  if (iana) {
    try {
      return new Intl.DateTimeFormat(undefined, { ...options, timeZone: iana }).format(date);
    } catch {
      // Fall through to browser local date
    }
  }
  return new Intl.DateTimeFormat(undefined, options).format(date);
}

export function getWelcomeStorageKey(employeeId: string): string {
  return `${WELCOME_STORAGE_PREFIX}${employeeId}`;
}

export function hasSeenWelcomeToday(
  employeeId: string,
  dateKey: string = getLocalCalendarDateKey(),
): boolean {
  if (!employeeId) return true;
  try {
    return window.localStorage.getItem(getWelcomeStorageKey(employeeId)) === dateKey;
  } catch {
    return false;
  }
}

export function markWelcomeSeenToday(
  employeeId: string,
  dateKey: string = getLocalCalendarDateKey(),
): void {
  if (!employeeId) return;
  try {
    window.localStorage.setItem(getWelcomeStorageKey(employeeId), dateKey);
  } catch {
    // Ignore storage errors (e.g. private mode or SSR)
  }
}

/**
 * Pastel sunrise/skyline hero scene matching the BEZENT reference composition:
 * sky dome, celestial body (sun/moon), soft clouds, subtle city skyline, and rolling hills.
 * All sky/hill/city elements inherit active CSS theme tokens; sun/moon retain natural colors.
 */
function WelcomeHeroScene({ period }: { period: WelcomeGreetingPeriod }) {
  const isNight = period === 'night';
  const isEvening = period === 'evening';
  const isAfternoon = period === 'afternoon';

  return (
    <svg
      className={`ess-welcome-hero-svg ess-welcome-hero-svg--${period}`}
      viewBox="0 0 420 156"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      data-period={period}
      aria-hidden="true"
    >
      <defs>
        <linearGradient
          id="essWelcomeDomeGrad"
          x1="210"
          y1="8"
          x2="210"
          y2="146"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--primary-accent)" stopOpacity="0.22" />
          <stop offset="55%" stopColor="var(--accent-soft)" stopOpacity="0.45" />
          <stop offset="100%" stopColor="var(--bg-surface)" stopOpacity="0" />
        </linearGradient>
        <linearGradient
          id="essWelcomeSunGrad"
          x1="205"
          y1="54"
          x2="205"
          y2="122"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={isEvening ? '#fb923c' : '#fde047'} />
          <stop offset="100%" stopColor={isEvening ? '#ea580c' : '#f59e0b'} />
        </linearGradient>
        <linearGradient
          id="essWelcomeHillFront"
          x1="210"
          y1="108"
          x2="210"
          y2="154"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--accent-soft)" stopOpacity="0.9" />
          <stop offset="100%" stopColor="var(--bg-surface)" stopOpacity="1" />
        </linearGradient>
        <linearGradient
          id="essWelcomeHillBack"
          x1="210"
          y1="96"
          x2="210"
          y2="148"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--primary-accent)" stopOpacity="0.24" />
          <stop offset="100%" stopColor="var(--bg-surface)" stopOpacity="0" />
        </linearGradient>
        <linearGradient
          id="essWelcomeCityGrad"
          x1="290"
          y1="58"
          x2="290"
          y2="132"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor="var(--primary-accent)" stopOpacity="0.32" />
          <stop offset="100%" stopColor="var(--accent-soft)" stopOpacity="0.65" />
        </linearGradient>
      </defs>

      {/* Soft Pastel Sky Dome */}
      <path
        d="M98 134C98 67 148 14 210 14C272 14 322 67 322 134H98Z"
        fill="url(#essWelcomeDomeGrad)"
      />

      {/* Celestial Body: Sun (Morning/Afternoon/Evening) or Moon (Night) */}
      {isNight ? (
        <g>
          <circle cx="205" cy="82" r="26" fill="#6366f1" fillOpacity="0.14" />
          <path
            d="M214 62C201 62 190 73 190 86C190 99 201 110 214 110C219 110 224 108.4 228 105.6C220 105.2 213.5 98.6 213.5 90.5C213.5 82.4 220 75.8 228 75.4C224 72.6 219 62 214 62Z"
            fill="#a5b4fc"
          />
          <circle cx="164" cy="54" r="2.2" fill="#c7d2fe" />
          <circle cx="256" cy="48" r="1.8" fill="#c7d2fe" />
          <circle cx="242" cy="70" r="1.4" fill="#c7d2fe" opacity="0.8" />
        </g>
      ) : (
        <g>
          {/* Soft Outer Glow */}
          <circle
            cx="205"
            cy={isAfternoon ? 78 : isEvening ? 104 : 94}
            r="36"
            fill={isEvening ? '#fb923c' : '#fbbf24'}
            fillOpacity="0.16"
          />
          {/* Sun Rays */}
          <g
            stroke={isEvening ? '#fb923c' : '#fbbf24'}
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.88"
          >
            <line x1="205" y1={isAfternoon ? 34 : 50} x2="205" y2={isAfternoon ? 42 : 58} />
            <line x1="172" y1={isAfternoon ? 46 : 62} x2="178" y2={isAfternoon ? 52 : 68} />
            <line x1="238" y1={isAfternoon ? 46 : 62} x2="232" y2={isAfternoon ? 52 : 68} />
            <line x1="158" y1={isAfternoon ? 76 : 92} x2="166" y2={isAfternoon ? 76 : 92} />
            <line x1="244" y1={isAfternoon ? 76 : 92} x2="252" y2={isAfternoon ? 76 : 92} />
            <line x1="163" y1={isAfternoon ? 59 : 75} x2="170" y2={isAfternoon ? 63 : 79} />
            <line x1="240" y1={isAfternoon ? 63 : 79} x2="247" y2={isAfternoon ? 59 : 75} />
          </g>
          {/* Sun Disc */}
          <circle
            cx="205"
            cy={isAfternoon ? 78 : isEvening ? 104 : 94}
            r="24"
            fill="url(#essWelcomeSunGrad)"
          />
        </g>
      )}

      {/* Decorative Accent Rays (Top-Left of Dome) */}
      <g stroke="#fbbf24" strokeWidth="2.6" strokeLinecap="round" opacity={isNight ? 0.3 : 0.85}>
        <line x1="115" y1="36" x2="122" y2="44" />
        <line x1="127" y1="31" x2="130" y2="41" />
      </g>

      {/* Upper-Right Soft Cloud */}
      <path
        d="M274 70H306C309.5 70 312 67.5 312 64.2C312 61.1 309.7 58.6 306.7 58.3C305.5 53.6 301.2 50 296 50C290.2 50 285.5 54.5 285 60.2C281.1 60.6 278 63.8 278 67.8C278 69 276.4 70 274 70Z"
        fill="var(--accent-soft)"
        opacity="0.85"
      />

      {/* Subtle City Skyline (Right Side) */}
      <g fill="url(#essWelcomeCityGrad)">
        <rect x="255" y="90" width="14" height="36" rx="2" />
        <rect x="272" y="76" width="18" height="50" rx="2" />
        <rect x="293" y="85" width="14" height="41" rx="2" />
        <rect x="310" y="64" width="19" height="62" rx="2" />
        <rect x="332" y="82" width="15" height="44" rx="2" />
      </g>
      {/* Building Window Details */}
      <g fill="var(--bg-surface)" opacity={isNight ? 0.85 : 0.7}>
        <rect x="276" y="83" width="3.5" height="5" rx="0.8" />
        <rect x="282.5" y="83" width="3.5" height="5" rx="0.8" />
        <rect x="276" y="92" width="3.5" height="5" rx="0.8" />
        <rect x="282.5" y="92" width="3.5" height="5" rx="0.8" />
        <rect x="315" y="72" width="3.5" height="5" rx="0.8" />
        <rect x="321" y="72" width="3.5" height="5" rx="0.8" />
        <rect x="315" y="81" width="3.5" height="5" rx="0.8" />
        <rect x="336" y="90" width="3.5" height="5" rx="0.8" />
      </g>

      {/* Left Fluffy Clouds */}
      <path
        d="M54 126H168C173.5 126 178 121.5 178 116C178 110.9 174.1 106.7 169.1 106.1C167.2 97.6 159.6 91.2 150.5 91.2C143.7 91.2 137.8 94.7 134.4 100.1C131.6 98.1 128.2 97 124.5 97C115.4 97 108 104.2 107.6 113.2C105.7 112.4 103.6 112 101.4 112C93.4 112 87 118.4 87 126Z"
        fill="var(--accent-soft)"
      />

      {/* Rolling Hills Blending into Modal Surface */}
      <path
        d="M28 134C88 104 148 108 210 124C272 140 332 104 392 126V154H28V134Z"
        fill="url(#essWelcomeHillBack)"
      />
      <path
        d="M16 140C84 116 146 122 212 136C278 150 338 120 404 138V156H16V140Z"
        fill="url(#essWelcomeHillFront)"
      />
    </svg>
  );
}

export function formatShiftTime12h(timeStr?: string | null): string | null {
  if (!timeStr) return null;
  const match = timeStr.trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match || !match[1] || !match[2]) return null;
  let hours = parseInt(match[1], 10);
  const minutes = match[2];
  const period = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12 || 12;
  return `${String(hours).padStart(2, '0')}:${minutes} ${period}`;
}

export function formatWelcomeShiftSummary(shift?: EssShiftDetails | null): string {
  const start = formatShiftTime12h(shift?.startTime);
  const end = formatShiftTime12h(shift?.endTime);
  if (start && end) {
    return shift?.name ? `${shift.name} · ${start} – ${end}` : `${start} – ${end}`;
  }
  if (shift?.name) {
    return shift.name;
  }
  return 'Flexible Schedule';
}

/**
 * Premium Dynamic Welcome Popup for the BEZENT ESS Portal.
 * Displayed automatically once per employee per local calendar day
 * after the ESS dashboard finishes loading, inheriting the active theme and primary color.
 */
export function EssWelcomeModal({
  isOpen,
  firstName,
  timezone,
  shift,
  pendingActionsCount = 0,
  now,
  onClose,
}: EssWelcomeModalProps) {
  const [liveNow, setLiveNow] = useState<Date>(() => now ?? new Date());

  useEffect(() => {
    if (now) {
      setLiveNow(now);
      return;
    }
    if (!isOpen) return;
    setLiveNow(new Date());
    const timer = setInterval(() => setLiveNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, [isOpen, now]);

  const effectiveNow = now ?? liveNow;
  const displayName = firstName.trim() || 'there';
  const formattedDate = formatWelcomeDate(effectiveNow, timezone);
  const { period, greeting, subtitle } = resolveWelcomeGreeting(effectiveNow, timezone);
  const shiftSummary = formatWelcomeShiftSummary(shift);
  const actionsLabel =
    pendingActionsCount > 0
      ? `${pendingActionsCount} pending ${pendingActionsCount === 1 ? 'action' : 'actions'}`
      : 'All caught up';

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="lg"
      className={`ess-welcome-modal ess-welcome-modal--${period}`}
    >
      <div className={`ess-welcome-modal__content ess-welcome-modal__content--${period}`}>
        {/* Decorative Corner Curves (adapt by time of day) */}
        <svg
          className="ess-welcome-modal__corner ess-welcome-modal__corner--tl"
          viewBox="0 0 180 140"
          fill="none"
          aria-hidden="true"
        >
          <path d="M0 0H176C106 18 46 68 0 136V0Z" fill="currentColor" />
        </svg>

        <svg
          className="ess-welcome-modal__corner ess-welcome-modal__corner--br"
          viewBox="0 0 180 140"
          fill="none"
          aria-hidden="true"
        >
          <path d="M180 140H4C74 122 134 72 180 4V140Z" fill="currentColor" />
        </svg>

        <div className="ess-welcome-modal__hero">
          <WelcomeHeroScene period={period} />
        </div>

        <div className="ess-welcome-modal__date-pill">
          <BezentIcon name="calendar" size={14} className="ess-welcome-modal__date-icon" />
          <span>{formattedDate}</span>
        </div>

        <h2 id="ess-welcome-heading" className="ess-welcome-modal__heading">
          {greeting}, {displayName}!{' '}
          <span className="ess-welcome-modal__wave" aria-hidden="true">
            👋
          </span>
        </h2>

        <p className="ess-welcome-modal__subtitle">{subtitle}</p>

        <div className="ess-welcome-modal__briefing" aria-label="Today's shift and briefing">
          <div className="ess-welcome-modal__briefing-item">
            <BezentIcon name="history" size={14} className="ess-welcome-modal__briefing-icon" />
            <span>{shiftSummary}</span>
          </div>

          <span className="ess-welcome-modal__briefing-divider" aria-hidden="true" />

          <div className="ess-welcome-modal__briefing-item">
            <BezentIcon name="tasks" size={14} className="ess-welcome-modal__briefing-icon" />
            <span>{actionsLabel}</span>
          </div>
        </div>
      </div>
    </Modal>
  );
}
