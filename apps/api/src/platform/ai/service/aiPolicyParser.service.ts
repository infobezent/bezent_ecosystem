import { ValidationError } from '../../../app/errors/AppError.js';
import { readPolicyPdfText } from './aiPolicyPdfText.js';

export type PolicyTargetModule = 'hiring' | 'leave' | 'attendance' | 'workforce';

export interface PolicySettingChange {
  key: string;
  label: string;
  value: string | number | boolean;
  reason: string;
}

export interface PolicyModuleProposal {
  module: PolicyTargetModule;
  moduleLabel: string;
  summary: string;
  changes: PolicySettingChange[];
}

export interface PolicyParseResult {
  module: PolicyTargetModule;
  moduleLabel: string;
  summary: string;
  source: 'local';
  changes: PolicySettingChange[];
  modules?: PolicyModuleProposal[];
}

const MODULE_LABELS: Record<PolicyTargetModule, string> = {
  hiring: 'Hiring & ATS Settings',
  leave: 'Leave Settings',
  attendance: 'Attendance Settings',
  workforce: 'Workforce Settings',
};

function detectModule(text: string, hint?: string): PolicyTargetModule {
  if (hint === 'hiring' || hint === 'leave' || hint === 'attendance' || hint === 'workforce') {
    return hint;
  }
  const lower = text.toLowerCase();
  const scores: Record<PolicyTargetModule, number> = {
    hiring: 0,
    leave: 0,
    attendance: 0,
    workforce: 0,
  };
  for (const kw of [
    'recruit',
    'hiring',
    'offer',
    'interview',
    'candidate',
    'requisition',
    'talent pool',
    'assessment',
  ]) {
    if (lower.includes(kw)) scores.hiring += 2;
  }
  for (const kw of [
    'leave',
    'pto',
    'vacation',
    'sick',
    'carry forward',
    'encashment',
    'half-day',
  ]) {
    if (lower.includes(kw)) scores.leave += 2;
  }
  for (const kw of [
    'attendance',
    'grace',
    'punch',
    'shift',
    'late',
    'regularization',
    'overtime',
  ]) {
    if (lower.includes(kw)) scores.attendance += 2;
  }
  for (const kw of [
    'employee id',
    'probation',
    'onboarding',
    'offboarding',
    'workforce',
    'clearance',
  ]) {
    if (lower.includes(kw)) scores.workforce += 2;
  }
  return (
    (Object.entries(scores).sort((a, b) => b[1] - a[1])[0]?.[0] as PolicyTargetModule) ?? 'hiring'
  );
}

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
function writeNumbersAsDigits(text: string): string {
  return text.replace(
    new RegExp(
      `\\b(${NUMBER_WORDS.join('|')})\\b(?:\\s*\\(\\d+\\))?(?=\\s+(?:days?|months?|hours?|minutes?)\\b)`,
      'g',
    ),
    (_all, word: string) => String(NUMBER_WORDS.indexOf(word) + 1),
  );
}

