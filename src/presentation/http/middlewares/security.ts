import express, { type RequestHandler } from 'express';
import helmet from 'helmet';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import type { AppConfig } from '@config/config.js';
import { BadRequestError, ForbiddenError, TooManyRequestsError } from '@domain/errors/app-error.js';

export function helmetMiddleware(): RequestHandler {
  return helmet();
}

/** Allows only configured origins. Requests without an Origin header (same-origin, server-to-server) pass through. */
export function corsMiddleware(config: AppConfig): RequestHandler {
  const allowed = new Set(config.cors.origins);
  return cors({
    origin: (origin, callback) => {
      if (!origin || allowed.has(origin)) {
        callback(null, true);
        return;
      }
      callback(new ForbiddenError('Origin is not allowed'));
    },
    credentials: config.cors.credentials,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'X-CSRF-Token', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
    maxAge: 600,
  });
}

export function rateLimitMiddleware(config: AppConfig): RequestHandler {
  return rateLimit({
    windowMs: config.rateLimit.windowMs,
    limit: config.rateLimit.max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (_req, _res, next) => {
      next(new TooManyRequestsError());
    },
  });
}

export function jsonBodyParser(config: AppConfig): RequestHandler {
  return express.json({ limit: config.server.bodyLimit, strict: true });
}

const MAX_SCAN_DEPTH = 10;

function hasOperatorKeys(value: unknown, depth = 0): boolean {
  if (typeof value !== 'object' || value === null) return false;
  // Input nested beyond what we can inspect is refused rather than trusted.
  if (depth > MAX_SCAN_DEPTH) return true;
  return Object.entries(value).some(
    ([key, nested]) =>
      key.startsWith('$') || key.includes('.') || hasOperatorKeys(nested, depth + 1),
  );
}

/** Blocks MongoDB operator injection ($where, $ne, dotted paths) in body, query, and params. */
export function rejectOperatorKeys(): RequestHandler {
  return (req, _res, next) => {
    if (hasOperatorKeys(req.body) || hasOperatorKeys(req.query) || hasOperatorKeys(req.params)) {
      next(new BadRequestError('Input contains disallowed keys'));
      return;
    }
    next();
  };
}
