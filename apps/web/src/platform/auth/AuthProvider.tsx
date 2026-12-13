import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  authApi,
  AuthApiError,
  type AccessOverview,
  type CompanyAccess,
  type ModuleCode,
  type SignInResult,
} from './authApi';
import { SESSION_ENDED_EVENT, getActiveCompanyId, setActiveCompanyId } from './session';

export type AuthStatus = 'loading' | 'anonymous' | 'authenticated' | 'error';
export type AuthErrorKind =
  'network' | 'database_unavailable' | 'server_error' | 'forbidden' | null;

export interface AuthContextValue {
  status: AuthStatus;
  /** Why the session could not be restored (status 'error'); never fake data. */
  error: string | null;
  /** Structured classification of why the session could not be restored. */
  errorKind: AuthErrorKind;
  /** Resolved access of the signed-in user; null unless authenticated. */
  access: AccessOverview | null;
  /** The selected company's access, or null (e.g. a Super Admin without companies). */
  activeCompany: CompanyAccess | null;
  /** Checks if the user holds a specific permission in the active company. */
  can: (permission: string) => boolean;
  /** Checks if the user holds at least one of the specified permissions. */
  canAny: (permissions: readonly string[]) => boolean;
  /** Checks if the user holds all of the specified permissions. */
  canAll: (permissions: readonly string[]) => boolean;
  /** Checks if the active company has access to a business application ('hrms' | 'crm' | 'pm'). */
  hasApplicationAccess: (moduleCode: ModuleCode | string) => boolean;
  isSuperAdmin: boolean;
  isCompanyAdmin: boolean;
  /** Stores a verified sign-in and selects an authorized company. */
  completeSignIn: (result: SignInResult) => void;
  /** Selects another authorized company without signing in again. Returns false if not authorized. */
  selectCompany: (companyId: string) => boolean;
  /** Re-resolves access from the server (after role or membership changes). */
  refreshAccess: () => Promise<void>;
  signOut: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

/**
 * Keeps the stored company only while the server still authorizes it. A Super
 * Admin may have selected a company for platform oversight (Company Admin
 * workspace) without being a member; that selection is kept — the API decides.
 */
function chooseCompany(access: AccessOverview, preferred: string | null): string | null {
  if (preferred && access.companies.some((c) => c.companyId === preferred)) return preferred;
  if (preferred && access.user.isSuperAdmin) return preferred;
  return access.companies[0]?.companyId ?? null;
}

export function classifyAuthError(err: unknown): { kind: AuthErrorKind; message: string } {
  if (err instanceof AuthApiError) {
    if (err.status === 403) {
      return {
        kind: 'forbidden',
        message: err.message || 'You do not have permission to access this resource or company.',
      };
    }
    if (err.code === 'NETWORK_ERROR' || err.status === 0) {
      return {
        kind: 'network',
        message: 'BEZENT API could not be reached. Check that the backend server is running.',
      };
    }
    if (err.code === 'DATABASE_UNAVAILABLE' || err.status === 503) {
      return {
        kind: 'database_unavailable',
        message:
          err.message ||
          'Database service is temporarily unavailable. Check that MySQL Server 8.4 is running.',
      };
    }
    if (err.status >= 500) {
      return {
        kind: 'server_error',
        message: err.message || 'A server error occurred while restoring your session.',
      };
    }
    return {
      kind: 'server_error',
      message: err.message || 'An error occurred while restoring your session.',
    };
  }
  return {
    kind: 'server_error',
    message: err instanceof Error ? err.message : 'Your session could not be restored.',
  };
}

export function isTransientAuthError(err: unknown): boolean {
  if (err instanceof AuthApiError) {
    if (err.status === 401 || err.status === 403) return false;
    if (err.code === 'NETWORK_ERROR' || err.code === 'DATABASE_UNAVAILABLE') return true;
    if (err.status === 503 || err.status === 502 || err.status === 504 || err.status === 500) {
      return true;
    }
  }
  return false;
}

/**
 * Whether a set of held permissions (as the API sends them, aliases expanded)
 * grants `permission`, also accepting the read/view and update/edit spellings.
 * No permission implies another: `hrms.administration.view` is a legacy alias
 * of `hrms.employees.view` that line managers hold, not an HRMS admin grant.
 */
export function holdsPermission(held: ReadonlySet<string>, permission: string): boolean {
  if (held.has(permission)) return true;
  const alt = permission.endsWith('.view')
    ? permission.replace(/\.view$/, '.read')
    : permission.endsWith('.read')
      ? permission.replace(/\.read$/, '.view')
      : permission.endsWith('.edit')
        ? permission.replace(/\.edit$/, '.update')
        : permission.endsWith('.update')
          ? permission.replace(/\.update$/, '.edit')
          : null;
  return alt ? held.has(alt) : false;
}

/**
 * The ONE authenticated session for every BEZENT user and workspace (ADR-018).
 * Access is always re-resolved by the server; the client only remembers the
 * token and which authorized company is selected.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  // The session lives in an HttpOnly cookie the client cannot read, so
  // whether one exists is only known once the server has been asked.
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<AuthErrorKind>(null);
  const [access, setAccess] = useState<AccessOverview | null>(null);
  const [activeCompanyId, setActiveCompanyIdState] = useState<string | null>(() =>
    getActiveCompanyId(),
  );

  const endSession = useCallback(() => {
    setActiveCompanyId(null);
    setAccess(null);
    setActiveCompanyIdState(null);
    setError(null);
    setErrorKind(null);
    setStatus('anonymous');
  }, []);

  const applyAccess = useCallback((next: AccessOverview) => {
    const companyId = chooseCompany(next, getActiveCompanyId());
    setActiveCompanyId(companyId);
    setActiveCompanyIdState(companyId);
    setAccess(next);
    setError(null);
    setErrorKind(null);
    setStatus('authenticated');
  }, []);

  const refreshAccess = useCallback(
    async (retryCount = 0): Promise<void> => {
      const MAX_RETRIES = 3;
      const RETRY_DELAYS = [800, 1500, 2500];

      if (retryCount === 0) {
        setStatus('loading');
        setError(null);
        setErrorKind(null);
      }

      try {
        applyAccess(await authApi.getAccess());
      } catch (err) {
        if (err instanceof AuthApiError && err.status === 401) {
          endSession();
          return;
        }

        if (isTransientAuthError(err) && retryCount < MAX_RETRIES) {
          const delay = RETRY_DELAYS[retryCount] ?? 2000;
          await new Promise((resolve) => setTimeout(resolve, delay));
          return refreshAccess(retryCount + 1);
        }

        const classified = classifyAuthError(err);
        setError(classified.message);
        setErrorKind(classified.kind);
        setStatus('error');
      }
    },
    [applyAccess, endSession],
  );

  useEffect(() => {
    // Always ask: an HttpOnly cookie can't be inspected client-side, so the
    // server's answer is the only way to know if a session exists.
    void refreshAccess();
  }, [refreshAccess]);

  useEffect(() => {
    const onEnded = () => endSession();
    window.addEventListener(SESSION_ENDED_EVENT, onEnded);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, onEnded);
  }, [endSession]);

  const completeSignIn = useCallback(
    (result: SignInResult) => {
      // The API already set the session as an HttpOnly cookie; nothing to store here.
      applyAccess(result.access);
    },
    [applyAccess],
  );

  const selectCompany = useCallback(
    (companyId: string) => {
      const isMember = access?.companies.some((c) => c.companyId === companyId);
      if (!isMember && !access?.user.isSuperAdmin) return false;
      setActiveCompanyId(companyId);
      setActiveCompanyIdState(companyId);
      return true;
    },
    [access],
  );

  const signOut = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // The session is ended locally regardless; the server session expires on its own.
    } finally {
      endSession();
    }
  }, [endSession]);

  const activeCompany = useMemo(
    () => access?.companies.find((c) => c.companyId === activeCompanyId) ?? null,
    [access, activeCompanyId],
  );

  const heldPermissions = useMemo(() => new Set(activeCompany?.permissions ?? []), [activeCompany]);

  const enabledModules = useMemo(
    () => new Set(activeCompany?.enabledModules ?? []),
    [activeCompany],
  );

  const isSuperAdmin = Boolean(access?.user.isSuperAdmin);
  const isCompanyAdmin = Boolean(
    activeCompany?.roles.some((r) => r.code === 'company_admin') ||
    activeCompany?.isPlatformOversight,
  );

  const can = useCallback(
    (permission: string): boolean => {
      if (isSuperAdmin || isCompanyAdmin) return true;
      return holdsPermission(heldPermissions, permission);
    },
    [heldPermissions, isSuperAdmin, isCompanyAdmin],
  );

  const canAny = useCallback(
    (permissions: readonly string[]): boolean => permissions.some((p) => can(p)),
    [can],
  );

  const canAll = useCallback(
    (permissions: readonly string[]): boolean => permissions.every((p) => can(p)),
    [can],
  );

  const hasApplicationAccess = useCallback(
    (moduleCode: ModuleCode | string): boolean => enabledModules.has(moduleCode as ModuleCode),
    [enabledModules],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      error,
      errorKind,
      access,
      activeCompany,
      can,
      canAny,
      canAll,
      hasApplicationAccess,
      isSuperAdmin,
      isCompanyAdmin,
      completeSignIn,
      selectCompany,
      refreshAccess,
      signOut,
    }),
    [
      status,
      error,
      errorKind,
      access,
      activeCompany,
      can,
      canAny,
      canAll,
      hasApplicationAccess,
      isSuperAdmin,
      isCompanyAdmin,
      completeSignIn,
      selectCompany,
      refreshAccess,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}

export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

/**
 * High-level authorization hook (Section 14 RBAC Foundation).
 * Exposes canonical authorization helpers: can, canAny, canAll, hasApplicationAccess.
 */
export function useAuthorization() {
  const { can, canAny, canAll, hasApplicationAccess, activeCompany, isSuperAdmin, isCompanyAdmin } =
    useAuth();

  return {
    can,
    canAny,
    canAll,
    hasApplicationAccess,
    activeCompany,
    roles: activeCompany?.roles ?? [],
    permissions: activeCompany?.permissions ?? [],
    isSuperAdmin,
    isCompanyAdmin,
  };
}
