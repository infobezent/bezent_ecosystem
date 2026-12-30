import { randomUUID } from 'node:crypto';
import { getDb } from '../../../../db/connection.js';
import {
  onboardingCases,
  onboardingCaseStageHistory,
  formCustomizations,
  departments,
  designations,
  locations,
  type NewOnboardingCase,
  type OnboardingCase,
} from '../../../../db/schema.js';
import {
  eq,
  and,
  ne,
  desc,
  asc,
  like,
  or,
  count,
  inArray,
  gte,
  lte,
  sql,
  type SQL,
} from 'drizzle-orm';
import type {
  OnboardingCaseListItem,
  OnboardingCaseHistoryItem,
  OnboardingProgressSummary,
  OnboardingTableColumnConfig,
  PaginatedNewHiresResult,
  StageCounts,
  ListNewHiresParams,
} from '../types/onboarding.types.js';

function computeOnboardingProgress(
  stage: string,
  status: string,
  draftPayload?: Record<string, unknown> | null,
): OnboardingProgressSummary {
  const payload = (draftPayload ?? {}) as Record<string, unknown>;
  const formData = (payload.formData ?? {}) as Record<string, unknown>;
  const onboardingSection = (formData.onboarding ?? {}) as Record<string, unknown>;
  const reviewData = (payload.reviewData ?? {}) as Record<string, unknown>;
  const docsSection = (reviewData.documents ?? {}) as Record<string, unknown>;

  const rawTasks = Array.isArray(payload.checklist)
    ? payload.checklist
    : Array.isArray(payload.tasks)
      ? payload.tasks
      : Array.isArray(onboardingSection.tasks)
        ? onboardingSection.tasks
        : [];

  const rawDocs = Array.isArray(docsSection.items) ? docsSection.items : [];
  const today = new Date().toISOString().slice(0, 10);

  let completedTasks = 0;
  const totalTasks = rawTasks.length;
  let overdueTasksCount = 0;
  let mandatoryIncompleteCount = 0;

  for (const t of rawTasks) {
    const task = t as Record<string, unknown>;
    const taskStatus = String(task.status ?? '').toLowerCase();
    const isDone = taskStatus === 'completed' || taskStatus === 'done' || task.completed === true;
    const isMandatory = task.isRequired !== false && task.mandatory !== false;
    if (isDone) {
      completedTasks += 1;
    } else {
      if (isMandatory) mandatoryIncompleteCount += 1;
      const dueDate = typeof task.dueDate === 'string' ? task.dueDate.slice(0, 10) : '';
      if (dueDate && /^\d{4}-\d{2}-\d{2}$/.test(dueDate) && dueDate < today) {
        overdueTasksCount += 1;
      }
    }
  }

  let pendingDocumentsCount = 0;
  let verifiedDocsCount = 0;
  for (const d of rawDocs) {
    const doc = d as Record<string, unknown>;
    const docStatus = String(doc.status ?? 'Pending').toLowerCase();
    const isRequired = Boolean(doc.isRequired);
    if (docStatus === 'verified') {
      verifiedDocsCount += 1;
    } else if (isRequired) {
      pendingDocumentsCount += 1;
      mandatoryIncompleteCount += 1;
    }
  }

  const totalItems =
    totalTasks +
    (rawDocs.length > 0
      ? rawDocs.filter((d) => (d as Record<string, unknown>).isRequired).length
      : 0);
  const completedItems = completedTasks + verifiedDocsCount;

  let percentage: number;
  if (status === 'completed' || stage === 'completed') {
    percentage = 100;
  } else if (totalItems > 0) {
    percentage = Math.min(100, Math.round((completedItems / totalItems) * 100));
  } else {
    percentage =
      status === 'draft' ? 10 : stage === 'induction' ? 75 : stage === 'documents' ? 50 : 25;
  }

  const pendingApprovalsCount =
    typeof payload.pendingApprovalsCount === 'number' ? payload.pendingApprovalsCount : 0;

  return {
    completedCount: completedItems,
    totalCount: totalItems,
    percentage,
    pendingDocumentsCount,
    overdueTasksCount,
    pendingApprovalsCount,
    mandatoryIncompleteCount,
  };
}

