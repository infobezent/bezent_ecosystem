import React, { useMemo, useState } from 'react';
import { Button, EmptyState } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import {
  formatApprovalTimestamp,
  groupHistoryEventsByDate,
  matchesHistoryFilter,
  normalizeHistoryEvent,
  type HistoryFilterKey,
  type NormalizedHistoryEvent,
} from '../utils/monthlyReviewDrawerUtils';
import type { MonthlySummaryReviewHistoryItem, MonthlySummaryRow } from '../types/attendance.types';

const HISTORY_FILTER_CHIPS: Array<{ key: HistoryFilterKey; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'adjustments', label: 'Adjustments' },
  { key: 'system', label: 'System' },
];

function getEventIconName(ev: NormalizedHistoryEvent): string {
  switch (ev.category) {
    case 'review':
      return ev.eventType === 'approved' ? 'check' : 'reviews';
    case 'back':
      return 'undo';
    case 'adjust':
      return 'edit';
    case 'leave':
      return 'leave';
    case 'punch':
      return 'upload';
    case 'system':
      return ev.eventType === 'period_freeze'
        ? 'lock'
        : ev.eventType === 'period_open'
          ? 'unlock'
          : 'refresh';
  }
}

export interface MonthlyReviewHistoryTimelineProps {
  summary: MonthlySummaryRow;
  history: MonthlySummaryReviewHistoryItem[];
  onExport: (format: 'csv' | 'pdf') => Promise<void> | void;
  exporting?: boolean;
}

export const MonthlyReviewHistoryTimeline: React.FC<MonthlyReviewHistoryTimelineProps> = ({
  summary,
  history,
  onExport,
  exporting = false,
}) => {
  const [activeFilter, setActiveFilter] = useState<HistoryFilterKey>('all');

  const normalizedEvents = useMemo(
    () => history.map((item) => normalizeHistoryEvent(item, summary.timezone || 'UTC')),
    [history, summary.timezone],
  );

  const filteredEvents = useMemo(
    () => normalizedEvents.filter((ev) => matchesHistoryFilter(ev, activeFilter)),
    [normalizedEvents, activeFilter],
  );

  const groupedEvents = useMemo(() => groupHistoryEventsByDate(filteredEvents), [filteredEvents]);

  const isApproved =
    summary.reviewState === 'reviewed' || (summary.reviewState as string) === 'approved';
  const approverDisplayName =
    summary.reviewedByUserName || summary.reviewedByUserId || 'HR Reviewer';
  const approvedDateDisplay = formatApprovalTimestamp(summary.reviewedAt);

  return (
    <div className="bezent-mr-hist-wrap" data-testid="monthly-review-history">
      {/* Pinned Approval Banner at Top after approval */}
      {isApproved && (
        <div
          className="bezent-mr-hist-pinned-approval"
          data-testid="pinned-approval-entry"
          title={summary.reviewedAt ? `UTC: ${summary.reviewedAt}` : undefined}
        >
          <span className="bezent-mr-hist-pinned-approval__icon" aria-hidden="true">
            <BezentIcon name="check" size={14} />
          </span>
          <div className="bezent-mr-hist-pinned-approval__body">
            <strong>{`Approved by ${approverDisplayName} on ${approvedDateDisplay}`}</strong>
            {summary.reviewNotes && (
              <span className="bezent-mr-hist-pinned-approval__note">{summary.reviewNotes}</span>
            )}
          </div>
          <span className="bezent-mr-hist-pinned-approval__tag">Pinned</span>
        </div>
      )}

      {/* Tab Header: Filter Chips + Append-Only Notice + Export PDF / CSV */}
      <div className="bezent-mr-hist-toolbar">
        <div className="bezent-mr-hist-filters" role="group" aria-label="History event filters">
          {HISTORY_FILTER_CHIPS.map((chip) => {
            const active = activeFilter === chip.key;
            return (
              <button
                key={chip.key}
                type="button"
                aria-pressed={active}
                className={`bezent-mr-hist-filter-chip ${active ? 'is-active' : ''}`}
                onClick={() => setActiveFilter(chip.key)}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        <div className="bezent-mr-hist-export-actions">
          <Button
            variant="outline"
            size="sm"
            leftIcon={<BezentIcon name="download" size={13} />}
            disabled={exporting}
            onClick={() => onExport('csv')}
            aria-label="Export history as CSV"
          >
            CSV
          </Button>
          <Button
            variant="outline"
            size="sm"
            leftIcon={<BezentIcon name="document" size={13} />}
            disabled={exporting}
            onClick={() => onExport('pdf')}
            aria-label="Export history as PDF"
          >
            PDF
          </Button>
        </div>
      </div>

      <div className="bezent-mr-hist-audit-caption">
        <span>Read-only, append-only audit trail</span>
        <span>·</span>
        <span>{`Times shown in local time (${summary.timezone || 'UTC'} stored UTC)`}</span>
      </div>

      {/* Empty State OR Date-Grouped Timeline */}
      {groupedEvents.length === 0 ? (
        <EmptyState
          title="No history for this filter"
          description="Try switching filter chips or check back after actions are recorded."
        />
      ) : (
        <div className="bezent-mr-hist-groups">
          {groupedEvents.map((group) => (
            <section key={group.dateKey} className="bezent-mr-hist-group">
              <div className="bezent-mr-hist-group__date">{group.dateLabel}</div>
              <div className="bezent-mr-hist-list">
                {group.items.map((ev) => (
                  <article key={ev.id} className="bezent-mr-hist-row">
                    <span
                      className={`bezent-mr-hist-icon bezent-mr-hist-icon--${ev.category}`}
                      aria-hidden="true"
                    >
                      <BezentIcon name={getEventIconName(ev)} size={14} />
                    </span>

                    <div className="bezent-mr-hist-row__content">
                      <div className="bezent-mr-hist-row__top">
                        <strong className="bezent-mr-hist-row__title">{ev.title}</strong>
                        <time
                          className="bezent-mr-hist-row__time"
                          dateTime={ev.createdAtUtc}
                          title={ev.fullTooltipDateTime}
                        >
                          {ev.localTimeLabel}
                        </time>
                      </div>

                      <div className="bezent-mr-hist-row__meta">
                        <span className="bezent-mr-hist-row__actor">{ev.actorName}</span>
                        <span
                          className={`bezent-mr-source-pill bezent-mr-source-pill--${ev.source.toLowerCase()}`}
                        >
                          {ev.source}
                        </span>
                      </div>

                      {(ev.beforeValue || ev.afterValue) && (
                        <div className="bezent-mr-hist-diff-chip">
                          {ev.beforeValue && (
                            <del className="bezent-mr-hist-diff-old">{ev.beforeValue}</del>
                          )}
                          {ev.beforeValue && ev.afterValue && (
                            <span className="bezent-mr-hist-diff-arrow" aria-hidden="true">
                              →
                            </span>
                          )}
                          {ev.afterValue && (
                            <strong className="bezent-mr-hist-diff-new">{ev.afterValue}</strong>
                          )}
                        </div>
                      )}

                      {ev.note && (
                        <blockquote className="bezent-mr-hist-note">{ev.note}</blockquote>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};

export default MonthlyReviewHistoryTimeline;
