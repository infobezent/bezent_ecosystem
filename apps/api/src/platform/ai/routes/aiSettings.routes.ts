import { Router } from 'express';
import { requirePlatformAuth } from '../../auth/middleware/auth.middleware.js';
import {
  requireAnyPermission,
  requireCompanyContext,
} from '../../access/middleware/access.middleware.js';
import { aiSettingsController } from '../controller/aiSettings.controller.js';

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
