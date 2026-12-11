import React, { useEffect, useState } from 'react';

export type TimeOfDayPeriod = 'morning' | 'afternoon' | 'evening' | 'night';

/**
 * Shared time-of-day period resolver so greeting text and icon never disagree.
 * - morning:   05:00–11:59
 * - afternoon: 12:00–16:59
 * - evening:   17:00–19:29
 * - night:     19:30–04:59
 */
export function resolveTimeOfDayPeriod(
  hour: number,
  minute = 0,
  forced?: TimeOfDayPeriod,
): TimeOfDayPeriod {
  if (forced) return forced;
  const totalMinutes = hour * 60 + minute;
  if (totalMinutes >= 5 * 60 && totalMinutes < 12 * 60) return 'morning';
  if (totalMinutes >= 12 * 60 && totalMinutes < 17 * 60) return 'afternoon';
  if (totalMinutes >= 17 * 60 && totalMinutes < 19 * 60 + 30) return 'evening';
  return 'night';
}

export function getGreetingForPeriod(period: TimeOfDayPeriod): string {
  if (period === 'morning') return 'Good morning';
  if (period === 'afternoon') return 'Good afternoon';
  return 'Good evening';
}

export function getHourMinuteInTimezone(
  date: Date,
  ianaTimezone?: string,
): {
  hour: number;
  minute: number;
} {
  if (!ianaTimezone) {
    return { hour: date.getHours(), minute: date.getMinutes() };
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: ianaTimezone,
      hour: 'numeric',
      minute: 'numeric',
      hour12: false,
    }).formatToParts(date);
    const hour = parseInt(parts.find((p) => p.type === 'hour')?.value ?? '', 10);
    const minute = parseInt(parts.find((p) => p.type === 'minute')?.value ?? '', 10);
    return {
      hour: Number.isNaN(hour) ? date.getHours() : hour % 24,
      minute: Number.isNaN(minute) ? date.getMinutes() : minute,
    };
  } catch {
    return { hour: date.getHours(), minute: date.getMinutes() };
  }
}

export interface TimeOfDayIconProps {
  /** Optional IANA timezone (e.g. "Asia/Kolkata") */
  ianaTimezone?: string;
  /** Optional forced period override (used in tests/previews) */
  forcedPeriod?: TimeOfDayPeriod;
}

export const TimeOfDayIcon: React.FC<TimeOfDayIconProps> = ({ ianaTimezone, forcedPeriod }) => {
  const [period, setPeriod] = useState<TimeOfDayPeriod>(() => {
    const { hour, minute } = getHourMinuteInTimezone(new Date(), ianaTimezone);
    return resolveTimeOfDayPeriod(hour, minute, forcedPeriod);
  });

  useEffect(() => {
    const update = () => {
      const { hour, minute } = getHourMinuteInTimezone(new Date(), ianaTimezone);
      setPeriod(resolveTimeOfDayPeriod(hour, minute, forcedPeriod));
    };
    update();
    const timer = setInterval(update, 60_000);
    return () => clearInterval(timer);
  }, [ianaTimezone, forcedPeriod]);

  if (period === 'morning') {
    return (
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="ess-tod-icon ess-tod-icon--morning"
        data-period="morning"
      >
        <g className="ess-tod-rays" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round">
          <line x1="12" y1="2.5" x2="12" y2="4.5" />
          <line x1="12" y1="19.5" x2="12" y2="21.5" />
          <line x1="2.5" y1="12" x2="4.5" y2="12" />
          <line x1="19.5" y1="12" x2="21.5" y2="12" />
          <line x1="5.28" y1="5.28" x2="6.7" y2="6.7" />
          <line x1="17.3" y1="17.3" x2="18.72" y2="18.72" />
          <line x1="18.72" y1="5.28" x2="17.3" y2="6.7" />
          <line x1="6.7" y1="17.3" x2="5.28" y2="18.72" />
        </g>
        <circle cx="12" cy="12" r="4.5" fill="currentColor" />
      </svg>
    );
  }

  if (period === 'afternoon') {
    return (
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="ess-tod-icon ess-tod-icon--afternoon"
        data-period="afternoon"
      >
        <circle cx="12" cy="12" r="6" fill="#FBBF24" stroke="#F59E0B" strokeWidth="1.75" />
      </svg>
    );
  }

  if (period === 'evening') {
    return (
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        className="ess-tod-icon ess-tod-icon--evening"
        data-period="evening"
      >
        <g className="ess-tod-horizon-sun">
          <path d="M6.5 15.5a5.5 5.5 0 0 1 11 0H6.5Z" fill="currentColor" />
        </g>
        <line
          x1="3.5"
          y1="17.5"
          x2="20.5"
          y2="17.5"
          stroke="currentColor"
          strokeWidth="1.75"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="ess-tod-icon ess-tod-icon--night"
      data-period="night"
    >
      <path d="M15.8 14.9A6.5 6.5 0 0 1 9.1 8.2a6.5 6.5 0 1 0 6.7 6.7Z" fill="currentColor" />
      <circle
        cx="16.5"
        cy="6.5"
        r="1.15"
        fill="currentColor"
        className="ess-tod-star ess-tod-star--1"
      />
      <circle
        cx="19.2"
        cy="10.2"
        r="0.9"
        fill="currentColor"
        className="ess-tod-star ess-tod-star--2"
      />
    </svg>
  );
};
