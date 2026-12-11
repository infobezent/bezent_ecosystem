import React from 'react';
import { PageHeader } from '../../../../../design-system/components';

export interface ReportsHeaderProps {
  eyebrow?: string;
  title?: string;
  subtitle?: string;
}

export function ReportsHeader({ eyebrow, title = 'Reports', subtitle }: ReportsHeaderProps) {
  return <PageHeader eyebrow={eyebrow} title={title} subtitle={subtitle} />;
}
