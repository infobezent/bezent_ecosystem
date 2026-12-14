import { Router } from 'express';
import { requirePlatformAuth } from '../../auth/middleware/auth.middleware.js';
import {
  requireAnyPermission,
  requireCompanyContext,
} from '../../access/middleware/access.middleware.js';
import { aiSettingsController } from '../controller/aiSettings.controller.js';
import { aiAssistantController } from '../controller/aiAssistant.controller.js';

/** The platform AI router, mounted at `/api/v1/platform/ai`. */
export const aiSettingsRouter = Router();

aiSettingsRouter.use(requirePlatformAuth, requireCompanyContext);

aiSettingsRouter.get(
  '/settings',
  requireAnyPermission(
    'company.profile.view',
    'hrms.settings.view',
    'hrms.workforce.view',
    'hrms.employees.create',
  ),
  aiSettingsController.getSettings,
);

aiSettingsRouter.put(
  '/settings',
  requireAnyPermission('company.profile.edit', 'hrms.settings.manage', 'hrms.workforce.manage'),
  aiSettingsController.updateSettings,
);

/**
 * BEZENT AI Assistant. Open to any authenticated member of the selected
 * company: answers and suggested actions are scoped to the caller's own
 * permissions and workspaces inside the service (ADR-022).
 */
aiSettingsRouter.post('/chat', aiAssistantController.chat);

aiSettingsRouter.post(
  '/parse-policy',
  requireAnyPermission(
    'company.profile.edit',
    'hrms.settings.manage',
    'hrms.workforce.manage',
    'hrms.recruitment.requisitions_manage',
  ),
  aiAssistantController.parsePolicy,
);
