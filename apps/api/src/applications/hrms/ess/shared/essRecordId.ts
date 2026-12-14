import type { Request } from 'express';
import { AppError } from '../../../../app/errors/AppError.js';

/**
 * The `:id` parameter of an ESS self-service route. Shared by the ESS shell
 * and every HRMS module that serves ESS endpoints.
 */
export function requireRecordId(req: Request): string {
  const rawId = req.params.id;
  const id = Array.isArray(rawId) ? rawId[0] : rawId;
  if (!id) {
    throw new AppError('Record ID is required', 400, 'VALIDATION_ERROR');
  }
  return id;
}
