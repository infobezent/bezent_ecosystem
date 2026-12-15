import { useEffect, useRef, type ReactNode } from 'react';
import { Button, Inline, Stack } from '../../../../design-system/components';
import { BezentIcon } from '../../../../design-system/icons';

export interface LeaveFilterPopoverProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  activeCount: number;
  hasFilters: boolean;
  onReset: () => void;
  children: ReactNode;
}

/**
 * Anchored filter dropdown connected directly beneath its toolbar trigger button.
 * Preserves open state while interacting with portaled Design System `<Select>` menus.
 */
export function LeaveFilterPopover({
  isOpen,
  onOpenChange,
  title,
  activeCount,
  hasFilters,
  onReset,
  children,
}: LeaveFilterPopoverProps) {
  const anchorRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onOpenChange(false);
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        anchorRef.current &&
        target &&
        !anchorRef.current.contains(target) &&
        !target.closest('.bezent-select-dropdown')
      ) {
        onOpenChange(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleMouseDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleMouseDown);
    };
  }, [isOpen, onOpenChange]);

  const filterLabel = activeCount > 0 ? `Filters (${activeCount} active)` : 'Filters';

  return (
    <div ref={anchorRef} className="bezent-filter-anchor">
      <Button
        variant={activeCount > 0 || isOpen ? 'secondary' : 'outline'}
        size="md"
        shape="rounded"
        type="button"
        className={activeCount > 0 ? 'bezent-btn--filters-active' : ''}
        onClick={() => onOpenChange(!isOpen)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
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

      {isOpen && (
        <div className="bezent-filter-panel" role="dialog" aria-label={title} aria-modal="false">
          <div className="bezent-filter-panel__header">
            <div className="bezent-filter-panel__title-group">
              <BezentIcon name="filter" size={15} />
              <h3 className="bezent-filter-panel__title">{title}</h3>
            </div>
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
              <button
                type="button"
                className="bezent-filter-panel__close-btn"
                onClick={() => onOpenChange(false)}
                aria-label="Close filters"
              >
                <BezentIcon name="close" size={15} />
              </button>
            </Inline>
          </div>

          <div className="bezent-filter-panel__body-compact">
            <Stack gap="md">{children}</Stack>
          </div>
        </div>
      )}
    </div>
  );
}
