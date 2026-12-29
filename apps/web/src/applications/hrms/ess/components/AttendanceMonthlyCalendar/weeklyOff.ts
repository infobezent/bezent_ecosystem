/** Weekday (0 = Sunday) → the weeks of the month it is off in; empty when it is always worked. */
function parseWorkingDays(workingDays?: (string | number)[]): Map<number, string[]> | null {
  if (!workingDays || workingDays.length === 0) return null;
  const dayNameMap: Record<string, number> = {
    '0': 0,
    sun: 0,
    sunday: 0,
    '1': 1,
    mon: 1,
    monday: 1,
    '2': 2,
    tue: 2,
    tuesday: 2,
    '3': 3,
    wed: 3,
    wednesday: 3,
    '4': 4,
    thu: 4,
    thursday: 4,
    '5': 5,
    fri: 5,
    friday: 5,
    '6': 6,
    sat: 6,
    saturday: 6,
  };
  const legacyOffMap: Record<string, string[]> = {
    '2nd_4th_off': ['2', '4'],
    '1st_3rd_off': ['1', '3'],
    '1st_last_off': ['1', 'last'],
    '2nd_last_off': ['2', 'last'],
    last_off: ['last'],
  };
  const map = new Map<number, string[]>();
  for (const d of workingDays) {
    const raw = String(d).trim().toLowerCase();
    const parts = raw.split(':');
    const dayKey = parts[0]?.trim() ?? '';
    const idx = typeof d === 'number' ? d : dayNameMap[dayKey];
    if (idx !== undefined && idx >= 0 && idx <= 6) {
      let offWeeks: string[] = [];
      if (parts.length >= 2) {
        const rulePart = parts[1]!;
        if (legacyOffMap[rulePart]) {
          offWeeks = legacyOffMap[rulePart]!;
        } else if (rulePart === 'off' && parts[2]) {
          offWeeks = parts[2]
            .split(',')
            .map((p) => p.trim())
            .filter(Boolean);
        } else if (rulePart.startsWith('custom_off_')) {
          offWeeks = rulePart
            .slice('custom_off_'.length)
            .split('_')
            .map((p) => p.trim())
            .filter(Boolean);
        }
      }
      map.set(idx, offWeeks);
    }
  }
  return map.size > 0 ? map : null;
}

/**
 * Tells whether a date (YYYY-MM-DD) is a weekly off. The server's list for the month wins, as it
 * follows the shift in effect on each day; otherwise the shift's working days decide, and Saturday
 * and Sunday are off when no shift is known.
 */
export function createWeeklyOffCheck(
  workingDays?: (string | number)[],
  weeklyOffs?: string[],
): (dateStr: string) => boolean {
  if (weeklyOffs) {
    const offDates = new Set(weeklyOffs);
    return (dateStr) => offDates.has(dateStr);
  }

  const offWeeksByDay = parseWorkingDays(workingDays);
  return (dateStr) => {
    const [year, month, day] = dateStr.split('-').map(Number);
    if (!year || !month || !day) return false;
    const dayOfWeek = new Date(year, month - 1, day).getDay();
    if (!offWeeksByDay) return dayOfWeek === 0 || dayOfWeek === 6;

    const offWeeks = offWeeksByDay.get(dayOfWeek);
    if (!offWeeks) return true;
    const nth = Math.floor((day - 1) / 7) + 1;
    const isLast = day + 7 > new Date(year, month, 0).getDate();
    return offWeeks.includes(String(nth)) || (isLast && offWeeks.includes('last'));
  };
}
