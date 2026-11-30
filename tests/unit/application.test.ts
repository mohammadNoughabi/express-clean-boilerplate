import { describe, expect, it, vi } from 'vitest';
import { SessionManager } from '@application/services/session-manager.js';
import { GetUserUseCase } from '@application/use-cases/get-user.js';
import { LoginUserUseCase } from '@application/use-cases/login-user.js';
import { LogoutUserUseCase } from '@application/use-cases/logout-user.js';
import { ForbiddenError, NotFoundError } from '@domain/errors/app-error.js';
import { InMemorySessionStore } from '@infrastructure/repositories/in-memory-session-store.js';
import { InMemoryUserRepository } from '@infrastructure/repositories/in-memory-user-repository.js';
import { JwtTokenService } from '@infrastructure/security/jwt-token-service.js';

const TTL_MS = 7 * 24 * 60 * 60 * 1000;

function fixture() {
  // Start from the real clock: the in-memory store checks expiry against Date.now().
  const clock = { now: new Date() };
  const users = new InMemoryUserRepository();
  const tokens = new JwtTokenService({
    accessSecret: 'application-access-secret-0123456789',
    refreshSecret: 'application-refresh-secret-0123456789',
    accessExpiresIn: '15m',
    refreshExpiresIn: '7d',
  });
  const sessions = new InMemorySessionStore();
  const manager = new SessionManager({
    users,
    tokens,
    sessions,
    refreshTtlMs: TTL_MS,
    now: () => clock.now,
  });
  return { clock, users, tokens, sessions, manager };
}

function seed(users: InMemoryUserRepository) {
  return users.create({
    email: 'ada@example.com',
    name: 'Ada',
    passwordHash: 'h',
    role: 'regular',
  });
}

function fakeHasher(comparison: boolean) {
  return {
    hash: vi.fn(async () => 'hashed'),
    compare: vi.fn(async () => comparison),
  };
}

describe('SessionManager', () => {
  it('rotates a valid session', async () => {
    const f = fixture();
    const user = await seed(f.users);
    const first = await f.manager.open(user);
    const next = await f.manager.rotate(first.refreshToken);
    expect(next.tokens.refreshToken).not.toBe(first.refreshToken);
  });

  it('rejects a token whose session does not exist', async () => {
    const f = fixture();
    const user = await seed(f.users);
    const orphan = f.tokens.signRefreshToken({ sub: user.id, sid: 'missing' });
    await expect(f.manager.rotate(orphan)).rejects.toMatchObject({ code: 'SESSION_INVALID' });
  });

  it('rejects an expired session and removes it', async () => {
    const f = fixture();
    const user = await seed(f.users);
    const tokens = await f.manager.open(user);
    const { sid } = f.tokens.verifyRefreshToken(tokens.refreshToken);

    f.clock.now = new Date(f.clock.now.getTime() + TTL_MS + 1_000);

    await expect(f.manager.rotate(tokens.refreshToken)).rejects.toMatchObject({
      code: 'SESSION_EXPIRED',
    });
    expect(await f.sessions.find(sid)).toBeNull();
  });

  it('rejects a session whose user was removed after login', async () => {
    const f = fixture();
    const user = await seed(f.users);
    const tokens = await f.manager.open(user);
    vi.spyOn(f.users, 'findById').mockResolvedValueOnce(null);

    await expect(f.manager.rotate(tokens.refreshToken)).rejects.toMatchObject({
      code: 'SESSION_INVALID',
    });
  });

  it('rejects a token that claims another user for the same session', async () => {
    const f = fixture();
    const user = await seed(f.users);
    const tokens = await f.manager.open(user);
    const { sid } = f.tokens.verifyRefreshToken(tokens.refreshToken);
    const stolen = f.tokens.signRefreshToken({ sub: 'someone-else', sid });

    await expect(f.manager.rotate(stolen)).rejects.toMatchObject({ code: 'SESSION_INVALID' });
  });

  it('revoke ignores garbage tokens', async () => {
    const f = fixture();
    await expect(f.manager.revoke('garbage')).resolves.toBeUndefined();
  });

  it('revoke deletes the session behind a valid token', async () => {
    const f = fixture();
    const user = await seed(f.users);
    const tokens = await f.manager.open(user);
    const { sid } = f.tokens.verifyRefreshToken(tokens.refreshToken);

    await f.manager.revoke(tokens.refreshToken);
    expect(await f.sessions.find(sid)).toBeNull();
  });
});

describe('LoginUserUseCase', () => {
  it('returns the user and tokens on success', async () => {
    const f = fixture();
    await seed(f.users);
    const login = new LoginUserUseCase(f.users, fakeHasher(true), f.manager);

    const result = await login.execute({ email: 'ADA@example.com', password: 'pw' });
    expect(result.user.email).toBe('ada@example.com');
    expect(result.tokens.accessToken).toBeTruthy();
  });

  it('rejects a wrong password for an existing user', async () => {
    const f = fixture();
    await seed(f.users);
    const login = new LoginUserUseCase(f.users, fakeHasher(false), f.manager);

    await expect(
      login.execute({ email: 'ada@example.com', password: 'wrong' }),
    ).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
  });

  it('still runs a password comparison for unknown emails, reusing one dummy hash', async () => {
    const f = fixture();
    const hasher = fakeHasher(false);
    const login = new LoginUserUseCase(f.users, hasher, f.manager);

    await expect(
      login.execute({ email: 'nobody@example.com', password: 'x' }),
    ).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });
    await expect(
      login.execute({ email: 'nobody@example.com', password: 'y' }),
    ).rejects.toMatchObject({
      code: 'INVALID_CREDENTIALS',
    });

    expect(hasher.hash).toHaveBeenCalledTimes(1);
    expect(hasher.compare).toHaveBeenCalledTimes(2);
  });
});

describe('GetUserUseCase', () => {
  it('lets a user read their own profile', async () => {
    const f = fixture();
    const user = await seed(f.users);
    const get = new GetUserUseCase(f.users);
    const result = await get.execute(user.id, { userId: user.id, role: 'regular' });
    expect(result.id).toBe(user.id);
  });

  it('forbids a user from reading another profile', async () => {
    const f = fixture();
    const user = await seed(f.users);
    const get = new GetUserUseCase(f.users);
    await expect(get.execute(user.id, { userId: 'other', role: 'regular' })).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });

  it('lets an admin read another profile', async () => {
    const f = fixture();
    const user = await seed(f.users);
    const get = new GetUserUseCase(f.users);
    const result = await get.execute(user.id, { userId: 'admin-1', role: 'admin' });
    expect(result.email).toBe('ada@example.com');
  });

  it('returns NotFound when an admin asks for a missing user', async () => {
    const f = fixture();
    const get = new GetUserUseCase(f.users);
    await expect(
      get.execute('missing', { userId: 'admin-1', role: 'admin' }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('LogoutUserUseCase', () => {
  it('does nothing when there is no refresh token', async () => {
    const f = fixture();
    const revoke = vi.spyOn(f.manager, 'revoke');
    await new LogoutUserUseCase(f.manager).execute(undefined);
    expect(revoke).not.toHaveBeenCalled();
  });

  it('revokes the session for the given token', async () => {
    const f = fixture();
    const revoke = vi.spyOn(f.manager, 'revoke').mockResolvedValue();
    await new LogoutUserUseCase(f.manager).execute('some-token');
    expect(revoke).toHaveBeenCalledWith('some-token');
  });
});
