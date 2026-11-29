import type { UserRepository } from '../../domain/interfaces/user-repository.js';
import {
  buildPaginationMeta,
  resolvePagination,
  type PaginatedResult,
} from '../../shared/utils/pagination.js';
import { toPublicUser, type PublicUser } from '../dtos/user-dto.js';

export interface ListUsersQuery {
  readonly page?: number;
  readonly limit?: number;
}

export class ListUsersUseCase {
  constructor(private readonly users: UserRepository) {}

  async execute(query: ListUsersQuery): Promise<PaginatedResult<PublicUser>> {
    const params = resolvePagination(query);
    const { items, total } = await this.users.list({ offset: params.offset, limit: params.limit });
    return {
      items: items.map(toPublicUser),
      pagination: buildPaginationMeta(params, total),
    };
  }
}
