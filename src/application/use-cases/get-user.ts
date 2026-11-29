import type { UserRole } from '../../domain/entities/user.js';
import { ForbiddenError, NotFoundError } from '../../domain/errors/app-error.js';
import type { UserRepository } from '../../domain/interfaces/user-repository.js';
import { toPublicUser, type PublicUser } from '../dtos/user-dto.js';

export interface Requester {
  readonly userId: string;
  readonly role: UserRole;
}

/** Business rule: users may read their own profile; admins may read any profile. */
export class GetUserUseCase {
  constructor(private readonly users: UserRepository) {}

  async execute(userId: string, requester: Requester): Promise<PublicUser> {
    const isSelf = requester.userId === userId;
    if (!isSelf && requester.role !== 'admin') {
      throw new ForbiddenError('You can only view your own profile');
    }
    const user = await this.users.findById(userId);
    if (!user) {
      throw new NotFoundError('User not found');
    }
    return toPublicUser(user);
  }
}
