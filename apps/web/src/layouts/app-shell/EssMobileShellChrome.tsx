import { useState, type ReactNode } from 'react';
import { BezentIcon } from '../../design-system/icons';
import bezentMark from '../../assets/bezent-mark.png';
import { ProfileMenu } from './ProfileMenu';
import type { ShellLauncher, ShellNavItem } from './types';

export interface EssMobileShellChromeProps {
  companyLogo?: string | null;
  companyName?: string | null;
  showLogoPlaceholder?: boolean;
  topNavSearch?: ReactNode;
  navItems: ShellNavItem[];
  activeNavId?: string;
  onNavSelect?: (id: string) => void;
  launcher?: ShellLauncher;
  userInitials: string;
  userName?: string;
  userEmail?: string;
  userPhoto?: string;
  userRole?: string;
  onMyProfile?: () => void;
  onAccountSettings?: () => void;
  onSignOut?: () => void;
  notificationCount?: number;
  onNotificationsToggle?: () => void;
  notificationsOpen?: boolean;
  notificationsPanel?: ReactNode;
}

const PRIMARY_TAB_IDS = ['dashboard', 'attendance', 'leave', 'requests'] as const;

const TAB_LABELS: Record<string, string> = {
  dashboard: 'Dashboard',
  attendance: 'Attendance',
  leave: 'Leave',
  requests: 'Requests',
};

const TAB_ICONS: Record<string, string> = {
  dashboard: 'dashboard',
  attendance: 'attendance',
  leave: 'leave',
  requests: 'approvals',
};

