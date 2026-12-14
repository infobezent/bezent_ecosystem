import { Link } from 'react-router-dom';
import { Badge, Card } from '../../../../../design-system/components';
import { BezentIcon } from '../../../../../design-system/icons';
import type { EssLeaveRequest } from '../../api/essLeaveApi';
import {
  capitalise,
  formatDaysLabel,
  formatRangeLabel,
  statusBadgeVariant,
  todayIsoDate,
} from './leaveUtils';

export interface UpcomingLeavesCardProps {
  requests: EssLeaveRequest[];
  onSelectRequest: (request: EssLeaveRequest) => void;
}

/**
 * Right column card displaying upcoming approved and pending leave requests.
 */
export function UpcomingLeavesCard({ requests, onSelectRequest }: UpcomingLeavesCardProps) {
  const today = todayIsoDate();

  const upcoming = requests
    .filter(
      (r) =>
        (r.status === 'approved' ||
          r.status === 'cancellation_pending' ||
          r.status === 'pending') &&
        r.endDate >= today,
    )
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
    .slice(0, 5);

  return (
    <Card padding="lg" className="ess-leave-section-card">
      <div className="ess-leave-section-head">
        <div>
          <h2 className="ess-leave-section-title">Upcoming Leaves</h2>
        </div>
        <Link to="/ess/leave/calendar" className="ess-leave-link-btn">
          Leave Calendar
        </Link>
      </div>

      {upcoming.length === 0 ? (
        <div className="ess-leave-upcoming-empty">
          <span className="ess-leave-upcoming-empty-icon" aria-hidden="true">
            <BezentIcon name="calendar" size={20} color="currentColor" />
          </span>
          <strong className="ess-leave-upcoming-empty-title">No upcoming leaves</strong>
          <p className="ess-leave-upcoming-empty-desc">
            You have no scheduled or pending leave requests from today onwards.
          </p>
        </div>
      ) : (
        <div className="ess-leave-upcoming-list">
          {upcoming.map((req) => (
            <button
              key={req.id}
              type="button"
              className="ess-leave-upcoming-item"
              onClick={() => onSelectRequest(req)}
            >
              <div className="ess-leave-upcoming-info">
                <div className="ess-leave-upcoming-title-row">
                  <span className="ess-leave-upcoming-type">{req.leaveTypeName}</span>
                  <Badge variant={statusBadgeVariant(req.status)}>{capitalise(req.status)}</Badge>
                </div>
                <span className="ess-leave-upcoming-dates">
                  {formatRangeLabel(req.startDate, req.endDate)}
                </span>
              </div>

              <div className="ess-leave-upcoming-right">
                <span className="ess-leave-upcoming-days">
                  {formatDaysLabel(req.totalDays, req.session)}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </Card>
  );
}