function enrichCaseRow(
  r: Omit<
    OnboardingCaseListItem,
    'fullName' | 'candidateCode' | 'assignedHrId' | 'assignedHrName' | 'progress'
  >,
): OnboardingCaseListItem {
  const payload = (r.draftPayload ?? {}) as Record<string, unknown>;
  const formData = (payload.formData ?? {}) as Record<string, unknown>;
  const general = (formData.general ?? {}) as Record<string, unknown>;
  const personal = (formData.personal ?? {}) as Record<string, unknown>;
  const onboardingSec = (formData.onboarding ?? {}) as Record<string, unknown>;
  const answers = (payload.answers ?? {}) as Record<string, unknown>;

  const resolvedFirst =
    r.firstName?.trim() ||
    (typeof personal.firstName === 'string' && personal.firstName.trim()) ||
    (typeof answers['personal.firstName'] === 'string' &&
      (answers['personal.firstName'] as string).trim()) ||
    '';
  const resolvedLast =
    r.lastName?.trim() ||
    (typeof personal.lastName === 'string' && personal.lastName.trim()) ||
    (typeof answers['personal.lastName'] === 'string' &&
      (answers['personal.lastName'] as string).trim()) ||
    '';
  const fallbackCandidateName =
    typeof payload.candidateName === 'string' && payload.candidateName.trim()
      ? payload.candidateName.trim()
      : '';
  const combinedName =
    resolvedFirst && resolvedLast
      ? `${resolvedFirst} ${resolvedLast}`
      : resolvedFirst || resolvedLast || fallbackCandidateName || 'Name Not Available';

  const rawCode =
    (typeof payload.candidateNumber === 'string' && payload.candidateNumber.trim()) ||
    (typeof payload.employeeId === 'string' && payload.employeeId.trim()) ||
    (typeof general.employeeId === 'string' && general.employeeId.trim()) ||
    `NH-${r.id
      .replace(/^case_/, '')
      .slice(0, 6)
      .toUpperCase()}`;

  const assignedHrId =
    typeof payload.assignedHrId === 'string' && payload.assignedHrId.trim()
      ? payload.assignedHrId.trim()
      : null;
  const assignedHrName =
    (typeof payload.assignedHrName === 'string' && payload.assignedHrName.trim()) ||
    (typeof general.assignedHrName === 'string' && general.assignedHrName.trim()) ||
    (typeof onboardingSec.assignedHrName === 'string' && onboardingSec.assignedHrName.trim()) ||
    null;

  return {
    ...r,
    fullName: combinedName,
    candidateCode: rawCode,
    assignedHrId,
    assignedHrName,
    progress: computeOnboardingProgress(r.stage, r.status, r.draftPayload),
  };
}

export class OnboardingRepository {
  async listByCompany(
    tenantId: string,
    companyId: string,
    filters?: { status?: string },
  ): Promise<OnboardingCaseListItem[]> {
    const db = getDb();

    const conditions = [
      eq(onboardingCases.tenantId, tenantId),
      eq(onboardingCases.companyId, companyId),
    ];

    if (filters?.status) {
      conditions.push(
        eq(onboardingCases.status, filters.status as OnboardingCaseListItem['status']),
      );
    }

    const rows = await db
      .select({
        id: onboardingCases.id,
        tenantId: onboardingCases.tenantId,
        companyId: onboardingCases.companyId,
        firstName: onboardingCases.firstName,
        lastName: onboardingCases.lastName,
        email: onboardingCases.email,
        phone: onboardingCases.phone,
        joiningDate: onboardingCases.joiningDate,
        employmentType: onboardingCases.employmentType,
        stage: onboardingCases.stage,
        status: onboardingCases.status,
        version: onboardingCases.version,
        draftPayload: onboardingCases.draftPayload,
        withdrawalReason: onboardingCases.withdrawalReason,
        withdrawnAt: onboardingCases.withdrawnAt,
        completedAt: onboardingCases.completedAt,
        departmentId: onboardingCases.departmentId,
        departmentName: departments.name,
        designationId: onboardingCases.designationId,
        designationName: designations.name,
        locationId: onboardingCases.locationId,
        locationName: locations.name,
        createdAt: onboardingCases.createdAt,
        updatedAt: onboardingCases.updatedAt,
      })
      .from(onboardingCases)
      .leftJoin(departments, eq(onboardingCases.departmentId, departments.id))
      .leftJoin(designations, eq(onboardingCases.designationId, designations.id))
      .leftJoin(locations, eq(onboardingCases.locationId, locations.id))
      .where(and(...conditions))
      .orderBy(desc(onboardingCases.createdAt));

    return rows.map(enrichCaseRow);
  }

