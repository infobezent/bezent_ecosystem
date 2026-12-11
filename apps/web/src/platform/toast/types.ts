export type ToastVariant = 'success' | 'warning' | 'danger' | 'error' | 'info';

export interface ToastItem {
  id: string;
  variant: ToastVariant;
  title?: string;
  message: string;
  /** Auto-dismiss duration in ms. Defaults to 4000 (5000 for errors). Pass 0 to disable. */
  duration?: number;
}

export type ToastOptions = Omit<ToastItem, 'id'>;

export interface ToastContextValue {
  /** Show a toast. Returns the generated id. */
  toast: (options: ToastOptions) => string;
  /** Convenience shortcuts */
  success: (message: string, title?: string) => string;
  warning: (message: string, title?: string) => string;
  danger: (message: string, title?: string) => string;
  error: (message: string, title?: string) => string;
  info: (message: string, title?: string) => string;
  /** Manually dismiss a toast by id */
  dismiss: (id: string) => void;
  /** Dismiss all active toasts */
  clear: () => void;
}
