import { randomUUID } from 'node:crypto';
import { OnboardingRepository } from '../repository/onboarding.repository.js';
import { OnboardingSettingsService } from '../../settings/onboarding/service/settings.service.js';
import type {
  CreateNewHireDto,
  CreateCaseDto,
  UpdateDraftDto,
  SubmitCaseDto,
  TransitionStageDto,
  WithdrawCaseDto,
  OnboardingCaseListItem,
  OnboardingCaseHistoryItem,
  OnboardingTableColumnConfig,
  OnboardingColumnDataType,
  PaginatedNewHiresResult,
  ListNewHiresParams,
} from '../types/onboarding.types.js';

export const DEFAULT_ONBOARDING_COLUMNS: readonly OnboardingTableColumnConfig[] = [
  {
    key: 'newHire',
    label: 'New Hire',
    kind: 'default',
    fixed: true,
    visible: true,
    order: 0,
    width: 260,
  },
  { key: 'department', label: 'Department', kind: 'default', visible: true, order: 1, width: 170 },
  {
    key: 'location',
    label: 'Work Location',
    kind: 'default',
    visible: false,
    order: 2,
    width: 160,
  },
  {
    key: 'employment',
    label: 'Employment Type',
    kind: 'default',
    visible: false,
    order: 3,
    width: 150,
  },
  {
    key: 'joiningDate',
    label: 'Date of Joining',
    kind: 'default',
    visible: true,
    order: 4,
    width: 140,
  },
  { key: 'stage', label: 'Onboarding Stage', kind: 'default', visible: true, order: 5, width: 180 },
  { key: 'progress', label: 'Progress', kind: 'default', visible: true, order: 6, width: 130 },
  { key: 'assignedHr', label: 'Assigned HR', kind: 'default', visible: true, order: 7, width: 160 },
  {
    key: 'actions',
    label: 'Actions',
    kind: 'default',
    fixed: true,
    visible: true,
    order: 999,
    width: 130,
  },
];

const VALID_COL_TYPES: OnboardingColumnDataType[] = [
  'text',
  'number',
  'date',
  'dropdown',
  'checkbox',
];
import {
  NotFoundError,
  ConflictError,
  BadRequestError,
  AppError,
} from '../../../../app/errors/AppError.js';

export class OnboardingService {
  constructor(
    private readonly repo = new OnboardingRepository(),
    private readonly settingsService = new OnboardingSettingsService(),
  ) {}

  private async ensureOnboardingEnabled(tenantId: string, companyId: string): Promise<void> {
    const generalSettings = await this.settingsService.getGeneralSettings(tenantId, companyId);
    if (!generalSettings.onboardingEnabled) {
      throw new AppError(
        'Onboarding is currently disabled for this organization',
        400,
        'ONBOARDING_DISABLED',
      );
    }
  }

  async listNewHires(
    tenantId: string,
    companyId: string,
    params?: ListNewHiresParams,
  ): Promise<PaginatedNewHiresResult> {
    const page = params?.page ?? 1;
    const pageSize = params?.pageSize ?? 25;
    return this.repo.listNewHiresPaginated(tenantId, companyId, {
      ...params,
      page,
      pageSize,
    });
  }

  async listNewHiresForExport(
    tenantId: string,
    companyId: string,
    params?: ListNewHiresParams,
  ): Promise<OnboardingCaseListItem[]> {
    const first = await this.repo.listNewHiresPaginated(tenantId, companyId, {
      ...params,
      page: 1,
      pageSize: 100,
    });
    const all = [...first.items];
    const totalPages = first.pagination.totalPages || 1;
    for (let p = 2; p <= totalPages; p++) {
      const next = await this.repo.listNewHiresPaginated(tenantId, companyId, {
        ...params,
        page: p,
        pageSize: 100,
      });
      all.push(...next.items);
    }
    return all;
  }

  async listCases(
    tenantId: string,
    companyId: string,
    filters?: { status?: string },
  ): Promise<OnboardingCaseListItem[]> {
    return this.repo.listByCompany(tenantId, companyId, filters);
  }

