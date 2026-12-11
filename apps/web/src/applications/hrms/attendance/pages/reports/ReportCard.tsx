import React from 'react';
import { Badge } from '../../../../../design-system/components';
import { BezentIcon } from '../../../../../design-system/icons';
import type { ReportDefinition } from '../../types/attendanceReports.types';
import type { ReportUiConfig } from './reportsConfig';

export interface ReportCardProps {
  report: ReportDefinition;
  config: ReportUiConfig;
  onOpen: (report: ReportDefinition, config: ReportUiConfig) => void;
  onSelectCategory?: (category: string) => void;
  lastExportedText?: string | null;
}

export function ReportCard({ report, config, onOpen, onSelectCategory }: ReportCardProps) {
  // Format human-readable effective period default
  const effectivePeriodLabel =
    config.id === 'R01' ? 'Today' : config.defaultPeriod === 'today' ? 'Today' : 'This Month';

  const isRestricted = report.sensitiveClassification === 'audit_restricted';

  return (
    <div
      role="button"
      tabIndex={0}
      data-report-id={config.id}
      className="bezent-att-report-card"
      onClick={() => onOpen(report, config)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen(report, config);
        }
      }}
      title={report.description}
      aria-label={`Open Report ${report.name}: ${report.description}`}
    >
      <div className="bezent-att-report-card__left">
        <span className="bezent-att-report-card__icon" aria-hidden="true">
          <BezentIcon name={config.iconName} size={20} />
        </span>

        <div className="bezent-att-report-card__text">
          <div className="bezent-att-report-card__title-row">
            <h3 className="bezent-att-report-card__title" title={report.name}>
              {report.name}
            </h3>
            <span className="bezent-att-report-card__period-chip">{effectivePeriodLabel}</span>
            {isRestricted && (
              <Badge variant="warning" aria-label="Audit Restricted">
                Restricted
              </Badge>
            )}
          </div>

          <span className="bezent-att-report-card__subtitle">
            {config.shortSubtitle || report.categoryLabel}
          </span>

          {/* Visually hidden description for screen readers, SEO and unit test assertions */}
          <span className="bezent-sr-only">{report.description}</span>
        </div>
      </div>

      <div className="bezent-att-report-card__bottom">
        {onSelectCategory ? (
          <button
            type="button"
            className="bezent-att-report-card__category-btn"
            onClick={(e) => {
              e.stopPropagation();
              onSelectCategory(report.categoryLabel);
            }}
            aria-label={`Filter by category ${report.categoryLabel}`}
          >
            {report.categoryLabel}
          </button>
        ) : (
          <span className="bezent-att-report-card__category">{report.categoryLabel}</span>
        )}

        <span className="bezent-att-report-card__action">
          <span>Open Report</span>
          <BezentIcon name="arrowRight" size={13} />
        </span>
      </div>
    </div>
  );
}
