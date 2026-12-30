import { Alert, Badge, Button, Card, Inline, Stack } from '../../design-system/components';
import type { SetupPlan, SetupPlanSource } from './aiAssistantApi';

export interface SetupPlanCardProps {
  plan: SetupPlan;
  onNavigate: (path: string) => void;
  onDismiss: () => void;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function Sources({ sources }: { sources: readonly SetupPlanSource[] }) {
  return sources.map(({ file, quote }) => (
    <span key={file} className="bezent-ai-drawer__muted">
      {file}: “{quote}”
    </span>
  ));
}

/** Settings planned from several policies, for HR to check (ADR-033 step A). It saves nothing. */
export function SetupPlanCard({ plan, onNavigate, onDismiss }: SetupPlanCardProps) {
  const groups = plan.groups.filter((g) => g.failed || g.lines.length + g.questions.length > 0);
  const lines = groups.flatMap((g) => g.lines);
  const questions = groups.flatMap((g) => g.questions);
  const unread = plan.files.filter((f) => !f.readable).map((f) => f.name);

  return (
    <Card padding="sm" variant="tint-blue" aria-label="Settings plan from your policies">
      <Stack gap="md">
        <Stack gap="xs">
          <strong>Settings plan from your policies</strong>
          <span className="bezent-ai-drawer__text">
            {count(lines.length, 'setting')} found and {count(questions.length, 'question')} to
            decide. Nothing has been saved.
          </span>
        </Stack>
        {unread.length > 0 && (
          <Alert variant="warning">
            Could not read {unread.join(', ')}. Try a text file or a PDF that is not a scan.
          </Alert>
        )}
        {groups.map((group) => (
          <Stack key={group.id} gap="sm" role="group" aria-label={group.label}>
            <strong>{group.label}</strong>
            {group.failed ? (
              <Alert variant="error">
                The current settings could not be loaded, so this part is not in the plan.
              </Alert>
            ) : (
              <>
                {group.lines.map((line) => (
                  <Stack key={line.settingId} gap="none">
                    <Inline gap="xs" align="center" wrap>
                      <span className="bezent-ai-drawer__text">
                        {line.label}:{' '}
                        {line.alreadySet
                          ? `${line.text} (already set)`
                          : `${line.currentText} → ${line.text}`}
                      </span>
                      {line.affectsPay && (
                        <Badge size="sm" variant="warning">
                          Changes pay
                        </Badge>
                      )}
                    </Inline>
                    <Sources sources={line.sources} />
                  </Stack>
                ))}
                {group.questions.map((question) => (
                  <Stack key={question.settingId} gap="none">
                    <Inline gap="xs" align="center" wrap>
                      <span className="bezent-ai-drawer__text">
                        {question.reason === 'files_disagree'
                          ? `${question.label}: ${question.text}`
                          : question.text}
                      </span>
                      <Badge size="sm" variant="info">
                        To decide
                      </Badge>
                    </Inline>
                    {question.options.map((option) => (
                      <Stack key={option.text} gap="none">
                        <span className="bezent-ai-drawer__text">• {option.text}</span>
                        <Sources sources={option.sources} />
                      </Stack>
                    ))}
                    <span className="bezent-ai-drawer__muted">Now: {question.currentText}</span>
                  </Stack>
                ))}
                {group.applies === 'from_a_date' && (
                  <span className="bezent-ai-drawer__muted">
                    These changes need a start date, today or later.
                  </span>
                )}
              </>
            )}
            <Inline>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => onNavigate(group.pagePath)}
              >
                Open {group.label} settings
              </Button>
            </Inline>
          </Stack>
        ))}
        {plan.unsupported.length > 0 && (
          <Stack gap="none" role="group" aria-label="Rules without a setting">
            <strong>BEZENT has no setting for these</strong>
            {plan.unsupported.map((rule) => (
              <span key={rule.label} className="bezent-ai-drawer__text">
                • {rule.label} ({rule.source.file})
              </span>
            ))}
          </Stack>
        )}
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
