import { Router } from 'express';
import { requirePlatformAuth } from '../../auth/middleware/auth.middleware.js';
import {
  requireAnyPermission,
  requireCompanyContext,
} from '../../access/middleware/access.middleware.js';
import {
  createSlidingWindowRateLimiter,
  getSafeClientIp,
} from '../../auth/middleware/rateLimiter.middleware.js';
import { aiSettingsController } from '../controller/aiSettings.controller.js';
import { aiAssistantController } from '../controller/aiAssistant.controller.js';

/** Each question may be a paid provider call, so one person cannot run up the company's bill. */
export const aiChatRateLimiter = createSlidingWindowRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 20,
  message: 'You are asking very quickly. Please wait a minute and try again.',
  code: 'AI_CHAT_RATE_LIMIT_EXCEEDED',
  keyGenerator: (req) => `ai_chat:${req.user?.id || getSafeClientIp(req)}`,
});

/** A policy upload sends a whole document, so it gets a lower limit. */
export const aiPolicyRateLimiter = createSlidingWindowRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 5,
  message: 'Too many policy uploads. Please wait a minute and try again.',
  code: 'AI_POLICY_RATE_LIMIT_EXCEEDED',
  keyGenerator: (req) => `ai_policy:${req.user?.id || getSafeClientIp(req)}`,
});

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
aiSettingsRouter.post('/chat', aiChatRateLimiter, aiAssistantController.chat);

const requirePolicyUpload = requireAnyPermission(
  'company.profile.edit',
  'hrms.settings.manage',
  'hrms.workforce.manage',
  'hrms.recruitment.requisitions_manage',
);

aiSettingsRouter.post(
  '/parse-policy',
  requirePolicyUpload,
  aiPolicyRateLimiter,
  aiAssistantController.parsePolicy,
);

/** Settings the caller may not change are left out of the plan (ADR-033). */
aiSettingsRouter.post(
  '/setup-plan',
  requirePolicyUpload,
  aiPolicyRateLimiter,
  aiAssistantController.buildSetupPlan,
);

/** Only the person who made a plan can open or change it; the service checks each group again. */
aiSettingsRouter.use('/setup-plan/:id', requirePolicyUpload);
aiSettingsRouter.get('/setup-plan/last', aiAssistantController.getLastSetupPlan);
aiSettingsRouter.get('/setup-plan/:id', aiAssistantController.getSetupPlan);
aiSettingsRouter.post('/setup-plan/:id/approve', aiAssistantController.approveSetupPlan);
aiSettingsRouter.post('/setup-plan/:id/retry', aiAssistantController.retrySetupPlan);
aiSettingsRouter.post('/setup-plan/:id/undo', aiAssistantController.undoSetupPlan);
