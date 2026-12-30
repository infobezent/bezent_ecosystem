import type { Request, Response, NextFunction } from 'express';
import { aiAssistantService, AiAssistantService } from '../service/aiAssistant.service.js';
import {
  aiPolicyParserService,
  type AiPolicyParserService,
} from '../service/aiPolicyParser.service.js';
import {
  aiSetupApplyService,
  type AiSetupApplyService,
  type SetupCaller,
} from '../setup/aiSetupApply.service.js';
import {
  parseAiChatRequest,
  parsePlanApproval,
  parsePolicyParseRequest,
  parseSetupPlanRequest,
} from '../validation/aiChat.schema.js';

/** The signed-in person in the selected company, as resolved by the server. */
function setupCaller(req: Request): SetupCaller {
  const { tenantId, companyId } = req.companyContext!;
  const { permissions, workspaces } = req.access!;
  return {
    tenantId,
    companyId,
    userId: req.user!.id,
    email: req.user!.email,
    access: { permissions, workspaces },
  };
}

const planId = (req: Request) => String(req.params.id);

export class AiAssistantController {
  constructor(
    private readonly service: AiAssistantService = aiAssistantService,
    private readonly policyParser: AiPolicyParserService = aiPolicyParserService,
    private readonly setup: AiSetupApplyService = aiSetupApplyService,
  ) {}

  /** POST /platform/ai/chat — scoped to the caller's server-resolved access only. */
  chat = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = parseAiChatRequest(req.body);
      const ctx = req.companyContext!;
      const access = req.access!;
      const data = await this.service.chat(
        ctx.tenantId,
        ctx.companyId,
        { permissions: access.permissions, workspaces: access.workspaces },
        input,
        access.employeeId,
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  /** POST /platform/ai/parse-policy — extracts candidate settings from an uploaded policy. */
  parsePolicy = (req: Request, res: Response, next: NextFunction) => {
    try {
      const input = parsePolicyParseRequest(req.body);
      const data = this.policyParser.parsePolicy(input);
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };

  /** POST /platform/ai/setup-plan — a settings plan from several policies; changes no setting. */
  buildSetupPlan = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const files = parseSetupPlanRequest(req.body);
      res.status(200).json({ data: await this.setup.createPlan(setupCaller(req), files) });
    } catch (err) {
      next(err);
    }
  };

  /** GET /platform/ai/setup-plan/last — the plan the caller approved last, or null. */
  getLastSetupPlan = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json({ data: await this.setup.getLastPlan(setupCaller(req)) });
    } catch (err) {
      next(err);
    }
  };

  /** GET /platform/ai/setup-plan/:id — the plan and how far saving it has come. */
  getSetupPlan = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(200).json({ data: await this.setup.getPlan(setupCaller(req), planId(req)) });
    } catch (err) {
      next(err);
    }
  };

  /** POST /platform/ai/setup-plan/:id/approve — saves the approved lines in the background. */
  approveSetupPlan = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const approval = parsePlanApproval(req.body);
      const data = await this.setup.approve(setupCaller(req), planId(req), approval);
      res.status(202).json({ data });
    } catch (err) {
      next(err);
    }
  };

  /** POST /platform/ai/setup-plan/:id/retry — tries again what was not saved. */
  retrySetupPlan = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(202).json({ data: await this.setup.retry(setupCaller(req), planId(req)) });
    } catch (err) {
      next(err);
    }
  };

  /** POST /platform/ai/setup-plan/:id/undo — puts the old values back. */
  undoSetupPlan = async (req: Request, res: Response, next: NextFunction) => {
    try {
      res.status(202).json({ data: await this.setup.undo(setupCaller(req), planId(req)) });
    } catch (err) {
      next(err);
    }
  };
}

export const aiAssistantController = new AiAssistantController();
