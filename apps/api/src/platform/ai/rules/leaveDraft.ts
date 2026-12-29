export interface LeaveDraft {
  from: string;
  to: string;
  /** A word from the leave type the person named ("sick", "casual"), matched to a type on the form. */
  type?: string;
}

const TYPE_WORDS = ['sick', 'casual', 'annual', 'earned', 'privilege', 'maternity', 'paternity'];

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const pad = (n: number) => String(n).padStart(2, '0');
const addDays = (iso: string, n: number) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const valid = (iso: string) => {
  const t = Date.parse(`${iso}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === iso;
};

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
  if (/\bday after tomorrow\b/.test(text)) found.push(addDays(today, 2));
  else if (/\btomorrow\b/.test(text)) found.push(addDays(today, 1));
  else if (/\btoday\b/.test(text)) found.push(today);

  const dates = found.filter((d) => valid(d) && d >= today).sort();
  if (dates.length === 0) return null;
  const type = TYPE_WORDS.find((w) => new RegExp(`\\b${w}\\b`).test(text));
  return { from: dates[0]!, to: dates[dates.length - 1]!, ...(type ? { type } : {}) };
}

export function leaveDraftPath(draft: LeaveDraft): string {
  return `/ess/leave?apply=1&from=${draft.from}&to=${draft.to}${draft.type ? `&type=${draft.type}` : ''}`;
}
