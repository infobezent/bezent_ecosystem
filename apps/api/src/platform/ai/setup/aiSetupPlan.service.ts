import { ValidationError } from '../../../app/errors/AppError.js';
import { writeNumbersAsDigits } from '../rules/policyText.js';
import { canOpenAction } from '../service/aiAssistant.service.js';
import { readPolicyPdfText } from '../service/aiPolicyPdfText.js';
import type { AiCallerScope } from '../types/ai.types.js';
import {
  getSetupCatalog,
  type SetupAnswer,
  type SetupCatalog,
  type SetupGroup,
  type SetupScope,
  type SetupSetting,
  type SetupValue,
} from './aiSetup.js';

export interface PolicyFileInput {
  name: string;
  text?: string;
  fileBase64?: string;
}

/** Where a value came from, so a person can check it. */
export interface PlanSource {
  file: string;
  quote: string;
}

export interface PlanChoice {
  value: SetupValue;
  text: string;
  sources: PlanSource[];
}

export interface PlanLine extends PlanChoice {
  settingId: string;
  label: string;
  currentText: string;
  /** The company already uses this value. */
  alreadySet: boolean;
  affectsPay: boolean;
}

export interface PlanQuestion {
  settingId: string;
  label: string;
  text: string;
  reason: 'missing' | 'files_disagree';
  options: PlanChoice[];
  /** Set when the answer is typed in instead of chosen. */
  answer?: SetupAnswer;
  currentText: string;
  affectsPay: boolean;
}

export interface PlanGroup {
  id: string;
  label: string;
  pagePath: string;
  applies: SetupGroup['applies'];
  /** What changes, when the company has more than one, such as its shifts. */
  target: string | null;
  /** The values in use when the plan was made. */
  current: Record<string, SetupValue | null>;
  lines: PlanLine[];
  questions: PlanQuestion[];
  /** Set when the current values could not be read; the group is then left out of the plan. */
  failed: boolean;
}

export interface SetupPlan {
  files: { name: string; readable: boolean }[];
  groups: PlanGroup[];
  /** Groups the caller may not change. */
  notPermitted: string[];
  unsupported: { label: string; source: PlanSource }[];
}

const MAX_LINES_PER_FILE = 10_000;
const MAX_LINE_LENGTH = 600;
const MAX_QUOTE_LENGTH = 240;
/** Enough to show where a value comes from without repeating every mention. */
const MAX_SOURCES = 3;

interface PolicyLines {
  file: string;
  /** As written, for quoting. */
  original: string[];
  /** Lower case with digits, for reading. */
  normalized: string[];
}

/** Splits at line ends and full stops, but not inside "1.5" or "11.2 Working hours". */
export function splitPolicyLines(file: string, text: string): PolicyLines {
  const original = text
    .split(/[\r\n]+|(?<=[a-z)%][.;])\s+(?=[A-Z(])/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, MAX_LINES_PER_FILE)
    .map((line) => line.slice(0, MAX_LINE_LENGTH));
  return {
    file,
    original,
    normalized: original.map((line) => writeNumbersAsDigits(line.toLowerCase())),
  };
}

