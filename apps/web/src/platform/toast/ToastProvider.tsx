import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { BezentIcon, type BezentIconName } from '../../design-system/icons';
import type { ToastContextValue, ToastItem, ToastOptions, ToastVariant } from './types';
import './ToastProvider.css';

// ─── Constants & Icons ──────────────────────────────────────────────────────

const DEFAULT_DURATION_MS = 4000;
const ERROR_DURATION_MS = 5000;
const MAX_VISIBLE_TOASTS = 4;

const TOAST_ICONS: Record<ToastVariant, BezentIconName> = {
  success: 'check',
  warning: 'alertTriangle',
  danger: 'alertCircle',
  error: 'alertCircle',
  info: 'info',
};

const NOOP_TOAST_CONTEXT: ToastContextValue = {
  toast: () => '',
  success: () => '',
  warning: () => '',
  danger: () => '',
  error: () => '',
  info: () => '',
  dismiss: () => {},
  clear: () => {},
};

const ToastContext = createContext<ToastContextValue | null>(null);

// ─── Provider ───────────────────────────────────────────────────────────────

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const clearTimer = useCallback((id: string) => {
    const existing = timersRef.current.get(id);
    if (existing !== undefined) {
      clearTimeout(existing);
      timersRef.current.delete(id);
    }
  }, []);

  const dismiss = useCallback(
    (id: string) => {
      clearTimer(id);
      setToasts((prev) => prev.filter((t) => t.id !== id));
    },
    [clearTimer],
  );

  const clear = useCallback(() => {
    timersRef.current.forEach((timer) => clearTimeout(timer));
    timersRef.current.clear();
    setToasts([]);
  }, []);

  const scheduleDismiss = useCallback(
    (id: string, duration: number) => {
      clearTimer(id);
      if (duration > 0) {
        const timer = setTimeout(() => dismiss(id), duration);
        timersRef.current.set(id, timer);
      }
    },
    [clearTimer, dismiss],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const toast = useCallback(
    (options: ToastOptions): string => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const isErrorLike = options.variant === 'danger' || options.variant === 'error';
      const duration = options.duration ?? (isErrorLike ? ERROR_DURATION_MS : DEFAULT_DURATION_MS);

      setToasts((prev) => {
        // Deduplicate identical active message + variant so rapid repeat clicks don't stack duplicates
        const filtered = prev.filter(
          (item) => !(item.message === options.message && item.variant === options.variant),
        );
        const next = [...filtered, { ...options, duration, id }];
        if (next.length > MAX_VISIBLE_TOASTS) {
          const evicted = next.slice(0, next.length - MAX_VISIBLE_TOASTS);
          evicted.forEach((item) => clearTimer(item.id));
          return next.slice(-MAX_VISIBLE_TOASTS);
        }
        return next;
      });

      scheduleDismiss(id, duration);
      return id;
    },
    [clearTimer, scheduleDismiss],
  );

  const value = useMemo<ToastContextValue>(() => {
    const makeShortcut =
      (variant: ToastVariant) =>
      (message: string, title?: string): string =>
        toast({ variant, message, title });

    return {
      toast,
      dismiss,
      clear,
      success: makeShortcut('success'),
      warning: makeShortcut('warning'),
      danger: makeShortcut('danger'),
      error: makeShortcut('error'),
      info: makeShortcut('info'),
    };
  }, [toast, dismiss, clear]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Toast portal — mounted at app root so corner toasts never push layout */}
      <div className="bezent-toast-portal" aria-live="polite" aria-atomic="false">
        {toasts.map((t) => {
          const variantClass = t.variant === 'error' ? 'danger' : t.variant;
          const iconName = TOAST_ICONS[t.variant] ?? 'info';
          const duration = t.duration ?? DEFAULT_DURATION_MS;

          return (
            <div
              key={t.id}
              className={`bezent-toast bezent-toast--${variantClass}`}
              role="status"
              onMouseEnter={() => clearTimer(t.id)}
              onMouseLeave={() => scheduleDismiss(t.id, duration)}
            >
              <span className="bezent-toast__icon" aria-hidden="true">
                <BezentIcon name={iconName} size={16} color="currentColor" />
              </span>
              <div className="bezent-toast__body">
                {t.title && <span className="bezent-toast__title">{t.title}</span>}
                <span className="bezent-toast__message">{t.message}</span>
              </div>
              <button
                type="button"
                className="bezent-toast__close"
                aria-label="Dismiss notification"
                onClick={() => dismiss(t.id)}
              >
                <BezentIcon name="close" size={14} color="currentColor" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

// ─── Hook ────────────────────────────────────────────────────────────────────

/**
 * Access the global corner toast API from any page or component.
 * Returns a safe no-op fallback if rendered outside `<ToastProvider>` (e.g., isolated unit tests).
 */
export function useToast(): ToastContextValue {
  return useContext(ToastContext) ?? NOOP_TOAST_CONTEXT;
}
