import { randomUUID } from 'node:crypto';
import type { User } from '@domain/entities/user.js';
import { UnauthorizedError } from '@domain/errors/app-error.js';
import type { UserRepository } from '@domain/interfaces/user-repository.js';
import { safeEqual, sha256 } from '@shared/utils/crypto.js';
import type { RefreshSessionStore } from '@application/interfaces/session-store.js';
import type { TokenService } from '@application/interfaces/token-service.js';
import type { AuthTokens } from '@application/dtos/user-dto.js';

export interface SessionManagerDeps {
  readonly users: UserRepository;
  readonly tokens: TokenService;
  readonly sessions: RefreshSessionStore;
  readonly refreshTtlMs: number;
  readonly now?: () => Date;
}

/**
 * Owns the refresh-session lifecycle: open, rotate (with reuse detection), and revoke.
 * Refresh tokens are single-use: every rotation replaces the stored hash.
 */
export class SessionManager {
  constructor(private readonly deps: SessionManagerDeps) {}

  async open(user: User): Promise<AuthTokens> {
    const sessionId = randomUUID();
    const tokens = this.issue(user, sessionId);
    await this.deps.sessions.create({
      id: sessionId,
      userId: user.id,
      tokenHash: sha256(tokens.refreshToken),
      expiresAt: this.expiryFromNow(),
    });
    return tokens;
  }

  async rotate(refreshToken: string): Promise<{ user: User; tokens: AuthTokens }> {
    const claims = this.deps.tokens.verifyRefreshToken(refreshToken);
    const session = await this.deps.sessions.find(claims.sid);

    if (!session || session.userId !== claims.sub) {
      throw new UnauthorizedError('Session is no longer valid', 'SESSION_INVALID');
    }
    if (session.expiresAt.getTime() <= this.now().getTime()) {
      await this.deps.sessions.delete(session.id);
      throw new UnauthorizedError('Session has expired', 'SESSION_EXPIRED');
    }
    if (!safeEqual(session.tokenHash, sha256(refreshToken))) {
      // A previously rotated token was presented: treat as theft and revoke the whole session.
      await this.deps.sessions.delete(session.id);
      throw new UnauthorizedError(
        'Refresh token reuse detected; session has been revoked',
        'REFRESH_TOKEN_REUSED',
      );
    }

    const user = await this.deps.users.findById(claims.sub);
    if (!user) {
      await this.deps.sessions.delete(session.id);
      throw new UnauthorizedError('Session is no longer valid', 'SESSION_INVALID');
    }

    const tokens = this.issue(user, session.id);
    await this.deps.sessions.replaceTokenHash(
      session.id,
      sha256(tokens.refreshToken),
      this.expiryFromNow(),
    );
    return { user, tokens };
  }

  /** Revokes the session behind a refresh token. Invalid or unknown tokens are ignored. */
  async revoke(refreshToken: string): Promise<void> {
    try {
      const claims = this.deps.tokens.verifyRefreshToken(refreshToken);
      await this.deps.sessions.delete(claims.sid);
    } catch {
      // Nothing to revoke: the token is already invalid.
    }
  }

  private issue(user: User, sessionId: string): AuthTokens {
    return {
      accessToken: this.deps.tokens.signAccessToken({ sub: user.id, role: user.role }),
      refreshToken: this.deps.tokens.signRefreshToken({ sub: user.id, sid: sessionId }),
    };
  }

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  private expiryFromNow(): Date {
    return new Date(this.now().getTime() + this.deps.refreshTtlMs);
  }
}
