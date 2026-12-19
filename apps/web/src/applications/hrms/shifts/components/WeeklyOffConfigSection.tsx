import {
  Checkbox,
  Divider,
  Grid,
  Inline,
  Select,
  Stack,
} from '../../../../design-system/components';
import {
  formatSaturdayRuleLabel,
  formatSundayRuleLabel,
  normalizeCustomSaturdayOffWeeks,
  SATURDAY_RULE_OPTIONS,
  SATURDAY_WEEK_OPTIONS,
  SUNDAY_RULE_OPTIONS,
  type SaturdayRule,
  type SundayRule,
  type WeeklyOffConfig,
} from '../utils/weeklyOff';

export interface WeeklyOffConfigSectionProps {
  value: WeeklyOffConfig;
  onChange: (next: WeeklyOffConfig) => void;
  saturdayExcluded?: boolean;
}

export function WeeklyOffConfigSection({
  value,
  onChange,
  saturdayExcluded = false,
}: WeeklyOffConfigSectionProps) {
  const customWeeks = normalizeCustomSaturdayOffWeeks(value.customSaturdayOffWeeks);

  const handleSaturdayRuleChange = (nextRule: SaturdayRule) => {
    if (nextRule === 'custom') {
      onChange({
        ...value,
        saturdayRule: 'custom',
        customSaturdayOffWeeks: customWeeks.length > 0 ? customWeeks : [2, 4],
      });
      return;
    }
    onChange({
      ...value,
      saturdayRule: nextRule,
      customSaturdayOffWeeks: undefined,
    });
  };

  const toggleCustomWeek = (week: number) => {
    const nextWeeks = customWeeks.includes(week)
      ? customWeeks.filter((w) => w !== week)
      : [...customWeeks, week].sort((a, b) => a - b);

    if (nextWeeks.length >= 5) {
      onChange({
        ...value,
        saturdayRule: 'all_off',
        customSaturdayOffWeeks: undefined,
      });
      return;
    }

    onChange({
      ...value,
      saturdayRule: 'custom',
      customSaturdayOffWeeks: nextWeeks,
    });
  };

  return (
    <Stack gap="sm">
      <Divider />
      <Stack gap="xs">
        <span className="bezent-label">Weekly Off Configuration</span>
        <Grid columns={2} gap="md">
          <Stack gap="xs">
            <span className="bezent-text-secondary">Saturday Rule</span>
            <Select
              aria-label="Saturday Rule"
              value={value.saturdayRule}
              onChange={(e) => handleSaturdayRuleChange(e.target.value as SaturdayRule)}
              options={SATURDAY_RULE_OPTIONS}
            />
          </Stack>
          <Stack gap="xs">
            <span className="bezent-text-secondary">Sunday Rule</span>
            <Select
              aria-label="Sunday Rule"
              value={value.sundayRule}
              onChange={(e) =>
                onChange({
                  ...value,
                  sundayRule: e.target.value as SundayRule,
                })
              }
              options={SUNDAY_RULE_OPTIONS}
            />
          </Stack>
        </Grid>

        {value.saturdayRule === 'custom' && (
          <Stack gap="xs">
            <span className="bezent-text-secondary">Select Off Saturdays in a Month</span>
            <Inline gap="md" wrap>
              {SATURDAY_WEEK_OPTIONS.map((opt) => (
                <Inline key={opt.week} gap="xs" align="center">
                  <Checkbox
                    checked={customWeeks.includes(opt.week)}
                    onChange={() => toggleCustomWeek(opt.week)}
                  />
                  <span className="bezent-text-primary">{opt.label} Sat Off</span>
                </Inline>
              ))}
            </Inline>
          </Stack>
        )}

        <span className="bezent-text-secondary">
          {saturdayExcluded && value.saturdayRule === 'all_off'
            ? 'Saturday is excluded from Working Days (All Saturdays Off).'
            : `${formatSaturdayRuleLabel(value)} · ${formatSundayRuleLabel(value)}`}
        </span>
      </Stack>
    </Stack>
  );
}
