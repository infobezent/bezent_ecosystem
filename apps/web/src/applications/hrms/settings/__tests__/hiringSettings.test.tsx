import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { AuthProvider } from '../../../../platform/auth';
import { SettingsPageInner } from '../pages/SettingsPage';
import { HiringSettingsSection, HIRING_SETTINGS_GROUPS } from '../hiring';

describe('BEZENT HRMS — Hiring Settings UI', () => {
  it('exposes all 8 hiring settings categories in grouped rail', () => {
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
    ]);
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
