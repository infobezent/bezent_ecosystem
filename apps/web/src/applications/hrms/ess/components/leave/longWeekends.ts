export interface LongWeekendHoliday {
  name: string;
  date: string;
  type: string;
}

export interface LongWeekend {
  start: string;
  end: string;
  totalDays: number;
  /** The working day to take off, or null when the break is already free. */
  leaveDate: string | null;
  holidayNames: string[];
}

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const DAY = 86_400_000;
const toTime = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
const toIso = (time: number) => new Date(time).toISOString().slice(0, 10);

/**
 * Breaks of three or more days built around a company holiday, either free or bought with a
 * single day of leave. Optional holidays are ignored because not everyone takes them.
 */
export function findLongWeekends(
  holidays: LongWeekendHoliday[],
  workingDays: string[],
  from: string,
  to: string,
  limit = 5,
): LongWeekend[] {
  if (workingDays.length === 0) return [];
  const working = new Set(workingDays.map((d) => d.toLowerCase()));
  const named = new Map(
    holidays.filter((h) => !/optional|restricted/i.test(h.type)).map((h) => [h.date, h.name]),
  );
  const isOff = (t: number) =>
    !working.has(WEEKDAYS[new Date(t).getUTCDay()]!) || named.has(toIso(t));

  /** Consecutive days off reaching away from `t` in the given direction. */
  const run = (t: number, step: number) => {
    const days: number[] = [];
    for (let d = t + step; isOff(d) && days.length < 14; d += step) days.push(d);
    return days;
  };
  const describe = (days: number[], leave: number | null): LongWeekend => ({
    start: toIso(days[0]!),
    end: toIso(days[days.length - 1]!),
    totalDays: days.length,
    leaveDate: leave === null ? null : toIso(leave),
    holidayNames: days.map((d) => named.get(toIso(d))).filter((n): n is string => !!n),
  });

  const found = new Map<string, LongWeekend>();
  for (let t = toTime(from); t <= toTime(to); t += DAY) {
    let option: LongWeekend | null = null;
    if (isOff(t)) {
      if (!isOff(t - DAY)) option = describe([t, ...run(t, DAY)], null);
    } else {
      const before = run(t, -DAY).reverse();
      const after = run(t, DAY);
      if (before.length > 0 && after.length > 0) option = describe([...before, t, ...after], t);
    }
    if (option && option.totalDays >= 3 && option.holidayNames.length > 0 && option.start >= from) {
      found.set(`${option.start}|${option.end}`, option);
    }
  }
  return [...found.values()].slice(0, limit);
}
