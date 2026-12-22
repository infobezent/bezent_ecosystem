import {
  useState,
  useRef,
  useEffect,
  useCallback,
  type KeyboardEvent,
  type WheelEvent,
  type ChangeEvent,
  type FocusEvent,
} from 'react';
import { renderFloatingPortal, useFloatingPopup } from '../../utils/useFloatingPopup';
import './TimePicker.css';

export interface TimePickerProps {
  id?: string;
  name?: string;
  /** 24-hour time string in "HH:mm" or "HH:mm:ss" format (e.g. "04:00:00") */
  value?: string;
  onChange?: (time: string) => void;
  label?: string;
  helperText?: string;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  'aria-label'?: string;
  /** Whether to display and adjust seconds. Defaults to true if value is 8 characters (HH:mm:ss). */
  showSeconds?: boolean;
  /** Step interval for minutes (e.g. 1, 5, 15, 30). Default is 1. */
  minuteStep?: number;
  /** Display 12-hour clock with an AM/PM selector while still emitting 24h "HH:mm" values. */
  use12Hour?: boolean;
}

type TimeSegment = 'hours' | 'minutes' | 'seconds';

function padZero(num: number): string {
  return String(num).padStart(2, '0');
}

const CLOCK_HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] as const;
const CLOCK_MINUTES = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55] as const;

function clockHandCoords(index: number, radius = 66, center = 88): { x: number; y: number } {
  const angleRad = ((index * 30 - 90) * Math.PI) / 180;
  return {
    x: Number((center + radius * Math.cos(angleRad)).toFixed(2)),
    y: Number((center + radius * Math.sin(angleRad)).toFixed(2)),
  };
}

