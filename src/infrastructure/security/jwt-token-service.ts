import { randomUUID } from 'node:crypto';
import jwt, { type JwtPayload, type SignOptions } from 'jsonwebtoken';
import type {
  AccessTokenClaims,
  RefreshTokenClaims,
  TokenService,
} from '../../application/interfaces/token-service.js';
import { isUserRole } from '../../domain/entities/user.js';
import { UnauthorizedError } from '../../domain/errors/app-error.js';
import { JWT_ISSUER } from '../../shared/constants/index.js';

export interface JwtTokenServiceOptions {
  readonly accessSecret: string;
  readonly refreshSecret: string;
  readonly accessExpiresIn: string;
  readonly refreshExpiresIn: string;
}

type TokenType = 'access' | 'refresh';

/** HS256 JWTs with separate secrets and a `typ` claim so an access token can never be used as a refresh token. */
export class JwtTokenService implements TokenService {
  constructor(private readonly options: JwtTokenServiceOptions) {}

  signAccessToken(claims: AccessTokenClaims): string {
    return jwt.sign({ role: claims.role, typ: 'access' }, this.options.accessSecret, {
      algorithm: 'HS256',
      issuer: JWT_ISSUER,
      subject: claims.sub,
      expiresIn: this.options.accessExpiresIn as SignOptions['expiresIn'],
    });
  }

  verifyAccessToken(token: string): AccessTokenClaims {
    const payload = this.verify(token, this.options.accessSecret, 'access');
    if (!isUserRole(payload.role)) {
      throw new UnauthorizedError('Invalid token', 'TOKEN_INVALID');
    }
    return { sub: String(payload.sub), role: payload.role };
  }

  signRefreshToken(claims: RefreshTokenClaims): string {
    return jwt.sign({ sid: claims.sid, typ: 'refresh' }, this.options.refreshSecret, {
      algorithm: 'HS256',
      issuer: JWT_ISSUER,
      subject: claims.sub,
      expiresIn: this.options.refreshExpiresIn as SignOptions['expiresIn'],
      // Unique per token: JWT timestamps have one-second resolution, so rotation needs a jti to guarantee a new value.
      jwtid: randomUUID(),
    });
  }

  verifyRefreshToken(token: string): RefreshTokenClaims {
    const payload = this.verify(token, this.options.refreshSecret, 'refresh');
    if (typeof payload.sid !== 'string') {
      throw new UnauthorizedError('Invalid token', 'TOKEN_INVALID');
    }
    return { sub: String(payload.sub), sid: payload.sid };
  }

  private verify(
    token: string,
    secret: string,
    expectedType: TokenType,
  ): JwtPayload & Record<string, unknown> {
    try {
      const decoded = jwt.verify(token, secret, { algorithms: ['HS256'], issuer: JWT_ISSUER });
      if (
        typeof decoded === 'string' ||
        typeof decoded.sub !== 'string' ||
        decoded.typ !== expectedType
      ) {
        throw new UnauthorizedError('Invalid token', 'TOKEN_INVALID');
      }
      return decoded;
    } catch (error) {
      if (error instanceof UnauthorizedError) throw error;
      if (error instanceof jwt.TokenExpiredError) {
        throw new UnauthorizedError('Token has expired', 'TOKEN_EXPIRED');
      }
      throw new UnauthorizedError('Invalid token', 'TOKEN_INVALID');
    }
  }
}
