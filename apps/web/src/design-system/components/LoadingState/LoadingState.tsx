/**
 * LoadingState — full-section or full-page loading placeholder.
 *
 * Composes Spinner or Branded Splash with an optional label.
 *
 * Usage:
 *   <LoadingState />                          // centered spinner (default)
 *   <LoadingState label="Loading employees" size="lg" />
 *   <LoadingState variant="branded" label="Restoring your session…" fill />
 *   <LoadingState fill />                     // fills parent container
 */

import { Spinner, type SpinnerSize } from '../Spinner';
import './LoadingState.css';

export interface LoadingStateProps {
  /** Spinner size (used when variant='spinner') */
  size?: SpinnerSize;
  /** Descriptive label shown below the indicator */
  label?: string;
  /** Stretches to fill the parent container (uses flex: 1) */
  fill?: boolean;
  /** Minimum height of the loading container */
  minHeight?: 'sm' | 'md' | 'lg' | 'none';
  /** Visual variant: standard spinner or enterprise branded splash */
  variant?: 'spinner' | 'branded';
  className?: string;
}

export function LoadingState({
  size = 'md',
  label = 'Loading…',
  fill,
  minHeight,
  variant = 'spinner',
  className,
}: LoadingStateProps) {
  const classes = [
    'bezent-loading-state',
    variant === 'branded' ? 'bezent-loading-state--branded' : '',
    fill ? 'bezent-loading-state--fill' : '',
    minHeight && minHeight !== 'none' ? `bezent-loading-state--min-${minHeight}` : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  if (variant === 'branded') {
    return (
      <div className={classes} aria-busy="true" aria-label={label || 'Loading BEZENT Workspace'}>
        <div className="bezent-loading-state__logo-wrap">
          <svg className="bezent-loading-state__ring" viewBox="0 0 88 88" aria-hidden="true">
            <circle
              className="bezent-loading-state__ring-track"
              cx="44"
              cy="44"
              r="40"
              fill="none"
              strokeWidth="2.75"
            />
            <path
              className="bezent-loading-state__ring-arc"
              d="M 44 4 A 40 40 0 0 1 84 44"
              fill="none"
              strokeWidth="2.75"
              strokeLinecap="round"
            />
          </svg>
          <svg className="bezent-loading-state__logo-svg" viewBox="0 0 512 512" aria-hidden="true">
            <circle className="bezent-loading-state__logo-circle" cx="256" cy="256" r="256" />
            <path
              d="M 341.25 265.88 L 272.02 334.93 C 270.43 336.51 263.37 344.24 265.17 345.67 C 265.58 346.0 266.44 346.63 267.26 346.46 C 277.47 344.27 287.34 341.83 297.95 340.91 C 311.64 339.61 324.77 340.57 337.38 345.5 C 359.9 354.3 372.02 377.88 365.19 401.43 C 430.79 346.5 434.22 246.7 370.54 187.92 C 355.77 174.29 338.09 164.24 318.01 158.39 C 285.26 150.4 255.84 154.79 226.09 167.88 C 221.24 170.01 218.01 174.74 217.93 180.04 C 217.78 189.74 217.35 199.2 218.26 208.94 C 219.16 218.5 228.16 224.52 237.07 225.69 C 245.79 226.82 253.78 225.65 262.43 224.2 L 306.31 216.83 C 319.01 214.69 331.5 214.29 344.02 216.63 C 350.04 217.75 355.23 221.47 357.51 225.91 C 364.81 240.07 352.18 254.97 341.25 265.88 M 216.04 383.53 C 203.67 379.84 197.15 367.3 201.12 354.79 C 203.63 346.91 208.36 340.36 214.51 334.39 L 295.13 255.92 C 295.93 255.12 295.95 253.94 295.64 253.49 C 293.7 250.71 249.25 267.06 225.7 262.8 C 216.54 261.14 206.26 254.03 206.23 243.39 L 205.91 91.58 C 203.72 71.52 187.35 57.26 167.43 56.39 C 144.02 55.36 123.48 72.08 123.51 95.31 L 123.78 313.39 C 123.82 346.62 137.88 378.58 160.55 402.22 C 184.27 426.95 216.27 440.26 250.22 442.16 C 277.36 443.68 303.3 437.59 327.58 425.91 C 334.28 422.69 339.96 419.14 344.25 412.97 C 350.96 403.32 350.37 390.69 342.41 381.63 C 324.25 360.94 291.79 367.63 268.79 375.98 C 252.26 381.98 233.63 388.77 216.04 383.53 Z"
              fill="#ffffff"
            />
          </svg>
        </div>
        {label && <span className="bezent-sr-only">{label}</span>}
      </div>
    );
  }

  return (
    <div className={classes} aria-busy="true">
      <Spinner size={size} label={label} />
      {label && (
        <p className="bezent-loading-state__label" aria-hidden="true">
          {label}
        </p>
      )}
    </div>
  );
}

export default LoadingState;
