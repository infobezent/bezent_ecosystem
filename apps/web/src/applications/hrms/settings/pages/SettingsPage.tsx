import { useEffect, useMemo, useState } from 'react';
import { useLocation, useInRouterContext } from 'react-router-dom';
import {
  Avatar,
  Button,
  Inline,
  Page,
  PageHeader,
  Stack,
  Toolbar,
} from '../../../../design-system/components';
import { BezentIcon, type BezentIconName } from '../../../../design-system/icons';
import { resolveProfileIdentity, useAuth } from '../../../../platform/auth';
import { SETTINGS_MODULE_CARDS, type SettingsModuleId } from '../types/settingsCenter';
import { DashboardSettingsSection } from '../general';
import { CalendarSettingsSection } from '../calendar/CalendarSettingsSection';
import {
  WorkforceSettingsSection,
  WORKFORCE_SETTINGS_GROUPS,
} from '../workforce/WorkforceSettingsSection';
import { LeaveSettingsSection } from '../leave';
import { AttendanceSettingsSection } from '../attendance';
import { TimesheetsSettingsSection } from '../timesheets';
import { HiringSettingsSection } from '../hiring';
import { PerformanceSettingsSection } from '../performance';
import { MilestonesSettingsSection } from '../milestones/MilestonesSettingsSection';
import { TemplatesSettingsSection } from '../templates';
import { AiSettingsPanel } from '../../../../platform/ai/AiSettingsPanel';
import bezentMark from '../../../../assets/bezent-mark.png';

export interface SettingsPageInnerProps {
  initialModule?: SettingsModuleId;
}

export function SettingsPageInner({ initialModule = 'overview' }: SettingsPageInnerProps) {
  const { access, activeCompany } = useAuth();
  const [activeModule, setActiveModule] = useState<SettingsModuleId>(initialModule);
  const [searchQuery, setSearchQuery] = useState('');

  const selectModule = (nextModule: SettingsModuleId) => {
    setActiveModule(nextModule);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (nextModule === 'overview') {
        url.searchParams.delete('module');
        url.searchParams.delete('tab');
        url.searchParams.delete('sub');
      } else {
        url.searchParams.set('module', nextModule);
      }
      window.history.replaceState(window.history.state, '', url);
    }
  };

  useEffect(() => {
    setActiveModule(initialModule);
  }, [initialModule]);

  const { userName, userRole, userInitials } = useMemo(
    () => resolveProfileIdentity(access, activeCompany),
    [access, activeCompany],
  );

  const selectedModuleInfo = SETTINGS_MODULE_CARDS.find((m) => m.id === activeModule);

  const filteredModules = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return SETTINGS_MODULE_CARDS;
    return SETTINGS_MODULE_CARDS.filter(
      (m) => m.name.toLowerCase().includes(q) || m.description.toLowerCase().includes(q),
    );
  }, [searchQuery]);

  return (
    <Page maxWidth="default">
      {activeModule === 'overview' ? (
        <Stack gap="lg">
          {/* Settings Center Top Header for Overview */}
          <PageHeader
            title="Settings"
            subtitle="Configure and manage settings across the BEZENT portal."
          />

          {/* Zoho-style Organization & License Usage Banner */}
          <div className="bezent-settings-zoho-banner">
            <div className="bezent-settings-zoho-banner__company">
              <div className="bezent-settings-zoho-banner__logo" aria-hidden="true">
                <img
                  src={bezentMark}
                  alt="Company Logo"
                  className="bezent-settings-zoho-banner__logo-img"
                />
              </div>
              <div className="bezent-settings-zoho-banner__company-info">
                <h3 className="bezent-settings-zoho-banner__company-name">
                  {activeCompany?.companyName ?? 'BEZENT Demo Pvt Ltd'}
                </h3>
              </div>
            </div>

            <div className="bezent-settings-zoho-banner__user">
              <Avatar initials={userInitials} size="md" color="blue" />
              <div className="bezent-settings-zoho-banner__user-info">
                <div className="bezent-settings-zoho-banner__user-name">{userName}</div>
                <div className="bezent-settings-zoho-banner__user-role">
                  {userRole || 'Super Administrator'}
                </div>
              </div>
            </div>
          </div>

          {/* Zoho-style Services Section Header with Search */}
          <div className="bezent-settings-zoho-services-header">
            <h2 className="bezent-settings-zoho-services-title">Services</h2>
            <div className="bezent-settings-zoho-search-box">
              <BezentIcon name="search" size={16} />
              <input
                type="text"
                placeholder="Search services..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bezent-settings-zoho-search-input"
                aria-label="Search settings services"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="bezent-settings-zoho-search-clear"
                  aria-label="Clear search"
                >
                  <BezentIcon name="close" size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Zoho-style Services Tiles Grid */}
          <div className="bezent-settings-zoho-grid">
            {filteredModules.map((mod) => (
              <div
                key={mod.id}
                className={`bezent-settings-zoho-tile bezent-settings-zoho-tile--${mod.id}`}
                onClick={() => selectModule(mod.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && selectModule(mod.id)}
                aria-label={`${mod.name} Settings`}
                title={mod.description}
              >
                <div
                  className={`bezent-settings-zoho-tile__icon bezent-settings-zoho-tile__icon--${mod.id}`}
                >
                  <BezentIcon name={mod.icon as BezentIconName} size={24} />
                </div>
                <div className="bezent-settings-zoho-tile__name">{mod.name}</div>
                <span className="bezent-sr-only">{mod.description}</span>
              </div>
            ))}
          </div>
        </Stack>
      ) : activeModule === 'templates' ? (
        <TemplatesSettingsSection onBack={() => selectModule('overview')} />
      ) : (
        /* Module Configuration Workspaces */
        <Stack gap="lg">
          <Toolbar
            left={
              <Button variant="secondary" type="button" onClick={() => selectModule('overview')}>
                <BezentIcon name="chevronLeft" size={16} />
                Back to Settings
              </Button>
            }
            right={
              <Inline gap="xs" align="center">
                <span>Settings</span>
                <span>/</span>
                <strong>{selectedModuleInfo?.name}</strong>
              </Inline>
            }
          />

          <div>
            {activeModule === 'dashboard' && <DashboardSettingsSection />}
            {activeModule === 'calendar' && <CalendarSettingsSection />}
            {(activeModule === 'workforce' ||
              activeModule === 'onboarding' ||
              activeModule === 'employees' ||
              activeModule === 'hr-settings') && (
              <WorkforceSettingsSection onBack={() => selectModule('overview')} />
            )}
            {activeModule === 'attendance' && (
              <AttendanceSettingsSection onBack={() => selectModule('overview')} />
            )}
            {activeModule === 'leave' && <LeaveSettingsSection />}
            {activeModule === 'timesheets' && <TimesheetsSettingsSection />}
            {activeModule === 'hiring' && (
              <HiringSettingsSection onBack={() => selectModule('overview')} />
            )}
            {activeModule === 'performance' && <PerformanceSettingsSection />}
            {activeModule === 'milestones' && <MilestonesSettingsSection />}
            {activeModule === 'ai' && <AiSettingsPanel />}
          </div>
        </Stack>
      )}
    </Page>
  );
}