  async getCaseById(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<OnboardingCaseListItem> {
    const item = await this.repo.getById(tenantId, companyId, id);
    if (!item) {
      throw new NotFoundError(`Onboarding case not found for ID: ${id}`);
    }
    return item;
  }

  async getNewHireById(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<OnboardingCaseListItem> {
    return this.getCaseById(tenantId, companyId, id);
  }

  async createNewHire(
    tenantId: string,
    companyId: string,
    dto: CreateNewHireDto,
  ): Promise<OnboardingCaseListItem> {
    await this.ensureOnboardingEnabled(tenantId, companyId);

    const existingDuplicate = await this.repo.findActiveByEmail(tenantId, companyId, dto.email);
    if (existingDuplicate) {
      throw new ConflictError(
        `An active onboarding record already exists for email '${dto.email}'.`,
        'ONBOARDING_DUPLICATE_EMAIL',
      );
    }

    const id = `case_${randomUUID()}`;

    await this.repo.create({
      id,
      tenantId,
      companyId,
      departmentId: dto.departmentId,
      designationId: dto.designationId,
      locationId: dto.locationId ?? null,
      firstName: dto.firstName,
      lastName: dto.lastName ?? null,
      email: dto.email,
      phone: dto.phone ?? null,
      joiningDate: dto.joiningDate,
      employmentType: dto.employmentType ?? 'full_time',
      stage: 'preboarding',
      status: 'active',
      version: 1,
    });

    const fullRecord = await this.repo.getById(tenantId, companyId, id);
    if (!fullRecord) {
      throw new Error('Failed to retrieve newly created onboarding case');
    }
    return fullRecord;
  }

  async createCase(
    tenantId: string,
    companyId: string,
    dto: CreateCaseDto,
  ): Promise<OnboardingCaseListItem> {
    const id = `case_${randomUUID()}`;
    const status = dto.status ?? 'draft';

    if (status === 'active') {
      await this.ensureOnboardingEnabled(tenantId, companyId);
    }

    await this.repo.create({
      id,
      tenantId,
      companyId,
      departmentId: dto.departmentId ?? null,
      designationId: dto.designationId ?? null,
      locationId: dto.locationId ?? null,
      firstName: dto.firstName ?? null,
      lastName: dto.lastName ?? null,
      email: dto.email ?? null,
      phone: dto.phone ?? null,
      joiningDate: dto.joiningDate ?? null,
      employmentType: dto.employmentType ?? 'full_time',
      stage: 'preboarding',
      status,
      version: 1,
      draftPayload: dto.draftPayload ?? null,
    });

    const fullRecord = await this.repo.getById(tenantId, companyId, id);
    if (!fullRecord) {
      throw new Error('Failed to retrieve newly created onboarding case');
    }
    return fullRecord;
  }

  async updateDraft(
    tenantId: string,
    companyId: string,
    id: string,
    dto: UpdateDraftDto,
  ): Promise<OnboardingCaseListItem> {
    const existing = await this.getCaseById(tenantId, companyId, id);
    if (existing.status !== 'draft') {
      throw new ConflictError(
        `Cannot update draft: Case ${id} is in '${existing.status}' status, not 'draft'`,
      );
    }
    return this.applyCaseUpdate(tenantId, companyId, id, existing, dto);
  }

  async updateCase(
    tenantId: string,
    companyId: string,
    id: string,
    dto: UpdateDraftDto,
  ): Promise<OnboardingCaseListItem> {
    const existing = await this.getCaseById(tenantId, companyId, id);
    if (existing.status === 'completed' || existing.status === 'withdrawn') {
      throw new ConflictError(`Cannot update case: Case ${id} is already '${existing.status}'`);
    }
    return this.applyCaseUpdate(tenantId, companyId, id, existing, dto);
  }

  private async applyCaseUpdate(
    tenantId: string,
    companyId: string,
    id: string,
    existing: OnboardingCaseListItem,
    dto: UpdateDraftDto,
  ): Promise<OnboardingCaseListItem> {
    const expectedVersion = dto.version ?? existing.version;

    const updated = await this.repo.updateWithVersion(tenantId, companyId, id, expectedVersion, {
      firstName: dto.firstName !== undefined ? dto.firstName : existing.firstName,
      lastName: dto.lastName !== undefined ? dto.lastName : existing.lastName,
      email: dto.email !== undefined ? dto.email : existing.email,
      phone: dto.phone !== undefined ? dto.phone : existing.phone,
      departmentId: dto.departmentId !== undefined ? dto.departmentId : existing.departmentId,
      designationId: dto.designationId !== undefined ? dto.designationId : existing.designationId,
      locationId: dto.locationId !== undefined ? dto.locationId : existing.locationId,
      joiningDate: dto.joiningDate !== undefined ? dto.joiningDate : existing.joiningDate,
      employmentType:
        dto.employmentType !== undefined ? dto.employmentType : existing.employmentType,
      draftPayload: dto.draftPayload !== undefined ? dto.draftPayload : existing.draftPayload,
    });

    if (!updated) {
      throw new ConflictError(
        `Optimistic lock conflict: Case ${id} has been modified by another operation (expected version ${expectedVersion})`,
      );
    }

    const fullRecord = await this.repo.getById(tenantId, companyId, id);
    if (!fullRecord) {
      throw new Error('Failed to retrieve updated onboarding case');
    }
    return fullRecord;
  }

  async submitCase(
    tenantId: string,
    companyId: string,
    id: string,
    dto: SubmitCaseDto,
  ): Promise<OnboardingCaseListItem> {
    await this.ensureOnboardingEnabled(tenantId, companyId);

    const existing = await this.getCaseById(tenantId, companyId, id);
    if (existing.status !== 'draft') {
      throw new ConflictError(
        `Cannot submit case: Case ${id} is in '${existing.status}' status, not 'draft'`,
      );
    }

    const expectedVersion = dto.version ?? existing.version;

    const updated = await this.repo.updateWithVersion(tenantId, companyId, id, expectedVersion, {
      firstName: dto.firstName,
      lastName: dto.lastName ?? null,
      email: dto.email,
      phone: dto.phone ?? null,
      departmentId: dto.departmentId,
      designationId: dto.designationId,
      locationId: dto.locationId ?? null,
      joiningDate: dto.joiningDate,
      employmentType: dto.employmentType ?? 'full_time',
      status: 'active',
    });

    if (!updated) {
      throw new ConflictError(
        `Optimistic lock conflict: Case ${id} has been modified by another operation (expected version ${expectedVersion})`,
      );
    }

    const fullRecord = await this.repo.getById(tenantId, companyId, id);
    if (!fullRecord) {
      throw new Error('Failed to retrieve submitted onboarding case');
    }
    return fullRecord;
  }

  async deleteDraft(tenantId: string, companyId: string, id: string): Promise<void> {
    const existing = await this.getCaseById(tenantId, companyId, id);
    if (existing.status !== 'draft') {
      throw new ConflictError(
        `Cannot delete case: Only 'draft' cases can be discarded (case is in '${existing.status}' status)`,
      );
    }

    const deleted = await this.repo.deleteDraft(tenantId, companyId, id);
    if (!deleted) {
      throw new NotFoundError(`Draft case not found or not in draft status: ${id}`);
    }
  }

  async transitionStage(
    tenantId: string,
    companyId: string,
    id: string,
    dto: TransitionStageDto,
    actorLabel?: string,
  ): Promise<OnboardingCaseListItem> {
    const existing = await this.getCaseById(tenantId, companyId, id);

    if (existing.status === 'draft') {
      throw new BadRequestError(
        `Cannot transition stage: Case ${id} is in 'draft' status. Submit the case to activate first.`,
      );
    }
    if (existing.status === 'withdrawn') {
      throw new BadRequestError(
        `Cannot transition stage: Case ${id} is 'withdrawn' and cannot be progressed.`,
      );
    }
    if (existing.status === 'completed') {
      throw new BadRequestError(`Cannot transition stage: Case ${id} is already 'completed'.`);
    }
    if (existing.status !== 'active') {
      throw new BadRequestError(
        `Cannot transition stage: Only active cases can transition (current status: '${existing.status}').`,
      );
    }

    if (dto.toStage === existing.stage) {
      throw new BadRequestError(`Case ${id} is already in '${dto.toStage}' stage.`);
    }

    const stageConfigs = await this.settingsService.getStageConfigs(tenantId, companyId);
    const targetConfig = stageConfigs.find((s) => s.stageKey === dto.toStage);
    if (!targetConfig) {
      throw new BadRequestError(
        `Target stage '${dto.toStage}' is not configured for this organization.`,
        'STAGE_NOT_FOUND',
      );
    }
    if (!targetConfig.isActive) {
      throw new BadRequestError(
        `Target stage '${dto.toStage}' is disabled in organization stage configuration.`,
        'STAGE_INACTIVE',
      );
    }

    const currentConfig = stageConfigs.find((s) => s.stageKey === existing.stage);
    const sortedStages = [...stageConfigs].sort((a, b) => a.displayOrder - b.displayOrder);
    const activeStages = sortedStages.filter((s) => s.isActive);

    let action: 'transition' | 'revert' | 'complete' = 'transition';

    if (currentConfig) {
      const currentOrder = currentConfig.displayOrder;
      const targetOrder = targetConfig.displayOrder;

      if (targetOrder > currentOrder) {
        // Forward transition: verify intermediate active required stages are not skipped
        const intermediateRequired = activeStages.filter(
          (s) => s.displayOrder > currentOrder && s.displayOrder < targetOrder && s.isRequired,
        );
        if (intermediateRequired.length > 0) {
          const firstSkipped = intermediateRequired[0]!;
          throw new BadRequestError(
            `Cannot skip required stage '${firstSkipped.name}' (${firstSkipped.stageKey}).`,
            'STAGE_SKIPPED_REQUIRED',
          );
        }
        action = targetConfig.isTerminal || dto.toStage === 'completed' ? 'complete' : 'transition';
      } else if (targetOrder < currentOrder) {
        // Revert: can only revert to immediate previous active stage
        const activeBeforeCurrent = activeStages
          .filter((s) => s.displayOrder < currentOrder)
          .sort((a, b) => b.displayOrder - a.displayOrder);
        const immediatePrev = activeBeforeCurrent[0];

        if (!immediatePrev || immediatePrev.stageKey !== targetConfig.stageKey) {
          const prevName = immediatePrev ? immediatePrev.name : 'previous active stage';
          throw new BadRequestError(
            `Cannot revert across multiple stages. You may only revert to the immediate previous active stage '${prevName}'.`,
            'STAGE_INVALID_REVERT',
          );
        }
        action = 'revert';
      } else {
        throw new BadRequestError(`Case ${id} is already in '${dto.toStage}' stage.`);
      }
    } else {
      action = targetConfig.isTerminal || dto.toStage === 'completed' ? 'complete' : 'transition';
    }

    if (
      action === 'complete' &&
      existing.progress &&
      existing.progress.mandatoryIncompleteCount > 0
    ) {
      throw new BadRequestError(
        `Cannot complete onboarding: ${existing.progress.mandatoryIncompleteCount} mandatory task(s) or required document(s) remain incomplete.`,
        'MANDATORY_TASKS_INCOMPLETE',
      );
    }

    const success = await this.repo.transitionStageWithHistory(
      tenantId,
      companyId,
      id,
      dto.version,
      existing.stage,
      dto.toStage,
      action,
      dto.notes ?? (actorLabel ? `By: ${actorLabel}` : undefined),
    );

    if (!success) {
      throw new ConflictError(
        `Optimistic lock conflict: Case ${id} has been modified by another operation (expected version ${dto.version})`,
      );
    }

    const fullRecord = await this.repo.getById(tenantId, companyId, id);
    if (!fullRecord) {
      throw new Error('Failed to retrieve updated onboarding case');
    }
    return fullRecord;
  }

  async withdrawCase(
    tenantId: string,
    companyId: string,
    id: string,
    dto: WithdrawCaseDto,
    actorLabel?: string,
  ): Promise<OnboardingCaseListItem> {
    const existing = await this.getCaseById(tenantId, companyId, id);

    if (existing.status === 'draft') {
      throw new BadRequestError(
        `Cannot withdraw case: Case ${id} is in 'draft' status. Discard the draft instead.`,
      );
    }
    if (existing.status === 'withdrawn') {
      throw new BadRequestError(`Case ${id} is already withdrawn.`);
    }
    if (existing.status === 'completed') {
      throw new BadRequestError(`Cannot withdraw case: Case ${id} is already completed.`);
    }
    if (existing.status !== 'active') {
      throw new BadRequestError(
        `Cannot withdraw case: Only active cases can be withdrawn (current status: '${existing.status}').`,
      );
    }

    if (!dto.reason || !dto.reason.trim()) {
      throw new BadRequestError('Withdrawal reason is required.');
    }

    const success = await this.repo.withdrawWithHistory(
      tenantId,
      companyId,
      id,
      dto.version,
      existing.stage,
      dto.reason.trim(),
    );

    if (!success) {
      throw new ConflictError(
        `Optimistic lock conflict: Case ${id} has been modified by another operation (expected version ${dto.version})`,
      );
    }

    const fullRecord = await this.repo.getById(tenantId, companyId, id);
    if (!fullRecord) {
      throw new Error('Failed to retrieve withdrawn onboarding case');
    }
    return fullRecord;
  }

  async getCaseHistory(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<OnboardingCaseHistoryItem[]> {
    await this.getCaseById(tenantId, companyId, id);
    return this.repo.getHistoryByCaseId(tenantId, companyId, id);
  }

  async getTableColumns(
    tenantId: string,
    companyId: string,
  ): Promise<OnboardingTableColumnConfig[]> {
    const stored = await this.repo.getTableColumnsConfig(tenantId, companyId).catch(() => null);
    if (!stored || stored.length === 0) {
      return DEFAULT_ONBOARDING_COLUMNS.map((c) => ({ ...c }));
    }

    const byKey = new Map(stored.map((c) => [c.key, c]));
    const merged: OnboardingTableColumnConfig[] = DEFAULT_ONBOARDING_COLUMNS.map((def) => {
      const saved = byKey.get(def.key);
      if (!saved) return { ...def };
      return {
        ...def,
        visible: def.fixed ? true : Boolean(saved.visible),
        order: typeof saved.order === 'number' ? saved.order : def.order,
        width:
          typeof saved.width === 'number' && saved.width >= 90 && saved.width <= 500
            ? saved.width
            : def.width,
      };
    });

    const defaultKeys = new Set(DEFAULT_ONBOARDING_COLUMNS.map((d) => d.key));
    for (const col of stored) {
      if (col.kind === 'custom' && !defaultKeys.has(col.key)) {
        merged.push({
          ...col,
          kind: 'custom',
          fixed: false,
          visible: Boolean(col.visible),
        });
      }
    }

    return merged.sort((a, b) => a.order - b.order);
  }

  async saveTableColumns(
    tenantId: string,
    companyId: string,
    inputColumns: unknown,
  ): Promise<OnboardingTableColumnConfig[]> {
    if (!Array.isArray(inputColumns)) {
      throw new BadRequestError('columns must be an array.');
    }

    const defaultKeys = new Set(DEFAULT_ONBOARDING_COLUMNS.map((d) => d.key));
    const seenKeys = new Set<string>();
    const sanitized: OnboardingTableColumnConfig[] = [];

    for (let i = 0; i < inputColumns.length; i++) {
      const raw = inputColumns[i] as Record<string, unknown>;
      if (!raw || typeof raw !== 'object') continue;
      const key = typeof raw.key === 'string' ? raw.key.trim() : '';
      const label = typeof raw.label === 'string' ? raw.label.trim() : '';
      if (!key || !label) {
        throw new BadRequestError('Each column must have a non-empty key and label.');
      }
      if (seenKeys.has(key)) {
        throw new BadRequestError(`Duplicate column key '${key}'.`);
      }
      seenKeys.add(key);

      const isDefault = defaultKeys.has(key);
      const def = DEFAULT_ONBOARDING_COLUMNS.find((d) => d.key === key);
      const dataType = VALID_COL_TYPES.includes(raw.dataType as OnboardingColumnDataType)
        ? (raw.dataType as OnboardingColumnDataType)
        : 'text';

      sanitized.push({
        key,
        label: isDefault && def ? def.label : label.slice(0, 60),
        kind: isDefault ? 'default' : 'custom',
        fixed: def?.fixed ?? false,
        visible: def?.fixed ? true : Boolean(raw.visible),
        order: typeof raw.order === 'number' ? raw.order : i,
        width:
          typeof raw.width === 'number' && raw.width >= 90 && raw.width <= 500
            ? Math.round(raw.width)
            : (def?.width ?? 160),
        ...(isDefault
          ? {}
          : {
              dataType,
              options: Array.isArray(raw.options)
                ? raw.options.map((o) => String(o).trim()).filter(Boolean)
                : undefined,
              defaultValue:
                raw.defaultValue !== undefined
                  ? (raw.defaultValue as string | number | boolean | null)
                  : null,
              required: Boolean(raw.required),
            }),
      });
    }

    // Ensure all default columns exist
    for (const def of DEFAULT_ONBOARDING_COLUMNS) {
      if (!seenKeys.has(def.key)) {
        sanitized.push({ ...def });
      }
    }

    sanitized.sort((a, b) => a.order - b.order);
    await this.repo.saveTableColumnsConfig(tenantId, companyId, sanitized);
    return this.getTableColumns(tenantId, companyId);
  }
}
