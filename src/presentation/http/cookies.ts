import type { Request, Response } from 'express';
import type { AppConfig } from '../../config/config.js';
import type { AuthTokens } from '../../application/dtos/user-dto.js';
import { parseDuration } from '../../shared/utils/duration.js';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE_PATH,
} from '../../shared/constants/index.js';

/** Reads a cookie without trusting its type. cookie-parser returns `any`, so the value is narrowed here. */
export function readCookie(req: Request, name: string): string | undefined {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const value = cookies?.[name];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function baseOptions(config: AppConfig) {
  return {
    httpOnly: true,
    secure: config.cookies.secure,
    sameSite: config.cookies.sameSite,
    domain: config.cookies.domain,
  } as const;
}

export function setAuthCookies(res: Response, config: AppConfig, tokens: AuthTokens): void {
  res.cookie(ACCESS_TOKEN_COOKIE, tokens.accessToken, {
    ...baseOptions(config),
    path: '/',
    maxAge: parseDuration(config.jwt.accessExpiresIn),
  });
  res.cookie(REFRESH_TOKEN_COOKIE, tokens.refreshToken, {
    ...baseOptions(config),
    path: REFRESH_TOKEN_COOKIE_PATH,
    maxAge: parseDuration(config.jwt.refreshExpiresIn),
  });
}

export function clearAuthCookies(res: Response, config: AppConfig): void {
  res.clearCookie(ACCESS_TOKEN_COOKIE, { ...baseOptions(config), path: '/' });
  res.clearCookie(REFRESH_TOKEN_COOKIE, {
    ...baseOptions(config),
    path: REFRESH_TOKEN_COOKIE_PATH,
  });
}
