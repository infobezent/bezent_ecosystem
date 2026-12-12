import type { Request, Response, NextFunction } from 'express';
import { aiAssistantService, AiAssistantService } from '../service/aiAssistant.service.js';
import { parseAiChatRequest } from '../validation/aiChat.schema.js';

export class AiAssistantController {
  constructor(private readonly service: AiAssistantService = aiAssistantService) {}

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
      );
      res.status(200).json({ data });
    } catch (err) {
      next(err);
    }
  };
}

export const aiAssistantController = new AiAssistantController();