  async findActiveByEmail(
    tenantId: string,
    companyId: string,
    email: string,
  ): Promise<OnboardingCaseListItem | null> {
    const db = getDb();
    const normalized = email.trim().toLowerCase();
    const rows = await db
      .select({
        id: onboardingCases.id,
        tenantId: onboardingCases.tenantId,
        companyId: onboardingCases.companyId,
        firstName: onboardingCases.firstName,
        lastName: onboardingCases.lastName,
        email: onboardingCases.email,
        phone: onboardingCases.phone,
        joiningDate: onboardingCases.joiningDate,
        employmentType: onboardingCases.employmentType,
        stage: onboardingCases.stage,
        status: onboardingCases.status,
        version: onboardingCases.version,
        draftPayload: onboardingCases.draftPayload,
        withdrawalReason: onboardingCases.withdrawalReason,
        withdrawnAt: onboardingCases.withdrawnAt,
        completedAt: onboardingCases.completedAt,
        departmentId: onboardingCases.departmentId,
        departmentName: departments.name,
        designationId: onboardingCases.designationId,
        designationName: designations.name,
        locationId: onboardingCases.locationId,
        locationName: locations.name,
        createdAt: onboardingCases.createdAt,
        updatedAt: onboardingCases.updatedAt,
      })
      .from(onboardingCases)
      .leftJoin(departments, eq(onboardingCases.departmentId, departments.id))
      .leftJoin(designations, eq(onboardingCases.designationId, designations.id))
      .leftJoin(locations, eq(onboardingCases.locationId, locations.id))
      .where(
        and(
          eq(onboardingCases.tenantId, tenantId),
          eq(onboardingCases.companyId, companyId),
          eq(sql`LOWER(${onboardingCases.email})`, normalized),
          ne(onboardingCases.status, 'withdrawn'),
        ),
      )
      .limit(1);

    return rows[0] ? enrichCaseRow(rows[0]) : null;
  }

