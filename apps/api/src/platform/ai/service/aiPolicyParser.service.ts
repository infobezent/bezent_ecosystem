import { inflateSync } from 'node:zlib';
import { ValidationError } from '../../../app/errors/AppError.js';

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

function readSettings(module: PolicyTargetModule, text: string): PolicySettingChange[] {
  const changes: PolicySettingChange[] = [];
  const lower = text.toLowerCase();

  const matchNumber = (patterns: RegExp[]): number | null => {
    for (const rx of patterns) {
      const m = lower.match(rx);
      if (m && m[1]) {
        const val = Number(m[1]);
        if (Number.isFinite(val)) return Math.round(val);
      }
    }
    return null;
  };

  if (module === 'hiring') {
    const reqSla = matchNumber([
      /(?:requisition|hiring|role|position)[^.\n]{0,40}?(\d{1,3})\s*days?/i,
      /sla[^.\n]{0,25}?(\d{1,3})\s*days?/i,
    ]);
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
    const passPct = matchNumber([/(?:pass|passing|minimum)[^.\n]{0,30}?(\d{1,3})\s*%/i]);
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
      /(?:late\s*arrival|no\s*more\s*than)[^.\n]{0,40}?(\d{1,3})\s*(?:min|mins|minutes?)/i,
    ]);
    if (grace !== null) {
      changes.push({
        key: 'gracePeriodMinutes',
        label: 'Late Grace Period (Minutes)',
        value: Math.min(180, Math.max(0, grace)),
        reason: `Detected ${grace} minutes late grace period`,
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
    if (/regularis(?:e|ed|ation)|regulariz(?:e|ed|ation)/i.test(lower)) {
      changes.push({
        key: 'autoRegularizeEnabled',
        label: 'Allow Attendance Regularization',
        value: true,
        reason: 'Policy mentions attendance regularisation',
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
    const probMonths = matchNumber([/probation[^.\n]{0,40}?(\d{1,2})\s*months?/i]);
    const probDays = matchNumber([
      /(?:final\s*(?:review|appraisal)|probation)[^.\n]{0,40}?(\d{1,3})(?:th|st|nd|rd)?\s*days?/i,
    ]);
    if (probDays !== null || probMonths !== null) {
      const days = probDays ?? probMonths! * 30;
      changes.push({
        key: 'defaultProbationDays',
        label: 'Probation Period (Days)',
        value: Math.min(365, Math.max(1, days)),
        reason: `Detected ${days} days probation period`,
      });
    }
    const noticeDays = matchNumber([/notice\s*period[^.\n]{0,40}?(\d{1,3})\s*days?/i]);
    const noticeMonths = matchNumber([/notice\s*period[^.\n]{0,40}?(\d{1,2})\s*months?/i]);
    if (noticeDays !== null || noticeMonths !== null) {
      const days = noticeDays ?? noticeMonths! * 30;
      changes.push({
        key: 'confirmedNoticeDays',
        label: 'Notice Period (Days)',
        value: Math.min(365, Math.max(0, days)),
        reason:
          noticeDays !== null
            ? `Detected ${days} days notice period`
            : `Detected ${noticeMonths} months (${days} days) notice period`,
      });
    }
    if (/salary\s+in\s+lieu\s+of\s+notice/i.test(lower)) {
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

function extractTextFromPdfBase64(base64: string): string {
  const buf = Buffer.from(base64, 'base64');
  const raw = buf.toString('latin1');
  const chunks: string[] = [];

  const collectLiterals = (src: string) => {
    for (const m of src.matchAll(/\(([^()\\]{2,200})\)/g)) {
      if (m[1]) chunks.push(m[1]);
    }
  };

  let idx = 0;
  while (idx < raw.length) {
    const start = raw.indexOf('stream', idx);
    if (start === -1) break;
    const afterStart = start + 6;
    const nl =
      raw[afterStart] === '\r' && raw[afterStart + 1] === '\n'
        ? afterStart + 2
        : raw[afterStart] === '\n' || raw[afterStart] === '\r'
          ? afterStart + 1
          : afterStart;
    const end = raw.indexOf('endstream', nl);
    if (end === -1) break;
    const streamSlice = buf.subarray(nl, end);
    try {
      const inflated = inflateSync(streamSlice).toString('latin1');
      collectLiterals(inflated);
    } catch {
      // Not a zlib-compressed stream or partial stream; try raw literals
      collectLiterals(streamSlice.toString('latin1'));
    }
    idx = end + 9;
  }

  if (chunks.length === 0) {
    collectLiterals(raw);
  }
  return chunks.join(' ').replace(/\s+/g, ' ').trim();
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
    const text = input.fileBase64 ? extractTextFromPdfBase64(input.fileBase64) : input.policyText;
    if (!text) {
      throw new ValidationError('Validation failed', {
        policyText: 'No text could be read from this PDF. It may be a scan. Try a text file.',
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
