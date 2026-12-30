import { useState } from 'react';
import { Alert, Button, Card, Inline, ProgressBar, Stack } from '../../design-system/components';
import { BezentIcon } from '../../design-system/icons';
import { formatDate } from '../../shared/globalization';
import type { SetupPlan, SetupPlanGroupResult, SetupPlanSettingResult } from './aiAssistantApi';
import { count, Expander, GroupHeading } from './SetupPlanParts';

export interface SetupPlanResultProps {
  plan: SetupPlan;
  /** Set when an action or the progress check failed. */
  error: string | null;
  busy: boolean;
  onRetry: () => void;
  onUndo: () => void;
  onNavigate: (path: string) => void;
  onDismiss: () => void;
}

function statusText(s: SetupPlanSettingResult): string {
  switch (s.status) {
    case 'saved':
      return s.oldText === 'Not set' ? 'new' : `was ${s.oldText}`;
    case 'undone':
      return `was ${s.text}`;
    case 'changed':
      return `Not saved. Someone changed it to ${s.oldText}`;
    case 'kept':
      return 'Changed since, so left alone';
    case 'failed':
      return 'Not saved';
    case 'waiting':
      return 'Waiting';
  }
}

const NOT_SAVED: readonly string[] = ['failed', 'changed'];

function GroupResult({
  group,
  onNavigate,
}: {
  group: SetupPlanGroupResult;
  onNavigate: (path: string) => void;
}) {
  const problem =
    group.message !== null || group.settings.some((s) => NOT_SAVED.includes(s.status));
  const undone = group.settings.every((s) => s.status === 'undone');
  const waiting = group.settings.some((s) => s.status === 'waiting');
  const icon = problem ? 'error' : waiting ? 'clock' : 'check_circle';
  const state = problem ? 'Needs attention' : waiting ? 'Waiting' : 'Done';
  return (
    <Expander
      className="bezent-ai-plan__group"
      open={problem}
      summary={
        <GroupHeading
          id={group.id}
          label={group.label}
          note={!undone && group.startDate && `Starts on ${formatDate(group.startDate)}`}
          end={
            <span
              className={`bezent-ai-plan__state bezent-ai-plan__state--${problem ? 'problem' : waiting ? 'waiting' : 'done'}`}
              role="img"
              aria-label={state}
            >
              <BezentIcon name={icon} size={20} color="currentColor" />
            </span>
          }
        />
      }
    >
      <div className="bezent-ai-plan__body">
        {group.message && <Alert variant="warning">{group.message}</Alert>}
        {group.settings.map((s) => (
          <div
            key={s.settingId}
            className="bezent-ai-plan__setting bezent-ai-plan__setting--long bezent-ai-plan__result"
          >
            <span className="bezent-ai-plan__label">{s.label}</span>
            <span className="bezent-ai-plan__value">
              <strong>{s.status === 'undone' ? s.oldText : s.text}</strong>
              <span className="bezent-ai-plan__old">{statusText(s)}</span>
            </span>
          </div>
        ))}
        {problem && (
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
        )}
      </div>
    </Expander>
  );
}

/** An approved plan: its progress while it is saved, then what was saved and what was not. */
export function SetupPlanResult({
  plan,
  error,
  busy,
  onRetry,
  onUndo,
  onNavigate,
  onDismiss,
}: SetupPlanResultProps) {
  const [confirmUndo, setConfirmUndo] = useState(false);
  const groups = plan.results ?? [];
  const settings = groups.flatMap((g) => g.settings);
  const having = (...statuses: SetupPlanSettingResult['status'][]) =>
    settings.filter((s) => statuses.includes(s.status)).length;
  const working = plan.status === 'applying' || plan.status === 'undoing';
  const undoing = plan.status === 'undoing';
  const saved = having('saved');
  const undone = having('undone');
  const notSaved = having('failed', 'changed', 'waiting');
  const done = undoing ? settings.length - saved : settings.length - having('waiting');

  let title = `${saved} of ${count(settings.length, 'setting')} saved`;
  let text = 'The rest was not saved. See why below.';
  if (working) {
    title = undoing ? 'Putting the old settings back' : 'Saving your settings';
    text = 'You can close this. The work goes on.';
  } else if (undone > 0) {
    title = saved > 0 ? 'Some old settings could not be put back' : 'The old settings are back';
    text = `${count(undone, 'setting')} put back.`;
  } else if (having('kept') > 0) {
    title = 'Nothing was put back';
    text = 'The settings were changed since, so they were left alone.';
  } else if (notSaved === 0) {
    title =
      settings.length === 1 ? 'The setting is saved' : `All ${settings.length} settings are saved`;
    text = groups.some((g) => g.startDate)
      ? 'Policies with a start date begin on that day.'
      : 'They are in use now.';
  }

  return (
    <Card padding="sm" aria-label="Settings plan from your policies">
      <Stack gap="sm">
        <div role="status">
          <Stack gap="none">
            <strong className="bezent-ai-plan__title">{title}</strong>
            <span className="bezent-ai-drawer__muted">{text}</span>
          </Stack>
        </div>
        {working && (
          <ProgressBar value={done} max={settings.length} size="sm" aria-label="Progress" />
        )}
        {error && <Alert variant="error">{error}</Alert>}
        <div>
          {groups.map((group) => (
            <GroupResult
              // A new state decides again whether the section starts open.
              key={`${group.id}-${plan.status}`}
              group={group}
              onNavigate={onNavigate}
            />
          ))}
        </div>
        {!working && having('changed') > 0 && (
          <span className="bezent-ai-drawer__muted">
            Trying again replaces a changed setting with the plan&apos;s value.
          </span>
        )}
        {!working && confirmUndo && (
          <div className="bezent-ai-plan__question">
            <Stack gap="sm">
              <span className="bezent-ai-drawer__text">
                Put back the old value of {count(saved, 'setting')}?
              </span>
              <Inline justify="end">
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setConfirmUndo(false)}
                >
                  Keep them
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="danger"
                  loading={busy}
                  onClick={() => {
                    setConfirmUndo(false);
                    onUndo();
                  }}
                >
                  Put back
                </Button>
              </Inline>
            </Stack>
          </div>
        )}
        <Inline justify="end">
          {!working && saved > 0 && !confirmUndo && (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => setConfirmUndo(true)}
            >
              Undo
            </Button>
          )}
          <Button type="button" size="sm" variant="secondary" onClick={onDismiss}>
            Close
          </Button>
          {!working && notSaved > 0 && undone === 0 && (
            <Button type="button" size="sm" loading={busy} onClick={onRetry}>
              Try again
            </Button>
          )}
        </Inline>
      </Stack>
    </Card>
  );
}
