import type { ReactNode } from 'react';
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

function ChangeRow({ line }: { line: SetupPlanLine }) {
  return (
    <Expander
      className="bezent-ai-plan__row"
      summary={
        <>
          <span className="bezent-ai-plan__label">
            {line.label}
            {line.affectsPay && (
              <Badge size="sm" variant="warning">
                Changes pay
              </Badge>
            )}
          </span>
          <span className="bezent-ai-plan__value">
            <span className="bezent-ai-plan__old">{line.currentText}</span>
            {' → '}
            <strong>{line.text}</strong>
          </span>
        </>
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
      <span className="bezent-ai-plan__value">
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

function GroupSection({
  group,
  open,
  onNavigate,
}: {
  group: SetupPlanGroup;
  open: boolean;
  onNavigate: (path: string) => void;
}) {
  const changes = group.lines.filter((l) => !l.alreadySet);
  const already = group.lines.filter((l) => l.alreadySet);
  const status = group.failed
    ? 'Not loaded'
    : [
        changes.length > 0 && count(changes.length, 'change'),
        group.questions.length > 0 && `${group.questions.length} to decide`,
      ]
        .filter(Boolean)
        .join(' · ') || 'No changes';

  return (
    <Expander
      className="bezent-ai-plan__group"
      open={open}
      summary={
        <>
          <strong className="bezent-ai-plan__title">{group.label}</strong>
          <span className="bezent-ai-drawer__muted">{status}</span>
        </>
      }
    >
      <div className="bezent-ai-plan__body">
        {group.failed && (
          <Alert variant="error">
            The current settings could not be loaded, so this part is not in the plan.
          </Alert>
        )}
        {changes.map((line) => (
          <ChangeRow key={line.settingId} line={line} />
        ))}
        {group.questions.map((question) => (
          <QuestionRow key={question.settingId} question={question} />
        ))}
        {already.length > 0 && (
          <span className="bezent-ai-drawer__muted">
            Already right: {already.map((l) => `${l.label} (${l.text})`).join(', ')}
          </span>
        )}
        {group.applies === 'from_a_date' && changes.length > 0 && (
          <span className="bezent-ai-drawer__muted">Needs a start date, today or later.</span>
        )}
        <Inline>
          <Button
            type="button"
            size="sm"
            variant="secondary"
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
  const groups = plan.groups.filter((g) => g.failed || g.lines.length + g.questions.length > 0);
  const lines = groups.flatMap((g) => g.lines);
  const already = lines.filter((l) => l.alreadySet).length;
  const questions = groups.flatMap((g) => g.questions).length;
  const unread = plan.files.filter((f) => !f.readable).map((f) => f.name);

  return (
    <Card padding="sm" aria-label="Settings plan from your policies">
      <Stack gap="sm">
        <Stack gap="xs">
          <strong className="bezent-ai-plan__title">Settings plan</strong>
          <span className="bezent-ai-drawer__muted">
            From {count(plan.files.length - unread.length, 'policy', 'policies')}. Nothing has been
            saved.
          </span>
          <Inline gap="xs" wrap>
            <Badge size="sm" variant="info">
              {count(lines.length - already, 'change')}
            </Badge>
            {questions > 0 && (
              <Badge size="sm" variant="warning">
                {questions} to decide
              </Badge>
            )}
            {already > 0 && (
              <Badge size="sm" variant="success">
                {already} already right
              </Badge>
            )}
          </Inline>
        </Stack>
        {unread.length > 0 && (
          <Alert variant="warning">
            Could not read {unread.join(', ')}. Try a text file or a PDF that is not a scan.
          </Alert>
        )}
        <div>
          {groups.map((group) => (
            <GroupSection
              key={group.id}
              group={group}
              open={groups.length === 1}
              onNavigate={onNavigate}
            />
          ))}
          {plan.unsupported.length > 0 && (
            <Expander
              className="bezent-ai-plan__group"
              summary={
                <>
                  <strong className="bezent-ai-plan__title">Not available in BEZENT</strong>
                  <span className="bezent-ai-drawer__muted">
                    {count(plan.unsupported.length, 'rule')} without a setting
                  </span>
                </>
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
