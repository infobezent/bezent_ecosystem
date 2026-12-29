import { useState, type ReactNode } from 'react';
import { TopNav } from './TopNav';
import { LeftSidebar } from './LeftSidebar';
import { RightRail } from './RightRail';
import { AiAssistantButton } from './AiAssistantButton';
import { BottomBar } from './BottomBar';
import { MoreLauncher } from './MoreLauncher';
import { EssMobileShellChrome } from './EssMobileShellChrome';
import type { ShellLauncher, ShellNavItem, ShellRailItem, WorkspaceVariant } from './types';
import './AppShell.css';

export interface AppShellProps {
  /** Global Search (or a replacement) rendered in the top nav. The shell never imports it. */
  topNavSearch?: ReactNode;
  navItems: ShellNavItem[];
  activeNavId?: string;
  onNavSelect?: (id: string) => void;
  /** Selected sub-destination of the active nav item, and its selection callback. */
  activeSubId?: string;
  onSubSelect?: (itemId: string, subId: string) => void;
  /** More launcher data; when omitted the sidebar has no More button. */
  launcher?: ShellLauncher;
  /** Custom logo of the purchasing company / tenant. */
  companyLogo?: string | null;
  /** Custom name of the purchasing company / tenant. */
  companyName?: string | null;
  /** Show a neutral dashed "Your Logo Here" placeholder instead of the BEZENT mark when no companyLogo is set. */
  showLogoPlaceholder?: boolean;
  /** Initials shown in the profile avatar. */
  userInitials: string;
  userName?: string;
  userEmail?: string;
  userPhoto?: string;
  userRole?: string;
  onMyProfile?: () => void;
  onAccountSettings?: () => void;
  onSignOut?: () => void;
  onSwitchAccount?: () => void;
  onHelp?: () => void;
  /** Unread count for the top-nav bell; the badge is hidden when 0/undefined. */
  notificationCount?: number;
  /** Theme is owned by ThemeProvider (app/providers); the shell only renders the control. */
  isDarkTheme: boolean;
  onToggleTheme?: (e?: React.MouseEvent<HTMLButtonElement>) => void;
  /** Right-rail buttons, active one, and selection callback. */
  railItems: ShellRailItem[];
  activeRailItemId?: string;
  onRailItemSelect?: (id: string) => void;
  /** Floating BEZENT AI button (rendered when set): click callback and whether its drawer is open. */
  onAI?: () => void;
  aiActive?: boolean;
  /** Docked utility drawer (rendered next to the rail; the workspace narrows while present). */
  utilityDrawer?: ReactNode;
  /** Notification panel anchored to the top-nav bell. */
  notificationsPanel?: ReactNode;
  notificationsOpen?: boolean;
  onNotificationsToggle?: () => void;
  onSettingsClick?: () => void;
  isSettingsActive?: boolean;
  /**
   * Workspace presentation variant.
   * - 'default': standard floating card workspace with outer margins, radius, and shadow.
   * - 'flush': edge-to-edge center workspace without card margins, radius, or shadow.
   */
  workspaceVariant?: WorkspaceVariant;
  /** Enables mobile-first ESS top bar + bottom nav below 640px (desktop unchanged). */
  mobileEssMode?: boolean;
  /** Main workspace content (the router outlet). */
  children: ReactNode;
}

/**
 * The single global BEZENT application shell: top nav, left sidebar,
 * main workspace, right utility rail, bottom bar. It owns page
 * composition only — no business logic, data or API calls — so HRMS and
 * every future application render inside it. See
 * docs/architecture/APPSHELL.md.
 *
 * The right rail's collapsed/expanded state lives here because the grid
 * column width depends on it.
 */
