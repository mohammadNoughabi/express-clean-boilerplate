import type { UserRole } from '../../domain/entities/user.js';

export interface AccessTokenClaims {
  readonly sub: string;
  readonly role: UserRole;
}

export interface RefreshTokenClaims {
  readonly sub: string;
  readonly sid: string;
}

/** Issues and verifies tokens. Verification failures must throw UnauthorizedError. */
export interface TokenService {
  signAccessToken(claims: AccessTokenClaims): string;
  verifyAccessToken(token: string): AccessTokenClaims;
  signRefreshToken(claims: RefreshTokenClaims): string;
  verifyRefreshToken(token: string): RefreshTokenClaims;
}
