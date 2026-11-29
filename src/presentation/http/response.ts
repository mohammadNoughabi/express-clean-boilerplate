import type { Response } from 'express';
import type { PaginationMeta } from '../../shared/utils/pagination.js';
import type { ApiSuccessBody } from '../../shared/types/api.js';

export function sendSuccess(res: Response, status: number, data: unknown): void {
  const body: ApiSuccessBody<unknown> = { success: true, data };
  res.status(status).json(body);
}

export function sendPaginated(
  res: Response,
  items: readonly unknown[],
  pagination: PaginationMeta,
): void {
  res.status(200).json({ success: true, data: items, pagination });
}
