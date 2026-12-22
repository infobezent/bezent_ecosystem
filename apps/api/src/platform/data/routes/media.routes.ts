import { Router, type Request, type Response } from 'express';
import { getStorageProvider } from '../files/fileStorage.js';
import { findMediaAccessRule, isCanonicalMediaKey } from '../files/mediaAccessRules.js';
import { requirePlatformAuth } from '../../auth/middleware/auth.middleware.js';
import { tenantAdminRepository } from '../../../administration/tenant-admin/repository/tenantAdmin.repository.js';
import { ForbiddenError, BadRequestError } from '../../../app/errors/AppError.js';

export const mediaRouter = Router();

/** Every key media.service.ts writes is shaped `tenants/<tenantId>/...`. */
function extractOwnerTenantId(rawPath: string): string | null {
  return /^tenants\/([^/]+)\//.exec(rawPath)?.[1] ?? null;
}

/**
 * GET /api/v1/platform/media/*
 * Serves media files when local storage provider is active. Requires a valid
 * session and restricts access to users who belong to (or administer) the
 * tenant that owns the asset, since the storage key embeds that tenant's id
 * and the path is otherwise a free-form, guessable identifier.
 */
mediaRouter.get('/*', requirePlatformAuth, async (req: Request, res: Response) => {
  try {
    const rawPath = req.params[0] || '';
    if (!rawPath || rawPath.includes('..') || !isCanonicalMediaKey(rawPath)) {
      res.status(400).json({ error: 'Invalid media path' });
      return;
    }

    const ownerTenantId = extractOwnerTenantId(rawPath);
    if (!ownerTenantId) {
      throw new BadRequestError('Invalid media path');
    }

    const user = req.user!;
    const isTenantMember = user.memberships.some(
      (m) => m.tenantId === ownerTenantId && m.status === 'active',
    );
    const allowed =
      user.isSuperAdmin ||
      isTenantMember ||
      (await tenantAdminRepository.hasActiveTenantAdmin(ownerTenantId, user.id));
    if (!allowed) {
      throw new ForbiddenError("No access to this tenant's media assets");
    }

    const rule = findMediaAccessRule(rawPath);
    if (rule && !(await rule.canRead(user, ownerTenantId, rawPath))) {
      throw new ForbiddenError('No access to this file');
    }

    const provider = getStorageProvider();
    const result = await provider.get(rawPath);
    if (!result) {
      res.status(404).json({ error: 'Media asset not found' });
      return;
    }

    // Determine content type from path extension
    let contentType = result.contentType;
    if (rawPath.endsWith('.png')) contentType = 'image/png';
    else if (rawPath.endsWith('.jpg') || rawPath.endsWith('.jpeg')) contentType = 'image/jpeg';
    else if (rawPath.endsWith('.webp')) contentType = 'image/webp';
    else if (rawPath.endsWith('.svg')) contentType = 'image/svg+xml';
    else if (rawPath.endsWith('.pdf')) contentType = 'application/pdf';

    res.setHeader('Content-Type', contentType);
    // Private files are re-checked on every open; others are cached for a day.
    res.setHeader('Cache-Control', rule ? 'private, no-store' : 'public, max-age=86400');
    res.send(Buffer.from(result.data));
  } catch (err: unknown) {
    const status = (err as { statusCode?: number })?.statusCode || 500;
    const message = err instanceof Error ? err.message : 'Media retrieval failed';
    res.status(status).json({ error: message });
  }
});
