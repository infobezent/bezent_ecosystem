import { useEffect, useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Checkbox,
  Inline,
  Input,
  LocaleDatePicker,
  Stack,
} from '../../design-system/components';
import { BezentIcon } from '../../design-system/icons';
import {
  approveSetupPlan,
  getSetupPlan,
  retrySetupPlan,
  undoSetupPlan,
  type SetupPlan,
  type SetupPlanAnswer,
  type SetupPlanApproval,
  type SetupPlanGroup,
  type SetupPlanLine,
  type SetupPlanQuestion,
  type SetupPlanSource,
} from './aiAssistantApi';
import { count, Expander, GroupHeading } from './SetupPlanParts';
import { SetupPlanResult } from './SetupPlanResult';

export interface SetupPlanCardProps {
  plan: SetupPlan;
  onNavigate: (path: string) => void;
  onDismiss: () => void;
}

/** "Leave_Policy.pdf" reads as "Leave Policy". */
const fileTitle = (name: string) => name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ');

function Sources({ sources }: { sources: readonly SetupPlanSource[] }) {
  return (
    <div className="bezent-ai-plan__sources">
      {sources.map(({ file, quote }) => (
        <p key={file} className="bezent-ai-plan__source">
          <strong>{fileTitle(file)}</strong>
          <span>{quote}</span>
        </p>
      ))}
    </div>
  );
}

/** A value this long gets its own line under the label. */
const LONG_VALUE = 18;

function SettingValue({ line }: { line: SetupPlanLine }) {
  const long = line.text.length > LONG_VALUE;
  return (
    <Expander
      className="bezent-ai-plan__row"
      summary={
        <span className={`bezent-ai-plan__setting${long ? ' bezent-ai-plan__setting--long' : ''}`}>
          <span className="bezent-ai-plan__label">
            {line.label}
            {line.affectsPay && (
              <Badge size="sm" variant="warning">
                Changes pay
              </Badge>
            )}
          </span>
          <span className="bezent-ai-plan__value">
            <strong className={line.alreadySet ? 'bezent-ai-plan__kept' : 'bezent-ai-plan__new'}>
              {line.text}
            </strong>
            {!line.alreadySet && (
              <span className="bezent-ai-plan__old">
                {line.currentText === 'Not set' ? 'new' : `was ${line.currentText}`}
              </span>
            )}
          </span>
        </span>
      }
    >
      <Sources sources={line.sources} />
    </Expander>
  );
}

/** One change. Unticked, it is not saved. */
function SettingRow({
  line,
  ticked,
  onTick,
}: {
  line: SetupPlanLine;
  ticked: boolean;
  onTick: () => void;
}) {
  if (line.alreadySet) return <SettingValue line={line} />;
  return (
    <div className="bezent-ai-plan__choice-row">
      <Checkbox size="sm" checked={ticked} aria-label={`Save ${line.label}`} onChange={onTick} />
      <SettingValue line={line} />
    </div>
  );
}

/** What HR chose or typed so far, by setting. */
type Draft = { option: number } | { typed: string };

/** The answer to send, null while there is none, or what is wrong with it. */
function readDraft(
  question: SetupPlanQuestion,
  draft: Draft | undefined,
): SetupPlanAnswer | { error: string } | null {
  if (!draft) return null;
  if ('option' in draft) return draft;
  const typed = draft.typed.trim();
  if (!typed || !question.answer) return null;
  if (question.answer.type === 'time') return { value: typed };
  const { min, max } = question.answer;
  const value = Number(typed);
  return value >= min && value <= max && Number.isInteger(value * 2)
    ? { value }
    : { error: `Enter a number from ${min} to ${max}.` };
}

