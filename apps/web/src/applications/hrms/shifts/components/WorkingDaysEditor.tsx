import {
  Badge,
  Checkbox,
  Inline,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
} from '../../../../design-system/components';

export const DAYS_OF_WEEK: string[] = [
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
  'Sunday',
];

const WEEK_COLUMNS: Array<{ key: string; label: string }> = [
  { key: '1', label: '1st' },
  { key: '2', label: '2nd' },
  { key: '3', label: '3rd' },
  { key: '4', label: '4th' },
  { key: '5', label: '5th' },
  { key: 'last', label: 'Last' },
];

const LEGACY_SAT_OFF_MAP: Record<string, string[]> = {
  'Saturday:2nd_4th_off': ['2', '4'],
  'Saturday:1st_3rd_off': ['1', '3'],
  'Saturday:1st_last_off': ['1', 'last'],
  'Saturday:2nd_last_off': ['2', 'last'],
  'Saturday:last_off': ['last'],
};

function getTokenDay(token: string): string {
  const colonIdx = token.indexOf(':');
  return colonIdx === -1 ? token : token.slice(0, colonIdx);
}

export function getOffWeeksFromToken(token: string): string[] {
  if (LEGACY_SAT_OFF_MAP[token]) return LEGACY_SAT_OFF_MAP[token]!;
  const offMarker = ':off:';
  const idx = token.indexOf(offMarker);
  if (idx === -1) return [];
  return token
    .slice(idx + offMarker.length)
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
}

function formatWeekLabel(key: string): string {
  if (key === 'last') return 'Last';
  if (key === '1') return '1st';
  if (key === '2') return '2nd';
  if (key === '3') return '3rd';
  return `${key}th`;
}

export function formatWorkingDayBadge(dayToken: string): string {
  const day = getTokenDay(dayToken);
  const shortDay = day.slice(0, 3);
  const offWeeks = getOffWeeksFromToken(dayToken);
  if (offWeeks.length === 0) return shortDay;
  return `${shortDay} (${offWeeks.map(formatWeekLabel).join('/')} Off)`;
}

interface WorkingDaysEditorProps {
  value: string[];
  onChange: (next: string[]) => void;
}

export function WorkingDaysEditor({ value, onChange }: WorkingDaysEditorProps) {
  const allWeekKeys = WEEK_COLUMNS.map((w) => w.key);

  const getWorkingWeeksForDay = (day: string): Set<string> => {
    const token = value.find((t) => getTokenDay(t) === day);
    if (!token) return new Set();
    const offSet = new Set(getOffWeeksFromToken(token));
    return new Set(allWeekKeys.filter((k) => !offSet.has(k)));
  };

  const setDayWorkingWeeks = (day: string, workingWeeks: Set<string>) => {
    const rest = value.filter((t) => getTokenDay(t) !== day);
    if (workingWeeks.size === 0) {
      onChange(rest);
      return;
    }
    const offWeeks = allWeekKeys.filter((k) => !workingWeeks.has(k));
    if (offWeeks.length === 0) {
      onChange([...rest, day]);
      return;
    }
    onChange([...rest, `${day}:off:${offWeeks.join(',')}`]);
  };

  const toggleAllForDay = (day: string, checked: boolean) => {
    setDayWorkingWeeks(day, checked ? new Set(allWeekKeys) : new Set());
  };

  const toggleSingleWeek = (day: string, weekKey: string, checked: boolean) => {
    const next = getWorkingWeeksForDay(day);
    if (checked) next.add(weekKey);
    else next.delete(weekKey);
    setDayWorkingWeeks(day, next);
  };

  const customRuleTokens = value.filter((t) => getOffWeeksFromToken(t).length > 0);

  return (
    <Stack gap="xs">
      <Inline justify="between" align="center" wrap>
        <span className="bezent-label">Working Days &amp; Week Matrix *</span>
        <span className="bezent-text-secondary">Checked = Working · Unchecked = Week Off</span>
      </Inline>

      <Table compact>
        <TableHead>
          <TableRow>
            <TableHeaderCell>Day</TableHeaderCell>
            <TableHeaderCell align="center">All</TableHeaderCell>
            {WEEK_COLUMNS.map((wk) => (
              <TableHeaderCell key={wk.key} align="center">
                {wk.label}
              </TableHeaderCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {DAYS_OF_WEEK.map((day) => {
            const workingSet = getWorkingWeeksForDay(day);
            const isAllWorking = workingSet.size === allWeekKeys.length;
            const isPartial = workingSet.size > 0 && !isAllWorking;
            return (
              <TableRow key={day}>
                <TableCell>
                  <span className="bezent-text-primary">{day.slice(0, 3)}</span>
                </TableCell>
                <TableCell align="center">
                  <Checkbox
                    checked={isAllWorking}
                    indeterminate={isPartial}
                    aria-label={`${day} all weeks`}
                    onChange={(e) => toggleAllForDay(day, e.target.checked)}
                  />
                </TableCell>
                {WEEK_COLUMNS.map((wk) => (
                  <TableCell key={wk.key} align="center">
                    <Checkbox
                      checked={workingSet.has(wk.key)}
                      aria-label={`${day} ${wk.label} week`}
                      onChange={(e) => toggleSingleWeek(day, wk.key, e.target.checked)}
                    />
                  </TableCell>
                ))}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      {customRuleTokens.length > 0 && (
        <Inline gap="xs" wrap align="center">
          <span className="bezent-text-secondary">Custom week-offs:</span>
          {customRuleTokens.map((tok) => (
            <Badge key={tok} variant="info" size="sm">
              {formatWorkingDayBadge(tok)}
            </Badge>
          ))}
        </Inline>
      )}
    </Stack>
  );
}