export function TimePicker({
  id,
  name,
  value = '00:00:00',
  onChange,
  label,
  helperText,
  error,
  disabled = false,
  required = false,
  className = '',
  'aria-label': ariaLabel,
  showSeconds: propShowSeconds,
  minuteStep = 1,
  use12Hour = false,
}: TimePickerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const clockPopoverRef = useRef<HTMLDivElement>(null);
  const hoursInputRef = useRef<HTMLInputElement>(null);
  const minutesInputRef = useRef<HTMLInputElement>(null);
  const secondsInputRef = useRef<HTMLInputElement>(null);

  const [activeSegment, setActiveSegment] = useState<TimeSegment>('hours');
  const [isFocused, setIsFocused] = useState(false);
  const [clockOpen, setClockOpen] = useState(false);
  const [clockMode, setClockMode] = useState<'hours' | 'minutes'>('hours');
  const [draftHours, setDraftHours] = useState(9);
  const [draftMinutes, setDraftMinutes] = useState(0);
  const [draftHourText, setDraftHourText] = useState('09');
  const [draftMinuteText, setDraftMinuteText] = useState('00');
  const clockMinuteInputRef = useRef<HTMLInputElement>(null);

  // Parse hours, minutes, seconds from value
  const parseTime = useCallback((timeStr: string) => {
    const parts = (timeStr || '00:00:00').split(':');
    const h = Math.min(23, Math.max(0, parseInt(parts[0] || '0', 10) || 0));
    const m = Math.min(59, Math.max(0, parseInt(parts[1] || '0', 10) || 0));
    const s = Math.min(59, Math.max(0, parseInt(parts[2] || '0', 10) || 0));
    return { hours: h, minutes: m, seconds: s };
  }, []);

  const hasSeconds = propShowSeconds ?? (value ? value.split(':').length >= 3 : true);
  const parsed = parseTime(value);
  const isPm = parsed.hours >= 12;
  const displayHours = use12Hour ? parsed.hours % 12 || 12 : parsed.hours;

  useFloatingPopup({
    isOpen: clockOpen,
    triggerRef: containerRef,
    popupRef: clockPopoverRef,
    maxHeight: 380,
    estimatedHeight: 340,
  });

  useEffect(() => {
    if (!clockOpen) return;
    function handleOutside(e: MouseEvent) {
      const target = e.target as Node;
      const inContainer = containerRef.current?.contains(target) ?? false;
      const inPopover = clockPopoverRef.current?.contains(target) ?? false;
      if (!inContainer && !inPopover) {
        setClockOpen(false);
      }
    }
    function handleEsc(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') setClockOpen(false);
    }
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [clockOpen]);

  const openClockPopover = () => {
    if (disabled) return;
    setDraftHours(parsed.hours);
    setDraftMinutes(parsed.minutes);
    const h12 = parsed.hours % 12 || 12;
    setDraftHourText(padZero(h12));
    setDraftMinuteText(padZero(parsed.minutes));
    setClockMode('hours');
    setClockOpen((prev) => !prev);
  };

  const draftIsPm = draftHours >= 12;
  const draftDisplayHour = draftHours % 12 || 12;
  const activeClockIndex =
    clockMode === 'hours' ? draftDisplayHour % 12 : Math.round(draftMinutes / 5) % 12;
  const handPos = clockHandCoords(activeClockIndex);

  const handleClockHourPick = (hour12: number) => {
    const next24 = draftIsPm ? (hour12 === 12 ? 12 : hour12 + 12) : hour12 === 12 ? 0 : hour12;
    setDraftHours(next24);
    setDraftHourText(padZero(hour12));
    setClockMode('minutes');
  };

  const handleClockMinutePick = (min: number) => {
    setDraftMinutes(min);
    setDraftMinuteText(padZero(min));
  };

  const handleClockHourInput = (e: ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
    setDraftHourText(digits);
    if (!digits) return;
    const num = parseInt(digits, 10);
    if (num >= 1 && num <= 12) {
      const next24 = draftIsPm ? (num === 12 ? 12 : num + 12) : num === 12 ? 0 : num;
      setDraftHours(next24);
      if (digits.length === 2 || num >= 2) {
        clockMinuteInputRef.current?.focus();
        clockMinuteInputRef.current?.select();
      }
    } else if (num > 12) {
      const clamped = 12;
      setDraftHourText('12');
      setDraftHours(draftIsPm ? 12 : 0);
      clockMinuteInputRef.current?.focus();
      clockMinuteInputRef.current?.select();
      void clamped;
    }
  };

  const handleClockMinuteInput = (e: ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, '').slice(0, 2);
    setDraftMinuteText(digits);
    if (!digits) return;
    const num = parseInt(digits, 10);
    const clamped = Math.min(59, Math.max(0, num));
    if (num > 59) setDraftMinuteText(String(clamped));
    setDraftMinutes(clamped);
  };

  const setDraftMeridiem = (target: 'AM' | 'PM') => {
    if (target === 'AM' && draftIsPm) setDraftHours((h) => h - 12);
    else if (target === 'PM' && !draftIsPm) setDraftHours((h) => h + 12);
  };

  const confirmClock = () => {
    formatAndEmit(draftHours, draftMinutes, parsed.seconds);
    setClockOpen(false);
  };

  const formatAndEmit = useCallback(
    (h: number, m: number, s: number) => {
      const hh = padZero(h);
      const mm = padZero(m);
      const ss = padZero(s);
      const formatted = hasSeconds ? `${hh}:${mm}:${ss}` : `${hh}:${mm}`;
      onChange?.(formatted);
    },
    [hasSeconds, onChange],
  );

  const stepHours = useCallback(
    (delta: number) => {
      if (disabled) return;
      const newH = (parsed.hours + delta + 24) % 24;
      formatAndEmit(newH, parsed.minutes, parsed.seconds);
    },
    [disabled, parsed, formatAndEmit],
  );

  const stepMinutes = useCallback(
    (delta: number) => {
      if (disabled) return;
      const step = delta * minuteStep;
      let newM = parsed.minutes + step;
      let newH = parsed.hours;

      if (newM >= 60) {
        newM = newM % 60;
        newH = (newH + 1) % 24;
      } else if (newM < 0) {
        newM = (newM + 60) % 60;
        newH = (newH - 1 + 24) % 24;
      }

      formatAndEmit(newH, newM, parsed.seconds);
    },
    [disabled, parsed, minuteStep, formatAndEmit],
  );

  const stepSeconds = useCallback(
    (delta: number) => {
      if (disabled) return;
      let newS = parsed.seconds + delta;
      let newM = parsed.minutes;
      const newH = parsed.hours;

      if (newS >= 60) {
        newS = 0;
        newM = (newM + 1) % 60;
      } else if (newS < 0) {
        newS = 59;
        newM = (newM - 1 + 60) % 60;
      }

      formatAndEmit(newH, newM, newS);
    },
    [disabled, parsed, formatAndEmit],
  );

  const stepCurrentSegment = useCallback(
    (delta: number) => {
      if (activeSegment === 'hours') {
        stepHours(delta);
      } else if (activeSegment === 'minutes') {
        stepMinutes(delta);
      } else if (activeSegment === 'seconds') {
        stepSeconds(delta);
      }
    },
    [activeSegment, stepHours, stepMinutes, stepSeconds],
  );

  const handleKeyDown = (segment: TimeSegment, e: KeyboardEvent<HTMLInputElement>) => {
    if (disabled) return;

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      stepCurrentSegment(1);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      stepCurrentSegment(-1);
    } else if (e.key === 'ArrowRight') {
      if (segment === 'hours') {
        e.preventDefault();
        minutesInputRef.current?.focus();
        minutesInputRef.current?.select();
      } else if (segment === 'minutes' && hasSeconds) {
        e.preventDefault();
        secondsInputRef.current?.focus();
        secondsInputRef.current?.select();
      }
    } else if (e.key === 'ArrowLeft') {
      if (segment === 'seconds') {
        e.preventDefault();
        minutesInputRef.current?.focus();
        minutesInputRef.current?.select();
      } else if (segment === 'minutes') {
        e.preventDefault();
        hoursInputRef.current?.focus();
        hoursInputRef.current?.select();
      }
    }
  };

  const handleWheel = (segment: TimeSegment, e: WheelEvent<HTMLInputElement>) => {
    if (disabled) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 1 : -1;
    if (segment === 'hours') stepHours(delta);
    else if (segment === 'minutes') stepMinutes(delta);
    else if (segment === 'seconds') stepSeconds(delta);
  };

  const handleHoursChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '').slice(-2);
    const num = parseInt(raw, 10);
    if (!isNaN(num)) {
      if (use12Hour) {
        const clamped12 = Math.min(12, Math.max(1, num));
        const next24 = isPm
          ? clamped12 === 12
            ? 12
            : clamped12 + 12
          : clamped12 === 12
            ? 0
            : clamped12;
        formatAndEmit(next24, parsed.minutes, parsed.seconds);
        if (raw.length >= 2 || num >= 2) {
          minutesInputRef.current?.focus();
          minutesInputRef.current?.select();
        }
      } else {
        const clamped = Math.min(23, Math.max(0, num));
        formatAndEmit(clamped, parsed.minutes, parsed.seconds);
        if (raw.length >= 2 || num >= 3) {
          minutesInputRef.current?.focus();
          minutesInputRef.current?.select();
        }
      }
    }
  };

  const handleMinutesChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '').slice(-2);
    const num = parseInt(raw, 10);
    if (!isNaN(num)) {
      const clamped = Math.min(59, Math.max(0, num));
      formatAndEmit(parsed.hours, clamped, parsed.seconds);
      if ((raw.length >= 2 || num >= 6) && hasSeconds) {
        secondsInputRef.current?.focus();
        secondsInputRef.current?.select();
      }
    }
  };

  const handleSecondsChange = (e: ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value.replace(/\D/g, '').slice(-2);
    const num = parseInt(raw, 10);
    if (!isNaN(num)) {
      const clamped = Math.min(59, Math.max(0, num));
      formatAndEmit(parsed.hours, parsed.minutes, clamped);
    }
  };

  const handleFocus = (segment: TimeSegment, e: FocusEvent<HTMLInputElement>) => {
    setActiveSegment(segment);
    setIsFocused(true);
    e.target.select();
  };

  const handleBlur = () => {
    // Check if focus moved outside the component
    setTimeout(() => {
      if (containerRef.current && !containerRef.current.contains(document.activeElement)) {
        setIsFocused(false);
      }
    }, 0);
  };

  const inputId =
    id || (label ? `bezent-time-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

  return (
    <div
      ref={containerRef}
      className={`bezent-time-picker-wrapper ${error ? 'has-error' : ''} ${disabled ? 'is-disabled bezent-time-picker--disabled' : ''} ${isFocused ? 'is-focused' : ''} ${className}`.trim()}
    >
      {label && (
        <label htmlFor={inputId ? `${inputId}-hours` : undefined} className="bezent-input-label">
          {label}
          {required && (
            <span className="bezent-required-indicator" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}

      {use12Hour ? (
        <button
          type="button"
          id={inputId}
          className={`bezent-time-picker-trigger ${clockOpen ? 'is-open' : ''} ${error ? 'has-error' : ''}`}
          disabled={disabled}
          onClick={openClockPopover}
          aria-haspopup="dialog"
          aria-expanded={clockOpen}
        >
          <span className="bezent-time-picker-trigger__value">
            <span className="bezent-time-picker-trigger__icon" aria-hidden="true">
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="10" />
                <polyline points="12 6 12 12 16 14" />
              </svg>
            </span>
            <span>
              {padZero(displayHours)}:{padZero(parsed.minutes)} {isPm ? 'PM' : 'AM'}
            </span>
          </span>
        </button>
      ) : (
        <div
          className="bezent-time-picker-box"
          onClick={(e) => {
            if (disabled) return;
            if (e.target === e.currentTarget) {
              hoursInputRef.current?.focus();
            }
          }}
        >
          {/* Clock Trigger Button */}
          <button
            type="button"
            className="bezent-time-picker-icon-btn"
            onClick={openClockPopover}
            disabled={disabled}
            aria-label="Open clock time picker"
            aria-expanded={clockOpen}
            title="Open clock picker"
          >
            <svg
              width="15"
              height="15"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <polyline points="12 6 12 12 16 14" />
            </svg>
          </button>

          {/* 24-Hour Segments: HH : mm : ss */}
          <div
            className="bezent-time-picker-segments"
            role="group"
            aria-label={ariaLabel || label || 'Time Picker'}
          >
            {/* Hours Input */}
            <input
              ref={hoursInputRef}
              id={inputId ? `${inputId}-hours` : undefined}
              name={name ? `${name}_hours` : undefined}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={2}
              value={padZero(displayHours)}
              disabled={disabled}
              aria-label="Hours (00 to 23)"
              className={`bezent-time-segment-input ${activeSegment === 'hours' && isFocused ? 'is-active' : ''}`}
              onChange={handleHoursChange}
              onFocus={(e) => handleFocus('hours', e)}
              onBlur={handleBlur}
              onKeyDown={(e) => handleKeyDown('hours', e)}
              onWheel={(e) => handleWheel('hours', e)}
            />

            <span className="bezent-time-separator" aria-hidden="true">
              :
            </span>

            {/* Minutes Input */}
            <input
              ref={minutesInputRef}
              id={inputId ? `${inputId}-minutes` : undefined}
              name={name ? `${name}_minutes` : undefined}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={2}
              value={padZero(parsed.minutes)}
              disabled={disabled}
              aria-label="Minutes (00 to 59)"
              className={`bezent-time-segment-input ${activeSegment === 'minutes' && isFocused ? 'is-active' : ''}`}
              onChange={handleMinutesChange}
              onFocus={(e) => handleFocus('minutes', e)}
              onBlur={handleBlur}
              onKeyDown={(e) => handleKeyDown('minutes', e)}
              onWheel={(e) => handleWheel('minutes', e)}
            />

            {hasSeconds && (
              <>
                <span className="bezent-time-separator" aria-hidden="true">
                  :
                </span>

                {/* Seconds Input */}
                <input
                  ref={secondsInputRef}
                  id={inputId ? `${inputId}-seconds` : undefined}
                  name={name ? `${name}_seconds` : undefined}
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  maxLength={2}
                  value={padZero(parsed.seconds)}
                  disabled={disabled}
                  aria-label="Seconds (00 to 59)"
                  className={`bezent-time-segment-input ${activeSegment === 'seconds' && isFocused ? 'is-active' : ''}`}
                  onChange={handleSecondsChange}
                  onFocus={(e) => handleFocus('seconds', e)}
                  onBlur={handleBlur}
                  onKeyDown={(e) => handleKeyDown('seconds', e)}
                  onWheel={(e) => handleWheel('seconds', e)}
                />
              </>
            )}

            <span className="bezent-time-badge" title="24-Hour notation">
              24h
            </span>
          </div>

          {/* Stepper Buttons (▲ / ▼) */}
          {!disabled && (
            <div className="bezent-time-steppers" aria-hidden="true">
              <button
                type="button"
                tabIndex={-1}
                className="bezent-time-step-btn"
                onClick={() => stepCurrentSegment(1)}
                aria-label={`Increment ${activeSegment}`}
                title={`Increase ${activeSegment} (+1)`}
              >
                <svg
                  width="10"
                  height="10"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <polyline points="18 15 12 9 6 15" />
                </svg>
              </button>
              <button
                type="button"
                tabIndex={-1}
                className="bezent-time-step-btn"
                onClick={() => stepCurrentSegment(-1)}
                aria-label={`Decrement ${activeSegment}`}
                title={`Decrease ${activeSegment} (-1)`}
              >
                <svg
                  width="10"
                  height="10"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
            </div>
          )}
        </div>
      )}

      {clockOpen &&
        renderFloatingPortal(
          <div
            ref={clockPopoverRef}
            className="bezent-time-clock-popover"
            role="dialog"
            aria-label="Select time"
          >
            <div className="bezent-time-clock-eyebrow">SELECT TIME</div>

            <div className="bezent-time-clock-header">
              <input
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={2}
                aria-label="Hour"
                className={`bezent-time-clock-box ${clockMode === 'hours' ? 'is-active' : ''}`}
                value={draftHourText}
                onFocus={(e) => {
                  setClockMode('hours');
                  e.target.select();
                }}
                onChange={handleClockHourInput}
                onBlur={() => setDraftHourText(padZero(draftDisplayHour))}
              />
              <span className="bezent-time-clock-colon">:</span>
              <input
                ref={clockMinuteInputRef}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                maxLength={2}
                aria-label="Minute"
                className={`bezent-time-clock-box ${clockMode === 'minutes' ? 'is-active' : ''}`}
                value={draftMinuteText}
                onFocus={(e) => {
                  setClockMode('minutes');
                  e.target.select();
                }}
                onChange={handleClockMinuteInput}
                onBlur={() => setDraftMinuteText(padZero(draftMinutes))}
              />

              <div className="bezent-time-clock-ampm" role="group" aria-label="AM or PM">
                <button
                  type="button"
                  className={`bezent-time-clock-ampm-btn ${!draftIsPm ? 'is-active' : ''}`}
                  onClick={() => setDraftMeridiem('AM')}
                >
                  AM
                </button>
                <button
                  type="button"
                  className={`bezent-time-clock-ampm-btn ${draftIsPm ? 'is-active' : ''}`}
                  onClick={() => setDraftMeridiem('PM')}
                >
                  PM
                </button>
              </div>
            </div>

            <div className="bezent-time-clock-dial">
              <svg className="bezent-time-clock-svg" viewBox="0 0 176 176" aria-hidden="true">
                <circle cx="88" cy="88" r="3.5" className="bezent-time-clock-center-dot" />
                <line
                  x1="88"
                  y1="88"
                  x2={handPos.x}
                  y2={handPos.y}
                  className="bezent-time-clock-hand"
                />
                <circle cx={handPos.x} cy={handPos.y} r="14" className="bezent-time-clock-knob" />
              </svg>

              {clockMode === 'hours'
                ? CLOCK_HOURS.map((hr, idx) => {
                    const isSelected = draftDisplayHour === hr;
                    return (
                      <button
                        key={hr}
                        type="button"
                        className={`bezent-time-clock-num bezent-time-clock-pos-${idx} ${isSelected ? 'is-selected' : ''}`}
                        onClick={() => handleClockHourPick(hr)}
                      >
                        {hr}
                      </button>
                    );
                  })
                : CLOCK_MINUTES.map((min, idx) => {
                    const isSelected = Math.round(draftMinutes / 5) % 12 === idx;
                    return (
                      <button
                        key={min}
                        type="button"
                        className={`bezent-time-clock-num bezent-time-clock-pos-${idx} ${isSelected ? 'is-selected' : ''}`}
                        onClick={() => handleClockMinutePick(min)}
                      >
                        {padZero(min)}
                      </button>
                    );
                  })}
            </div>

            <div className="bezent-time-clock-footer">
              <button
                type="button"
                className="bezent-time-clock-footer-btn"
                onClick={() => setClockOpen(false)}
              >
                CANCEL
              </button>
              <button type="button" className="bezent-time-clock-footer-btn" onClick={confirmClock}>
                OK
              </button>
            </div>
          </div>,
        )}

      {error ? (
        <span className="bezent-input-feedback is-error" role="alert">
          {error}
        </span>
      ) : helperText ? (
        <span className="bezent-input-feedback">{helperText}</span>
      ) : null}
    </div>
  );
}

export default TimePicker;
