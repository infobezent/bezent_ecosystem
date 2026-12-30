export interface LeaveDraft {
  from: string;
  to: string;
  /** A word from the leave type the person named ("sick", "casual"), matched to a type on the form. */
  type?: string;
  /** A half day was asked for; only for a single date. */
  session?: 'first_half' | 'second_half';
}

const TYPE_WORDS = ['sick', 'casual', 'annual', 'earned', 'privilege', 'maternity', 'paternity'];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const RANGE = /\b(to|till|until|through|thru)\b|-/;
const MAX_NAMED_DAYS = 30;
const pad = (n: number) => String(n).padStart(2, '0');
const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const valid = (iso: string) => {
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === iso;
};

const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const nextWeekStart = (today: string) => addDays(today, 7 - ((weekdayOf(today) + 6) % 7));

/** "Monday" is the next one after today; "next Monday" is the one in next week. */
function weekdayDates(text: string, today: string): string[] {
  const named = [...text.matchAll(/\b(sun|mon|tues|wednes|thurs|fri|satur)day\b/g)].map((m) =>
    WEEKDAYS.indexOf(m[0]),
  );
  const nextWeek = /\bnext (week|(sun|mon|tues|wednes|thurs|fri|satur)day)\b/.test(text);
  const first = named[0];
  if (first === undefined) {
    if (!nextWeek) return [];
    return [nextWeekStart(today), addDays(nextWeekStart(today), 4)];
  }
  const from = nextWeek
    ? addDays(nextWeekStart(today), (first + 6) % 7)
    : addDays(today, (first - weekdayOf(today) + 7) % 7 || 7);
  const span = (named.at(-1)! - first + 7) % 7;
  // "Monday and Thursday" is two separate days, which one request cannot hold.
  if (span > 1 && !RANGE.test(text)) return [];
  return [from, addDays(from, span)];
}

/**
 * Dates a person typed in a leave request ("22 Dec to 24 Dec", "2026-12-22", "tomorrow"), read
 * locally from their own words. The result only prefills the Apply Leave form: nothing is
 * submitted, and no external model sees the message for this.
 */
export function parseLeaveDraft(message: string, today: string): LeaveDraft | null {
  const text = message.toLowerCase();
  const found: string[] = [];

  for (const m of text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)) found.push(m[0]);
  for (const m of text.matchAll(
    /\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?(?:,?\s+(\d{4}))?/g,
  )) {
    const month = MONTHS.indexOf(m[2]!) + 1;
    let year = Number(m[3] ?? today.slice(0, 4));
    let iso = `${year}-${pad(month)}-${pad(Number(m[1]))}`;
    // A day/month already past, with no year given, means next year.
    if (!m[3] && iso < today) {
      year += 1;
      iso = `${year}-${pad(month)}-${pad(Number(m[1]))}`;
    }
    found.push(iso);
  }
  const rest = text.replace(/\bday after tomorrow\b/g, () => {
    found.push(addDays(today, 2));
    return ' ';
  });
  if (/\btomorrow\b/.test(rest)) found.push(addDays(today, 1));
  // "Today I need leave on 5 Jan" is not a range that starts today.
  if (
    /\btoday\b/.test(rest) &&
    (found.length === 0 || RANGE.test(text) || /\btoday and tomorrow\b/.test(text))
  )
    found.push(today);
  if (found.length === 0 && !/\bevery\b/.test(text)) found.push(...weekdayDates(text, today));

  const dates = found.filter((d) => valid(d) && d >= today).sort();
  if (dates.length === 0) return null;
  const from = dates[0]!;
  let to = dates[dates.length - 1]!;
  // "3 days from tomorrow", but not "in 3 days".
  const days = Number(
    /(?<!\b(?:in|after|within|before)\s)\b(\d{1,2}) ?days?\b/.exec(text)?.[1] ?? 1,
  );
  if (from === to && days > 1 && days <= MAX_NAMED_DAYS) to = addDays(from, days - 1);
  const half = from === to && /\bhalf\b/.test(text);
  const type = TYPE_WORDS.find((w) => new RegExp(`\\b${w}\\b`).test(text));
  return {
    from,
    to,
    ...(type ? { type } : {}),
    ...(half
      ? { session: /\b(second|afternoon)\b/.test(text) ? 'second_half' : 'first_half' }
      : {}),
  };
}

export function leaveDraftPath(draft: LeaveDraft): string {
  return `/ess/leave?apply=1&from=${draft.from}&to=${draft.to}${draft.type ? `&type=${draft.type}` : ''}`;
}
