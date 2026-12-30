import { useState, type ReactNode } from 'react';
import { Alert, Badge, Button, Card, Inline, Stack } from '../../design-system/components';
import { BezentIcon } from '../../design-system/icons';
import type {
  SetupPlan,
  SetupPlanGroup,
  SetupPlanLine,
  SetupPlanQuestion,
  SetupPlanSource,
} from './aiAssistantApi';

export interface SetupPlanCardProps {
  plan: SetupPlan;
  onNavigate: (path: string) => void;
  onDismiss: () => void;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** "Leave_Policy.pdf" reads as "Leave Policy". */
const fileTitle = (name: string) => name.replace(/\.[a-z0-9]{2,4}$/i, '').replace(/_+/g, ' ');

/** A row or section that opens to show more. */
function Expander({
  className,
  open,
  summary,
  children,
}: {
  className: string;
  open?: boolean;
  summary: ReactNode;
  children: ReactNode;
}) {
  return (
    <details className={className} open={open}>
      <summary className="bezent-ai-plan__summary">
        <span className="bezent-ai-plan__summary-text">{summary}</span>
        <span className="bezent-ai-plan__chevron" aria-hidden="true">
          <BezentIcon name="expand_more" size={18} />
        </span>
      </summary>
      {children}
    </details>
  );
}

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

function SettingRow({ line }: { line: SetupPlanLine }) {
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

function QuestionRow({ question }: { question: SetupPlanQuestion }) {
  const sources = question.options.filter((o) => o.sources.length > 0);
  return (
    <div className="bezent-ai-plan__question">
      <span className="bezent-ai-drawer__text">
        {question.reason === 'files_disagree'
          ? `${question.label}: ${question.text}`
          : question.text}
      </span>
      {question.options.length > 0 && (
        <ul className="bezent-ai-plan__options">
          {question.options.map((o) => (
            <li key={o.text}>
              {o.text}
              {sources.length > 0 &&
                ` (${o.sources.map((source) => fileTitle(source.file)).join(', ')})`}
            </li>
          ))}
        </ul>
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

const GROUP_ICONS: Record<string, string> = {
  working_hours: 'clock',
  attendance_policy: 'fingerprint',
  comp_off: 'event_available',
  leave: 'beach_access',
  workforce: 'badge',
  hiring: 'person_search',
};

/** What one view shows of a group. A group that failed to load is shown with the changes. */
function itemsIn(group: SetupPlanGroup, view: View) {
  const lines =
    view === 'questions' ? [] : group.lines.filter((l) => l.alreadySet === (view === 'kept'));
  const questions = view === 'questions' ? group.questions : [];
  return { lines, questions, count: lines.length + questions.length };
}

function GroupSection({
  group,
  view,
  open,
  onNavigate,
}: {
  group: SetupPlanGroup;
  view: View;
  open: boolean;
  onNavigate: (path: string) => void;
}) {
  const { lines, questions, count: items } = itemsIn(group, view);
  return (
    <Expander
      className="bezent-ai-plan__group"
      open={open}
      summary={
        <span className="bezent-ai-plan__heading">
          <span className="bezent-ai-plan__icon" aria-hidden="true">
            <BezentIcon name={GROUP_ICONS[group.id] ?? 'tune'} size={18} />
          </span>
          <strong className="bezent-ai-plan__title">{group.label}</strong>
          <span className="bezent-ai-plan__count">{group.failed ? 'Not loaded' : items}</span>
        </span>
      }
    >
      <div className="bezent-ai-plan__body">
        {group.failed && (
          <Alert variant="error">
            The current settings could not be loaded, so this part is not in the plan.
          </Alert>
        )}
        {lines.map((line) => (
          <SettingRow key={line.settingId} line={line} />
        ))}
        {questions.map((question) => (
          <QuestionRow key={question.settingId} question={question} />
        ))}
        {view === 'changes' && group.applies === 'from_a_date' && items > 0 && (
          <span className="bezent-ai-drawer__muted">Needs a start date, today or later.</span>
        )}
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

/** Settings planned from several policies, for HR to check (ADR-033 step A). It saves nothing. */
export function SetupPlanCard({ plan, onNavigate, onDismiss }: SetupPlanCardProps) {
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
            From {count(plan.files.length - unread.length, 'policy', 'policies')}. Nothing has been
            saved.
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
              open={view !== 'changes' || groups.length === 1}
              onNavigate={onNavigate}
            />
          ))}
          {groups.length === 0 && <span className="bezent-ai-drawer__muted">Nothing here.</span>}
          {plan.unsupported.length > 0 && (
            <Expander
              className="bezent-ai-plan__group"
              summary={
                <span className="bezent-ai-plan__heading">
                  <span className="bezent-ai-plan__icon" aria-hidden="true">
                    <BezentIcon name="block" size={18} />
                  </span>
                  <strong className="bezent-ai-plan__title">Rules without a setting</strong>
                  <span className="bezent-ai-plan__count">{plan.unsupported.length}</span>
                </span>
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
        <Inline justify="end">
          <Button type="button" size="sm" variant="ghost" onClick={onDismiss}>
            Close plan
          </Button>
        </Inline>
      </Stack>
    </Card>
  );
}
