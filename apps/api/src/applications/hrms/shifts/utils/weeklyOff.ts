export type SaturdayRule = 'all_working' | 'all_off' | '1st_3rd_off' | '2nd_4th_off' | 'custom';
export type SundayRule = 'every_working' | 'every_off';

export interface WeeklyOffConfig {
  saturdayRule: SaturdayRule;
  customSaturdayOffWeeks?: number[];
  sundayRule: SundayRule;
}

const WEEKDAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'] as const;

export const SATURDAY_RULE_VALUES: readonly SaturdayRule[] = [
  'all_working',
  'all_off',
  '1st_3rd_off',
  '2nd_4th_off',
  'custom',
];

export const SUNDAY_RULE_VALUES: readonly SundayRule[] = ['every_working', 'every_off'];

/**
 * Normalizes custom Saturday off weeks to sorted unique integers in 1..5.
 */
export function normalizeCustomSaturdayOffWeeks(weeks: unknown): number[] {
  if (!Array.isArray(weeks)) return [];
  const valid = new Set<number>();
  for (const w of weeks) {
    const num = Number(w);
    if (Number.isInteger(num) && num >= 1 && num <= 5) {
      valid.add(num);
    }
  }
  return Array.from(valid).sort((a, b) => a - b);
}

/**
 * Checks whether a working-day token represents Saturday (including occurrence rules).
 */
export function isSaturdayToken(token: string): boolean {
  const lower = token.trim().toLowerCase();
  return lower === 'saturday' || lower.startsWith('saturday:');
}

/**
 * Converts a normalized WeeklyOffConfig into the corresponding Saturday token
 * for workingDays arrays, or null when all Saturdays are off.
 */
export function saturdayTokenFromConfig(
  config: WeeklyOffConfig,
  hasSaturdaySelected: boolean,
): string | null {
  if (!hasSaturdaySelected || config.saturdayRule === 'all_off') {
    return null;
  }
  if (config.saturdayRule === 'all_working') {
    return 'Saturday';
  }
  if (config.saturdayRule === '1st_3rd_off') {
    return 'Saturday:1st_3rd_off';
  }
  if (config.saturdayRule === '2nd_4th_off') {
    return 'Saturday:2nd_4th_off';
  }
  const weeks = normalizeCustomSaturdayOffWeeks(config.customSaturdayOffWeeks);
  if (weeks.length === 0) {
    return 'Saturday';
  }
  if (weeks.length === 5) {
    return null;
  }
  return `Saturday:custom_off_${weeks.join('_')}`;
}

/**
 * Parses a WeeklyOffConfig from a workingDays array, optionally merging an explicit config.
 */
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
    } else if (lower === 'saturday:1st_3rd_off') {
      derivedSatRule = '1st_3rd_off';
    } else if (lower === 'saturday:2nd_4th_off') {
      derivedSatRule = '2nd_4th_off';
    } else if (lower.startsWith('saturday:custom_off_')) {
      derivedSatRule = 'custom';
      const suffix = lower.slice('saturday:custom_off_'.length);
      derivedCustomWeeks = normalizeCustomSaturdayOffWeeks(suffix.split('_').map(Number));
    }
  }

  const saturdayRule =
    explicit?.saturdayRule && SATURDAY_RULE_VALUES.includes(explicit.saturdayRule)
      ? explicit.saturdayRule
      : derivedSatRule;

  const customSaturdayOffWeeks =
    saturdayRule === 'custom'
      ? normalizeCustomSaturdayOffWeeks(
          explicit?.customSaturdayOffWeeks ?? derivedCustomWeeks,
        )
      : [];

  const sundayRule: SundayRule =
    explicit?.sundayRule && SUNDAY_RULE_VALUES.includes(explicit.sundayRule)
      ? explicit.sundayRule
      : hasSunday
        ? 'every_working'
        : 'every_off';

  return {
    saturdayRule,
    ...(saturdayRule === 'custom' ? { customSaturdayOffWeeks } : {}),
    sundayRule,
  };
}

/**
 * Normalizes workingDays and weeklyOffConfig together and rejects contradictory configurations.
 */
export function normalizeWorkingDaysWithWeeklyOff(
  rawWorkingDays: string[],
  explicitConfig?: Partial<WeeklyOffConfig> | null,
): { workingDays: string[]; weeklyOffConfig: WeeklyOffConfig; error?: string } {
  const hasSatInDays = rawWorkingDays.some(isSaturdayToken);
  const hasSunInDays = rawWorkingDays.some((d) => d.trim().toLowerCase() === 'sunday');

  if (explicitConfig) {
    if (
      explicitConfig.saturdayRule &&
      explicitConfig.saturdayRule !== 'all_off' &&
      !hasSatInDays
    ) {
      return {
        workingDays: rawWorkingDays,
        weeklyOffConfig: parseWeeklyOffConfigFromWorkingDays(rawWorkingDays, explicitConfig),
        error:
          'Cannot configure working Saturdays when Saturday is excluded from Working Days',
      };
    }
    if (explicitConfig.sundayRule === 'every_working' && !hasSunInDays) {
      return {
        workingDays: rawWorkingDays,
        weeklyOffConfig: parseWeeklyOffConfigFromWorkingDays(rawWorkingDays, explicitConfig),
        error: 'Cannot set Every Sunday Working when Sunday is excluded from Working Days',
      };
    }
  }

  const weeklyOffConfig = parseWeeklyOffConfigFromWorkingDays(rawWorkingDays, explicitConfig);

  const selectedBaseDays = new Set(
    rawWorkingDays
      .map((d) => d.trim().toLowerCase())
      .filter((d) => WEEKDAY_ORDER.some((w) => w.toLowerCase() === d)),
  );

  const ordered: string[] = WEEKDAY_ORDER.filter((d) => selectedBaseDays.has(d.toLowerCase()));

  const satToken = saturdayTokenFromConfig(
    weeklyOffConfig,
    hasSatInDays && weeklyOffConfig.saturdayRule !== 'all_off',
  );
  if (satToken) {
    ordered.push(satToken);
  } else if (explicitConfig?.saturdayRule === 'custom' && hasSatInDays) {
    // Custom with all 5 Saturdays off normalizes to all_off
    weeklyOffConfig.saturdayRule = 'all_off';
    delete weeklyOffConfig.customSaturdayOffWeeks;
  }

  if (hasSunInDays && weeklyOffConfig.sundayRule === 'every_working') {
    ordered.push('Sunday');
  }

  if (ordered.length === 0) {
    return {
      workingDays: ordered,
      weeklyOffConfig,
      error: 'At least one working day must remain active after applying weekly-off rules',
    };
  }

  return {
    workingDays: ordered,
    weeklyOffConfig,
  };
}
