import type { NextFunction, Request, RequestHandler, Response } from 'express';
import express from 'express';
import jwt from 'jsonwebtoken';
import { MulterError } from 'multer';
import type { Logger } from 'pino';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ForbiddenError, AppError, UnauthorizedError } from '@domain/errors/app-error.js';
import type { DatabaseManager } from '@infrastructure/database/database-manager.js';
import { JwtTokenService } from '@infrastructure/security/jwt-token-service.js';
import { createHealthController } from '@presentation/http/controllers/health.controller.js';
import { authenticate, authorize, getAuth } from '@presentation/http/middlewares/authenticate.js';
import {
  createErrorHandler,
  normalizeError,
} from '@presentation/http/middlewares/error-handler.js';
import { validatedInput } from '@presentation/http/middlewares/validate.js';
import { createHealthRouter } from '@presentation/http/routes/health.routes.js';
import { JWT_ISSUER } from '@shared/constants/index.js';
import { errorCode } from '@tests/helpers/errors.js';

const ACCESS = 'presentation-access-secret-0123456789';
const tokens = new JwtTokenService({
  accessSecret: ACCESS,
  refreshSecret: 'presentation-refresh-secret-0123456789',
  accessExpiresIn: '15m',
  refreshExpiresIn: '7d',
});

/** Runs a middleware directly. Resolves with the value passed to next() (or 'next' when none). */
function runMiddleware(
  middleware: RequestHandler,
  req: Partial<Request> = {},
  locals: Record<string, unknown> = {},
): Promise<unknown> {
  return new Promise((resolve) => {
    const res = { locals } as unknown as Response;
    middleware(req as Request, res, ((error?: unknown) => {
      resolve(error ?? 'next');
    }) as NextFunction);
  });
}

describe('authenticate', () => {
  it('returns 401 when the access cookie is missing', async () => {
    const result = await runMiddleware(authenticate(tokens), { cookies: {} });
    expect(result).toBeInstanceOf(UnauthorizedError);
    expect((result as UnauthorizedError).code).toBe('UNAUTHORIZED');
  });

  it('returns an error for an invalid token', async () => {
    const result = await runMiddleware(authenticate(tokens), {
      cookies: { access_token: 'garbage' },
    });
    expect((result as UnauthorizedError).code).toBe('TOKEN_INVALID');
  });

  it('attaches the principal for a valid token', async () => {
    const locals: Record<string, unknown> = {};
    const token = tokens.signAccessToken({ sub: 'user-1', role: 'admin' });
    const result = await runMiddleware(
      authenticate(tokens),
      { cookies: { access_token: token } },
      locals,
    );

    expect(result).toBe('next');
    expect(locals.auth).toEqual({ userId: 'user-1', role: 'admin' });
  });
});

describe('authorize and getAuth', () => {
  it('returns 401 when no principal is attached', async () => {
    const result = await runMiddleware(authorize('admin'), {}, {});
    expect(result).toBeInstanceOf(UnauthorizedError);
  });

  it('returns 403 for a role outside the allowed list', async () => {
    const result = await runMiddleware(
      authorize('admin'),
      {},
      { auth: { userId: 'u', role: 'user' } },
    );
    expect(result).toBeInstanceOf(ForbiddenError);
  });

  it('passes through for an allowed role', async () => {
    const result = await runMiddleware(
      authorize('admin'),
      {},
      { auth: { userId: 'u', role: 'admin' } },
    );
    expect(result).toBe('next');
  });

  it('getAuth throws without a principal and returns it when present', () => {
    expect(() => getAuth({ locals: {} } as unknown as Response)).toThrow(UnauthorizedError);
    expect(
      getAuth({ locals: { auth: { userId: 'u', role: 'user' } } } as unknown as Response),
    ).toEqual({
      userId: 'u',
      role: 'user',
    });
  });
});

describe('validatedInput', () => {
  it('returns validated values', () => {
    expect(validatedInput<{ a: number }>({ validated: { body: { a: 1 } } }, 'body')).toEqual({
      a: 1,
    });
  });

  it('throws when the route did not attach a validator', () => {
    expect(() => validatedInput({}, 'body')).toThrow(/No validated "body"/);
  });
});

