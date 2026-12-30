import { findNoticeLength, findProbationLength } from '../../../../platform/ai/rules/policyText.js';
import { readPolicySettings } from '../../../../platform/ai/service/aiPolicyParser.service.js';
import type { SetupReader } from '../../../../platform/ai/setup/aiSetup.js';

/** Reads the first capture as a number between the limits; anything else is not this rule. */
function number(pattern: RegExp, min: number, max: number, withNextLine = false): SetupReader {
  return (lines, i) => {
    const line = lines[i] ?? '';
    const match = pattern.exec(withNextLine ? `${line} ${lines[i + 1] ?? ''}` : line);
    const value = match?.[1] === undefined ? NaN : Number(match[1]);
    // A pattern over two lines must start on the first, or the rule is found twice.
    if (!match || (withNextLine && match.index >= line.length)) return null;
    return value >= min && value <= max ? value : null;
  };
}

/** "9", "9:30" with am/pm, as HH:mm. */
function clock(hour: string, minute: string | undefined, half: string): string | null {
  const h = Number(hour);
  if (h < 1 || h > 12 || Number(minute ?? 0) > 59) return null;
  const hours = (h % 12) + (half === 'p' ? 12 : 0);
  return `${String(hours).padStart(2, '0')}:${minute ?? '00'}`;
}

export const readStartTime: SetupReader = (lines, i) => {
  const match =
    /(?:report\s+(?:to|for)\s+work|office\s+(?:hours|starts?)|start(?:ing)?\s+time|working\s+hours\s+(?:are\s+)?from)\D{0,50}?(\d{1,2})(?::(\d{2}))?\s*([ap])\.?m/.exec(
      `${lines[i] ?? ''} ${lines[i + 1] ?? ''}`,
    );
  if (!match || match.index >= (lines[i] ?? '').length) return null;
  return clock(match[1]!, match[2], match[3]!);
};

/** Hours from start to end of a day. Only a rule that says breaks are inside it can be used. */
export const readHoursWithBreaks: SetupReader = (lines, i) => {
  const line = lines[i] ?? '';
  const match = /at\s+least\s+(\d{1,2})\s+hours/.exec(line);
  if (!match || !/includ\w*[^.]*break/.test(`${line} ${lines[i + 1] ?? ''}`)) return null;
  const hours = Number(match[1]);
  return hours >= 4 && hours <= 14 ? hours : null;
};

export const readLunchMinutes = number(/(\d{1,3})[- ]min(?:ute)?s?\s+lunch/, 5, 180);

export const readShortBreakMinutes: SetupReader = (lines, i) => {
  const match = /\b(\d|two|three)\s+(\d{1,2})[- ]min(?:ute)?s?\s+(?:tea\s+|short\s+)?breaks/.exec(
    lines[i] ?? '',
  );
  if (!match) return null;
  const count = { two: 2, three: 3 }[match[1]!] ?? Number(match[1]);
  return count * Number(match[2]);
};

export const readSaturdays: SetupReader = (lines, i) => {
  const line = lines[i] ?? '';
  if (!/saturday/.test(line) || /open\s+on|compensat|instead/.test(line)) return null;
  if (!/\boff\b|holiday|sunday|leave/.test(`${lines[i - 1] ?? ''} ${line}`)) return null;
  if (/(?:2nd|second)\s*(?:and|&|,)\s*(?:4th|fourth)\s+saturday/.test(line)) return '2nd_4th_off';
  if (/(?:1st|first)\s*(?:and|&|,)\s*(?:3rd|third)\s+saturday/.test(line)) return '1st_3rd_off';
  if (/all\s+saturdays|every\s+saturday|saturdays?\s+and\s+sundays?/.test(line)) return 'all_off';
  return null;
};

const GRACE =
  /(?:grace|\blate\b)[^.]{0,80}?(?:up\s+to|no\s+more\s+than|within|of|is)?\s*(\d{1,3})\s*min/;

export const readGraceMinutes: SetupReader = (lines, i) => {
  const line = lines[i] ?? '';
  // "Late by 30 minutes" starts a deduction, it does not allow anything.
  if (/late\s+by|deduct|further|more\s+than\s+\d+\s+times|early/.test(line)) return null;
  if (!/grace|allow|permit|no\s+more\s+than|up\s+to/.test(line)) return null;
  return number(GRACE, 1, 120)([line], 0);
};

export const readGraceTimesPerMonth: SetupReader = (lines, i) => {
  const line = lines[i] ?? '';
  if (/more\s+than\s+\d+\s+times|early/.test(line)) return null;
  return number(
    /(?:grace|\blate\b)[^.]{0,60}?(\d{1,2})\s+times\s+(?:a|per|in\s+a)\s+month/,
    1,
    31,
  )([line], 0);
};

