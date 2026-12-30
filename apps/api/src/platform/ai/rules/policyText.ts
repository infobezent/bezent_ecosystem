const NUMBER_WORDS = [
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
];

/** "three months" and "three (3) months" both become "3 months". */
export function writeNumbersAsDigits(text: string): string {
  return text.replace(
    new RegExp(
      `\\b(${NUMBER_WORDS.join('|')})\\b(?:\\s*\\(\\d+\\))?(?=\\s+(?:days?|months?|hours?|minutes?)\\b)`,
      'g',
    ),
    (_all, word: string) => String(NUMBER_WORDS.indexOf(word) + 1),
  );
}

export interface PolicyDuration {
  days: number;
  wording: string;
}

/** The first length in days or months that `pattern` finds and `accepts` agrees is about the rule. */
function findDuration(
  text: string,
  pattern: RegExp,
  accepts: (sentenceBefore: string, between: string) => boolean,
): PolicyDuration | null {
  for (const m of text.matchAll(pattern)) {
    const { between = '', amount, unit } = m.groups ?? {};
    const before =
      text
        .slice(Math.max(0, m.index - 300), m.index)
        .split(/[.\n]/)
        .pop() ?? '';
    if (!accepts(before, between)) continue;
    const count = Number(amount);
    const isMonths = unit === 'month';
    const days = isMonths ? count * 30 : count;
    return { days, wording: isMonths ? `${count} months (${days} days)` : `${days} days` };
  }
  return null;
}

const DURATION = '(?<amount>\\d{1,3})\\s*(?<unit>day|month)s?\\b';

/** How long probation lasts, and not a leave, review or notice rule that mentions probation. */
export function findProbationLength(text: string): PolicyDuration | null {
  return (
    findDuration(
      text,
      new RegExp(`\\bprobation(?:ary)?(?<between>[^.\\n]{0,40}?)${DURATION}`, 'g'),
      (before, between) =>
        !/\b(?:after|during|end\s+of)\s+(?:the\s+)?$/.test(before) &&
        !/leave|notice|review|apprais|exten|after|within|before|end/.test(between),
    ) ??
    findDuration(
      text,
      /\bfinal\s+(?:probation\s+)?(?:review|appraisal)(?<between>[^.\n]{0,30}?)(?<amount>\d{1,3})(?:st|nd|rd|th)\s+(?<unit>day)\b/g,
      () => true,
    )
  );
}

/** Notice after confirmation. A shorter notice during probation is a different setting. */
export function findNoticeLength(text: string): PolicyDuration | null {
  const isConfirmedNotice = (before: string, between: string) =>
    !(/probation/.test(before) && !/confirm/.test(before)) &&
    !/probation|leave|within|prior|exten/.test(between);
  return (
    findDuration(
      text,
      new RegExp(`\\bnotice\\s*period(?<between>[^.\\n]{0,40}?)${DURATION}`, 'g'),
      isConfirmedNotice,
    ) ??
    findDuration(
      text,
      new RegExp(
        `\\b(?:giving|give|serve|with)\\s+(?<between>)${DURATION}['’]?\\s+(?:written\\s+)?notice\\b`,
        'g',
      ),
      (before, between) => isConfirmedNotice(before, between) && !/leave/.test(before),
    )
  );
}
