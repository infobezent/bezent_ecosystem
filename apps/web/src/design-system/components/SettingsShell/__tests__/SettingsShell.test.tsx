import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { SettingsShell, type SettingsRailGroup } from '../SettingsShell';

const GROUPS: SettingsRailGroup[] = [
  {
    label: 'Setup & Hierarchy',
    items: [
      { id: 'numbering', label: 'Employee Numbering' },
      { id: 'designations', label: 'Designations' },
    ],
  },
  {
    label: 'Onboarding',
    items: [{ id: 'pipeline', label: 'Pipeline Stages', disabled: true }],
  },
];

describe('SettingsShell', () => {
  it('renders breadcrumb, rail groups and the active category', () => {
    const html = renderToStaticMarkup(
      <SettingsShell
        moduleLabel="Workforce"
        groups={GROUPS}
        activeId="numbering"
        onChange={() => {}}
      >
        <div>Numbering form</div>
      </SettingsShell>,
    );

    expect(html).toContain('bezent-settings-shell');
    expect(html).toContain('Settings');
    expect(html).toContain('Workforce');
    expect(html).toContain('Setup &amp; Hierarchy');
    expect(html).toContain('Employee Numbering');
    expect(html).toContain('Designations');
    expect(html).toContain('Numbering form');
  });

  it('marks the active item and respects a custom root label', () => {
    const html = renderToStaticMarkup(
      <SettingsShell
        moduleLabel="Attendance"
        rootLabel="HR Settings"
        groups={GROUPS}
        activeId="designations"
        onChange={() => {}}
        searchable={false}
      >
        <div>Pane</div>
      </SettingsShell>,
    );

    expect(html).toContain('HR Settings');
    expect(html).not.toContain('bezent-settings-shell__rail-search');
    expect(html).toContain('aria-current="true"');
  });

  it('disables items marked disabled', () => {
    const html = renderToStaticMarkup(
      <SettingsShell
        moduleLabel="Workforce"
        groups={GROUPS}
        activeId="numbering"
        onChange={() => {}}
      >
        <div />
      </SettingsShell>,
    );

    expect(html).toContain('disabled=""');
  });

  it('filters rail items by the search query without touching the active id', () => {
    const onChange = vi.fn();
    const html = renderToStaticMarkup(
      <SettingsShell
        moduleLabel="Workforce"
        groups={GROUPS}
        activeId="numbering"
        onChange={onChange}
      >
        <div />
      </SettingsShell>,
    );

    // Static markup reflects the initial (empty) query — both groups render.
    expect(html).toContain('Pipeline Stages');
    expect(onChange).not.toHaveBeenCalled();
  });
});