/** "Late by 30 minutes to 1 hour: one hour's salary", with the pay on the next table cell. */
export const readLateHourlyDeduction: SetupReader = (lines, i) => {
  const rule = /late\s+by\s+(\d{1,2})\s+min\w*\W*(?:to\s+|and\s+)?(\d)\s+hours?/.exec(
    lines[i] ?? '',
  );
  if (!rule) return null;
  const near = lines.slice(i, i + 5).join(' ');
  if (!/deduction\s+of\s+(?:one|1)\s+hour\S*\s+(?:salary|pay|wage)/.test(near)) return null;
  const repeats = /each\s+(?:further|additional)\s+(?:half[- ]hour|30\s+min)/.test(near);
  return {
    afterMinutes: Number(rule[1]),
    firstUpToMinutes: Number(rule[2]) * 60,
    firstHours: 1,
    ...(repeats ? { stepMinutes: 30, stepHours: 1 } : {}),
  };
};

/** "Late more than 4 times in a month: half a day's salary"; the fifth time is the first over. */
export const readLateCountDeduction: SetupReader = (lines, i) => {
  const line = lines[i] ?? '';
  const match = /late\s+more\s+than\s+(\d{1,2})\s+times/.exec(line);
  if (!match) return null;
  const near = `${line} ${lines[i + 1] ?? ''}`;
  const days = /half[\s-]+(?:a\s+)?day/.test(near)
    ? 0.5
    : /(?:one|1|full)\s+day/.test(near)
      ? 1
      : 0;
  return days > 0 ? { times: Number(match[1]) + 1, days } : null;
};

export const readEarlyDeparture: SetupReader = (lines, i) => {
  const match =
    /up\s+to\s+(\d{1,2})\s+(hour|min)\w*\s+early\W+(?:(once|twice)|(\d)\s+times?)\s+(?:a|per)\s+month/.exec(
      lines[i] ?? '',
    );
  if (!match) return null;
  return {
    minutes: Number(match[1]) * (match[2] === 'hour' ? 60 : 1),
    times: match[3] ? (match[3] === 'once' ? 1 : 2) : Number(match[4]),
  };
};

/** Days of one kind of leave a year. */
export function readLeaveDays(name: string): SetupReader {
  const pattern = new RegExp(
    `\\b${name}\\s+leaves?\\b[^.]{0,30}?(\\d{1,3})\\s+(?:working\\s+)?days?\\s+(?:in\\s+a|a|per|every)\\s+(?:calendar\\s+|financial\\s+)?year`,
  );
  return number(pattern, 1, 365, true);
}

export const readLeaveYear: SetupReader = (lines, i) => {
  const line = lines[i] ?? '';
  if (!/leave/.test(line)) return null;
  if (/calendar\s+year/.test(line)) return 'calendar_year';
  return /financial\s+year/.test(line) ? 'financial_year' : null;
};

/** False when the annual leave row or sentence says it starts after probation. */
export const readLeaveInProbation: SetupReader = (lines, i) => {
  const line = lines[i] ?? '';
  if (!/\b(?:annual|earned|privilege)\s+leave\b/.test(line)) return null;
  // A table row continues in the next cell; prose does not.
  const next = /year$/.test(line) ? ` ${lines[i + 1] ?? ''}` : '';
  return /(?:after|(?:from\s+the\s+)?end\s+of)\s+(?:the\s+)?probation/.test(line + next)
    ? false
    : null;
};

export const readCarryForward = number(
  /carr(?:y|ied)\s*(?:-|\s)?forward[^.]{0,60}?(\d{1,3})\s+days?/,
  0,
  365,
);

export const readCertificateDays: SetupReader = (lines, i) => {
  const value = readPolicySettings('leave', lines[i] ?? '').find(
    (c) => c.key === 'requireAttachmentAfterDays',
  )?.value;
  return value ?? null;
};

export const readCompOffDays: SetupReader = (lines, i) => {
  const line = lines[i] ?? '';
  const about = /comp(?:ensatory)?[\s-]*off/;
  if (!about.test(line) && !about.test(lines[i - 1] ?? '')) return null;
  return number(/within\s+(\d{1,3})\s+days?/, 1, 365)([line], 0);
};

export const readProbationDays: SetupReader = (lines, i) =>
  findProbationLength(lines[i] ?? '')?.days ?? null;

export const readNoticeDays: SetupReader = (lines, i) => {
  const line = lines[i] ?? '';
  // "Notice period (after confirmation)" may have its value in the next table cell.
  const cell = /^\d{1,3}\s+(?:days?|months?)$/.test(lines[i + 1] ?? '') ? ` ${lines[i + 1]}` : '';
  return findNoticeLength(line + cell)?.days ?? null;
};

export const readNoticeBuyout: SetupReader = (lines, i) =>
  readPolicySettings('workforce', lines[i] ?? '').find((c) => c.key === 'allowNoticeBuyout')
    ?.value ?? null;

export function readHiringSetting(key: string): SetupReader {
  return (lines, i) =>
    readPolicySettings('hiring', lines[i] ?? '').find((c) => c.key === key)?.value ?? null;
}

export function readAttendanceSetting(key: string): SetupReader {
  return (lines, i) =>
    readPolicySettings('attendance', lines[i] ?? '').find((c) => c.key === key)?.value ?? null;
}
