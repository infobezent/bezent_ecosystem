import type { Request, Response, NextFunction } from 'express';
import { AppError } from '../../../../app/errors/AppError.js';
import { holdsPermission } from '../../../../platform/access/middleware/access.middleware.js';
import { EmployeeService } from '../../employees/service/employee.service.js';
import { EmployeeActionService } from '../../employee-administration/service/employeeAction.service.js';
import { EmployeeDocumentService } from '../../documents/service/employeeDocument.service.js';
import { OnboardingService } from '../../onboarding/service/onboarding.service.js';
import { validateListNewHiresQuery } from '../../onboarding/validation/onboarding.schema.js';
import { recruitmentService } from '../../recruitment/service/recruitment.service.js';

type Query = Record<string, unknown>;

/** One section of the overview: the same body its own list endpoint returns, or why it is absent. */
type Section = { ok: true; body: unknown } | { ok: false; status: number; message: string };

const TRANSFER_ACTION_TYPES = 'department_change,location_transfer,reporting_manager_change';
const PROMOTION_ACTION_TYPES = 'designation_change';

function pick(source: Query, keys: string[]): Query {
  const out: Query = {};
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim() !== '') out[key] = value;
  }
  return out;
}

/**
 * Workforce Overview in one request. The page used to call ~15 list endpoints in
 * parallel, each paying the full authentication and access resolution again; here
 * access is resolved once and the same services run together. Every section keeps
 * the permission its own endpoint requires, so a missing permission hides only
 * that section (reported like a failed request, which the page already handles).
 */
export class WorkforceOverviewController {
  constructor(
    private readonly employees = new EmployeeService(),
    private readonly actions = new EmployeeActionService(),
    private readonly documents = new EmployeeDocumentService(),
    private readonly onboarding = new OnboardingService(),
  ) {}

  getOverview = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const ctx = req.companyContext;
      if (!ctx) throw new AppError('Context not resolved', 400, 'CONTEXT_MISSING');
      const { tenantId, companyId } = ctx;
      const q = req.query as Query;
      const scope = pick(q, ['departmentId', 'locationId']);
      const eventScope = { ...scope, ...pick(q, ['effectiveDateFrom', 'effectiveDateTo']) };
      const deptOnly = pick(q, ['departmentId']);

      const guard = (permission: string, run: () => Promise<unknown>): Promise<Section> => {
        if (!holdsPermission(req, permission)) {
          return Promise.resolve({
            ok: false,
            status: 403,
            message: `Permission '${permission}' is required`,
          });
        }
        return run().then(
          (body): Section => ({ ok: true, body }),
          (err: unknown): Section => ({
            ok: false,
            status: err instanceof AppError ? err.statusCode : 500,
            message: err instanceof Error ? err.message : 'Request failed',
          }),
        );
      };

      const listEmployees = (params: Query) =>
        guard('hrms.employees.read', async () => {
          const r = await this.employees.listEmployees(tenantId, companyId, params);
          return { data: r.items, pagination: r.pagination, statusCounts: r.statusCounts };
        });
      const listActions = (params: Query) =>
        guard('hrms.employees.read', async () => {
          const r = await this.actions.listActions(tenantId, companyId, params);
          return {
            data: r.items,
            pagination: r.pagination,
            counts: r.counts,
            statusCounts: r.statusCounts,
          };
        });
      const listDocuments = (params: Query) =>
        guard('hrms.documents.read', async () => {
          const r = await this.documents.listDocuments(tenantId, companyId, params);
          return { data: r.items, pagination: r.pagination, counts: r.counts };
        });

      // Run the directory sweep (activation / auto-confirmation) once, before the
      // parallel employee reads, so they all see the same state.
      if (holdsPermission(req, 'hrms.employees.read')) {
        await this.employees.activateDueEmployees(tenantId, companyId).catch(() => 0);
      }

      const entries = await Promise.all(
        [
          ['total', listEmployees({ pageSize: '1', ...scope })],
          ['active', listEmployees({ employmentStatus: 'active', pageSize: '1', ...scope })],
          [
            'newHires',
            guard('hrms.onboarding.read', async () => {
              const params = validateListNewHiresQuery({ pageSize: '25', ...scope });
              const r = await this.onboarding.listNewHires(tenantId, companyId, params);
              return { data: r.items, pagination: r.pagination, counts: r.counts };
            }),
          ],
          ['list', listEmployees({ pageSize: '100', ...scope })],
          ['pendingActions', listActions({ status: 'pending', pageSize: '1', ...scope })],
          [
            'pendingDocuments',
            listDocuments({ view: 'pending_review', pageSize: '1', ...deptOnly }),
          ],
          ['expiringDocuments', listDocuments({ view: 'expiring', pageSize: '10', ...deptOnly })],
          ['recentActions', listActions({ pageSize: '20', ...eventScope })],
          [
            'transfers',
            listActions({ actionTypes: TRANSFER_ACTION_TYPES, pageSize: '100', ...eventScope }),
          ],
          [
            'promotions',
            listActions({ actionTypes: PROMOTION_ACTION_TYPES, pageSize: '100', ...eventScope }),
          ],
          ['separations', listActions({ category: 'separation', pageSize: '100', ...eventScope })],
          [
            'pendingTransfers',
            listActions({
              status: 'pending',
              actionTypes: TRANSFER_ACTION_TYPES,
              pageSize: '1',
              ...scope,
            }),
          ],
          [
            'pendingPromotions',
            listActions({
              status: 'pending',
              actionTypes: PROMOTION_ACTION_TYPES,
              pageSize: '1',
              ...scope,
            }),
          ],
          [
            'pendingSeparations',
            listActions({ status: 'pending', category: 'separation', pageSize: '100', ...scope }),
          ],
          [
            'requisitions',
            guard('hrms.recruitment.view', async () => {
              const r = await recruitmentService.listRequisitions(tenantId, companyId, {
                status: 'open',
                limit: 100,
                ...deptOnly,
              });
              return { data: r.items, pagination: r.pagination, items: r.items };
            }),
          ],
        ].map(async ([key, section]) => [key, await section] as const),
      );

      res.json({ data: Object.fromEntries(entries) });
    } catch (err) {
      next(err);
    }
  };
}