const WORKFORCE_CATEGORY_IDS = new Set<string>(
  WORKFORCE_SETTINGS_GROUPS.flatMap((group) => group.items.map((item) => item.id)),
);

/**
 * Pure URL→module resolver for the Settings landing page, so a deep link
 * (bookmarked or shared) reopens the right module even without `?module=`.
 * Exported for unit testing; not meant for use outside RoutedSettingsPage.
 */
export function resolveInitialSettingsModule(pathname: string, search: string): SettingsModuleId {
  const searchParams = new URLSearchParams(search);
  const isWorkflowSettings = pathname.includes('onboarding/workflow-settings');
  const isWorkforceSettings =
    searchParams.get('module') === 'workforce' ||
    searchParams.get('module') === 'onboarding' ||
    searchParams.get('module') === 'employees' ||
    searchParams.get('module') === 'hr-settings' ||
    searchParams.get('tab') === 'onboarding' ||
    WORKFORCE_CATEGORY_IDS.has(searchParams.get('tab') ?? '') ||
    searchParams.has('sub');
  const isTemplatesSettings = searchParams.get('module') === 'templates';
  const isAiSettings =
    searchParams.get('module') === 'ai' || searchParams.get('tab') === 'ai-config';
  const requestedModule = SETTINGS_MODULE_CARDS.find((m) => m.id === searchParams.get('module'));
  return isAiSettings
    ? 'ai'
    : isTemplatesSettings
      ? 'templates'
      : isWorkflowSettings || isWorkforceSettings
        ? 'workforce'
        : (requestedModule?.id ?? 'overview');
}

function RoutedSettingsPage() {
  const location = useLocation();
  const initialModule = resolveInitialSettingsModule(location.pathname, location.search);
  return <SettingsPageInner initialModule={initialModule} />;
}

export function SettingsPage() {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return <RoutedSettingsPage />;
  }
  return <SettingsPageInner initialModule="overview" />;
}

export default SettingsPage;
