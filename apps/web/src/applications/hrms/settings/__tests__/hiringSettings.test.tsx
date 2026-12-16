import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthProvider } from '../../../../platform/auth';
import { resolveInitialSettingsModule, SettingsPageInner } from '../pages/SettingsPage';
import { WORKFORCE_SETTINGS_GROUPS } from '../workforce/WorkforceSettingsSection';
import { HiringSettingsSection, HIRING_SETTINGS_GROUPS } from '../hiring';

describe('BEZENT HRMS — Hiring Settings UI', () => {
  it('exposes all 9 hiring settings categories including ats_health in grouped rail', () => {
    const itemIds = HIRING_SETTINGS_GROUPS.flatMap((g) => g.items.map((i) => i.id));
    expect(itemIds).toEqual([
      'general',
      'pipeline',
      'requisitions',
      'interviews',
      'assessments',
      'offers',
      'talent_pool',
      'handoff',
      'ats_health',
    ]);
  });

  it('keeps AI Settings separate from Workforce Settings and routes ?module=ai / ?tab=ai-config to ai', () => {
    const workforceIds = WORKFORCE_SETTINGS_GROUPS.flatMap((g) => g.items.map((i) => i.id));
    expect(workforceIds).not.toContain('ai-config');
    expect(resolveInitialSettingsModule('/hrms/settings', '?module=ai')).toBe('ai');
    expect(resolveInitialSettingsModule('/hrms/settings', '?tab=ai-config')).toBe('ai');

    const overviewHtml = renderToStaticMarkup(
      <AuthProvider>
        <SettingsPageInner initialModule="overview" />
      </AuthProvider>,
    );
    expect(overviewHtml).toContain('AI Settings');

    const aiHtml = renderToStaticMarkup(
      <AuthProvider>
        <SettingsPageInner initialModule="ai" />
      </AuthProvider>,
    );
    expect(aiHtml).toContain('Settings');
    expect(aiHtml).toContain('AI Settings');
  });

  it('renders HiringSettingsSection initial loading state', () => {
    const html = renderToStaticMarkup(<HiringSettingsSection />);
    expect(html).toContain('General');
    expect(html).toContain('Pipeline Stages');
    expect(html).toContain('Offers');
    expect(html).toContain('Talent Pool');
    expect(html).toContain('Loading hiring settings');
  });

  it('mounts HiringSettingsSection when SettingsPageInner active module is hiring', () => {
    const html = renderToStaticMarkup(
      <AuthProvider>
        <SettingsPageInner initialModule="hiring" />
      </AuthProvider>,
    );
    expect(html).toContain('Loading hiring settings');
  });
});
