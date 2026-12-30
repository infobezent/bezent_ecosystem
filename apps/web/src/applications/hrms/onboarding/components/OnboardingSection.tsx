import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Badge,
  Card,
  Checkbox,
  EmptyState,
  FormField,
  FormSection,
  Inline,
  Select,
  Skeleton,
  Stack,
} from '../../../../design-system';
import { fetchChecklistTemplates } from '../../settings/api/checklistSettingsApi';
import type { ChecklistTemplate, ChecklistTaskItem } from '../../settings/types/checklist.types';
import type { Chapter03OnboardingState } from '../types/registration.types';

export interface OnboardingSectionProps {
  value?: Chapter03OnboardingState;
  onChange?: (updated: Chapter03OnboardingState) => void;
}

const EMPTY_STATE: Chapter03OnboardingState = { tasks: [], assets: [] };

function toOnboardingTask(item: ChecklistTaskItem) {
  return {
    id: item.id,
    taskName: item.name,
    description: item.description || '',
    assignedTo: item.specificRoleName || item.assignedTo.toUpperCase(),
    dueDate: item.dueOffsetDays ? `Day +${item.dueOffsetDays}` : 'Day 0',
    status: 'Not Started' as const,
  };
}

export function OnboardingSection({ value, onChange }: OnboardingSectionProps = {}) {
  const state = value ?? EMPTY_STATE;
  const { tasks } = state;

  const [templates, setTemplates] = useState<ChecklistTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const initialTasksRef = useRef(tasks);

  useEffect(() => {
    let active = true;
    fetchChecklistTemplates()
      .then((list) => {
        if (!active) return;
        const activeList = list.filter((tpl) => tpl.isActive);
        setTemplates(activeList);
        // If tasks were already staged from a draft, match their template
        const initialTasks = initialTasksRef.current;
        if (initialTasks.length > 0 && activeList.length > 0) {
          const matched = activeList.find((tpl) =>
            tpl.tasks.some((t) =>
              initialTasks.some((st) => st.id === t.id || st.taskName === t.name),
            ),
          );
          if (matched) setSelectedTemplateId(matched.id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load checklist templates');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) ?? null,
    [templates, selectedTemplateId],
  );

  const handleTemplateChange = (templateId: string) => {
    setSelectedTemplateId(templateId);
    const tpl = templates.find((t) => t.id === templateId);
    if (!tpl) {
      onChange?.({ ...state, tasks: [] });
      return;
    }
    const nextTasks = tpl.tasks.map(toOnboardingTask);
    onChange?.({ ...state, tasks: nextTasks });
  };

  const isTaskSelected = (item: ChecklistTaskItem) =>
    tasks.some((t) => t.id === item.id || t.taskName === item.name);

  const toggleTask = (item: ChecklistTaskItem, checked: boolean) => {
    const nextTasks = checked
      ? isTaskSelected(item)
        ? tasks
        : [...tasks, toOnboardingTask(item)]
      : tasks.filter((t) => t.id !== item.id && t.taskName !== item.name);
    onChange?.({ ...state, tasks: nextTasks });
  };

  return (
    <Stack gap="xl">
      <Alert variant="info" title="Onboarding Checklist — Settings Driven">
        Checklist templates and tasks are loaded from Settings → Onboarding → Checklist Builder.
        Selected tasks are staged for review and managed in the Onboarding workflow after employee
        creation.
      </Alert>

      <Card padding="lg">
        <FormSection
          title="Onboarding Checklist Template"
          description="Select a configured checklist template from Settings to preview and assign onboarding tasks."
        >
          {loading ? (
            <Stack gap="sm">
              <Skeleton height="40px" />
              <Skeleton height="40px" />
            </Stack>
          ) : error ? (
            <Alert variant="error" title="Could not load checklist templates">
              {error}
            </Alert>
          ) : templates.length === 0 ? (
            <EmptyState
              title="No active checklist templates"
              description="Configure checklist templates in Settings → Onboarding → Checklist Builder to assign tasks during registration."
            />
          ) : (
            <Stack gap="lg">
              <FormField label="Checklist Template" htmlFor="onboarding-checklist-template">
                <Select
                  id="onboarding-checklist-template"
                  value={selectedTemplateId}
                  onChange={(e) => handleTemplateChange(e.target.value)}
                  options={[
                    { value: '', label: 'Select a checklist template...' },
                    ...templates.map((tpl) => ({
                      value: tpl.id,
                      label: `${tpl.name} (${tpl.tasks.length} ${tpl.tasks.length === 1 ? 'task' : 'tasks'})`,
                    })),
                  ]}
                />
              </FormField>

              {selectedTemplate && (
                <Stack gap="sm">
                  {selectedTemplate.tasks.length === 0 ? (
                    <EmptyState
                      title="No tasks in this template"
                      description="Add tasks to this checklist template in Settings → Onboarding → Checklist Builder."
                    />
                  ) : (
                    selectedTemplate.tasks.map((item) => {
                      const checked = isTaskSelected(item);
                      return (
                        <Inline key={item.id} justify="between" align="center" gap="md">
                          <Checkbox
                            id={`checklist-task-${item.id}`}
                            label={item.name}
                            checked={checked}
                            onChange={(e) => toggleTask(item, e.target.checked)}
                          />
                          <Inline gap="xs" align="center">
                            <Badge variant="neutral">
                              {item.specificRoleName || item.assignedTo.toUpperCase()}
                            </Badge>
                            <Badge variant="info">
                              {item.dueOffsetDays ? `Day +${item.dueOffsetDays}` : 'Day 0'}
                            </Badge>
                            {item.isRequired && <Badge variant="warning">Required</Badge>}
                          </Inline>
                        </Inline>
                      );
                    })
                  )}
                </Stack>
              )}
            </Stack>
          )}
        </FormSection>
      </Card>
    </Stack>
  );
}
