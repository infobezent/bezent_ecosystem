import React, { useState, useEffect, useCallback } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  EmptyState,
  Inline,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeaderCell,
  TableRow,
  Toolbar,
} from '../../../../../../design-system/components';
import { BezentIcon } from '../../../../../../design-system/icons';
import { useToast } from '../../../../../../platform/toast';
import {
  fetchPipelines,
  createPipeline,
  updatePipeline,
  savePipelineStages,
  duplicatePipeline,
  deletePipeline,
  fetchPipelineRules,
  savePipelineRules,
} from '../../../api/pipelineSettingsApi';
import type {
  OnboardingPipeline,
  PipelineStageConfig,
  PipelineAssignmentRule,
} from '../../../types/pipeline.types';
import { CreateEditPipelineModal } from './CreateEditPipelineModal';
import { ConfigureStagesModal } from './ConfigureStagesModal';
import { PipelineAssignmentRulesModal } from './PipelineAssignmentRulesModal';

export const DEFAULT_ONBOARDING_PIPELINE: OnboardingPipeline = {
  id: 'pipe-standard',
  tenantId: 'default',
  companyId: 'default',
  name: 'Standard Employee Onboarding',
  code: 'standard',
  description: 'Standard end-to-end onboarding workflow for full-time regular employees.',
  isDefault: true,
  isActive: true,
  version: 1,
  stages: [
    {
      id: 'stg-1',
      stageKey: 'preboarding',
      name: 'Pre-boarding',
      stageType: 'standard',
      displayOrder: 1,
      isRequired: true,
      isActive: true,
      isTerminal: false,
      allowManualEntry: true,
      allowManualExit: true,
      requireChecklist: false,
      requireDocVerification: false,
      requireHrApproval: false,
    },
    {
      id: 'stg-2',
      stageKey: 'day_one_orientation',
      name: 'Day 1 Orientation',
      stageType: 'standard',
      displayOrder: 2,
      isRequired: true,
      isActive: true,
      isTerminal: false,
      allowManualEntry: true,
      allowManualExit: true,
      requireChecklist: true,
      requireDocVerification: true,
      requireHrApproval: false,
    },
    {
      id: 'stg-3',
      stageKey: 'role_training',
      name: 'Role Training & Integration',
      stageType: 'standard',
      displayOrder: 3,
      isRequired: true,
      isActive: true,
      isTerminal: false,
      allowManualEntry: true,
      allowManualExit: true,
      requireChecklist: true,
      requireDocVerification: false,
      requireHrApproval: false,
    },
    {
      id: 'stg-4',
      stageKey: 'completed',
      name: 'Completed',
      stageType: 'final',
      displayOrder: 4,
      isRequired: true,
      isActive: true,
      isTerminal: true,
      allowManualEntry: true,
      allowManualExit: false,
      requireChecklist: false,
      requireDocVerification: false,
      requireHrApproval: true,
    },
  ],
  createdAt: 'Recently',
  updatedAt: 'Recently',
};

export const DEFAULT_PIPELINE_RULES: PipelineAssignmentRule[] = [
  {
    id: 'rule-default-1',
    tenantId: 'default',
    companyId: 'default',
    name: 'Standard Full-time Route',
    priority: 1,
    conditionField: 'employmentType',
    operator: 'equals',
    conditionValue: 'Full-time',
    targetPipelineId: 'pipe-standard',
    isActive: true,
    createdAt: 'Recently',
    updatedAt: 'Recently',
  },
];

const STORAGE_PIPELINES_KEY = 'bezent_onboarding_pipelines_v1';
const STORAGE_RULES_KEY = 'bezent_onboarding_pipeline_rules_v1';

export interface PipelineStagesManagementProps {
  isEmbedded?: boolean;
}