export function EssMobileShellChrome({
  companyLogo,
  companyName,
  showLogoPlaceholder = false,
  topNavSearch,
  navItems,
  activeNavId,
  onNavSelect,
  launcher,
  userInitials,
  userName,
  userEmail,
  userPhoto,
  userRole,
  onMyProfile,
  onAccountSettings,
  onSignOut,
  notificationCount = 0,
  onNotificationsToggle,
  notificationsOpen,
  notificationsPanel,
}: EssMobileShellChromeProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const brandText = (companyName?.trim() || 'BEZENT').toUpperCase();

  const primarySet = new Set<string>(PRIMARY_TAB_IDS);
  const moreNavItems = navItems.filter((item) => !primarySet.has(item.id));
  const launcherExtraItems =
    launcher?.items.filter(
      (item) => !primarySet.has(item.id) && !moreNavItems.some((m) => m.id === item.id),
    ) ?? [];
  const isMoreActive = Boolean(activeNavId && !primarySet.has(activeNavId)) || moreOpen;

  return (
    <>
      {/* ── Mobile Top App Bar (60px, < 640px) ── */}
      <header className="ess-mobile-topbar" aria-label="Mobile navigation header">
        <div className="ess-mobile-topbar__brand">
          {companyLogo ? (
            <span className="ess-mobile-topbar__logo ess-mobile-topbar__logo--custom">
              <img src={companyLogo} alt={brandText} className="ess-mobile-topbar__logo-img" />
            </span>
          ) : showLogoPlaceholder ? (
            <span className="ess-mobile-topbar__logo-placeholder" aria-label="Your Logo Here">
              <span className="ess-mobile-topbar__logo-placeholder-text">Your Logo Here</span>
            </span>
          ) : (
            <>
              <span className="ess-mobile-topbar__logo" aria-hidden="true">
                <img src={bezentMark} alt={brandText} className="ess-mobile-topbar__logo-img" />
              </span>
              <span className="ess-mobile-topbar__wordmark">{brandText}</span>
            </>
          )}
        </div>

        <div className="ess-mobile-topbar__actions">
          <button
            type="button"
            className="ess-mobile-topbar__icon-btn"
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
          >
            <BezentIcon name="search" size={20} color="currentColor" />
          </button>

          <button
            type="button"
            className="ess-mobile-topbar__icon-btn"
            onClick={onNotificationsToggle}
            aria-label={`Notifications${notificationCount > 0 ? `, ${notificationCount} unread` : ''}`}
            aria-expanded={Boolean(notificationsOpen)}
          >
            <BezentIcon name="bell" size={20} color="currentColor" />
            {notificationCount > 0 && (
              <span className="ess-mobile-topbar__badge" aria-hidden="true">
                {notificationCount > 99 ? '99+' : notificationCount}
              </span>
            )}
          </button>

          <div className="ess-mobile-profile-anchor">
            <button
              type="button"
              className="ess-mobile-topbar__avatar"
              onClick={() => setProfileOpen((v) => !v)}
              aria-label="Account menu"
              aria-expanded={profileOpen}
              aria-haspopup="menu"
            >
              {userInitials}
            </button>
            <ProfileMenu
              isOpen={profileOpen}
              onClose={() => setProfileOpen(false)}
              userInitials={userInitials}
              userName={userName}
              userEmail={userEmail}
              userPhoto={userPhoto}
              userRole={userRole}
              onMyProfile={onMyProfile}
              onAccountSettings={onAccountSettings}
              onSignOut={onSignOut}
            />
          </div>
        </div>
      </header>

      {/* ── Mobile Notifications Sheet ── */}
      {notificationsOpen && notificationsPanel && (
        <div className="ess-mobile-overlay" role="dialog" aria-label="Notifications">
          <div className="ess-mobile-notifications-panel">{notificationsPanel}</div>
        </div>
      )}

      {/* ── Full-screen Search Overlay ── */}
      {searchOpen && (
        <div className="ess-mobile-search-overlay" role="dialog" aria-label="Search BEZENT">
          <div className="ess-mobile-search-overlay__header">
            <span className="ess-mobile-search-overlay__title">Search</span>
            <button
              type="button"
              className="ess-mobile-topbar__icon-btn"
              onClick={() => setSearchOpen(false)}
              aria-label="Close search"
            >
              <BezentIcon name="close" size={20} color="currentColor" />
            </button>
          </div>
          <div className="ess-mobile-search-overlay__body">{topNavSearch}</div>
        </div>
      )}

      {/* ── More Bottom Sheet ── */}
      {moreOpen && (
        <div
          className="ess-mobile-sheet-backdrop"
          onClick={() => setMoreOpen(false)}
          role="presentation"
        >
          <div
            className="ess-mobile-sheet"
            role="dialog"
            aria-label="More modules"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ess-mobile-sheet__handle" aria-hidden="true" />
            <div className="ess-mobile-sheet__header">
              <span className="ess-mobile-sheet__title">More Modules</span>
              <button
                type="button"
                className="ess-mobile-topbar__icon-btn"
                onClick={() => setMoreOpen(false)}
                aria-label="Close menu"
              >
                <BezentIcon name="close" size={18} color="currentColor" />
              </button>
            </div>
            <div className="ess-mobile-sheet__list">
              {moreNavItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ess-mobile-sheet__item ${
                    activeNavId === item.id ? 'is-active' : ''
                  }`.trim()}
                  onClick={() => {
                    setMoreOpen(false);
                    onNavSelect?.(item.id);
                  }}
                >
                  <BezentIcon name={item.icon || 'grid'} size={20} color="currentColor" />
                  <span>{item.label}</span>
                </button>
              ))}
              {launcherExtraItems.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`ess-mobile-sheet__item ${
                    launcher?.activeItemId === item.id ? 'is-active' : ''
                  }`.trim()}
                  onClick={() => {
                    setMoreOpen(false);
                    launcher?.onSelect(item.id);
                  }}
                >
                  <BezentIcon name={item.icon || 'grid'} size={20} color="currentColor" />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ── Fixed Mobile Bottom Nav (72px) ── */}
      <nav className="ess-mobile-bottom-nav" aria-label="Primary mobile navigation">
        {PRIMARY_TAB_IDS.map((tabId) => {
          const isActive = activeNavId === tabId && !moreOpen;
          return (
            <button
              key={tabId}
              type="button"
              className={`ess-mobile-bottom-nav__tab ${isActive ? 'is-active' : ''}`.trim()}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => {
                setMoreOpen(false);
                onNavSelect?.(tabId);
              }}
            >
              <span className="ess-mobile-bottom-nav__icon" aria-hidden="true">
                <BezentIcon
                  name={TAB_ICONS[tabId] || 'grid'}
                  size={20}
                  variant={isActive ? 'solid' : 'outline'}
                  active={isActive}
                  color="currentColor"
                />
              </span>
              <span className="ess-mobile-bottom-nav__label">{TAB_LABELS[tabId]}</span>
            </button>
          );
        })}

        <button
          type="button"
          className={`ess-mobile-bottom-nav__tab ${isMoreActive ? 'is-active' : ''}`.trim()}
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((v) => !v)}
        >
          <span className="ess-mobile-bottom-nav__icon" aria-hidden="true">
            <BezentIcon
              name="more"
              size={20}
              variant={isMoreActive ? 'solid' : 'outline'}
              active={isMoreActive}
              color="currentColor"
            />
          </span>
          <span className="ess-mobile-bottom-nav__label">More</span>
        </button>
      </nav>
    </>
  );
}