export function describeSetupValue(
  setting: SetupSetting,
  value: SetupValue | null | undefined,
): string {
  if (value === null || value === undefined || value === '') return 'Not set';
  if (setting.describe) return setting.describe(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

/** Key order does not matter, so a stored value and a found one compare equal. */
function valueKey(value: SetupValue | null | undefined): string {
  if (value === null || value === undefined) return '';
  return typeof value === 'object'
    ? JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
    : `${typeof value}:${String(value)}`;
}

export const sameSetupValue = (
  a: SetupValue | null | undefined,
  b: SetupValue | null | undefined,
): boolean => valueKey(a) === valueKey(b);

/** The groups a person may change. */
export function permittedGroups(
  caller: AiCallerScope,
  groups: readonly SetupGroup[],
): SetupGroup[] {
  return groups.filter((g) =>
    canOpenAction(caller, {
      id: g.id,
      label: g.label,
      path: g.pagePath,
      workspace: 'hrms',
      anyPermission: [...g.anyPermission],
    }),
  );
}

/** The line a value came from. A table label means little without the cell after it. */
function quote(lines: readonly string[], index: number): string {
  const line = lines[index] ?? '';
  const next = lines[index + 1];
  const isLabel = line.length < 60 && !/[.;:]$/.test(line);
  const nextIsSection = /^\d+(?:\.\d+)*\.?\s+[A-Z]/.test(next ?? '');
  const text = isLabel && next && !nextIsSection ? `${line} | ${next}` : line;
  return text.length > MAX_QUOTE_LENGTH ? `${text.slice(0, MAX_QUOTE_LENGTH - 1)}…` : text;
}

/** Every different value the files give for one setting, most mentioned first. */
function findChoices(setting: SetupSetting, files: readonly PolicyLines[]): PlanChoice[] {
  const found = new Map<string, PlanChoice & { mentions: number }>();
  if (!setting.read) return [];
  for (const { file, original, normalized } of files) {
    for (let i = 0; i < normalized.length; i++) {
      const value = setting.read(normalized, i);
      if (value === null) continue;
      const key = valueKey(value);
      const choice = found.get(key) ?? {
        value,
        text: describeSetupValue(setting, value),
        sources: [],
        mentions: 0,
      };
      choice.mentions++;
      // One quote per file: the same rule is often repeated in a summary table.
      if (choice.sources.length < MAX_SOURCES && !choice.sources.some((s) => s.file === file)) {
        choice.sources.push({ file, quote: quote(original, i) });
      }
      found.set(key, choice);
    }
  }
  return [...found.values()]
    .sort((a, b) => b.mentions - a.mentions)
    .map(({ value, text, sources }) => ({ value, text, sources }));
}

/** Builds the plan HR reviews (ADR-033 step A). It reads settings and changes none. */
export class AiSetupPlanService {
  constructor(private readonly catalog: () => SetupCatalog = getSetupCatalog) {}

  async buildPlan(
    scope: SetupScope,
    caller: AiCallerScope,
    files: readonly PolicyFileInput[],
    today: string,
  ): Promise<SetupPlan> {
    const readable: PolicyLines[] = [];
    const fileResults = files.map(({ name, text, fileBase64 }) => {
      const content = fileBase64 ? readPolicyPdfText(fileBase64) : text;
      if (content) readable.push(splitPolicyLines(name, content));
      return { name, readable: Boolean(content) };
    });
    if (readable.length === 0) {
      throw new ValidationError('Validation failed', {
        files:
          'None of these files could be read. They may be scans or protected files. Try text files.',
      });
    }

    const { groups, unsupported } = this.catalog();
    const permitted = permittedGroups(caller, groups);
    return {
      files: fileResults,
      groups: await Promise.all(permitted.map((g) => this.planGroup(scope, g, readable, today))),
      notPermitted: groups.filter((g) => !permitted.includes(g)).map((g) => g.label),
      unsupported: unsupported.flatMap(({ label, matches }) => {
        for (const { file, original, normalized } of readable) {
          const index = normalized.findIndex((line) => matches.test(line));
          if (index !== -1) return [{ label, source: { file, quote: quote(original, index) } }];
        }
        return [];
      }),
    };
  }

  private async planGroup(
    scope: SetupScope,
    group: SetupGroup,
    files: readonly PolicyLines[],
    today: string,
  ): Promise<PlanGroup> {
    const plan: PlanGroup = {
      id: group.id,
      label: group.label,
      pagePath: group.pagePath,
      applies: group.applies,
      target: null,
      current: {},
      lines: [],
      questions: [],
      failed: false,
    };
    let current: Awaited<ReturnType<SetupGroup['readCurrent']>>;
    try {
      current = await group.readCurrent(scope, today);
      plan.target = (await group.describeTarget?.(scope)) ?? null;
    } catch {
      return { ...plan, failed: true };
    }

    for (const setting of group.settings) {
      const found = findChoices(setting, files);
      const now = current[setting.id] ?? null;
      plan.current[setting.id] = now;
      const common = {
        settingId: setting.id,
        label: setting.label,
        currentText: describeSetupValue(setting, now),
        affectsPay: setting.affectsPay ?? false,
      };
      if (found.length > 1) {
        plan.questions.push({
          ...common,
          text: 'Your files give different values. Which one is right?',
          reason: 'files_disagree',
          options: found,
        });
      } else if (found[0]) {
        plan.lines.push({
          ...common,
          ...found[0],
          alreadySet: sameSetupValue(now, found[0].value),
        });
      } else if (setting.question) {
        plan.questions.push({
          ...common,
          text: setting.question.text,
          reason: 'missing',
          options: (setting.question.options ?? []).map(({ value, label }) => ({
            value,
            text: label,
            sources: [],
          })),
          ...(setting.question.answer ? { answer: setting.question.answer } : {}),
        });
      }
    }
    return plan;
  }
}

export const aiSetupPlanService = new AiSetupPlanService();