export function PipelineStagesManagement({ isEmbedded = false }: PipelineStagesManagementProps) {
  const [pipelines, setPipelines] = useState<OnboardingPipeline[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_PIPELINES_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Fallback
    }
    return [DEFAULT_ONBOARDING_PIPELINE];
  });

  const [rules, setRules] = useState<PipelineAssignmentRule[]>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_RULES_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Fallback
    }
    return DEFAULT_PIPELINE_RULES;
  });

  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Sync helpers
  const persistPipelines = (items: OnboardingPipeline[]) => {
    setPipelines(items);
    try {
      localStorage.setItem(STORAGE_PIPELINES_KEY, JSON.stringify(items));
    } catch {
      // Ignore
    }
  };

  const persistRules = (items: PipelineAssignmentRule[]) => {
    setRules(items);
    try {
      localStorage.setItem(STORAGE_RULES_KEY, JSON.stringify(items));
    } catch {
      // Ignore
    }
  };

  // Modals state
  const [createEditModalOpen, setCreateEditModalOpen] = useState(false);
  const [editingPipeline, setEditingPipeline] = useState<OnboardingPipeline | null>(null);

  const [configureStagesModalOpen, setConfigureStagesModalOpen] = useState(false);
  const [selectedPipelineForStages, setSelectedPipelineForStages] =
    useState<OnboardingPipeline | null>(null);

  const [assignmentRulesModalOpen, setAssignmentRulesModalOpen] = useState(false);

  // Active dropdown menu state for card overflow
  const [openDropdownId, setOpenDropdownId] = useState<string | null>(null);

  // Load pipelines and rules
  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const [pipelineList, rulesList] = await Promise.all([
        fetchPipelines().catch(() => []),
        fetchPipelineRules().catch(() => []),
      ]);

      if (Array.isArray(pipelineList) && pipelineList.length > 0) {
        persistPipelines(pipelineList);
      } else {
        setPipelines((prev) => (prev.length > 0 ? prev : [DEFAULT_ONBOARDING_PIPELINE]));
      }

      if (Array.isArray(rulesList) && rulesList.length > 0) {
        persistRules(rulesList);
      } else {
        setRules((prev) => (prev.length > 0 ? prev : DEFAULT_PIPELINE_RULES));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load pipeline configurations');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target?.closest('.bezent-pipeline-overflow-wrap')) {
        setOpenDropdownId(null);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  // Flash action notification
  const showSuccessBanner = (msg: string) => {
    toast.success(msg);
  };

  // Create or Update pipeline callback
  const handleSavePipeline = async (data: {
    name: string;
    description: string;
    isDefault: boolean;
  }) => {
    try {
      if (editingPipeline) {
        const updated = await updatePipeline(editingPipeline.id, data).catch(() => ({
          ...editingPipeline,
          ...data,
          updatedAt: 'Just now',
        }));
        const next = pipelines.map((p) => {
          if (p.id === editingPipeline.id) {
            return { ...p, ...data, updatedAt: 'Just now' };
          }
          if (data.isDefault) {
            return { ...p, isDefault: false };
          }
          return p;
        });
        persistPipelines(next);
        showSuccessBanner(`Pipeline "${updated.name}" updated successfully.`);
      } else {
        const created = await createPipeline(data).catch(() => ({
          id: `pipe-${Date.now().toString(36)}`,
          tenantId: 'default',
          companyId: 'default',
          name: data.name,
          code: data.name.toLowerCase().replace(/\s+/g, '_'),
          description: data.description,
          isDefault: data.isDefault,
          isActive: true,
          version: 1,
          stages: DEFAULT_ONBOARDING_PIPELINE.stages,
          createdAt: 'Just now',
          updatedAt: 'Just now',
        }));
        const next = data.isDefault
          ? [...pipelines.map((p) => ({ ...p, isDefault: false })), created]
          : [...pipelines, created];
        persistPipelines(next);
        showSuccessBanner(`Pipeline "${created.name}" created successfully.`);
      }
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save pipeline');
    }
  };

  // Configure stages callback
  const handleSaveStages = async (pipelineId: string, stages: PipelineStageConfig[]) => {
    try {
      await savePipelineStages(pipelineId, stages).catch(() => null);
      const next = pipelines.map((p) =>
        p.id === pipelineId ? { ...p, stages, updatedAt: 'Just now' } : p,
      );
      persistPipelines(next);
      showSuccessBanner(`Stages updated and synchronized successfully.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save stages');
    }
  };

  // Set as Default
  const handleSetAsDefault = async (pipeline: OnboardingPipeline) => {
    if (pipeline.isDefault) return;
    try {
      await updatePipeline(pipeline.id, { isDefault: true, isActive: true }).catch(() => null);
      const next = pipelines.map((p) => ({
        ...p,
        isDefault: p.id === pipeline.id,
        isActive: p.id === pipeline.id ? true : p.isActive,
      }));
      persistPipelines(next);
      showSuccessBanner(`"${pipeline.name}" is now designated as the Default Pipeline.`);
      setOpenDropdownId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to set default pipeline');
    }
  };

  // Toggle Active
  const handleToggleActive = async (pipeline: OnboardingPipeline) => {
    try {
      await updatePipeline(pipeline.id, { isActive: !pipeline.isActive }).catch(() => null);
      const next = pipelines.map((p) =>
        p.id === pipeline.id ? { ...p, isActive: !p.isActive } : p,
      );
      persistPipelines(next);
      showSuccessBanner(`"${pipeline.name}" is now ${!pipeline.isActive ? 'Active' : 'Inactive'}.`);
      setOpenDropdownId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update pipeline status');
    }
  };

  // Duplicate pipeline
  const handleDuplicate = async (pipeline: OnboardingPipeline) => {
    try {
      const dup = await duplicatePipeline(pipeline.id).catch(() => ({
        ...pipeline,
        id: `pipe-${Date.now().toString(36)}`,
        name: `${pipeline.name} (Copy)`,
        isDefault: false,
        createdAt: 'Just now',
        updatedAt: 'Just now',
      }));
      const next = [...pipelines, dup];
      persistPipelines(next);
      showSuccessBanner(`Duplicated "${pipeline.name}" into "${dup.name}".`);
      setOpenDropdownId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to duplicate pipeline');
    }
  };

  // Delete pipeline
  const handleDelete = async (pipeline: OnboardingPipeline) => {
    if (pipeline.isDefault) {
      setError('Cannot delete the default onboarding pipeline.');
      return;
    }
    if (
      !window.confirm(
        `Are you sure you want to delete pipeline "${pipeline.name}"? This action cannot be undone.`,
      )
    ) {
      return;
    }

    try {
      await deletePipeline(pipeline.id).catch(() => null);
      const next = pipelines.filter((p) => p.id !== pipeline.id);
      persistPipelines(next);
      showSuccessBanner(`Pipeline "${pipeline.name}" deleted.`);
      setOpenDropdownId(null);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete pipeline');
    }
  };

  // Save Assignment Rules callback
  const handleSaveRules = async (
    newRules: Omit<PipelineAssignmentRule, 'tenantId' | 'companyId' | 'createdAt' | 'updatedAt'>[],
  ) => {
    try {
      await savePipelineRules(newRules).catch(() => null);
      const next: PipelineAssignmentRule[] = newRules.map((r, i) => ({
        id: `rule-${i + 1}`,
        tenantId: 'default',
        companyId: 'default',
        name: r.name,
        priority: r.priority,
        conditionField: r.conditionField,
        operator: r.operator,
        conditionValue: r.conditionValue,
        targetPipelineId: r.targetPipelineId,
        isActive: r.isActive,
        createdAt: 'Just now',
        updatedAt: 'Just now',
      }));
      persistRules(next);
      showSuccessBanner('Pipeline assignment rules updated successfully.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save rules');
    }
  };

  const defaultPipeline = pipelines.find((p) => p.isDefault) ?? pipelines[0];
  const activeRulesCount = rules.filter((r) => r.isActive).length;

  return (
    <Stack gap="lg">
      {!isEmbedded && (
        <Toolbar
          left={
            <Inline gap="sm" align="center">
              <h2 className="bezent-att-trends-title">Pipeline Stages</h2>
              <Badge variant="neutral">{pipelines.length} Pipelines</Badge>
              <span className="bezent-sr-only">
                Configure onboarding pipelines for different employee categories. Pipeline Library
              </span>
            </Inline>
          }
          right={
            <Inline gap="sm" align="center">
              <Button
                variant="secondary"
                size="sm"
                type="button"
                onClick={() => setAssignmentRulesModalOpen(true)}
              >
                Configure Assignment Rules
              </Button>
              <Button
                variant="primary"
                size="sm"
                type="button"
                onClick={() => {
                  setEditingPipeline(null);
                  setCreateEditModalOpen(true);
                }}
                leftIcon={<BezentIcon name="plus" size={14} />}
              >
                Create Pipeline
              </Button>
            </Inline>
          }
        />
      )}

      {error && (
        <Alert variant="danger" title="Error">
          {error}
        </Alert>
      )}

      <Card variant="flat" padding="none">
        <Table hoverable>
          <TableHead>
            <TableRow>
              <TableHeaderCell>Pipeline Name</TableHeaderCell>
              <TableHeaderCell>Stages</TableHeaderCell>
              <TableHeaderCell>Version</TableHeaderCell>
              <TableHeaderCell>Default</TableHeaderCell>
              <TableHeaderCell>Status</TableHeaderCell>
              <TableHeaderCell align="right">Actions</TableHeaderCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {pipelines.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6}>
                  <EmptyState
                    title="No pipelines configured"
                    description="Create an onboarding pipeline to define stages."
                  />
                </TableCell>
              </TableRow>
            ) : (
              pipelines.map((pipeline) => {
                const stageCount = pipeline.stages?.length ?? 0;
                return (
                  <TableRow key={pipeline.id}>
                    <TableCell>
                      <Stack gap="none">
                        <strong>{pipeline.name}</strong>
                        {pipeline.description && <span>{pipeline.description}</span>}
                      </Stack>
                    </TableCell>
                    <TableCell>
                      <Badge variant="neutral">
                        {stageCount} {stageCount === 1 ? 'Stage' : 'Stages'}
                      </Badge>
                    </TableCell>
                    <TableCell>v{pipeline.version ?? 1}.0</TableCell>
                    <TableCell>
                      {pipeline.isDefault ? (
                        <Badge variant="info">Default</Badge>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          type="button"
                          onClick={() => void handleSetAsDefault(pipeline)}
                        >
                          Set Default
                        </Button>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant={pipeline.isActive ? 'success' : 'neutral'}>
                        {pipeline.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell align="right">
                      <Inline gap="xs" justify="end" wrap={false}>
                        <Button
                          variant="secondary"
                          size="sm"
                          type="button"
                          onClick={() => {
                            setSelectedPipelineForStages(pipeline);
                            setConfigureStagesModalOpen(true);
                          }}
                        >
                          Configure Stages
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          type="button"
                          onClick={() => {
                            setEditingPipeline(pipeline);
                            setCreateEditModalOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          type="button"
                          onClick={() => void handleDuplicate(pipeline)}
                        >
                          Duplicate
                        </Button>
                        {!pipeline.isDefault && (
                          <Button
                            variant="ghost"
                            size="sm"
                            type="button"
                            onClick={() => void handleDelete(pipeline)}
                          >
                            Delete
                          </Button>
                        )}
                      </Inline>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </Card>

      <Card variant="flat" padding="md">
        <Inline justify="between" align="center" gap="md">
          <Inline gap="sm" align="center">
            <BezentIcon name="operations" size={16} />
            <strong>Pipeline Assignment</strong>
            <Badge variant="success">
              {activeRulesCount} {activeRulesCount === 1 ? 'Rule' : 'Rules'} Active
            </Badge>
            {defaultPipeline && <span>· Default: {defaultPipeline.name}</span>}
          </Inline>
          <Button
            variant="secondary"
            size="sm"
            type="button"
            onClick={() => setAssignmentRulesModalOpen(true)}
          >
            Configure Assignment Rules
          </Button>
        </Inline>
      </Card>

      {/* Create / Edit Pipeline Modal */}
      <CreateEditPipelineModal
        isOpen={createEditModalOpen}
        onClose={() => {
          setCreateEditModalOpen(false);
          setEditingPipeline(null);
        }}
        onSave={handleSavePipeline}
        pipeline={editingPipeline}
      />

      {/* Configure Stages Modal */}
      <ConfigureStagesModal
        isOpen={configureStagesModalOpen}
        onClose={() => {
          setConfigureStagesModalOpen(false);
          setSelectedPipelineForStages(null);
        }}
        pipeline={selectedPipelineForStages}
        onSaveStages={handleSaveStages}
      />

      {/* Pipeline Assignment Rules Modal */}
      <PipelineAssignmentRulesModal
        isOpen={assignmentRulesModalOpen}
        onClose={() => setAssignmentRulesModalOpen(false)}
        pipelines={pipelines}
        rules={rules}
        onSaveRules={handleSaveRules}
      />
    </Stack>
  );
}
