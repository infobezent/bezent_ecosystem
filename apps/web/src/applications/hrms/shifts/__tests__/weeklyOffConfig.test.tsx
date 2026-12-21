import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { WeeklyOffConfigSection } from '../components/WeeklyOffConfigSection';
import {
  formatSaturdayRuleLabel,
  formatSundayRuleLabel,
  parseWeeklyOffConfigFromWorkingDays,
  syncWorkingDaysWithWeeklyOff,
} from '../utils/weeklyOff';

describe('WeeklyOffConfigSection & helpers', () => {
  it('syncs Working Days with Saturday & Sunday rules cleanly', () => {
    const days = syncWorkingDaysWithWeeklyOff(
      ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      { saturdayRule: '2nd_4th_off', sundayRule: 'every_off' },
    );
    expect(days).toEqual([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday:2nd_4th_off',
    ]);

    const parsed = parseWeeklyOffConfigFromWorkingDays(days);
    expect(parsed).toEqual({
      saturdayRule: '2nd_4th_off',
      sundayRule: 'every_off',
    });
  });

  it('supports custom Saturday off weeks and formats labels', () => {
    const days = syncWorkingDaysWithWeeklyOff(
      ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
      { saturdayRule: 'custom', customSaturdayOffWeeks: [1, 3, 5], sundayRule: 'every_working' },
    );
    expect(days).toEqual([
      'Monday',
      'Tuesday',
      'Wednesday',
      'Thursday',
      'Friday',
      'Saturday:custom_off_1_3_5',
      'Sunday',
    ]);

    const parsed = parseWeeklyOffConfigFromWorkingDays(days);
    expect(parsed).toEqual({
      saturdayRule: 'custom',
      customSaturdayOffWeeks: [1, 3, 5],
      sundayRule: 'every_working',
    });
    expect(formatSaturdayRuleLabel(parsed)).toBe('Custom (1st, 3rd, 5th Sat Off)');
    expect(formatSundayRuleLabel(parsed)).toBe('Every Sunday Working');
  });

  it('renders Weekly Off Configuration with Saturday Rule, Sunday Rule, and custom checkboxes', () => {
    const html = renderToStaticMarkup(
      <WeeklyOffConfigSection
        value={{ saturdayRule: 'custom', customSaturdayOffWeeks: [2, 4], sundayRule: 'every_off' }}
        onChange={() => {}}
      />,
    );

    expect(html).toContain('Weekly Off Configuration');
    expect(html).toContain('All Saturdays Working');
    expect(html).toContain('All Saturdays Off');
    expect(html).toContain('1st &amp; 3rd Saturdays Off');
    expect(html).toContain('2nd &amp; 4th Saturdays Off');
    expect(html).toContain('Every Sunday Working');
    expect(html).toContain('Every Sunday Off');
    expect(html).toContain('1st Sat Off');
    expect(html).toContain('5th Sat Off');
  });
});
