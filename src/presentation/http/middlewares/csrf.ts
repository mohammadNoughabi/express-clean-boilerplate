import type { RequestHandler } from 'express';
import type { AppConfig } from '../../../config/config.js';
import { AppError } from '../../../domain/errors/app-error.js';
import { CSRF_COOKIE, CSRF_HEADER, SAFE_HTTP_METHODS } from '../../../shared/constants/index.js';
import { randomToken, safeEqual } from '../../../shared/utils/crypto.js';
import { readCookie } from '../cookies.js';

/**
 * Double-submit cookie protection. The CSRF cookie is readable by JavaScript (not httpOnly),
 * and state-changing requests must echo its value in the X-CSRF-Token header.
 * A cross-site attacker can make the browser send the cookie, but cannot read it to set the header.
 * Safe methods never change state, so they are exempt.
 */
export function csrfProtection(config: AppConfig): RequestHandler {
  return (req, res, next) => {
    let token = readCookie(req, CSRF_COOKIE);
    if (!token) {
      token = randomToken();
      res.cookie(CSRF_COOKIE, token, {
        httpOnly: false,
        secure: config.cookies.secure,
        sameSite: config.cookies.sameSite,
        domain: config.cookies.domain,
        path: '/',
      });
    }
    res.locals.csrfToken = token;

    if (SAFE_HTTP_METHODS.has(req.method)) {
      next();
      return;
    }

    const header = req.get(CSRF_HEADER);
    if (!header || !safeEqual(header, token)) {
      next(
        new AppError({
          statusCode: 403,
          code: 'CSRF_TOKEN_INVALID',
          message: 'Invalid or missing CSRF token',
        }),
      );
      return;
    }
    next();
  };
}
