import {
  AppError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../app/errors/AppError.js';
import { auditService, type AuditService } from '../../audit/service/audit.service.js';
import {
  aiSetupPlansRepository,
  type AiSetupPlansRepository,
  type PlanOwner,
  type SetupPlanStatus,
} from '../repository/aiSetupPlans.repository.js';
import type { AiCallerScope } from '../types/ai.types.js';
import {
  getSetupCatalog,
  type SetupActor,
  type SetupAnswer,
  type SetupCatalog,
  type SetupGroup,
  type SetupValue,
} from './aiSetup.js';
import {
  aiSetupPlanService,
  describeSetupValue,
  permittedGroups,
  sameSetupValue,
  type AiSetupPlanService,
  type PlanQuestion,
  type PolicyFileInput,
  type SetupPlan,
} from './aiSetupPlan.service.js';

export interface ApplySettingResult {
  settingId: string;
  label: string;
  value: SetupValue;
  text: string;
  /** What the approved value replaces; an undo puts it back. */
  oldValue: SetupValue | null;
  oldText: string;
  /**
   * `changed`: somebody changed it after the plan was made, so it was not saved.
   * `kept`: changed since it was applied, so an undo left it alone.
   */
  status: 'waiting' | 'saved' | 'changed' | 'failed' | 'undone' | 'kept';
}

export interface ApplyGroupResult {
  id: string;
  label: string;
  pagePath: string;
  /** The day a dated policy starts. Null when the change works at once. */
  startDate: string | null;
  settings: ApplySettingResult[];
  /** Why something was not saved or undone. */
  message: string | null;
}

export type PlanAnswer = { option: number } | { value: string | number };

/** Exactly what HR approved (ADR-033 rule 6). */
export interface PlanApproval {
  settingIds: string[];
  answers: Record<string, PlanAnswer>;
  payApproved: boolean;
  startDate: string | null;
}

export interface SetupPlanView extends SetupPlan {
  id: string;
  status: SetupPlanStatus;
  /** Today at the company, the earliest start date. */
  today: string;
  results: ApplyGroupResult[] | null;
}

export interface SetupCaller extends PlanOwner {
  email: string | null;
  access: AiCallerScope;
}

const invalid = (field: string, message: string) =>
  new ValidationError('Validation failed', { [field]: message });

function dateIn(timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

const later = (a: string, b: string) => (a > b ? a : b);

/** A message people can act on. Unexpected errors are logged, not shown. */
function reasonFor(err: unknown, groupId: string): string {
  if (err instanceof AppError && err.statusCode < 500) {
    const details = err instanceof ValidationError ? Object.values(err.details ?? {}) : [];
    return details.length > 0 ? details.join(' ') : err.message;
  }
  console.error(`[AiSetupApplyService] Could not save '${groupId}'.`, err);
  return 'Something went wrong while saving this part. Please try again.';
}

function typedValue(answer: SetupAnswer, value: unknown, label: string): SetupValue {
  if (answer.type === 'time') {
    if (typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return value;
    throw invalid('answers', `${label}: enter a time such as 09:30.`);
  }
  if (
    typeof value === 'number' &&
    value >= answer.min &&
    value <= answer.max &&
    Number.isInteger(value * 2)
  ) {
    return value;
  }
  throw invalid('answers', `${label}: enter a number from ${answer.min} to ${answer.max}.`);
}

/** Applies a plan HR approved, and undoes it (ADR-033 step B). */
export class AiSetupApplyService {
  constructor(
    private readonly planner: AiSetupPlanService = aiSetupPlanService,
    private readonly repo: AiSetupPlansRepository = aiSetupPlansRepository,
    private readonly catalog: () => SetupCatalog = getSetupCatalog,
    private readonly audit: Pick<AuditService, 'logEvent'> = auditService,
  ) {}

  async createPlan(caller: SetupCaller, files: readonly PolicyFileInput[]): Promise<SetupPlanView> {
    const today = await this.today(caller);
    const plan = await this.planner.buildPlan(caller, caller.access, files, today);
    const id = await this.repo.create(caller, plan);
    return { ...plan, id, status: 'ready', today, results: null };
  }

  /** The plan the person approved last, or null. */
  async getLastPlan(caller: SetupCaller): Promise<SetupPlanView | null> {
    const id = await this.repo.findLastApprovedId(caller);
    return id ? this.getPlan(caller, id) : null;
  }

  async getPlan(caller: SetupCaller, id: string): Promise<SetupPlanView> {
    const stored = await this.repo.find(caller, id);
    if (!stored) throw new NotFoundError('This plan was not found.');
    const { plan, status, results } = stored;
    return { ...plan, id, status, today: await this.today(caller), results };
  }

  /** Saves the approved lines in the background; the caller follows with `getPlan`. */
  async approve(caller: SetupCaller, id: string, approval: PlanApproval): Promise<SetupPlanView> {
    const view = await this.getPlan(caller, id);
    if (view.status !== 'ready') throw new ConflictError('This plan was already approved.');
    const results = this.approvedResults(view, approval);
    return this.start(caller, view, 'ready', 'applying', results);
  }

  /**
   * Tries again what was not saved. A setting somebody changed meanwhile is
   * shown with its new value first, so trying again is approving that change.
   */
  async retry(caller: SetupCaller, id: string): Promise<SetupPlanView> {
    const view = await this.getPlan(caller, id);
    const results = (view.results ?? []).map((group) => ({
      ...group,
      message: null,
      settings: group.settings.map((s) =>
        s.status === 'failed' || s.status === 'changed' ? { ...s, status: 'waiting' as const } : s,
      ),
    }));
    if (!results.some((g) => g.settings.some((s) => s.status === 'waiting'))) {
      throw new ConflictError('There is nothing left to save in this plan.');
    }
    return this.start(caller, view, 'applied', 'applying', results);
  }

  async undo(caller: SetupCaller, id: string): Promise<SetupPlanView> {
    const view = await this.getPlan(caller, id);
    const results = (view.results ?? []).map((g) => ({ ...g, message: null }));
    if (!results.some((g) => g.settings.some((s) => s.status === 'saved'))) {
      throw new ConflictError('There is nothing to undo in this plan.');
    }
    return this.start(caller, view, 'applied', 'undoing', results);
  }

  private async today(caller: SetupCaller): Promise<string> {
    return dateIn(await this.repo.companyTimeZone(caller));
  }

  /** The approved values, checked against the stored plan rather than taken from the request. */
  private approvedResults(plan: SetupPlanView, approval: PlanApproval): ApplyGroupResult[] {
    const { settingIds, answers, payApproved, startDate } = approval;
    const chosen = new Set(settingIds);
    const answered = new Map(Object.entries(answers));
    let changesPay = false;
    let needsDate = false;

    const settingsOf = new Map(
      this.catalog().groups.flatMap((g) => g.settings.map((s) => [s.id, s] as const)),
    );
    const results = plan.groups.flatMap((group): ApplyGroupResult[] => {
      const approved = group.lines
        .filter((line) => !line.alreadySet && chosen.delete(line.settingId))
        .map((line) => ({ item: line, value: line.value, text: line.text }));
      for (const question of group.questions) {
        const answer = answered.get(question.settingId);
        if (!answer) continue;
        answered.delete(question.settingId);
        const value = this.answerValue(question, answer);
        const setting = settingsOf.get(question.settingId);
        const text = setting ? describeSetupValue(setting, value) : String(value);
        approved.push({
          item: { ...question, alreadySet: false, value, sources: [] },
          value,
          text,
        });
      }
      if (approved.length === 0) return [];
      changesPay ||= approved.some(({ item }) => item.affectsPay);
      needsDate ||= group.applies === 'from_a_date';
      return [
        {
          id: group.id,
          label: group.label,
          pagePath: group.pagePath,
          startDate: group.applies === 'from_a_date' ? startDate : null,
          settings: approved.map(({ item, value, text }) => ({
            settingId: item.settingId,
            label: item.label,
            value,
            text,
            oldValue: group.current[item.settingId] ?? null,
            oldText: item.currentText,
            status: 'waiting',
          })),
          message: null,
        },
      ];
    });

    if (chosen.size > 0 || answered.size > 0) {
      throw invalid('settingIds', 'This does not match the plan. Attach the policies again.');
    }
    if (results.length === 0) throw invalid('settingIds', 'Choose at least one change to save.');
    if (changesPay && !payApproved) {
      throw invalid('payApproved', 'Confirm the changes that affect pay, or untick them.');
    }
    if (needsDate && (!startDate || startDate < plan.today)) {
      throw invalid('startDate', 'Choose a start date, today or later.');
    }
    return results;
  }

  private answerValue(question: PlanQuestion, answer: PlanAnswer): SetupValue {
    if ('option' in answer) {
      const option = question.options[answer.option];
      if (option) return option.value;
    } else if (question.answer) {
      return typedValue(question.answer, answer.value, question.label);
    }
    throw invalid('answers', `${question.label}: choose one of the answers.`);
  }

  private async start(
    caller: SetupCaller,
    view: SetupPlanView,
    from: 'ready' | 'applied',
    to: 'applying' | 'undoing',
    results: ApplyGroupResult[],
  ): Promise<SetupPlanView> {
    if (!(await this.repo.claim(caller, view.id, from, to, results))) {
      throw new ConflictError('This plan is already being saved.');
    }
    const answer = structuredClone(results);
    void this.run(caller, view.id, to, results, view.today).catch((err: unknown) => {
      // The plan counts as stalled after a while, and can then be tried again.
      console.error(`[AiSetupApplyService] Plan '${view.id}' stopped.`, err);
    });
    return { ...view, status: to, results: answer };
  }

  /** One group after the other: a group that fails does not stop the next (ADR-033 rule 7). */
  private async run(
    caller: SetupCaller,
    planId: string,
    work: 'applying' | 'undoing',
    results: ApplyGroupResult[],
    today: string,
  ): Promise<void> {
    const actor: SetupActor = { userId: caller.userId, email: caller.email };
    const permitted = permittedGroups(caller.access, this.catalog().groups);
    const [step, before] =
      work === 'applying'
        ? ([this.applyGroup, 'waiting'] as const)
        : ([this.undoGroup, 'saved'] as const);
    for (const result of results) {
      if (!result.settings.some((s) => s.status === before)) continue;
      const group = permitted.find((g) => g.id === result.id);
      if (group) {
        await step.call(this, caller, actor, group, result, today);
      } else {
        result.message = 'You do not have permission to change these settings.';
        if (work === 'applying') {
          for (const s of result.settings) if (s.status === 'waiting') s.status = 'failed';
        }
      }
      await this.repo.saveResults(planId, results);
    }
    await this.repo.saveResults(planId, results, 'applied');
    await this.audit.logEvent({
      actorUserId: caller.userId,
      actorEmail: caller.email,
      action: work === 'applying' ? 'ai_setup_plan_applied' : 'ai_setup_plan_undone',
      targetType: 'ai_setup_plan',
      targetId: planId,
      tenantId: caller.tenantId,
      companyId: caller.companyId,
      metadata: {
        settings: results.flatMap((g) =>
          g.settings.map(({ settingId, oldText, text, status }) => ({
            settingId,
            from: oldText,
            to: text,
            startDate: g.startDate,
            status,
          })),
        ),
      },
    });
  }

  private async applyGroup(
    caller: SetupCaller,
    actor: SetupActor,
    group: SetupGroup,
    result: ApplyGroupResult,
    today: string,
  ): Promise<void> {
    if (result.startDate) result.startDate = later(result.startDate, today);
    const date = result.startDate ?? today;
    try {
      const current = await group.readCurrent(caller, date);
      for (const s of result.settings) {
        if (s.status !== 'waiting') continue;
        const now = current[s.settingId] ?? null;
        if (sameSetupValue(now, s.value)) {
          s.status = 'saved';
        } else if (!sameSetupValue(now, s.oldValue)) {
          const setting = group.settings.find((x) => x.id === s.settingId);
          s.status = 'changed';
          s.oldValue = now;
          s.oldText = setting ? describeSetupValue(setting, now) : String(now);
        }
      }
      const waiting = result.settings.filter((s) => s.status === 'waiting');
      if (waiting.length === 0) return;
      result.message = await this.save(caller, actor, group, date, waiting, 'value', 'saved');
    } catch (err) {
      result.message = reasonFor(err, group.id);
    }
    for (const s of result.settings) if (s.status === 'waiting') s.status = 'failed';
  }

  /** Puts the old values back, but not over a change somebody made since. */
  private async undoGroup(
    caller: SetupCaller,
    actor: SetupActor,
    group: SetupGroup,
    result: ApplyGroupResult,
    today: string,
  ): Promise<void> {
    const date = later(result.startDate ?? today, today);
    try {
      const current = await group.readCurrent(caller, date);
      for (const s of result.settings) {
        if (s.status === 'saved' && !sameSetupValue(current[s.settingId], s.value)) {
          s.status = 'kept';
        }
      }
      const saved = result.settings.filter((s) => s.status === 'saved');
      if (saved.length === 0) return;
      result.message = await this.save(caller, actor, group, date, saved, 'oldValue', 'undone');
    } catch (err) {
      result.message = reasonFor(err, group.id);
    }
  }

  /**
   * Saves one side of each setting, then reads the settings back: only what is
   * really in use counts as done, also when saving failed half way.
   */
  private async save(
    caller: SetupCaller,
    actor: SetupActor,
    group: SetupGroup,
    date: string,
    settings: ApplySettingResult[],
    side: 'value' | 'oldValue',
    done: 'saved' | 'undone',
  ): Promise<string | null> {
    const changes = Object.fromEntries(settings.map((s) => [s.settingId, s[side]]));
    let message: string | null = null;
    try {
      await group.apply(caller, actor, changes, date);
    } catch (err) {
      message = reasonFor(err, group.id);
    }
    const now = await group.readCurrent(caller, date);
    const missing = settings.filter((s) => {
      const matches = sameSetupValue(now[s.settingId], s[side]);
      if (matches) s.status = done;
      return !matches;
    });
    if (missing.length === 0) return null;
    return message ?? 'The new value did not take effect. Check the settings page.';
  }
}

export const aiSetupApplyService = new AiSetupApplyService();