export function AppShell({
  topNavSearch,
  navItems,
  activeNavId,
  onNavSelect,
  activeSubId,
  onSubSelect,
  launcher,
  companyLogo,
  companyName,
  showLogoPlaceholder = false,
  userInitials,
  userName,
  userEmail,
  userPhoto,
  userRole,
  onMyProfile,
  onAccountSettings,
  onSignOut,
  onSwitchAccount,
  onHelp,
  notificationCount,
  isDarkTheme,
  onToggleTheme,
  railItems,
  activeRailItemId,
  onRailItemSelect,
  onAI,
  aiActive,
  utilityDrawer,
  notificationsPanel,
  notificationsOpen,
  onNotificationsToggle,
  onSettingsClick,
  isSettingsActive: isSettingsActiveProp,
  workspaceVariant = 'default',
  mobileEssMode = false,
  children,
}: AppShellProps) {
  const [railOpen, setRailOpen] = useState(true);
  const [moreOpen, setMoreOpen] = useState(false);

  const isSettingsActive =
    isSettingsActiveProp ??
    (activeNavId === 'settings' ||
      launcher?.activeItemId === 'settings' ||
      (typeof window !== 'undefined' && window.location.pathname.includes('/settings')));

  // More shows a marker when the active destination lives only in the launcher.
  const moreActive =
    !isSettingsActive &&
    !!launcher?.activeItemId &&
    launcher.activeItemId !== 'settings' &&
    launcher.items.some((i) => i.id === launcher.activeItemId) &&
    !navItems.some((n) => n.id === launcher.activeItemId);

  const hasLauncherOnlyItems = Boolean(launcher?.items && launcher.items.length > 0);

  return (
    <div
      className={[
        'app-shell',
        railOpen && 'app-shell--rail-open',
        utilityDrawer && 'app-shell--drawer-open',
        onAI && 'app-shell--ai-button',
        mobileEssMode && 'app-shell--mobile-ess',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {mobileEssMode && (
        <EssMobileShellChrome
          companyLogo={companyLogo}
          companyName={companyName}
          showLogoPlaceholder={showLogoPlaceholder}
          topNavSearch={topNavSearch}
          navItems={navItems}
          activeNavId={activeNavId}
          onNavSelect={onNavSelect}
          launcher={launcher}
          userInitials={userInitials}
          userName={userName}
          userEmail={userEmail}
          userPhoto={userPhoto}
          userRole={userRole}
          onMyProfile={onMyProfile}
          onAccountSettings={onAccountSettings}
          onSignOut={onSignOut}
          notificationCount={notificationCount}
          onNotificationsToggle={onNotificationsToggle}
          notificationsOpen={notificationsOpen}
          notificationsPanel={notificationsPanel}
        />
      )}
      <TopNav
        companyLogo={companyLogo}
        companyName={companyName}
        showLogoPlaceholder={showLogoPlaceholder}
        userInitials={userInitials}
        userName={userName}
        userEmail={userEmail}
        userPhoto={userPhoto}
        userRole={userRole}
        onMyProfile={onMyProfile}
        onAccountSettings={onAccountSettings}
        onSignOut={onSignOut}
        onSwitchAccount={onSwitchAccount}
        onHelp={onHelp}
        search={topNavSearch}
        notificationCount={notificationCount}
        notificationsOpen={notificationsOpen}
        onNotificationsToggle={onNotificationsToggle}
        notificationsPanel={notificationsPanel}
      />
      <LeftSidebar
        items={navItems}
        activeId={activeNavId}
        onSelect={(id) => {
          setMoreOpen(false);
          onNavSelect?.(id);
        }}
        activeSubId={activeSubId}
        onSubSelect={onSubSelect}
        more={
          launcher
            ? {
                active: moreActive,
                open: moreOpen,
                onToggle: () => setMoreOpen((v) => !v),
                hasLauncherOnlyItems,
              }
            : undefined
        }
      />
      {launcher && moreOpen && (
        <MoreLauncher
          categories={launcher.categories}
          items={launcher.items}
          activeItemId={launcher.activeItemId}
          onSelect={launcher.onSelect}
          onClose={() => setMoreOpen(false)}
        />
      )}
      <main
        className={['app-shell__workspace', `app-shell__workspace--${workspaceVariant}`]
          .filter(Boolean)
          .join(' ')}
      >
        {children}
      </main>
      {onAI && <AiAssistantButton onClick={onAI} active={aiActive} />}
      {utilityDrawer && <div className="app-shell__drawer">{utilityDrawer}</div>}
      <RightRail
        open={railOpen}
        onOpenChange={setRailOpen}
        isDarkTheme={isDarkTheme}
        onToggleTheme={onToggleTheme}
        items={railItems}
        activeItemId={activeRailItemId}
        onItemSelect={onRailItemSelect}
        notificationCount={notificationCount}
        notificationsOpen={notificationsOpen}
        onNotificationsToggle={onNotificationsToggle}
        onAccountSettings={onSettingsClick || onAccountSettings}
        isSettingsActive={isSettingsActive}
      />
      <BottomBar />
    </div>
  );
}