  async listNewHiresPaginated(
    tenantId: string,
    companyId: string,
    params: ListNewHiresParams = {},
  ): Promise<PaginatedNewHiresResult> {
    const page = params.page && params.page > 0 ? params.page : 1;
    const pageSize = params.pageSize && params.pageSize > 0 ? params.pageSize : 25;
    const {
      stage,
      search,
      departmentId,
      departmentIds,
      locationId,
      locationIds,
      employmentType,
      status,
      joiningDateFrom,
      joiningDateTo,
      assignedHr,
    } = params;

    const db = getDb();

    // 1. Stage counts across entire company dataset (tenant and company isolated)
    // Exclude withdrawn records from stage counts so each record belongs to a single lifecycle bucket
    const stageCountRows = await db
      .select({
        stage: onboardingCases.stage,
        count: count(onboardingCases.id),
      })
      .from(onboardingCases)
      .where(
        and(
          eq(onboardingCases.tenantId, tenantId),
          eq(onboardingCases.companyId, companyId),
          ne(onboardingCases.status, 'withdrawn'),
        ),
      )
      .groupBy(onboardingCases.stage);

    const [withdrawnCountRow] = await db
      .select({ count: count(onboardingCases.id) })
      .from(onboardingCases)
      .where(
        and(
          eq(onboardingCases.tenantId, tenantId),
          eq(onboardingCases.companyId, companyId),
          eq(onboardingCases.status, 'withdrawn'),
        ),
      );

    const withdrawnCount = Number(withdrawnCountRow?.count ?? 0);
    const counts: StageCounts = {
      all: withdrawnCount,
      preboarding: 0,
      documents: 0,
      completed: 0,
      withdrawn: withdrawnCount,
    };

    let totalCases = withdrawnCount;
    for (const row of stageCountRows) {
      const c = Number(row.count ?? 0);
      totalCases += c;
      if (row.stage) {
        counts[row.stage] = c;
      }
    }
    counts.all = totalCases;

    // 2. Build filtered conditions for items and total count
    const conditions: SQL[] = [
      eq(onboardingCases.tenantId, tenantId),
      eq(onboardingCases.companyId, companyId),
    ];

    if (stage && stage !== 'all') {
      conditions.push(eq(onboardingCases.stage, stage as OnboardingCaseListItem['stage']));
      if (!status) {
        conditions.push(ne(onboardingCases.status, 'withdrawn'));
      }
    }

    if (departmentIds && departmentIds.length > 0) {
      conditions.push(inArray(onboardingCases.departmentId, departmentIds));
    } else if (departmentId) {
      conditions.push(eq(onboardingCases.departmentId, departmentId));
    }

    if (locationIds && locationIds.length > 0) {
      conditions.push(inArray(onboardingCases.locationId, locationIds));
    } else if (locationId) {
      conditions.push(eq(onboardingCases.locationId, locationId));
    }

    if (employmentType) {
      conditions.push(
        eq(onboardingCases.employmentType, employmentType as OnboardingCase['employmentType']),
      );
    }

    if (status) {
      conditions.push(eq(onboardingCases.status, status as OnboardingCase['status']));
    }

    if (joiningDateFrom) {
      conditions.push(gte(onboardingCases.joiningDate, joiningDateFrom));
    }

    if (joiningDateTo) {
      conditions.push(lte(onboardingCases.joiningDate, joiningDateTo));
    }

    if (assignedHr) {
      const hrPattern = `%${assignedHr}%`;
      conditions.push(sql`CAST(${onboardingCases.draftPayload} AS CHAR) LIKE ${hrPattern}`);
    }

    if (search) {
      const searchPattern = `%${search}%`;
      conditions.push(
        or(
          like(onboardingCases.id, searchPattern),
          like(onboardingCases.firstName, searchPattern),
          like(onboardingCases.lastName, searchPattern),
          sql`CONCAT(COALESCE(${onboardingCases.firstName}, ''), ' ', COALESCE(${onboardingCases.lastName}, '')) LIKE ${searchPattern}`,
          like(onboardingCases.email, searchPattern),
          like(departments.name, searchPattern),
          like(designations.name, searchPattern),
          like(locations.name, searchPattern),
          sql`CAST(${onboardingCases.draftPayload} AS CHAR) LIKE ${searchPattern}`,
        )!,
      );
    }

    // 3. Count query for matching rows
    const [countResult] = await db
      .select({ total: count(onboardingCases.id) })
      .from(onboardingCases)
      .leftJoin(departments, eq(onboardingCases.departmentId, departments.id))
      .leftJoin(designations, eq(onboardingCases.designationId, designations.id))
      .leftJoin(locations, eq(onboardingCases.locationId, locations.id))
      .where(and(...conditions));

    const totalItems = Number(countResult?.total ?? 0);
    const totalPages = totalItems === 0 ? 0 : Math.ceil(totalItems / pageSize);

    // 4. Paginated rows query with LIMIT and OFFSET
    const offset = (page - 1) * pageSize;
    const rows = await db
      .select({
        id: onboardingCases.id,
        tenantId: onboardingCases.tenantId,
        companyId: onboardingCases.companyId,
        firstName: onboardingCases.firstName,
        lastName: onboardingCases.lastName,
        email: onboardingCases.email,
        phone: onboardingCases.phone,
        joiningDate: onboardingCases.joiningDate,
        employmentType: onboardingCases.employmentType,
        stage: onboardingCases.stage,
        status: onboardingCases.status,
        version: onboardingCases.version,
        draftPayload: onboardingCases.draftPayload,
        withdrawalReason: onboardingCases.withdrawalReason,
        withdrawnAt: onboardingCases.withdrawnAt,
        completedAt: onboardingCases.completedAt,
        departmentId: onboardingCases.departmentId,
        departmentName: departments.name,
        designationId: onboardingCases.designationId,
        designationName: designations.name,
        locationId: onboardingCases.locationId,
        locationName: locations.name,
        createdAt: onboardingCases.createdAt,
        updatedAt: onboardingCases.updatedAt,
      })
      .from(onboardingCases)
      .leftJoin(departments, eq(onboardingCases.departmentId, departments.id))
      .leftJoin(designations, eq(onboardingCases.designationId, designations.id))
      .leftJoin(locations, eq(onboardingCases.locationId, locations.id))
      .where(and(...conditions))
      .orderBy(desc(onboardingCases.createdAt))
      .limit(pageSize)
      .offset(offset);

    const items: OnboardingCaseListItem[] = rows.map(enrichCaseRow);

    return {
      items,
      pagination: {
        page,
        pageSize,
        totalItems,
        totalPages,
      },
      counts,
    };
  }