interface PolicyDuration {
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
function findProbationLength(text: string): PolicyDuration | null {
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
function findNoticeLength(text: string): PolicyDuration | null {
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

function readSettings(module: PolicyTargetModule, text: string): PolicySettingChange[] {
  const changes: PolicySettingChange[] = [];
  const lower = writeNumbersAsDigits(text.toLowerCase());
  const sentences = lower.split(/[.\n]/);

  const matchNumber = (patterns: RegExp[], source = lower): number | null => {
    for (const rx of patterns) {
      const m = source.match(rx);
      if (m && m[1]) {
        const val = Number(m[1]);
        if (Number.isFinite(val)) return Math.round(val);
      }
    }
    return null;
  };

  if (module === 'hiring') {
    const reqSla = matchNumber([/(?:requisition|hiring|vacancy)[^.\n]{0,40}?(\d{1,3})\s*days?/i]);
    if (reqSla !== null) {
      changes.push({
        key: 'requisitionSlaDays',
        label: 'Requisition SLA (Days)',
        value: Math.min(365, Math.max(1, reqSla)),
        reason: `Detected ${reqSla} days requisition SLA in policy text`,
      });
    }
    const feedbackHours = matchNumber([
      /(?:feedback|scorecard|evaluation)[^.\n]{0,40}?(\d{1,3})\s*(?:hours?|hrs?)/i,
    ]);
    if (feedbackHours !== null) {
      changes.push({
        key: 'interviewFeedbackSlaHours',
        label: 'Interview Feedback SLA (Hours)',
        value: Math.min(240, Math.max(1, feedbackHours)),
        reason: `Detected ${feedbackHours} hours interview feedback SLA`,
      });
    }
    const offerDays = matchNumber([
      /offer[^.\n]{0,40}?(?:valid|validity|expire|expires|accept)[^.\n]{0,20}?(\d{1,2})\s*days?/i,
    ]);
    if (offerDays !== null) {
      changes.push({
        key: 'offerValidityDays',
        label: 'Offer Validity (Days)',
        value: Math.min(90, Math.max(1, offerDays)),
        reason: `Detected ${offerDays} days offer validity window`,
      });
    }
    // The pass score applies to every candidate, so a mark set only for trainees is left out.
    const generalText = sentences
      .filter((sentence) => !/\b(?:trainees?|interns?|freshers?)\b/.test(sentence))
      .join('\n');
    const passPct = matchNumber(
      [
        /pass(?:ing)?\s+(?:score|mark|percentage)[^.\n]{0,30}?(\d{1,3})\s*%/i,
        /assessment[^.\n]{0,30}?(?:pass|minimum|at\s+least)[^.\n]{0,20}?(\d{1,3})\s*%/i,
      ],
      generalText,
    );
    if (passPct !== null) {
      changes.push({
        key: 'assessmentPassScorePct',
        label: 'Assessment Pass Score (%)',
        value: Math.min(100, Math.max(1, passPct)),
        reason: `Detected ${passPct}% assessment pass threshold`,
      });
    }
    const consentMonths = matchNumber([
      /(?:consent|retention|dpdp|gdpr)[^.\n]{0,40}?(\d{1,2})\s*months?/i,
    ]);
    if (consentMonths !== null) {
      changes.push({
        key: 'talentPoolConsentMonths',
        label: 'DPDP Consent Retention (Months)',
        value: Math.min(60, Math.max(1, consentMonths)),
        reason: `Detected ${consentMonths} months consent retention`,
      });
    }
    const cooldownDays = matchNumber([
      /(?:cooldown|cooling[- ]off|re[- ]?apply|reapplication)[^.\n]{0,40}?(\d{1,3})\s*days?/i,
    ]);
    if (cooldownDays !== null) {
      changes.push({
        key: 'reapplicationCooldownDays',
        label: 'Re-application Cooldown (Days)',
        value: Math.min(365, Math.max(0, cooldownDays)),
        reason: `Detected ${cooldownDays} days re-application cooldown`,
      });
    }
  } else if (module === 'leave') {
    const carry = matchNumber([/carry\s*forward[^.\n]{0,35}?(\d{1,3})\s*days?/i]);
    if (carry !== null) {
      changes.push({
        key: 'maxCarryForwardDays',
        label: 'Max Carry Forward (Days)',
        value: Math.min(365, Math.max(0, carry)),
        reason: `Detected ${carry} days carry forward limit`,
      });
    }
    const notice = matchNumber([
      /(?:advance|prior)\s*notice[^.\n]{0,35}?(\d{1,2})\s*days?/i,
      /(\d{1,2})\s*(?:working\s+|calendar\s+)?days?['’]?\s*(?:in\s+advance|(?:of\s+)?(?:advance|prior)\s+notice)/i,
    ]);
    if (notice !== null) {
      changes.push({
        key: 'minAdvanceNoticeDays',
        label: 'Minimum Advance Notice (Days)',
        value: Math.min(90, Math.max(0, notice)),
        reason: `Detected ${notice} days advance notice rule`,
      });
    }
    // "after 3 days" or "for more than 3 consecutive days", on either side of "medical certificate".
    const certificate = matchNumber([
      /(?:medical|doctor['’]?s)\s+(?:certificate|note)[^.\n]{0,60}?(?:after|beyond|more\s+than|exceed(?:s|ing)?|over)\s+(\d{1,2})\s*(?:consecutive\s+)?days?/i,
      /(?:after|beyond|more\s+than|exceed(?:s|ing)?|over)\s+(\d{1,2})\s*(?:consecutive\s+)?days?[^.\n]{0,60}?(?:medical|doctor['’]?s)\s+(?:certificate|note)/i,
    ]);
    if (certificate !== null) {
      changes.push({
        key: 'requireAttachmentAfterDays',
        label: 'Medical Certificate Required After (Days)',
        value: Math.min(60, Math.max(1, certificate)),
        reason: `Detected a medical certificate rule after ${certificate} days`,
      });
    }
    // Only a plain "is (not) allowed" statement is read; anything vaguer is left for the admin.
    const allowance = (subject: string): boolean | null => {
      const m = lower.match(
        new RegExp(`${subject}[^.\\n]{0,30}?\\b(?:is|are)\\s+(not\\s+)?(?:allowed|permitted)`, 'i'),
      );
      return m ? !m[1] : null;
    };
    const halfDay = allowance('half[- ]?days?\\s+leaves?');
    if (halfDay !== null) {
      changes.push({
        key: 'allowHalfDayLeave',
        label: 'Allow Half-Day Leave',
        value: halfDay,
        reason: `Detected that half-day leave is ${halfDay ? 'allowed' : 'not allowed'}`,
      });
    }
    const negative = allowance('negative\\s+(?:leave\\s+)?balances?');
    if (negative !== null) {
      changes.push({
        key: 'allowNegativeBalance',
        label: 'Allow Negative Leave Balance',
        value: negative,
        reason: `Detected that a negative balance is ${negative ? 'allowed' : 'not allowed'}`,
      });
    }
  } else if (module === 'attendance') {
    const grace = matchNumber([
      /grace(?:\s*period)?[^.\n]{0,60}?(\d{1,3})\s*(?:min|mins|minutes?)/i,
      /\blate\b[^.\n]{0,80}?(?:up\s+to|no\s+more\s+than)\s+(\d{1,3})\s*(?:min|mins|minutes?)/i,
    ]);
    // A monthly limit on the grace is a separate setting, so the admin is told about it.
    const graceLimit = matchNumber([
      /(?:\blate\b|grace)[^.\n]{0,40}?(\d{1,2})\s*times\s+(?:a|per)\s+month/i,
    ]);
    if (grace !== null) {
      changes.push({
        key: 'gracePeriodMinutes',
        label: 'Late Grace Period (Minutes)',
        value: Math.min(180, Math.max(0, grace)),
        reason:
          graceLimit !== null
            ? `Detected ${grace} minutes late grace, only ${graceLimit} times a month. Set that limit in Attendance settings.`
            : `Detected ${grace} minutes late grace period`,
      });
    }
    const fullDay = matchNumber([
      /(?:log\s*at\s*least|working\s*hours?[^.\n]{0,40}?at\s*least|full[- ]day[^.\n]{0,30}?)(\d{1,2})\s*hours?/i,
    ]);
    if (fullDay !== null) {
      changes.push({
        key: 'fullDayThresholdHours',
        label: 'Full-Day Threshold (Hours)',
        value: Math.min(24, Math.max(1, fullDay)),
        reason: `Detected ${fullDay} hours daily working threshold`,
      });
    }
    const halfDay = matchNumber([/half[- ]day[^.\n]{0,35}?(\d{1,2})\s*hours?/i]);
    if (halfDay !== null) {
      changes.push({
        key: 'halfDayThresholdHours',
        label: 'Half-Day Threshold (Hours)',
        value: Math.min(24, Math.max(1, halfDay)),
        reason: `Detected ${halfDay} hours half-day working threshold`,
      });
    }
    const regDays = matchNumber([/regulariz(?:e|ation|ed)[^.\n]{0,40}?(\d{1,2})\s*days?/i]);
    if (regDays !== null) {
      changes.push({
        key: 'regularizationWindowDays',
        label: 'Regularization Window (Days)',
        value: Math.min(90, Math.max(1, regDays)),
        reason: `Detected ${regDays} days regularization window`,
      });
    }
    const regularization = sentences.find((sentence) =>
      /(?:attendance|punch|check-?in|clock)[^.\n]{0,60}regulari[sz](?:e|ed|ation)\b/.test(sentence),
    );
    if (regularization && !/\bnot\b|\bno\b/.test(regularization)) {
      changes.push({
        key: 'autoRegularizeEnabled',
        label: 'Allow Attendance Regularization',
        value: true,
        reason: 'Policy lets employees regularise attendance',
      });
    }
  } else if (module === 'workforce') {
    const prefixMatch = text.match(/prefix[^.\n]{0,20}?['"`]?([A-Z]{2,8}-)['"`]?/);
    if (prefixMatch && prefixMatch[1]) {
      changes.push({
        key: 'idPrefix',
        label: 'Employee ID Prefix',
        value: prefixMatch[1],
        reason: `Detected employee ID prefix "${prefixMatch[1]}"`,
      });
    }
    const probation = findProbationLength(lower);
    if (probation !== null) {
      changes.push({
        key: 'defaultProbationDays',
        label: 'Probation Period (Days)',
        value: Math.min(365, Math.max(1, probation.days)),
        reason: `Detected ${probation.wording} probation period`,
      });
    }
    const notice = findNoticeLength(lower);
    if (notice !== null) {
      changes.push({
        key: 'confirmedNoticeDays',
        label: 'Notice Period (Days)',
        value: Math.min(365, Math.max(0, notice.days)),
        reason: `Detected ${notice.wording} notice period`,
      });
    }
    const buyout = sentences.find((sentence) => /salary\s+in\s+lieu\s+of\s+notice/.test(sentence));
    if (buyout && !/\bnot\b|\bno\b/.test(buyout)) {
      changes.push({
        key: 'allowNoticeBuyout',
        label: 'Allow Notice Buyout (Salary in Lieu)',
        value: true,
        reason: 'Policy allows salary in lieu of notice',
      });
    }
  }

  return changes;
}

/**
 * Reads candidate settings from a company policy. The document is read on this
 * server only and is never sent to an external model (ADR-032).
 */
export class AiPolicyParserService {
  parsePolicy(input: {
    policyText: string;
    fileBase64?: string;
    targetModule?: string;
  }): PolicyParseResult {
    const text = input.fileBase64 ? readPolicyPdfText(input.fileBase64) : input.policyText;
    if (!text) {
      throw new ValidationError('Validation failed', {
        policyText:
          'The text in this PDF could not be read. It may be a scan or a protected file. Try a text file.',
      });
    }
    const module = detectModule(text, input.targetModule);

    const modules: PolicyModuleProposal[] = [];
    const modsToCheck: readonly PolicyTargetModule[] = input.targetModule
      ? [module]
      : ['attendance', 'workforce', 'leave', 'hiring'];
    for (const candidateMod of modsToCheck) {
      const candidateChanges = readSettings(candidateMod, text);
      if (candidateChanges.length > 0) {
        modules.push({
          module: candidateMod,
          moduleLabel: MODULE_LABELS[candidateMod],
          summary: `Extracted ${candidateChanges.length} setting(s) for ${MODULE_LABELS[candidateMod]}.`,
          changes: candidateChanges,
        });
      }
    }
    const primary = modules[0];
    return {
      module: primary?.module ?? module,
      moduleLabel: primary?.moduleLabel ?? MODULE_LABELS[module],
      summary:
        modules.length > 0
          ? `Extracted settings across ${modules.length} module(s).`
          : `No matching numeric/rule settings found. Try including specific days, hours, or percentages.`,
      source: 'local',
      changes: primary?.changes ?? [],
      modules,
    };
  }
}

export const aiPolicyParserService = new AiPolicyParserService();
