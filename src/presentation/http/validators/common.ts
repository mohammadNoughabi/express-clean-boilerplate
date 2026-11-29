import { z } from 'zod';
import { PAGINATION_DEFAULTS } from '../../../shared/utils/pagination.js';

export const idParamsSchema = z.strictObject({
  id: z.string().min(1).max(64),
});

export const paginationQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).default(PAGINATION_DEFAULTS.page),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(PAGINATION_DEFAULTS.maxLimit)
    .default(PAGINATION_DEFAULTS.limit),
});

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));

export const passwordSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters')
  // bcrypt only uses the first 72 bytes; rejecting longer input avoids silent truncation.
  .max(72, 'Password must be at most 72 characters')
  .regex(/[A-Za-z]/, 'Password must contain a letter')
  .regex(/\d/, 'Password must contain a digit');

export const nameSchema = z.string().trim().min(1).max(100);
