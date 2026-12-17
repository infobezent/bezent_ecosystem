import { useEffect, useRef, type ReactNode } from 'react';
import { BezentIcon } from '../../icons';
import './Modal.css';

export interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: ReactNode;
  description?: ReactNode;
  size?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'workspace' | 'drawer';
  variant?: 'modal' | 'drawer';
  children: ReactNode;
  headerBottom?: ReactNode;
  headerActions?: ReactNode;
  footer?: ReactNode;
  className?: string;
}

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function focusableWithin(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
    // tabIndex -1 covers hidden helpers such as the native select behind the DS Select.
    (el) => el.tabIndex !== -1 && el.getClientRects().length > 0,
  );
}

/**
 * Standard BEZENT Modal Dialog primitive. Traps focus, handles Esc key,
 * renders accessible dialog semantics with backdrop overlay. Supports drawer variant.
 */
export function Modal({
  isOpen,
  onClose,
  title,
  description,
  size = 'md',
  variant = 'modal',
  children,
  headerBottom,
  headerActions,
  footer,
  className,
}: ModalProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  // Focus management. Runs only when the dialog opens or closes, not whenever the parent
  // re-renders with a new onClose, so typing in a field never steals or resets focus.
  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const root = dialogRef.current;
    if (root && !root.contains(document.activeElement)) {
      const body = root.querySelector<HTMLElement>('.bezent-modal__body');
      const target = (body ? focusableWithin(body)[0] : undefined) ?? focusableWithin(root)[0];
      (target ?? root).focus();
    }

    function trapTab(e: KeyboardEvent) {
      if (e.key !== 'Tab' || !root) return;
      const items = focusableWithin(root);
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) {
        e.preventDefault();
        root.focus();
        return;
      }
      const active = document.activeElement;
      if (!root.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }

    document.addEventListener('keydown', trapTab);
    return () => {
      document.removeEventListener('keydown', trapTab);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      // A dropdown or date picker open inside the dialog takes Escape first, so that
      // closing it does not also discard the dialog and whatever was typed in it.
      if (dialogRef.current?.querySelector('[aria-haspopup][aria-expanded="true"]')) return;
      onClose();
    }

    // Capture phase: runs before the popup's own handler has closed it.
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const isDrawer = variant === 'drawer' || size === 'drawer';

  return (
    <div
      className={`bezent-modal-backdrop ${isDrawer ? 'bezent-modal-backdrop--drawer' : ''}`.trim()}
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby={title ? 'bezent-modal-title' : undefined}
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`bezent-modal bezent-modal--${size} ${isDrawer ? 'bezent-modal--drawer' : ''} ${className || ''}`.trim()}
      >
        {Boolean(title || onClose || headerBottom) && (
          <div
            className={`bezent-modal__header ${headerBottom ? 'bezent-modal__header--with-bottom' : ''}`.trim()}
          >
            <div className="bezent-modal__header-main">
              <div className="bezent-modal__title-group">
                {title && (
                  <h2 id="bezent-modal-title" className="bezent-modal__title">
                    {title}
                  </h2>
                )}
                {description && <p className="bezent-modal__desc">{description}</p>}
              </div>

              <div className="bezent-modal__header-actions">
                {headerActions}
                <button
                  type="button"
                  className="bezent-modal__close-btn"
                  onClick={onClose}
                  aria-label="Close dialog"
                >
                  <BezentIcon name="close" size={18} color="currentColor" />
                </button>
              </div>
            </div>

            {headerBottom && <div className="bezent-modal__header-bottom">{headerBottom}</div>}
          </div>
        )}

        <div className="bezent-modal__body">{children}</div>

        {footer && <div className="bezent-modal__footer">{footer}</div>}
      </div>
    </div>
  );
}

export default Modal;
