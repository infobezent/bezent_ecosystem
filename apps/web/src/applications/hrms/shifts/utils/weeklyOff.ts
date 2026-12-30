export type SaturdayRule = 'all_working' | 'all_off' | '1st_3rd_off' | '2nd_4th_off' | 'custom';
export type SundayRule = 'every_working' | 'every_off';

export interface WeeklyOffConfig {
  saturdayRule: SaturdayRule;
  customSaturdayOffWeeks?: number[];
  sundayRule: SundayRule;
}

export const SATURDAY_RULE_OPTIONS: Array<{ value: SaturdayRule; label: string }> = [
  { value: 'all_working', label: 'All Saturdays Working' },
  { value: 'all_off', label: 'All Saturdays Off' },
  { value: '1st_3rd_off', label: '1st & 3rd Saturdays Off' },
  { value: '2nd_4th_off', label: '2nd & 4th Saturdays Off' },
  { value: 'custom', label: 'Custom' },
];

export const SUNDAY_RULE_OPTIONS: Array<{ value: SundayRule; label: string }> = [
  { value: 'every_working', label: 'Every Sunday Working' },
  { value: 'every_off', label: 'Every Sunday Off' },
];

export const SATURDAY_WEEK_OPTIONS: Array<{ week: number; label: string }> = [
  { week: 1, label: '1st' },
  { week: 2, label: '2nd' },
  { week: 3, label: '3rd' },
  { week: 4, label: '4th' },
  { week: 5, label: '5th' },
];

const WEEKDAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const;

export function isSaturdayToken(token: string): boolean {
  const lower = token.trim().toLowerCase();
  return lower === 'saturday' || lower.startsWith('saturday:');
}

export function normalizeCustomSaturdayOffWeeks(weeks?: number[]): number[] {
  if (!Array.isArray(weeks)) return [];
  const valid = new Set<number>();
  for (const w of weeks) {
    const n = Number(w);
    if (Number.isInteger(n) && n >= 1 && n <= 5) {
      valid.add(n);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

export function saturdayTokenFromRule(
  rule: SaturdayRule,
  customOffWeeks?: number[],
): string | null {
  if (rule === 'all_off') return null;
  if (rule === 'all_working') return 'Saturday';
  if (rule === '1st_3rd_off') return 'Saturday:1st_3rd_off';
  if (rule === '2nd_4th_off') return 'Saturday:2nd_4th_off';
  const weeks = normalizeCustomSaturdayOffWeeks(customOffWeeks);
  if (weeks.length === 0) return 'Saturday';
  if (weeks.length === 5) return null;
  return `Saturday:custom_off_${weeks.join('_')}`;
}

export function parseWeeklyOffConfigFromWorkingDays(
  workingDays: string[],
  explicit?: Partial<WeeklyOffConfig> | null,
): WeeklyOffConfig {
  const satToken = workingDays.find(isSaturdayToken);
  const hasSunday = workingDays.some((d) => d.trim().toLowerCase() === 'sunday');

  let derivedSatRule: SaturdayRule = 'all_off';
  let derivedCustomWeeks: number[] = [];

  if (satToken) {
    const lower = satToken.trim().toLowerCase();
    if (lower === 'saturday') {
      derivedSatRule = 'all_working';
    } else if (lower === 'saturday:1st_3rd_off' || lower === 'saturday:off:1,3') {
      derivedSatRule = '1st_3rd_off';
    } else if (lower === 'saturday:2nd_4th_off' || lower === 'saturday:off:2,4') {
      derivedSatRule = '2nd_4th_off';
    } else if (lower.startsWith('saturday:custom_off_')) {
      derivedSatRule = 'custom';
      derivedCustomWeeks = normalizeCustomSaturdayOffWeeks(
        lower.slice('saturday:custom_off_'.length).split('_').map(Number),
      );
    } else if (lower.startsWith('saturday:off:')) {
      derivedSatRule = 'custom';
      derivedCustomWeeks = normalizeCustomSaturdayOffWeeks(
        lower.slice('saturday:off:'.length).split(',').map(Number),
      );
    }
  }

  const saturdayRule = explicit?.saturdayRule ?? derivedSatRule;
  const customSaturdayOffWeeks =
    saturdayRule === 'custom'
      ? normalizeCustomSaturdayOffWeeks(explicit?.customSaturdayOffWeeks ?? derivedCustomWeeks)
      : [];

  const sundayRule: SundayRule =
    explicit?.sundayRule ?? (hasSunday ? 'every_working' : 'every_off');

  return {
    saturdayRule,
    ...(saturdayRule === 'custom' ? { customSaturdayOffWeeks } : {}),
    sundayRule,
  };
}

export function orderWorkingDays(days: string[]): string[] {
  const selectedWeekdays = new Set(
    days
      .map((d) => d.trim().toLowerCase())
      .filter((d) => WEEKDAY_ORDER.some((w) => w.toLowerCase() === d)),
  );
  const ordered: string[] = WEEKDAY_ORDER.filter((d) => selectedWeekdays.has(d.toLowerCase()));
  const satToken = days.find(isSaturdayToken);
  if (satToken) ordered.push(satToken);
  if (days.some((d) => d.trim().toLowerCase() === 'sunday')) {
    ordered.push('Sunday');
  }
  return ordered;
}

export function syncWorkingDaysWithWeeklyOff(
  currentDays: string[],
  config: WeeklyOffConfig,
): string[] {
  const baseDays = currentDays.filter(
    (d) => !isSaturdayToken(d) && d.trim().toLowerCase() !== 'sunday',
  );
  const satToken = saturdayTokenFromRule(config.saturdayRule, config.customSaturdayOffWeeks);
  if (satToken) baseDays.push(satToken);
  if (config.sundayRule === 'every_working') baseDays.push('Sunday');
  return orderWorkingDays(baseDays);
}

export function formatSaturdayRuleLabel(config: WeeklyOffConfig): string {
  switch (config.saturdayRule) {
    case 'all_working':
      return 'All Saturdays Working';
    case 'all_off':
      return 'All Saturdays Off';
    case '1st_3rd_off':
      return '1st & 3rd Saturdays Off';
    case '2nd_4th_off':
      return '2nd & 4th Saturdays Off';
    case 'custom': {
      const weeks = normalizeCustomSaturdayOffWeeks(config.customSaturdayOffWeeks);
      if (weeks.length === 0) return 'All Saturdays Working';
      const labels = weeks.map(
        (w) => SATURDAY_WEEK_OPTIONS.find((o) => o.week === w)?.label ?? `${w}`,
      );
      return `Custom (${labels.join(', ')} Sat Off)`;
    }
  }
}

export function formatSundayRuleLabel(config: WeeklyOffConfig): string {
  return config.sundayRule === 'every_working' ? 'Every Sunday Working' : 'Every Sunday Off';
}
