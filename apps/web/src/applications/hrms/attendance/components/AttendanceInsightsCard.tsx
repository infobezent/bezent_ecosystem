import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardHeader, CardTitle, Button } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';
import type { AttendanceOverviewKpis } from '../types/attendance.types';

export interface AttendanceInsightsCardProps {
  overviewData?: AttendanceOverviewKpis | null;
  loading?: boolean;
}

export const AttendanceInsightsCard: React.FC<AttendanceInsightsCardProps> = ({
  overviewData,
  loading = false,
}) => {
  const navigate = useNavigate();

  // Metrics derivation
  const attendanceRate =
    overviewData?.todayKpis?.attendanceRate ?? overviewData?.attendanceRate ?? 0;
  const presentCount = overviewData?.todayKpis?.presentCount ?? overviewData?.presentCount ?? 0;
  const lateCount = overviewData?.todayKpis?.lateArrivalsCount ?? overviewData?.lateCount ?? 0;
  const onTimeCount = Math.max(0, presentCount - lateCount);
  const onTimeRate = presentCount > 0 ? Math.round((onTimeCount / presentCount) * 100) : 0;

  const missingPunchCount =
    overviewData?.todayKpis?.missingPunchCount ?? overviewData?.missingPunchCount ?? 0;

  return (
    <Card className="bezent-att-insights-card">
      <CardHeader className="bezent-att-insights-header">
        <div className="bezent-att-insights-title-group">
          <div className="bezent-att-insights-icon">
            <BezentIcon name="sparkles" size={16} />
          </div>
          <div>
            <CardTitle className="bezent-att-insights-title">Attendance Insights</CardTitle>
          </div>
        </div>

        <div className="bezent-att-insights-header-badge">
          <span className="bezent-att-insights-pill">Operational Telemetry</span>
        </div>
      </CardHeader>

      <div className="bezent-att-insights-body">
        {loading ? (
          <div className="bezent-att-insights-skeleton">
            <div className="bezent-att-insights-skeleton-stats" />
            <div className="bezent-att-insights-skeleton-item" />
            <div className="bezent-att-insights-skeleton-item" />
            <div className="bezent-att-insights-skeleton-item" />
          </div>
        ) : (
          <>
            {/* Top 3 Benchmark Tiles */}
            <div className="bezent-att-insights-kpis-grid">
              <div className="bezent-att-insights-kpi">
                <span className="bezent-att-insights-kpi-label">Punctuality Score</span>
                <div className="bezent-att-insights-kpi-val tone-emerald">{onTimeRate}%</div>
                <span className="bezent-att-insights-kpi-sub">On-time shift arrival</span>
              </div>

              <div className="bezent-att-insights-kpi">
                <span className="bezent-att-insights-kpi-label">Presence Benchmark</span>
                <div className="bezent-att-insights-kpi-val tone-blue">{attendanceRate}%</div>
                <span className="bezent-att-insights-kpi-sub">Company workforce rate</span>
              </div>

              <div className="bezent-att-insights-kpi">
                <span className="bezent-att-insights-kpi-label">Punch Anomalies</span>
                <div className="bezent-att-insights-kpi-val tone-amber">
                  {lateCount + missingPunchCount}
                </div>
                <span className="bezent-att-insights-kpi-sub">
                  {lateCount} late · {missingPunchCount} single-punch
                </span>
              </div>
            </div>

            {/* Strategic Operational Callouts */}
            <div className="bezent-att-insights-callouts-list">
              <div className="bezent-att-insights-callout">
                <div
                  className={`bezent-att-insights-callout-icon ${
                    onTimeRate >= 80 ? 'tone-emerald' : onTimeRate > 0 ? 'tone-amber' : 'tone-slate'
                  }`}
                >
                  <BezentIcon name={onTimeRate >= 80 ? 'check' : 'schedule'} size={14} />
                </div>
                <div className="bezent-att-insights-callout-text">
                  <span className="bezent-att-insights-callout-title">
                    {onTimeRate >= 80
                      ? 'High Shift Compliance in Core Hours'
                      : presentCount > 0
                        ? 'Punctuality Tracking Active'
                        : 'No Shift Check-ins Recorded'}
                  </span>
                  <p className="bezent-att-insights-callout-desc">
                    {presentCount > 0
                      ? `${onTimeRate}% of active workforce checked in on schedule today.`
                      : 'Awaiting biometric and punch records for today.'}
                  </p>
                </div>
              </div>

              <div className="bezent-att-insights-callout">
                <div className="bezent-att-insights-callout-icon tone-blue">
                  <BezentIcon name="schedule" size={14} />
                </div>
                <div className="bezent-att-insights-callout-text">
                  <span className="bezent-att-insights-callout-title">
                    Biometric &amp; Device Feeds Synchronized
                  </span>
                  <p className="bezent-att-insights-callout-desc">
                    All branch punch gateways operating online with real-time sync active.
                  </p>
                </div>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="bezent-att-insights-footer">
        <Button
          variant="ghost"
          size="sm"
          className="bezent-att-insights-footer-link"
          onClick={() => navigate('/hrms/attendance/reports')}
        >
          <span>View Detailed Reports</span>
          <BezentIcon name="chevronRight" size={13} />
        </Button>
      </div>
    </Card>
  );
};