describe('normalizeError', () => {
  it('uses the status and code of an AppError', () => {
    expect(
      normalizeError(new AppError({ statusCode: 422, code: 'X', message: 'm' })),
    ).toMatchObject({
      statusCode: 422,
      code: 'X',
    });
  });

  it('maps Zod errors to a 400 with field details', () => {
    const parsed = z.object({ name: z.string() }).safeParse({});
    if (parsed.success) throw new Error('expected failure');
    expect(normalizeError(parsed.error)).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      errors: [{ field: 'name' }],
    });
  });

  it.each([
    ['LIMIT_FILE_SIZE', 413, 'FILE_TOO_LARGE'],
    ['LIMIT_FILE_COUNT', 400, 'UPLOAD_LIMIT_EXCEEDED'],
    ['LIMIT_UNEXPECTED_FILE', 400, 'UPLOAD_LIMIT_EXCEEDED'],
    ['LIMIT_PART_COUNT', 400, 'UPLOAD_ERROR'],
  ] as const)('maps multer %s', (code, status, expectedCode) => {
    expect(normalizeError(new MulterError(code))).toMatchObject({
      statusCode: status,
      code: expectedCode,
    });
  });

  it('maps expired and invalid JWT errors to 401', () => {
    expect(normalizeError(new jwt.TokenExpiredError('expired', new Date()))).toMatchObject({
      statusCode: 401,
      code: 'TOKEN_EXPIRED',
    });
    expect(normalizeError(new jwt.JsonWebTokenError('bad'))).toMatchObject({
      statusCode: 401,
      code: 'TOKEN_INVALID',
    });
  });

  it('maps body parser errors', () => {
    expect(
      normalizeError(Object.assign(new Error('big'), { type: 'entity.too.large' })),
    ).toMatchObject({
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
    });
    expect(
      normalizeError(Object.assign(new Error('bad'), { type: 'entity.parse.failed' })),
    ).toMatchObject({
      statusCode: 400,
      code: 'MALFORMED_JSON',
    });
  });

  it('maps MongoDB and Postgres duplicate-key errors to 409', () => {
    expect(normalizeError({ code: 11000 })).toMatchObject({ statusCode: 409, code: 'CONFLICT' });
    expect(normalizeError(Object.assign(new Error('dup'), { code: '23505' }))).toMatchObject({
      statusCode: 409,
      code: 'CONFLICT',
    });
  });

  it('hides unknown errors behind a generic 500', () => {
    expect(normalizeError(new Error('secret detail'))).toEqual({
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Something went wrong',
      errors: null,
      expected: false,
    });
    expect(normalizeError('a string')).toMatchObject({ statusCode: 500 });
  });
});

describe('createErrorHandler', () => {
  function fakeRes(headersSent = false) {
    const res = { headersSent, status: vi.fn(), json: vi.fn() };
    res.status.mockReturnValue(res);
    return res;
  }

  it('delegates to Express when headers were already sent', () => {
    const logger = { error: vi.fn() } as unknown as Logger;
    const next = vi.fn();
    const error = new Error('late');
    createErrorHandler(logger)(
      error,
      { method: 'GET', originalUrl: '/' } as unknown as Request,
      fakeRes(true) as unknown as Response,
      next,
    );
    expect(next).toHaveBeenCalledWith(error);
  });

  it('logs unexpected errors and responds with 500', () => {
    const logger = { error: vi.fn() } as unknown as Logger;
    const res = fakeRes();
    createErrorHandler(logger)(
      new Error('x'),
      { method: 'GET', originalUrl: '/' } as unknown as Request,
      res as unknown as Response,
      vi.fn(),
    );

    expect(logger.error).toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(500);
  });

  it('does not log expected errors', () => {
    const logger = { error: vi.fn() } as unknown as Logger;
    createErrorHandler(logger)(
      new UnauthorizedError(),
      { method: 'GET', originalUrl: '/' } as unknown as Request,
      fakeRes() as unknown as Response,
      vi.fn(),
    );
    expect(logger.error).not.toHaveBeenCalled();
  });
});

describe('health endpoints under failure', () => {
  function appWith(status: 'up' | 'down') {
    const databases = {
      health: async () => [{ name: 'postgres', required: true, status }],
    } as unknown as DatabaseManager;
    const app = express();
    app.use(
      '/health',
      createHealthRouter(
        createHealthController({
          databases,
          startedAt: new Date(),
          version: '1.0.0',
          environment: 'test',
        }),
      ),
    );
    return app;
  }

  it('readiness returns 503 when a required database is down', async () => {
    const response = await request(appWith('down')).get('/health/ready');
    expect(response.status).toBe(503);
    expect(response.body.status).toBe('not_ready');
  });

  it('readiness returns 200 when every required database is up', async () => {
    const response = await request(appWith('up')).get('/health/ready');
    expect(response.status).toBe(200);
  });

  it('the full report is degraded with 503 when a required database is down', async () => {
    const response = await request(appWith('down')).get('/health');
    expect(response.status).toBe(503);
    expect(response.body.status).toBe('degraded');
  });

  it('liveness stays 200 even when databases are down', async () => {
    expect((await request(appWith('down')).get('/health/live')).status).toBe(200);
  });
});

describe('JWT helpers', () => {
  it('builds a token the service will reject as expired', () => {
    const expired = jwt.sign(
      { role: 'user', typ: 'access', exp: Math.floor(Date.now() / 1000) - 5 },
      ACCESS,
      { issuer: JWT_ISSUER, subject: 'u' },
    );
    expect(errorCode(() => tokens.verifyAccessToken(expired))).toBe('TOKEN_EXPIRED');
  });
});
