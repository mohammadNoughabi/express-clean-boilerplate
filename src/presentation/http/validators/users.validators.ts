import type { z } from 'zod';
import { paginationQuerySchema } from './common.js';

export type PaginationQuery = z.infer<typeof paginationQuerySchema>;
