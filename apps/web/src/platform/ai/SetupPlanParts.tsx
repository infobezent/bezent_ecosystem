import type { ReactNode } from 'react';
import { BezentIcon } from '../../design-system/icons';

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A row or section that opens to show more. */
export function Expander({
  className,
  open,
  summary,
  children,
}: {
  className: string;
  open?: boolean;
  summary: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className={className} open={open}>
      <summary className="bezent-ai-plan__summary">
        <span className="bezent-ai-plan__summary-text">{summary}</span>
        <span className="bezent-ai-plan__chevron" aria-hidden="true">
          <BezentIcon name="expand_more" size={18} />
        </span>
      </summary>
      {children}
    </details>
  );
}

const GROUP_ICONS: Record<string, string> = {
  working_hours: 'clock',
  attendance_policy: 'fingerprint',
  attendance_corrections: 'edit',
  comp_off: 'event_available',
  leave: 'beach_access',
  leave_year: 'calendar_month',
  leave_rules: 'checklist',
  workforce: 'badge',
  hiring: 'person_search',
  unsupported: 'block',
};

export function GroupHeading({
  id,
  label,
  note,
  end,
}: {
  id: string;
  label: string;
  note?: string | false | null;
  end: ReactNode;
}) {
  return (
    <span className="bezent-ai-plan__heading">
      <span className="bezent-ai-plan__icon" aria-hidden="true">
        <BezentIcon name={GROUP_ICONS[id] ?? 'tune'} size={18} />
      </span>
      <span className="bezent-ai-plan__title">
        <strong>{label}</strong>
        {note && <span className="bezent-ai-plan__old">{note}</span>}
      </span>
      <span className="bezent-ai-plan__count">{end}</span>
    </span>
  );
}
