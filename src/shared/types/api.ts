import type { ValidationIssue } from '../../domain/errors/app-error.js';
import type { PaginationMeta } from '../utils/pagination.js';

export interface ApiSuccessBody<T> {
  readonly success: true;
  readonly data: T;
  readonly pagination?: PaginationMeta;
}

export interface ApiErrorBody {
  readonly success: false;
  readonly message: string;
  readonly code: string;
  readonly errors: readonly ValidationIssue[] | null;
}
