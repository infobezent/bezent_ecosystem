export interface IcsEvent {
  uid: string;
  title: string;
  /** First and last day, inclusive (YYYY-MM-DD). */
  startDate: string;
  endDate: string;
}

const compact = (iso: string) => iso.replace(/-/g, '');

/** iCalendar all-day events end on the day after the last day. */
const dayAfter = (iso: string) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

const escapeText = (value: string) =>
  value
    .replace(/\\/g, '\\\\')
    .replace(/([,;])/g, '\\$1')
    .replace(/\r?\n/g, '\\n');

/** An .ics file that Google Calendar, Outlook and Apple Calendar can import. */
export function buildIcs(events: IcsEvent[], stamp = new Date()): string {
  const dtstamp = stamp
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BEZENT//Leave//EN'];
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.uid}@bezent`,
      `DTSTAMP:${dtstamp}`,
      `DTSTART;VALUE=DATE:${compact(e.startDate)}`,
      `DTEND;VALUE=DATE:${compact(dayAfter(e.endDate))}`,
      `SUMMARY:${escapeText(e.title)}`,
      'END:VEVENT',
    );
  }
  lines.push('END:VCALENDAR');
  return `${lines.join('\r\n')}\r\n`;
}
