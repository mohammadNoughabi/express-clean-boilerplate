import { describe, expect, it } from 'vitest';
import {
  AppError,
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  PayloadTooLargeError,
  TooManyRequestsError,
  UnauthorizedError,
} from '@domain/errors/app-error.js';
import { parseEmail } from '@domain/value-objects/email.js';

describe('AppError subclasses', () => {
  const cases: Array<[string, AppError, number, string]> = [
    ['BadRequestError', new BadRequestError(), 400, 'BAD_REQUEST'],
    ['UnauthorizedError', new UnauthorizedError(), 401, 'UNAUTHORIZED'],
    ['ForbiddenError', new ForbiddenError(), 403, 'FORBIDDEN'],
    ['NotFoundError', new NotFoundError(), 404, 'NOT_FOUND'],
    ['ConflictError', new ConflictError(), 409, 'CONFLICT'],
    ['PayloadTooLargeError', new PayloadTooLargeError(), 413, 'PAYLOAD_TOO_LARGE'],
    ['TooManyRequestsError', new TooManyRequestsError(), 429, 'TOO_MANY_REQUESTS'],
  ];

  it.each(cases)('%s has the expected status and code', (name, error, status, code) => {
    expect(error.name).toBe(name);
    expect(error.statusCode).toBe(status);
    expect(error.code).toBe(code);
  });

  it('keeps validation issues on BadRequestError', () => {
    const error = new BadRequestError('Invalid', [{ field: 'email', message: 'bad' }]);
    expect(error.errors).toEqual([{ field: 'email', message: 'bad' }]);
  });

  it('keeps the cause and defaults errors to null on the base class', () => {
    const cause = new Error('root');
    const error = new AppError({ statusCode: 422, code: 'X', message: 'm', cause });
    expect(error.cause).toBe(cause);
    expect(error.errors).toBeNull();
    expect(error.isOperational).toBe(true);
    expect(error.name).toBe('AppError');
  });
});

describe('parseEmail', () => {
  it('trims and lowercases a valid address', () => {
    expect(parseEmail('  Ada@Example.COM ')).toBe('ada@example.com');
  });

  it('rejects a malformed address with a field-level error', () => {
    expect(() => parseEmail('not-an-email')).toThrow(BadRequestError);
    try {
      parseEmail('not-an-email');
    } catch (error) {
      expect((error as BadRequestError).errors).toEqual([
        { field: 'email', message: 'Invalid email address' },
      ]);
    }
  });

  it('rejects an address longer than 254 characters', () => {
    const tooLong = `${'a'.repeat(250)}@x.co`;
    expect(() => parseEmail(tooLong)).toThrow(BadRequestError);
  });
});
