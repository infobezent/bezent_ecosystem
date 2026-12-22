import { useEffect, useLayoutEffect, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export interface UseFloatingPopupOptions {
  isOpen: boolean;
  triggerRef: RefObject<HTMLElement | null>;
  popupRef: RefObject<HTMLElement | null>;
  preferredPlacement?: 'bottom' | 'top';
  align?: 'left' | 'right';
  gap?: number;
  minHeight?: number;
  maxHeight?: number;
  estimatedHeight?: number;
  widthMode?: 'match-trigger' | 'min-trigger' | 'content';
}

/**
 * Anchors a portaled popup to its trigger using `position: fixed`, flipping
 * upward when space below is insufficient, clamping height/width to the
 * viewport, and updating on scroll, resize, and orientation change.
 */
export function useFloatingPopup({
  isOpen,
  triggerRef,
  popupRef,
  preferredPlacement = 'bottom',
  align = 'left',
  gap = 5,
  minHeight = 120,
  maxHeight = 360,
  estimatedHeight = 280,
  widthMode = 'content',
}: UseFloatingPopupOptions): void {
  useIsomorphicLayoutEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;

    const updatePosition = () => {
      const trigger = triggerRef.current;
      const popup = popupRef.current;
      if (!trigger || !popup) return;

      const rect = trigger.getBoundingClientRect();
      const viewportH = window.innerHeight;
      const viewportW = window.innerWidth;
      const margin = 8;

      const spaceBelow = Math.max(0, viewportH - rect.bottom - gap - margin);
      const spaceAbove = Math.max(0, rect.top - gap - margin);
      const naturalHeight = popup.scrollHeight || popup.offsetHeight || estimatedHeight;
      const neededHeight = Math.min(maxHeight, Math.max(minHeight, naturalHeight));

      const openUpward =
        preferredPlacement === 'top'
          ? spaceAbove >= neededHeight || spaceAbove >= spaceBelow
          : spaceBelow < neededHeight && spaceAbove > spaceBelow;

      popup.style.position = 'fixed';
      popup.style.zIndex = '9999';
      popup.style.marginTop = '0';
      popup.style.marginBottom = '0';
      popup.style.maxWidth = `${Math.max(160, viewportW - margin * 2)}px`;

      if (widthMode === 'match-trigger') {
        popup.style.width = `${rect.width}px`;
        popup.style.minWidth = `${rect.width}px`;
      } else if (widthMode === 'min-trigger') {
        popup.style.minWidth = `${Math.max(rect.width, 200)}px`;
      }

      const popupWidth = popup.offsetWidth || rect.width || 240;
      if (align === 'right' || rect.left + popupWidth > viewportW - margin) {
        const rightOffset = Math.max(margin, viewportW - rect.right);
        if (viewportW - rightOffset - popupWidth < margin) {
          popup.style.right = 'auto';
          popup.style.left = `${margin}px`;
        } else {
          popup.style.left = 'auto';
          popup.style.right = `${rightOffset}px`;
        }
      } else {
        popup.style.right = 'auto';
        popup.style.left = `${Math.max(margin, Math.min(rect.left, viewportW - popupWidth - margin))}px`;
      }

      if (openUpward) {
        popup.style.top = 'auto';
        popup.style.bottom = `${viewportH - rect.top + gap}px`;
        popup.style.maxHeight = `${Math.min(maxHeight, Math.max(minHeight, spaceAbove))}px`;
      } else {
        popup.style.bottom = 'auto';
        popup.style.top = `${rect.bottom + gap}px`;
        popup.style.maxHeight = `${Math.min(maxHeight, Math.max(minHeight, spaceBelow))}px`;
      }
      popup.style.overflowY = 'auto';
    };

    updatePosition();
    window.addEventListener('scroll', updatePosition, true);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('orientationchange', updatePosition);

    return () => {
      window.removeEventListener('scroll', updatePosition, true);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('orientationchange', updatePosition);
    };
  }, [
    isOpen,
    triggerRef,
    popupRef,
    preferredPlacement,
    align,
    gap,
    minHeight,
    maxHeight,
    estimatedHeight,
    widthMode,
  ]);
}

export function renderFloatingPortal(node: ReactNode): ReactNode {
  if (typeof document === 'undefined') return node;
  return createPortal(node, document.body);
}
