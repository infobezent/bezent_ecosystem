import type { ReactNode } from 'react';
import { Skeleton } from '../Skeleton';
import './StatCard.css';

export type StatCardTone = 'neutral' | 'blue' | 'teal' | 'success' | 'warning';

export interface StatCardProps {
  /** Metric label shown above the value */
  label: string;
  /** Primary metric value */
  value: ReactNode;
  /** Optional supporting subtitle or delta text */
  hint?: ReactNode;
  /** Optional trailing icon */
  icon?: ReactNode;
  /** Semantic color tone (blue, teal, slate/neutral, success, warning) */
  tone?: StatCardTone;
  /** Renders Zero-CLS skeleton placeholders when true */
  loading?: boolean;
  /** Optional click handler (renders an accessible button element) */
  onClick?: () => void;
  className?: string;
}

/**
 * Domain-neutral KPI / metric summary card.
 */
export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'neutral',
  loading = false,
  onClick,
  className = '',
}: StatCardProps) {
  const classes = ['bezent-stat-card', `bezent-stat-card--${tone}`, className]
    .filter(Boolean)
    .join(' ');

  const content = (
    <>
      <div className="bezent-stat-card__header">
        <span className="bezent-stat-card__label">{label}</span>
        {icon && <span className="bezent-stat-card__icon">{icon}</span>}
      </div>
      {loading ? (
        <>
          <Skeleton variant="text" width="sm" height="md" />
          {hint !== undefined && <Skeleton variant="text" width="md" height="xs" />}
        </>
      ) : (
        <>
          <div className="bezent-stat-card__value">{value}</div>
          {hint && <div className="bezent-stat-card__hint">{hint}</div>}
        </>
      )}
    </>
  );

  if (onClick) {
    return (
      <button type="button" className={classes} onClick={onClick}>
        {content}
      </button>
    );
  }

  return <div className={classes}>{content}</div>;
}

export type StatStripDotTone = 'neutral' | 'blue' | 'teal' | 'success' | 'warning' | 'danger';

export interface StatStripItem {
  /** Unique key for the segment */
  key?: string;
  /** Metric label shown beside the status dot */
  label: string;
  /** Primary metric value */
  value: ReactNode;
  /** Optional compact supporting text or inline badges */
  subtext?: ReactNode;
  /** Colored status dot tone */
  tone?: StatStripDotTone;
  /** Optional click handler for interactive segments */
  onClick?: () => void;
}

export interface StatStripProps {
  /** Metric segments rendered inside the unified horizontal strip */
  items: StatStripItem[];
  /** Number of equal columns on desktop (defaults to 4) */
  columns?: 2 | 3 | 4;
  /** Renders Zero-CLS skeleton placeholders when true */
  loading?: boolean;
  /** Accessible label for the metric strip */
  'aria-label'?: string;
  className?: string;
}

/**
 * Unified horizontal segmented KPI strip with colored status dots and subtle dividers.
 */
export function StatStrip({
  items,
  columns = 4,
  loading = false,
  'aria-label': ariaLabel,
  className = '',
}: StatStripProps) {
  const classes = ['bezent-stat-strip', `bezent-stat-strip--cols-${columns}`, className]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} role={ariaLabel ? 'region' : undefined} aria-label={ariaLabel}>
      {items.map((item, index) => {
        const tone = item.tone ?? 'neutral';
        const segmentKey = item.key ?? `${item.label}-${index}`;
        const segmentBody = (
          <>
            <div className="bezent-stat-strip__label-row">
              <span
                className={`bezent-stat-strip__dot bezent-stat-strip__dot--${tone}`}
                aria-hidden="true"
              />
              <span className="bezent-stat-strip__label">{item.label}</span>
            </div>
            {loading ? (
              <>
                <Skeleton variant="text" width="sm" height="md" />
                {item.subtext !== undefined && <Skeleton variant="text" width="md" height="xs" />}
              </>
            ) : (
              <>
                <div className="bezent-stat-strip__value">{item.value}</div>
                {item.subtext && <div className="bezent-stat-strip__subtext">{item.subtext}</div>}
              </>
            )}
          </>
        );

        if (item.onClick && !loading) {
          return (
            <button
              key={segmentKey}
              type="button"
              className="bezent-stat-strip__item bezent-stat-strip__item--interactive"
              onClick={item.onClick}
            >
              {segmentBody}
            </button>
          );
        }

        return (
          <div key={segmentKey} className="bezent-stat-strip__item">
            {segmentBody}
          </div>
        );
      })}
    </div>
  );
}
