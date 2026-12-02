import type { ReactNode } from 'react';
import { CardDescription, Inline, Stack, Toolbar } from '../../../../design-system/components';

export interface LeaveSettingsHeaderProps {
  icon: string;
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  actions?: ReactNode;
}

/** Compact tab header toolbar matching the unified HRMS settings title scale. */
export function LeaveSettingsHeader({ title, subtitle, badge, actions }: LeaveSettingsHeaderProps) {
  return (
    <Toolbar
      left={
        <Stack gap="none">
          <Inline gap="sm" align="center" wrap>
            <h2 className="bezent-att-trends-title">{title}</h2>
            {badge}
          </Inline>
          {subtitle && <CardDescription>{subtitle}</CardDescription>}
        </Stack>
      }
      right={actions}
    />
  );
}

export default LeaveSettingsHeader;
