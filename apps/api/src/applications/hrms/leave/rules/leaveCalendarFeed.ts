import { createHmac, timingSafeEqual } from 'node:crypto';

export interface FeedSubject {
  tenantId: string;
  companyId: string;
  employeeId: string;
}

export interface FeedEvent {
  uid: string;
  title: string;
  /** First and last day, inclusive (YYYY-MM-DD). */
  startDate: string;
  endDate: string;
}

const PURPOSE = 'leave-calendar-feed-v1';

const sign = (secret: string, body: string) =>
  createHmac('sha256', secret).update(`${PURPOSE}.${body}`).digest('base64url');

/** An unguessable link token for one employee's calendar feed. */
export function createFeedToken(secret: string, subject: FeedSubject): string {
  const body = Buffer.from(
    JSON.stringify([subject.tenantId, subject.companyId, subject.employeeId]),
  ).toString('base64url');
  return `${body}.${sign(secret, body)}`;
}

export function readFeedToken(secret: string, token: string): FeedSubject | null {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined) return null;
  const expected = Buffer.from(sign(secret, body));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const [tenantId, companyId, employeeId] = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (![tenantId, companyId, employeeId].every((v) => typeof v === 'string' && v)) return null;
    return { tenantId, companyId, employeeId };
  } catch {
    return null;
  }
}

const compact = (iso: string) => iso.replace(/-/g, '');
const dayAfter = (iso: string) =>
  new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
const escapeText = (v: string) =>
  v
    .replace(/\\/g, '\\\\')
    .replace(/([,;])/g, '\\$1')
    .replace(/\r?\n/g, '\\n');

/** An iCalendar feed of all-day events that calendar apps can subscribe to. */
export function buildFeed(events: FeedEvent[], stamp = new Date()): string {
  const dtstamp = stamp
    .toISOString()
    .replace(/[-:]/g, '')
    .replace(/\.\d{3}/, '');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//BEZENT//Leave//EN',
    'X-WR-CALNAME:BEZENT Leave',
    'REFRESH-INTERVAL;VALUE=DURATION:PT6H',
  ];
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
