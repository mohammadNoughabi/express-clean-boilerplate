import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  createErrorHandler,
  notFoundHandler,
} from '../../src/presentation/http/middlewares/error-handler.js';
import { validate } from '../../src/presentation/http/middlewares/validate.js';
import { rejectOperatorKeys } from '../../src/presentation/http/middlewares/security.js';
import { AppError, UnauthorizedError } from '../../src/domain/errors/app-error.js';
import { testLogger } from '../helpers/app.js';

function buildTestApp(setup: (app: express.Express) => void): express.Express {
  const app = express();
  app.use(express.json());
  setup(app);
  app.use(notFoundHandler());
  app.use(createErrorHandler(testLogger));
  return app;
}

describe('validate middleware', () => {
  const schema = z.strictObject({ name: z.string().min(1) });

  it('passes valid input through res.locals.validated', async () => {
    const app = buildTestApp((instance) => {
      instance.post(
        '/t',
        validate({ body: schema }),
        (_req, res) => void res.json(res.locals.validated),
      );
    });
    const response = await request(app).post('/t').send({ name: 'Ada' });
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ body: { name: 'Ada' } });
  });

  it('rejects unexpected keys with a consistent validation error', async () => {
    const app = buildTestApp((instance) => {
      instance.post('/t', validate({ body: schema }), (_req, res) => void res.json({ ok: true }));
    });
    const response = await request(app).post('/t').send({ name: 'Ada', admin: true });
    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ success: false, code: 'VALIDATION_ERROR' });
    expect(Array.isArray(response.body.errors)).toBe(true);
  });
});

describe('error handler', () => {
  it('serializes AppError with its status and code', async () => {
    const app = buildTestApp((instance) => {
      instance.get('/t', () => {
        throw new UnauthorizedError('Nope', 'CUSTOM');
      });
    });
    const response = await request(app).get('/t');
    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      success: false,
      message: 'Nope',
      code: 'CUSTOM',
      errors: null,
    });
  });

  it('hides internals for unexpected errors and never returns a stack trace', async () => {
    const app = buildTestApp((instance) => {
      instance.get('/t', () => {
        throw new Error('database password is hunter2');
      });
    });
    const response = await request(app).get('/t');
    expect(response.status).toBe(500);
    expect(response.body).toEqual({
      success: false,
      message: 'Something went wrong',
      code: 'INTERNAL_SERVER_ERROR',
      errors: null,
    });
    expect(JSON.stringify(response.body)).not.toContain('hunter2');
  });

  it('returns 404 for unknown routes', async () => {
    const app = buildTestApp(() => undefined);
    const response = await request(app).get('/missing');
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('ROUTE_NOT_FOUND');
  });

  it('maps AppError instances to their status', () => {
    const error = new AppError({ statusCode: 422, code: 'UNPROCESSABLE', message: 'Bad' });
    expect(error.statusCode).toBe(422);
  });
});

describe('rejectOperatorKeys', () => {
  it('blocks MongoDB operator injection in the body', async () => {
    const app = buildTestApp((instance) => {
      instance.post('/t', rejectOperatorKeys(), (_req, res) => void res.json({ ok: true }));
    });
    const response = await request(app)
      .post('/t')
      .send({ email: { $ne: null } });
    expect(response.status).toBe(400);
  });
});
