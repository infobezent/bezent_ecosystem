import { describe, it, expect } from 'vitest';
import { resolveInitialSettingsModule } from '../SettingsPage';

describe('resolveInitialSettingsModule', () => {
  it('opens Workforce for an explicit ?module=workforce link', () => {
    expect(resolveInitialSettingsModule('/hrms/settings', '?module=workforce')).toBe('workforce');
  });

  it('opens Workforce for a bare ?tab=<category> deep link using a canonical category id', () => {
    expect(resolveInitialSettingsModule('/hrms/settings', '?tab=joblevels')).toBe('workforce');
    expect(resolveInitialSettingsModule('/hrms/settings', '?tab=numbering')).toBe('workforce');
    expect(resolveInitialSettingsModule('/hrms/settings', '?tab=ob-pipeline')).toBe('workforce');
    expect(resolveInitialSettingsModule('/hrms/settings', '?tab=lc-offboard')).toBe('workforce');
  });

  it('still opens Workforce for the legacy bare ?tab=onboarding deep link', () => {
    expect(resolveInitialSettingsModule('/hrms/settings', '?tab=onboarding')).toBe('workforce');
  });

  it('opens Templates for ?module=templates', () => {
    expect(resolveInitialSettingsModule('/hrms/settings', '?module=templates')).toBe('templates');
  });

  it('falls back to overview for an unrecognized bare ?tab= value', () => {
    expect(resolveInitialSettingsModule('/hrms/settings', '?tab=not-a-real-category')).toBe(
      'overview',
    );
  });

  it('falls back to overview with no query at all', () => {
    expect(resolveInitialSettingsModule('/hrms/settings', '')).toBe('overview');
  });
});
