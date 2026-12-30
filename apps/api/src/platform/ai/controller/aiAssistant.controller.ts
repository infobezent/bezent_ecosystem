import type { Request, Response, NextFunction } from 'express';
import { aiAssistantService, AiAssistantService } from '../service/aiAssistant.service.js';
import {
  aiPolicyParserService,
  type AiPolicyParserService,
} from '../service/aiPolicyParser.service.js';
import { aiSetupPlanService, type AiSetupPlanService } from '../setup/aiSetupPlan.service.js';
import {
  parseAiChatRequest,
  parsePolicyParseRequest,
  parseSetupPlanRequest,
} from '../validation/aiChat.schema.js';

export class AiAssistantController {
  constructor(
    private readonly service: AiAssistantService = aiAssistantService,
    private readonly policyParser: AiPolicyParserService = aiPolicyParserService,
    private readonly setupPlan: AiSetupPlanService = aiSetupPlanService,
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

  /** POST /platform/ai/setup-plan — a settings plan from several policies; saves nothing. */
  buildSetupPlan = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const files = parseSetupPlanRequest(req.body);
      const { tenantId, companyId } = req.companyContext!;
      const { permissions, workspaces } = req.access!;
      const data = await this.setupPlan.buildPlan(
        { tenantId, companyId },
        { permissions, workspaces },
        files,
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };
}

export const aiAssistantController = new AiAssistantController();