  async getById(
    tenantId: string,
    companyId: string,
    id: string,
  ): Promise<OnboardingCaseListItem | null> {
    const db = getDb();

    const rows = await db
      .select({
        id: onboardingCases.id,
        tenantId: onboardingCases.tenantId,
        companyId: onboardingCases.companyId,
        firstName: onboardingCases.firstName,
        lastName: onboardingCases.lastName,
        email: onboardingCases.email,
        phone: onboardingCases.phone,
        joiningDate: onboardingCases.joiningDate,
        employmentType: onboardingCases.employmentType,
        stage: onboardingCases.stage,
        status: onboardingCases.status,
        version: onboardingCases.version,
        draftPayload: onboardingCases.draftPayload,
        withdrawalReason: onboardingCases.withdrawalReason,
        withdrawnAt: onboardingCases.withdrawnAt,
        completedAt: onboardingCases.completedAt,
        departmentId: onboardingCases.departmentId,
        departmentName: departments.name,
        designationId: onboardingCases.designationId,
        designationName: designations.name,
        locationId: onboardingCases.locationId,
        locationName: locations.name,
        createdAt: onboardingCases.createdAt,
        updatedAt: onboardingCases.updatedAt,
      })
      .from(onboardingCases)
      .leftJoin(departments, eq(onboardingCases.departmentId, departments.id))
      .leftJoin(designations, eq(onboardingCases.designationId, designations.id))
      .leftJoin(locations, eq(onboardingCases.locationId, locations.id))
      .where(
        and(
          eq(onboardingCases.tenantId, tenantId),
          eq(onboardingCases.companyId, companyId),
          eq(onboardingCases.id, id),
        ),
      );

    const r = rows[0];
    if (!r) return null;

    return enrichCaseRow(r);
  }

  async create(data: NewOnboardingCase): Promise<OnboardingCase> {
    const db = getDb();
    await db.insert(onboardingCases).values(data);

    const created = await db
      .select()
      .from(onboardingCases)
      .where(
        and(
          eq(onboardingCases.tenantId, data.tenantId),
          eq(onboardingCases.companyId, data.companyId),
          eq(onboardingCases.id, data.id),
        ),
      );

    return created[0]!;
  }

  async updateWithVersion(
    tenantId: string,
    companyId: string,
    id: string,
    expectedVersion: number,
    data: Partial<Omit<NewOnboardingCase, 'id' | 'tenantId' | 'companyId'>>,
  ): Promise<boolean> {
    const db = getDb();
    const updateValues = {
      ...data,
      version: expectedVersion + 1,
      updatedAt: new Date(),
    };

    const result = await db
      .update(onboardingCases)
      .set(updateValues)
      .where(
        and(
          eq(onboardingCases.tenantId, tenantId),
          eq(onboardingCases.companyId, companyId),
          eq(onboardingCases.id, id),
          eq(onboardingCases.version, expectedVersion),
        ),
      );

    // In mysql2/drizzle, affectedRows is in [ResultSetHeader]
    const header = result[0] as unknown as { affectedRows?: number };
    return (header?.affectedRows ?? 0) > 0;
  }

  async deleteDraft(tenantId: string, companyId: string, id: string): Promise<boolean> {
    const db = getDb();
    const result = await db
      .delete(onboardingCases)
      .where(
        and(
          eq(onboardingCases.tenantId, tenantId),
          eq(onboardingCases.companyId, companyId),
          eq(onboardingCases.id, id),
          eq(onboardingCases.status, 'draft'),
        ),
      );

    const header = result[0] as unknown as { affectedRows?: number };
    return (header?.affectedRows ?? 0) > 0;
  }

  async transitionStageWithHistory(
    tenantId: string,
    companyId: string,
    caseId: string,
    expectedVersion: number,
    fromStage: string,
    toStage: string,
    action: 'transition' | 'revert' | 'complete',
    notes?: string,
  ): Promise<boolean> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const isComplete = action === 'complete' || toStage === 'completed';
      const now = new Date();

      const updateValues: Record<string, unknown> = {
        stage: toStage,
        status: isComplete ? 'completed' : 'active',
        version: expectedVersion + 1,
        updatedAt: now,
      };

      if (isComplete) {
        updateValues.completedAt = now;
      }

      const result = await tx
        .update(onboardingCases)
        .set(updateValues)
        .where(
          and(
            eq(onboardingCases.tenantId, tenantId),
            eq(onboardingCases.companyId, companyId),
            eq(onboardingCases.id, caseId),
            eq(onboardingCases.version, expectedVersion),
          ),
        );

      const header = result[0] as unknown as { affectedRows?: number };
      if ((header?.affectedRows ?? 0) === 0) {
        return false;
      }

