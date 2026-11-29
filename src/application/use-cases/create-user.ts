import type { UserRole } from '@domain/entities/user.js';
import { ConflictError } from '@domain/errors/app-error.js';
import { parseEmail } from '@domain/value-objects/email.js';
import type { UserRepository } from '@domain/interfaces/user-repository.js';
import { toPublicUser, type PublicUser } from '@application/dtos/user-dto.js';
import type { PasswordHasher } from '@application/interfaces/password-hasher.js';

export interface CreateUserCommand {
  readonly email: string;
  readonly name: string;
  readonly password: string;
  /** Only trusted callers (e.g. an admin tool) may set this. Public registration always uses "user". */
  readonly role?: UserRole;
}

export class CreateUserUseCase {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  async execute(command: CreateUserCommand): Promise<PublicUser> {
    const email = parseEmail(command.email);

    if (await this.users.findByEmail(email)) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await this.hasher.hash(command.password);
    const user = await this.users.create({
      email,
      name: command.name,
      passwordHash,
      role: command.role ?? 'regular',
    });
    return toPublicUser(user);
  }
}
