import type { ReactNode } from 'react';
import { Badge, Button, Card, Grid, Inline, Stack } from '../../../../design-system/components';
import type { GridColumns } from '../../../../design-system/components/Grid/Grid';
import { BezentIcon } from '../../../../design-system/icons';

export interface LeaveFilterButtonProps {
  isOpen: boolean;
  onToggle: () => void;
  activeCount: number;
  controlsId: string;
}

/**
 * Toolbar trigger button for toggling the collapsible inline filter card.
 */
export function LeaveFilterButton({
  isOpen,
  onToggle,
  activeCount,
  controlsId,
}: LeaveFilterButtonProps) {
  const filterLabel = activeCount > 0 ? `Filters (${activeCount} active)` : 'Filters';

  return (
    <div className="bezent-filter-anchor">
      <Button
        variant={activeCount > 0 || isOpen ? 'secondary' : 'outline'}
        size="md"
        shape="rounded"
        type="button"
        className={activeCount > 0 ? 'bezent-btn--filters-active' : ''}
        onClick={onToggle}
        aria-expanded={isOpen}
        aria-controls={controlsId}
        aria-label={filterLabel}
        title={filterLabel}
      >
        <BezentIcon name="filter" size={16} />
        {activeCount > 0 && (
          <span className="bezent-btn__filter-count bezent-btn__filter-count--icon-btn">
            {activeCount}
          </span>
        )}
      </Button>
    </div>
  );
}

export interface LeaveFilterCardProps {
  id: string;
  title: string;
  activeCount: number;
  hasFilters: boolean;
  onReset: () => void;
  onClose: () => void;
  columns?: GridColumns;
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Inline collapsible filter card rendered above page content in normal flow
 * so opening filters pushes existing content down cleanly.
 */
export function LeaveFilterCard({
  id,
  title,
  activeCount,
  hasFilters,
  onReset,
  onClose,
  columns = 3,
  footer,
  children,
}: LeaveFilterCardProps) {
  return (
    <Card id={id} role="region" aria-label={title} padding="md">
      <Stack gap="md">
        <Inline justify="between" align="center">
          <Inline gap="xs" align="center">
            <BezentIcon name="filter" size={15} />
            <strong>{title}</strong>
            {activeCount > 0 && <Badge variant="info">{activeCount} active</Badge>}
          </Inline>
          <Inline gap="xs" align="center">
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={onReset}
              disabled={!hasFilters}
            >
              Reset
            </Button>
            <Button
              variant="ghost"
              size="sm"
              type="button"
              onClick={onClose}
              aria-label="Close filters"
            >
              <BezentIcon name="close" size={15} />
            </Button>
          </Inline>
        </Inline>

        <Grid columns={columns} gap="md">
          {children}
        </Grid>

        {footer}
      </Stack>
    </Card>
  );
}