      const historyId = `hist_${Date.now()}_${randomUUID().slice(0, 8)}`;
      await tx.insert(onboardingCaseStageHistory).values({
        id: historyId,
        tenantId,
        companyId,
        caseId,
        fromStage,
        toStage,
        action,
        notes: notes ?? null,
        createdAt: now,
      });

      return true;
    });
  }

  async withdrawWithHistory(
    tenantId: string,
    companyId: string,
    caseId: string,
    expectedVersion: number,
    currentStage: string,
    reason: string,
  ): Promise<boolean> {
    const db = getDb();
    return db.transaction(async (tx) => {
      const now = new Date();

      const result = await tx
        .update(onboardingCases)
        .set({
          status: 'withdrawn',
          withdrawalReason: reason,
          withdrawnAt: now,
          version: expectedVersion + 1,
          updatedAt: now,
        })
        .where(
          and(
            eq(onboardingCases.tenantId, tenantId),
            eq(onboardingCases.companyId, companyId),
            eq(onboardingCases.id, caseId),
            eq(onboardingCases.version, expectedVersion),
          ),
        );

      const header = result[0] as unknown as { affectedRows?: number };
      if ((header?.affectedRows ?? 0) === 0) {
        return false;
      }

      const historyId = `hist_${Date.now()}_${randomUUID().slice(0, 8)}`;
      await tx.insert(onboardingCaseStageHistory).values({
        id: historyId,
        tenantId,
        companyId,
        caseId,
        fromStage: currentStage,
        toStage: currentStage,
        action: 'withdraw',
        notes: reason,
        createdAt: now,
      });

      return true;
    });
  }

  async getHistoryByCaseId(
    tenantId: string,
    companyId: string,
    caseId: string,
  ): Promise<OnboardingCaseHistoryItem[]> {
    const db = getDb();
    const rows = await db
      .select({
        id: onboardingCaseStageHistory.id,
        tenantId: onboardingCaseStageHistory.tenantId,
        companyId: onboardingCaseStageHistory.companyId,
        caseId: onboardingCaseStageHistory.caseId,
        fromStage: onboardingCaseStageHistory.fromStage,
        toStage: onboardingCaseStageHistory.toStage,
        action: onboardingCaseStageHistory.action,
        notes: onboardingCaseStageHistory.notes,
        createdAt: onboardingCaseStageHistory.createdAt,
      })
      .from(onboardingCaseStageHistory)
      .where(
        and(
          eq(onboardingCaseStageHistory.tenantId, tenantId),
          eq(onboardingCaseStageHistory.companyId, companyId),
          eq(onboardingCaseStageHistory.caseId, caseId),
        ),
      )
      .orderBy(asc(onboardingCaseStageHistory.createdAt), asc(onboardingCaseStageHistory.id));

    return rows;
  }

  async getTableColumnsConfig(
    tenantId: string,
    companyId: string,
  ): Promise<OnboardingTableColumnConfig[] | null> {
    const db = getDb();
    const [row] = await db
      .select({ metadata: formCustomizations.metadata })
      .from(formCustomizations)
      .where(
        and(
          eq(formCustomizations.tenantId, tenantId),
          eq(formCustomizations.companyId, companyId),
          eq(formCustomizations.formKey, 'hrms_onboarding_table_columns'),
        ),
      )
      .limit(1);

    const cols = (row?.metadata as { columns?: OnboardingTableColumnConfig[] } | null)?.columns;
    return Array.isArray(cols) ? cols : null;
  }

  async saveTableColumnsConfig(
    tenantId: string,
    companyId: string,
    columns: OnboardingTableColumnConfig[],
  ): Promise<OnboardingTableColumnConfig[]> {
    const db = getDb();
    const [existing] = await db
      .select({ id: formCustomizations.id, version: formCustomizations.version })
      .from(formCustomizations)
      .where(
        and(
          eq(formCustomizations.tenantId, tenantId),
          eq(formCustomizations.companyId, companyId),
          eq(formCustomizations.formKey, 'hrms_onboarding_table_columns'),
        ),
      )
      .limit(1);

    if (existing) {
      await db
        .update(formCustomizations)
        .set({
          metadata: { columns },
          version: existing.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(formCustomizations.id, existing.id));
    } else {
      await db.insert(formCustomizations).values({
        id: `fc_${randomUUID()}`,
        tenantId,
        companyId,
        formKey: 'hrms_onboarding_table_columns',
        version: 1,
        metadata: { columns },
      });
    }
    return columns;
  }
}