function QuestionRow({
  question,
  draft,
  onAnswer,
}: {
  question: SetupPlanQuestion;
  draft: Draft | undefined;
  onAnswer: (draft: Draft | undefined) => void;
}) {
  const text =
    question.reason === 'files_disagree' ? `${question.label}: ${question.text}` : question.text;
  const answer = readDraft(question, draft);
  return (
    <div className="bezent-ai-plan__question">
      <span className="bezent-ai-drawer__text">
        {text}
        {question.affectsPay && (
          <Badge size="sm" variant="warning">
            Changes pay
          </Badge>
        )}
      </span>
      {question.currentText !== 'Not set' && (
        <span className="bezent-ai-plan__old">Now: {question.currentText}</span>
      )}
      {question.answer ? (
        <Input
          size="sm"
          type={question.answer.type}
          aria-label={text}
          value={draft && 'typed' in draft ? draft.typed : ''}
          error={answer && 'error' in answer ? answer.error : undefined}
          onChange={(e) => onAnswer({ typed: e.target.value })}
        />
      ) : (
        <div className="bezent-ai-plan__choices" role="group" aria-label={text}>
          {question.options.map((o, option) => {
            const chosen = draft !== undefined && 'option' in draft && draft.option === option;
            return (
              <button
                key={o.text}
                type="button"
                className="bezent-ai-plan__choice"
                aria-pressed={chosen}
                onClick={() => onAnswer(chosen ? undefined : { option })}
              >
                <span>{o.text}</span>
                {o.sources.length > 0 && (
                  <span className="bezent-ai-plan__old">
                    {o.sources.map((source) => fileTitle(source.file)).join(', ')}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

type View = 'changes' | 'questions' | 'kept';

const VIEWS: readonly { id: View; label: string; icon: string }[] = [
  { id: 'changes', label: 'To change', icon: 'tune' },
  { id: 'questions', label: 'To decide', icon: 'help' },
  { id: 'kept', label: 'No change', icon: 'check_circle' },
];

/** What one view shows of a group. A group that failed to load is shown with the changes. */
function itemsIn(group: SetupPlanGroup, view: View) {
  const lines =
    view === 'questions' ? [] : group.lines.filter((l) => l.alreadySet === (view === 'kept'));
  const questions = view === 'questions' ? group.questions : [];
  return { lines, questions, count: lines.length + questions.length };
}

interface Choices {
  /** Changes HR unticked. */
  skipped: ReadonlySet<string>;
  drafts: Readonly<Record<string, Draft | undefined>>;
  onTick: (settingId: string) => void;
  onAnswer: (settingId: string, draft: Draft | undefined) => void;
}

function GroupSection({
  group,
  view,
  open,
  choices,
  onNavigate,
}: {
  group: SetupPlanGroup;
  view: View;
  open: boolean;
  choices: Choices;
  onNavigate: (path: string) => void;
}) {
  const { lines, questions, count: items } = itemsIn(group, view);
  return (
    <Expander
      className="bezent-ai-plan__group"
      open={open}
      summary={
        <GroupHeading
          id={group.id}
          label={group.label}
          note={group.target}
          end={group.failed ? 'Not loaded' : items}
        />
      }
    >
      <div className="bezent-ai-plan__body">
        {group.failed && (
          <Alert variant="error">
            The current settings could not be loaded, so this part is not in the plan.
          </Alert>
        )}
        {lines.map((line) => (
          <SettingRow
            key={line.settingId}
            line={line}
            ticked={!choices.skipped.has(line.settingId)}
            onTick={() => choices.onTick(line.settingId)}
          />
        ))}
        {questions.map((question) => (
          <QuestionRow
            key={question.settingId}
            question={question}
            draft={choices.drafts[question.settingId]}
            onAnswer={(draft) => choices.onAnswer(question.settingId, draft)}
          />
        ))}
        <Inline>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={`Open ${group.label} settings`}
            onClick={() => onNavigate(group.pagePath)}
          >
            Open settings
          </Button>
        </Inline>
      </div>
    </Expander>
  );
}

/** What HR approves, and the start date and pay changes it needs a word on. */
function useApproval(plan: SetupPlan) {
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [drafts, setDrafts] = useState<Record<string, Draft | undefined>>({});
  const [payApproved, setPayApproved] = useState(false);
  const [startDate, setStartDate] = useState('');

  const settingIds: string[] = [];
  const answers: Record<string, SetupPlanAnswer> = {};
  const dated: string[] = [];
  let payChanges = 0;
  let unanswered = 0;
  let invalid = false;
  for (const group of plan.groups) {
    let used = false;
    /** Pay changes count only with their own tick. */
    const include = (affectsPay: boolean) => {
      if (affectsPay) payChanges++;
      if (affectsPay && !payApproved) return false;
      used = true;
      return true;
    };
    for (const line of group.lines) {
      if (!line.alreadySet && !skipped.has(line.settingId) && include(line.affectsPay)) {
        settingIds.push(line.settingId);
      }
    }
    for (const question of group.questions) {
      const answer = readDraft(question, drafts[question.settingId]);
      if (!answer) unanswered++;
      else if ('error' in answer) invalid = true;
      else if (include(question.affectsPay)) answers[question.settingId] = answer;
    }
    if (used && group.applies === 'from_a_date') dated.push(group.label);
  }

  const approval: SetupPlanApproval = {
    settingIds,
    answers,
    payApproved,
    startDate: dated.length > 0 ? startDate || null : null,
  };
  const choices: Choices = {
    skipped,
    drafts,
    onTick: (id) =>
      setSkipped((before) => {
        const next = new Set(before);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    onAnswer: (id, draft) => setDrafts((before) => ({ ...before, [id]: draft })),
  };
  return {
    approval,
    choices,
    total: settingIds.length + Object.keys(answers).length,
    payChanges,
    payApproved,
    setPayApproved,
    startDate,
    setStartDate,
    dated,
    unanswered,
    invalid,
  };
}

const message = (err: unknown) => (err instanceof Error ? err.message : 'Please try again.');

const POLL_MS = 1000;

/** Settings planned from several policies: HR checks, approves once and follows it (ADR-033). */
export function SetupPlanCard({ plan: initial, onNavigate, onDismiss }: SetupPlanCardProps) {
  const [plan, setPlan] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failedChecks, setFailedChecks] = useState(0);
  const working = plan.status === 'applying' || plan.status === 'undoing';

  useEffect(() => {
    if (!working) return;
    let stopped = false;
    // A lost connection does not stop the work, so it keeps asking, more slowly.
    const timer = window.setTimeout(
      () => {
        getSetupPlan(plan.id).then(
          (next) => {
            if (stopped) return;
            setPlan(next);
            setFailedChecks(0);
          },
          () => {
            if (!stopped) setFailedChecks((n) => n + 1);
          },
        );
      },
      failedChecks > 0 ? POLL_MS * 5 : POLL_MS,
    );
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [working, plan, failedChecks]);

  const act = async (request: () => Promise<SetupPlan>) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      setPlan(await request());
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  };

  if (plan.status !== 'ready') {
    return (
      <SetupPlanResult
        plan={plan}
        error={
          working && failedChecks > 1
            ? 'The connection was lost. The work goes on; this updates when it is back.'
            : error
        }
        busy={busy}
        onRetry={() => void act(() => retrySetupPlan(plan.id))}
        onUndo={() => void act(() => undoSetupPlan(plan.id))}
        onNavigate={onNavigate}
        onDismiss={onDismiss}
      />
    );
  }
  return (
    <SetupPlanReview
      plan={plan}
      error={error}
      busy={busy}
      onApprove={(approval) => void act(() => approveSetupPlan(plan.id, approval))}
      onNavigate={onNavigate}
      onDismiss={onDismiss}
    />
  );
}

function SetupPlanReview({
  plan,
  error,
  busy,
  onApprove,
  onNavigate,
  onDismiss,
}: SetupPlanCardProps & {
  error: string | null;
  busy: boolean;
  onApprove: (approval: SetupPlanApproval) => void;
}) {
  const form = useApproval(plan);
  const [dateMissing, setDateMissing] = useState(false);
  const total = (view: View) =>
    plan.groups.reduce((sum, group) => sum + itemsIn(group, view).count, 0);
  const failed = plan.groups.some((g) => g.failed);
  const [view, setView] = useState<View>(
    () => (failed ? 'changes' : VIEWS.find((v) => total(v.id) > 0)?.id) ?? 'changes',
  );
  const groups = plan.groups.filter(
    (g) => itemsIn(g, view).count > 0 || (g.failed && view === 'changes'),
  );
  const unread = plan.files.filter((f) => !f.readable).map((f) => f.name);

  return (
    <Card padding="sm" aria-label="Settings plan from your policies">
      <Stack gap="sm">
        <Stack gap="none">
          <strong className="bezent-ai-plan__title">Your settings plan is ready</strong>
          <span className="bezent-ai-drawer__muted">
            From {count(plan.files.length - unread.length, 'policy', 'policies')}. Check it, then
            approve once.
          </span>
        </Stack>
        <div className="bezent-ai-plan__tiles" role="group" aria-label="Show">
          {VIEWS.map(({ id, label, icon }) => (
            <button
              key={id}
              type="button"
              className={`bezent-ai-plan__tile bezent-ai-plan__tile--${id}`}
              aria-pressed={view === id}
              onClick={() => setView(id)}
            >
              <span className="bezent-ai-plan__tile-count">
                <BezentIcon name={icon} size={18} />
                {total(id)}
              </span>
              <span>{label}</span>
            </button>
          ))}
        </div>
        {unread.length > 0 && (
          <Alert variant="warning">
            Could not read {unread.join(', ')}. Try a text file or a PDF that is not a scan.
          </Alert>
        )}
        <div>
          {groups.map((group) => (
            <GroupSection
              key={`${view}-${group.id}`}
              group={group}
              view={view}
              choices={form.choices}
              open={view !== 'changes' || groups.length === 1}
              onNavigate={onNavigate}
            />
          ))}
          {groups.length === 0 && <span className="bezent-ai-drawer__muted">Nothing here.</span>}
          {plan.unsupported.length > 0 && (
            <Expander
              className="bezent-ai-plan__group"
              summary={
                <GroupHeading
                  id="unsupported"
                  label="Rules without a setting"
                  end={plan.unsupported.length}
                />
              }
            >
              <ul className="bezent-ai-plan__options">
                {plan.unsupported.map((rule) => (
                  <li key={rule.label}>
                    {rule.label} ({fileTitle(rule.source.file)})
                  </li>
                ))}
              </ul>
            </Expander>
          )}
        </div>
        {plan.notPermitted.length > 0 && (
          <span className="bezent-ai-drawer__muted">
            Left out because you cannot change them: {plan.notPermitted.join(', ')}.
          </span>
        )}
        <div className="bezent-ai-plan__approve">
          {form.payChanges > 0 && (
            <Checkbox
              size="sm"
              label={`Also save ${count(form.payChanges, 'change')} that affect${form.payChanges === 1 ? 's' : ''} pay`}
              checked={form.payApproved}
              onChange={(e) => form.setPayApproved(e.target.checked)}
            />
          )}
          {form.dated.length > 0 && (
            <LocaleDatePicker
              label="Start date"
              helperText={`For ${form.dated.join(', ')}. The rest works at once.`}
              error={dateMissing && !form.startDate ? 'Choose a start date.' : undefined}
              minDate={plan.today}
              value={form.startDate}
              onChange={form.setStartDate}
            />
          )}
          {form.unanswered > 0 && (
            <span className="bezent-ai-drawer__muted">
              {count(form.unanswered, 'question')} not answered. Those settings stay as they are.
            </span>
          )}
          {error && <Alert variant="error">{error}</Alert>}
          <Inline justify="end">
            <Button type="button" size="sm" variant="ghost" onClick={onDismiss}>
              Close plan
            </Button>
            <Button
              type="button"
              size="sm"
              loading={busy}
              disabled={form.total === 0 || form.invalid}
              onClick={() => {
                const missing = form.dated.length > 0 && !form.startDate;
                setDateMissing(missing);
                if (!missing) onApprove(form.approval);
              }}
            >
              Approve and save {form.total}
            </Button>
          </Inline>
        </div>
      </Stack>
    </Card>
  );
}
