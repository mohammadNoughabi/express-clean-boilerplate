import { randomUUID } from 'node:crypto';
import { UnauthorizedError } from '@domain/errors/app-error.js';
import type { UserRepository } from '@domain/interfaces/user-repository.js';
import { toPublicUser, type AuthResult } from '@application/dtos/user-dto.js';
import type { PasswordHasher } from '@application/interfaces/password-hasher.js';
import type { SessionManager } from '@application/services/session-manager.js';

export interface LoginCommand {
  readonly email: string;
  readonly password: string;
}

export class LoginUserUseCase {
  private dummyHash: Promise<string> | undefined;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly sessions: SessionManager,
  ) {}

  async execute(command: LoginCommand): Promise<AuthResult> {
    const user = await this.users.findByEmail(command.email.trim().toLowerCase());

    // Always run one hash comparison so response timing does not reveal whether an email exists.
    const hashToCheck = user?.passwordHash ?? (await this.getDummyHash());
    const passwordMatches = await this.hasher.compare(command.password, hashToCheck);

    if (!user || !passwordMatches) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const tokens = await this.sessions.open(user);
    return { user: toPublicUser(user), tokens };
  }

  private getDummyHash(): Promise<string> {
    this.dummyHash ??= this.hasher.hash(randomUUID());
    return this.dummyHash;
  }
}
