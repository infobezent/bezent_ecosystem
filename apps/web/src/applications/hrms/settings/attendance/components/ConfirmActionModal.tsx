import type { ReactNode } from 'react';
import { Button, Inline, Modal } from '../../../../../design-system/components';

export interface ConfirmActionModalProps {
  isOpen: boolean;
  title: string;
  /** What will happen, in plain words. */
  children: ReactNode;
  confirmLabel: string;
  /** Use danger for actions that remove or reverse data. */
  confirmVariant?: 'primary' | 'danger';
  /** The action is running: both buttons are disabled. */
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Asks before an action that changes data at once (rollback, revert, a sweep),
 * in the design system's dialog rather than the browser's (audit ATT-40).
 */
export function ConfirmActionModal({
  isOpen,
  title,
  children,
  confirmLabel,
  confirmVariant = 'primary',
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmActionModalProps) {
  return (
    <Modal
      isOpen={isOpen}
      onClose={onCancel}
      title={title}
      size="md"
      footer={
        <Inline justify="end" gap="sm">
          <Button variant="outline" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
          <Button variant={confirmVariant} onClick={onConfirm} disabled={busy}>
            {confirmLabel}
          </Button>
        </Inline>
      }
    >
      {children}
    </Modal>
  );
}
