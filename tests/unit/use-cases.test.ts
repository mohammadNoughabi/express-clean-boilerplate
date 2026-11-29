import { describe, expect, it } from 'vitest';
import { CreateUserUseCase } from '../../src/application/use-cases/create-user.js';
import { LoginUserUseCase } from '../../src/application/use-cases/login-user.js';
import { RefreshSessionUseCase } from '../../src/application/use-cases/refresh-session.js';
import { LogoutUserUseCase } from '../../src/application/use-cases/logout-user.js';
import { SessionManager } from '../../src/application/services/session-manager.js';
import { ConflictError, UnauthorizedError } from '../../src/domain/errors/app-error.js';
import { InMemorySessionStore } from '../../src/infrastructure/repositories/in-memory-session-store.js';
import { InMemoryUserRepository } from '../../src/infrastructure/repositories/in-memory-user-repository.js';
import { BcryptPasswordHasher } from '../../src/infrastructure/security/bcrypt-password-hasher.js';
import { JwtTokenService } from '../../src/infrastructure/security/jwt-token-service.js';

function buildAuth() {
  const users = new InMemoryUserRepository();
  const hasher = new BcryptPasswordHasher(4);
  const tokens = new JwtTokenService({
    accessSecret: 'use-case-access-secret-0123456789abcdef',
    refreshSecret: 'use-case-refresh-secret-0123456789abcdef',
    accessExpiresIn: '15m',
    refreshExpiresIn: '7d',
  });
  const sessions = new SessionManager({
    users,
    tokens,
    sessions: new InMemorySessionStore(),
    refreshTtlMs: 7 * 24 * 60 * 60 * 1000,
  });
  return {
    users,
    create: new CreateUserUseCase(users, hasher),
    login: new LoginUserUseCase(users, hasher, sessions),
    refresh: new RefreshSessionUseCase(sessions),
    logout: new LogoutUserUseCase(sessions),
  };
}

const signup = { email: 'Ada@Example.com', name: 'Ada', password: 'secret123' };

describe('CreateUserUseCase', () => {
  it('creates a user and never returns the password hash', async () => {
    const auth = buildAuth();
    const user = await auth.create.execute(signup);
    expect(user.email).toBe('ada@example.com');
    expect(user).not.toHaveProperty('passwordHash');
  });

  it('rejects a duplicate email', async () => {
    const auth = buildAuth();
    await auth.create.execute(signup);
    await expect(auth.create.execute(signup)).rejects.toBeInstanceOf(ConflictError);
  });
});

describe('login and refresh rotation', () => {
  it('rejects a wrong password with a generic error', async () => {
    const auth = buildAuth();
    await auth.create.execute(signup);
    await expect(
      auth.login.execute({ email: signup.email, password: 'wrong-password' }),
    ).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
  });

  it('rotates refresh tokens and detects reuse of an old token', async () => {
    const auth = buildAuth();
    await auth.create.execute(signup);
    const first = await auth.login.execute({ email: signup.email, password: signup.password });

    const second = await auth.refresh.execute(first.tokens.refreshToken);
    expect(second.tokens.refreshToken).not.toBe(first.tokens.refreshToken);

    // Presenting the rotated-out token must revoke the whole session.
    await expect(auth.refresh.execute(first.tokens.refreshToken)).rejects.toMatchObject({
      code: 'REFRESH_TOKEN_REUSED',
    });
    await expect(auth.refresh.execute(second.tokens.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });

  it('revokes the session on logout', async () => {
    const auth = buildAuth();
    await auth.create.execute(signup);
    const session = await auth.login.execute({ email: signup.email, password: signup.password });
    await auth.logout.execute(session.tokens.refreshToken);
    await expect(auth.refresh.execute(session.tokens.refreshToken)).rejects.toBeInstanceOf(
      UnauthorizedError,
    );
  });
});
