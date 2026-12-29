import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Button,
  Card,
  Checkbox,
  Inline,
  Spinner,
  Stack,
} from '../../design-system/components';
import type {
  PolicyModuleProposal,
  PolicyParseResult,
  PolicySettingChange,
  PolicyTargetModule,
} from './aiAssistantApi';

type SettingValues = Record<string, unknown>;

/** How the host reads and saves the settings a policy can suggest. */
export interface PolicySettingsHost {
  /** The values in use now, or null when they can only be changed on the settings page. */
  readCurrent: (module: PolicyTargetModule) => Promise<SettingValues | null>;
  save: (module: PolicyTargetModule, patch: SettingValues) => Promise<void>;
  pagePath: (module: PolicyTargetModule) => string;
}

export interface PolicyProposalCardProps {
  proposal: PolicyParseResult;
  settings: PolicySettingsHost;
  onNavigate: (path: string) => void;
  onSaved: (message: string) => void;
  onDismiss: () => void;
}

type CurrentValues =
  { state: 'ready'; values: SettingValues | null } | { state: 'failed'; message: string };

const errorText = (err: unknown) => (err instanceof Error ? err.message : 'Please try again.');
const changeId = (module: PolicyTargetModule, key: string) => `${module}.${key}`;

function showValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (value === null || value === undefined || value === '') return 'Not set';
  return String(value).replace(/_/g, ' ');
}

/**
 * Settings found in a policy, for a person to review (ADR-032). Nothing is
 * saved until they click Save, and only the ticked changes are.
 */
export function PolicyProposalCard({
  proposal,
  settings,
  onNavigate,
  onSaved,
  onDismiss,
}: PolicyProposalCardProps) {
  const [modules, setModules] = useState<PolicyModuleProposal[]>(
    () => proposal.modules ?? [proposal],
  );
  const [current, setCurrent] = useState<Partial<Record<PolicyTargetModule, CurrentValues>>>({});
  const [unticked, setUnticked] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [savedLabels, setSavedLabels] = useState<string[]>([]);
  const [failures, setFailures] = useState<string[]>([]);
  const busy = useRef(false);

  useEffect(() => {
    let active = true;
    for (const { module } of proposal.modules ?? [proposal]) {
      settings
        .readCurrent(module)
        .then((values): CurrentValues => ({ state: 'ready', values }))
        .catch((err: unknown): CurrentValues => ({ state: 'failed', message: errorText(err) }))
        .then((result) => {
          if (active) setCurrent((all) => ({ ...all, [module]: result }));
        });
    }
    return () => {
      active = false;
    };
  }, [proposal, settings]);

  /** The ticked changes that differ from the value in use now. */
  const chosen = (item: PolicyModuleProposal): PolicySettingChange[] => {
    const now = current[item.module];
    if (now?.state !== 'ready' || !now.values) return [];
    const values = now.values;
    return item.changes.filter(
      (c) => values[c.key] !== c.value && !unticked.has(changeId(item.module, c.key)),
    );
  };
  const total = modules.reduce((sum, item) => sum + chosen(item).length, 0);

  const toggle = (id: string) =>
    setUnticked((all) => {
      const next = new Set(all);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const save = async () => {
    if (busy.current) return;
    busy.current = true;
    setSaving(true);
    const saved: PolicyModuleProposal[] = [];
    const failed: string[] = [];
    for (const item of modules) {
      const changes = chosen(item);
      if (changes.length === 0) continue;
      try {
        await settings.save(item.module, Object.fromEntries(changes.map((c) => [c.key, c.value])));
        saved.push(item);
      } catch (err) {
        failed.push(`${item.moduleLabel}: ${errorText(err)}`);
      }
    }
    busy.current = false;
    setSaving(false);
    const labels = [...savedLabels, ...saved.map((m) => m.moduleLabel)];
    const remaining = modules.filter((m) => !saved.includes(m));
    if (failed.length === 0 && remaining.length === 0) {
      onSaved(`Saved: ${labels.join(', ')}.`);
      return;
    }
    setSavedLabels(labels);
    setFailures(failed);
    setModules(remaining);
  };

  const renderModule = (item: PolicyModuleProposal) => {
    const now = current[item.module];
    if (!now) return <Spinner size="sm" label="Loading the current settings…" />;
    if (now.state === 'failed') {
      return <Alert variant="error">The current settings could not be loaded. {now.message}</Alert>;
    }
    const values = now.values;
    if (!values) {
      return (
        <>
          {item.changes.map((c) => (
            <span key={c.key} className="bezent-ai-drawer__text">
              {c.label}: {showValue(c.value)}
            </span>
          ))}
          <span className="bezent-ai-drawer__muted">
            Set these on the settings page. They are not saved from here.
          </span>
          <Inline>
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => onNavigate(settings.pagePath(item.module))}
            >
              Open {item.moduleLabel}
            </Button>
          </Inline>
        </>
      );
    }
    return item.changes.map((c) => {
      const id = changeId(item.module, c.key);
      const same = values[c.key] === c.value;
      return (
        <Checkbox
          key={c.key}
          size="sm"
          label={
            same
              ? `${c.label}: ${showValue(c.value)} (already set)`
              : `${c.label}: ${showValue(values[c.key])} → ${showValue(c.value)}`
          }
          checked={!same && !unticked.has(id)}
          disabled={same || saving}
          onChange={() => toggle(id)}
        />
      );
    });
  };

  return (
    <Card padding="sm" variant="tint-blue" aria-label="Proposed policy settings">
      <Stack gap="sm">
        <strong>Settings found in your policy</strong>
        {savedLabels.length > 0 && (
          <Alert variant="success">Saved: {savedLabels.join(', ')}.</Alert>
        )}
        {failures.map((failure) => (
          <Alert key={failure} variant="error">
            Not saved. {failure}
          </Alert>
        ))}
        {modules.every((item) => item.changes.length === 0) ? (
          <p className="bezent-ai-drawer__text">{proposal.summary}</p>
        ) : (
          modules.map((item) => (
            <Stack key={item.module} gap="xs">
              <span className="bezent-ai-drawer__eyebrow">{item.moduleLabel}</span>
              {renderModule(item)}
            </Stack>
          ))
        )}
        {total > 0 && (
          <span className="bezent-ai-drawer__muted">Saved changes apply right away.</span>
        )}
        <Inline gap="xs" justify="end">
          <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={onDismiss}>
            {savedLabels.length > 0 ? 'Close' : 'Dismiss'}
          </Button>
          {total > 0 && (
            <Button
              type="button"
              size="sm"
              variant="primary"
              loading={saving}
              disabled={saving}
              onClick={() => void save()}
            >
              {`Save ${total} ${total === 1 ? 'change' : 'changes'}`}
            </Button>
          )}
        </Inline>
      </Stack>
    </Card>
  );
}
