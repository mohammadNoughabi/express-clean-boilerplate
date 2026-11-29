export interface ValidationIssue {
  readonly field: string;
  readonly message: string;
}

export interface AppErrorOptions {
  readonly statusCode: number;
  readonly code: string;
  readonly message: string;
  readonly errors?: readonly ValidationIssue[] | null;
  readonly cause?: unknown;
}

/** Base error for expected, client-facing failures. Carries an HTTP status and a stable error code. */
export class AppError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly errors: readonly ValidationIssue[] | null;
  readonly isOperational = true;

  constructor(options: AppErrorOptions) {
    super(options.message, { cause: options.cause });
    this.name = new.target.name;
    this.statusCode = options.statusCode;
    this.code = options.code;
    this.errors = options.errors ?? null;
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', errors?: readonly ValidationIssue[]) {
    super({ statusCode: 400, code: 'BAD_REQUEST', message, errors: errors ?? null });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', code = 'UNAUTHORIZED') {
    super({ statusCode: 401, code, message });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action') {
    super({ statusCode: 403, code: 'FORBIDDEN', message });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super({ statusCode: 404, code: 'NOT_FOUND', message });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource already exists') {
    super({ statusCode: 409, code: 'CONFLICT', message });
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(message = 'Payload too large') {
    super({ statusCode: 413, code: 'PAYLOAD_TOO_LARGE', message });
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests, please try again later') {
    super({ statusCode: 429, code: 'TOO_MANY_REQUESTS', message });
  }
}
