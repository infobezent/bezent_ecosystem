import type { BalancePrecision } from '../../../settings/leave/types/settings.types';
import { formatBalance } from '../../../leave/components/leaveDisplay';
import { useState } from 'react';
import {
  Badge,
  Card,
  EmptyState,
  Inline,
  ProgressBar,
} from '../../../../../design-system/components';
import type { EssLeaveBalanceItem } from '../../api/essLeaveApi';
import { toneOf } from './leaveUtils';

export interface LeaveBalancesCardProps {
  balances: EssLeaveBalanceItem[];
  onOpenLedger?: () => void;
  precision?: BalancePrecision;
}

const DEFAULT_VISIBLE_COUNT = 4;

/**
 * Left column card displaying leave balances in a clean 2x2 grid with
 * leave-code badge, remaining/total days, availability bar, and used count.
 */
export function LeaveBalancesCard({ balances, onOpenLedger, precision }: LeaveBalancesCardProps) {
  const [showAll, setShowAll] = useState(false);

  const visibleBalances = showAll ? balances : balances.slice(0, DEFAULT_VISIBLE_COUNT);
  const hasMore = balances.length > DEFAULT_VISIBLE_COUNT;

  return (
    <Card padding="lg" className="ess-leave-section-card">
      <div className="ess-leave-section-head">
        <div>
          <h2 className="ess-leave-section-title">Leave Balances</h2>
        </div>
        <Inline gap="xs" align="center">
          {hasMore && (
            <button
              type="button"
              className="ess-leave-link-btn"
              onClick={() => setShowAll((prev) => !prev)}
            >
              {showAll ? 'Show Less' : `View All (${balances.length})`}
            </button>
          )}
          {onOpenLedger && (
            <button type="button" className="ess-leave-link-btn" onClick={onOpenLedger}>
              View Ledger →
            </button>
          )}
        </Inline>
      </div>

      {balances.length === 0 ? (
        <EmptyState
          title="No leave balances configured"
          description="Leave quotas will appear here once a policy is assigned."
        />
      ) : (
        <div className="ess-leave-balance-list">
          {visibleBalances.map((b) => {
            const total = b.totalDays ?? 0;
            const avail = b.availableDays ?? 0;
            const availPct =
              b.isTracked && total > 0
                ? Math.max(0, Math.min(100, Math.round((avail / total) * 100)))
                : 0;
            const tone = toneOf(b.colorToken);
            const codeClass =
              tone === 'success' || tone === 'warning' || tone === 'info'
                ? `ess-leave-balance-code ess-leave-balance-code--${tone}`
                : 'ess-leave-balance-code';
            const barVariant =
              tone === 'warning' ? 'warning' : tone === 'success' ? 'success' : 'primary';

            return (
              <div key={b.leaveTypeId} className="ess-leave-balance-row">
                <div className="ess-leave-balance-row-top">
                  <div className="ess-leave-balance-title-group">
                    <span className={codeClass}>{b.leaveTypeCode}</span>
                    <span className="ess-leave-balance-name">{b.leaveTypeName}</span>
                  </div>

                  {b.isTracked && b.totalDays !== null ? (
                    <span className="ess-leave-balance-fraction">
                      {formatBalance(avail, precision)}d{' '}
                      <span>/ {formatBalance(b.totalDays, precision)}d left</span>
                    </span>
                  ) : (
                    <span className="ess-leave-balance-fraction">
                      {b.usedDays}d <span>used</span>
                    </span>
                  )}
                </div>

                {b.isTracked && b.totalDays !== null ? (
                  <ProgressBar
                    value={availPct}
                    max={100}
                    size="sm"
                    variant={barVariant}
                    aria-label={`${b.leaveTypeName} ${availPct}% available`}
                  />
                ) : (
                  <div className="ess-leave-balance-untracked-track" aria-hidden="true" />
                )}

                <div className="ess-leave-balance-meta">
                  <span>
                    {b.isTracked ? `${b.usedDays}d used` : 'No quota limit'}
                    {b.pendingDays > 0 ? ` · Pending: ${b.pendingDays}` : ''}
                  </span>
                  {b.isTracked && b.totalDays !== null ? (
                    <span className="ess-leave-balance-pct">{availPct}% available</span>
                  ) : (
                    <Badge variant="neutral">Untracked</Badge>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
