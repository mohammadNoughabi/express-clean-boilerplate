export interface PaginationParams {
  readonly page: number;
  readonly limit: number;
  readonly offset: number;
}

export interface PaginationMeta {
  readonly page: number;
  readonly limit: number;
  readonly total: number;
  readonly totalPages: number;
  readonly hasNextPage: boolean;
  readonly hasPreviousPage: boolean;
}

export interface PaginatedResult<T> {
  readonly items: readonly T[];
  readonly pagination: PaginationMeta;
}

export const PAGINATION_DEFAULTS = { page: 1, limit: 10, maxLimit: 100 } as const;

/** Normalizes page/limit into safe bounds and derives the offset. Database-agnostic. */
export function resolvePagination(
  input: { readonly page?: number; readonly limit?: number },
  maxLimit: number = PAGINATION_DEFAULTS.maxLimit,
): PaginationParams {
  const page = Math.max(1, Math.trunc(input.page ?? PAGINATION_DEFAULTS.page));
  const limit = Math.min(
    maxLimit,
    Math.max(1, Math.trunc(input.limit ?? PAGINATION_DEFAULTS.limit)),
  );
  return { page, limit, offset: (page - 1) * limit };
}

export function buildPaginationMeta(params: PaginationParams, total: number): PaginationMeta {
  const totalPages = Math.ceil(total / params.limit);
  return {
    page: params.page,
    limit: params.limit,
    total,
    totalPages,
    hasNextPage: params.page < totalPages,
    hasPreviousPage: params.page > 1,
  };
}
