import type { ErrorRequestHandler, RequestHandler } from 'express';
import jwt from 'jsonwebtoken';
import { MulterError } from 'multer';
import { ZodError } from 'zod';
import type { Logger } from 'pino';
import { AppError, type ValidationIssue } from '../../../domain/errors/app-error.js';
import type { ApiErrorBody } from '../../../shared/types/api.js';

interface NormalizedError {
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly errors: readonly ValidationIssue[] | null;
  readonly expected: boolean;
}

const INTERNAL: NormalizedError = {
  statusCode: 500,
  code: 'INTERNAL_SERVER_ERROR',
  message: 'Something went wrong',
  errors: null,
  expected: false,
};

function hasProp(value: unknown, key: string): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && key in value;
}

function fromZod(error: ZodError): NormalizedError {
  return {
    statusCode: 400,
    code: 'VALIDATION_ERROR',
    message: 'Validation failed',
    errors: error.issues.map((issue) => ({
      field: issue.path.join('.') || '(root)',
      message: issue.message,
    })),
    expected: true,
  };
}

function fromMulter(error: MulterError): NormalizedError {
  if (error.code === 'LIMIT_FILE_SIZE') {
    return {
      statusCode: 413,
      code: 'FILE_TOO_LARGE',
      message: 'File exceeds the size limit',
      errors: null,
      expected: true,
    };
  }
  if (error.code === 'LIMIT_FILE_COUNT' || error.code === 'LIMIT_UNEXPECTED_FILE') {
    return {
      statusCode: 400,
      code: 'UPLOAD_LIMIT_EXCEEDED',
      message: error.message,
      errors: null,
      expected: true,
    };
  }
  return {
    statusCode: 400,
    code: 'UPLOAD_ERROR',
    message: error.message,
    errors: null,
    expected: true,
  };
}

/** Maps every error type the app can throw onto the single response shape. Stack traces never leave the server. */
export function normalizeError(error: unknown): NormalizedError {
  if (error instanceof AppError) {
    return {
      statusCode: error.statusCode,
      code: error.code,
      message: error.message,
      errors: error.errors,
      expected: true,
    };
  }
  if (error instanceof ZodError) return fromZod(error);
  if (error instanceof MulterError) return fromMulter(error);
  if (error instanceof jwt.TokenExpiredError) {
    return {
      statusCode: 401,
      code: 'TOKEN_EXPIRED',
      message: 'Token has expired',
      errors: null,
      expected: true,
    };
  }
  if (error instanceof jwt.JsonWebTokenError) {
    return {
      statusCode: 401,
      code: 'TOKEN_INVALID',
      message: 'Invalid token',
      errors: null,
      expected: true,
    };
  }
  // Body parser errors carry a `type` string and an HTTP status.
  if (hasProp(error, 'type') && error.type === 'entity.too.large') {
    return {
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request body is too large',
      errors: null,
      expected: true,
    };
  }
  if (hasProp(error, 'type') && error.type === 'entity.parse.failed') {
    return {
      statusCode: 400,
      code: 'MALFORMED_JSON',
      message: 'Request body is not valid JSON',
      errors: null,
      expected: true,
    };
  }
  // Database duplicate-key errors that escaped a repository.
  if (hasProp(error, 'code') && (error.code === 11000 || error.code === '23505')) {
    return {
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Resource already exists',
      errors: null,
      expected: true,
    };
  }
  return INTERNAL;
}

export function notFoundHandler(): RequestHandler {
  return (req, _res, next) => {
    next(
      new AppError({
        statusCode: 404,
        code: 'ROUTE_NOT_FOUND',
        message: `Route ${req.method} ${req.path} not found`,
      }),
    );
  };
}

export function createErrorHandler(logger: Logger): ErrorRequestHandler {
  return (error: unknown, req, res, next) => {
    if (res.headersSent) {
      next(error);
      return;
    }
    const normalized = normalizeError(error);

    if (!normalized.expected) {
      logger.error({ err: error, method: req.method, url: req.originalUrl }, 'Unexpected error');
    }

    const body: ApiErrorBody = {
      success: false,
      message: normalized.message,
      code: normalized.code,
      errors: normalized.errors,
    };
    res.status(normalized.statusCode).json(body);
  };
}
