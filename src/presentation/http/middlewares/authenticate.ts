import type { RequestHandler, Response } from 'express';
import type { TokenService } from '../../../application/interfaces/token-service.js';
import type { UserRole } from '../../../domain/entities/user.js';
import { ForbiddenError, UnauthorizedError } from '../../../domain/errors/app-error.js';
import { ACCESS_TOKEN_COOKIE } from '../../../shared/constants/index.js';
import { readCookie } from '../cookies.js';

export interface AuthPrincipal {
  readonly userId: string;
  readonly role: UserRole;
}

/** Verifies the access token cookie and attaches the principal to res.locals.auth. */
export function authenticate(tokens: TokenService): RequestHandler {
  return (req, res, next) => {
    const token = readCookie(req, ACCESS_TOKEN_COOKIE);
    if (!token) {
      next(new UnauthorizedError());
      return;
    }
    try {
      const claims = tokens.verifyAccessToken(token);
      const principal: AuthPrincipal = { userId: claims.sub, role: claims.role };
      res.locals.auth = principal;
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function getAuth(res: Response): AuthPrincipal {
  const principal = res.locals.auth as AuthPrincipal | undefined;
  if (!principal) {
    throw new UnauthorizedError();
  }
  return principal;
}

/** Role-based access control. Must run after authenticate(). */
export function authorize(...roles: UserRole[]): RequestHandler {
  return (_req, res, next) => {
    const principal = res.locals.auth as AuthPrincipal | undefined;
    if (!principal) {
      next(new UnauthorizedError());
      return;
    }
    if (!roles.includes(principal.role)) {
      next(new ForbiddenError());
      return;
    }
    next();
  };
}
