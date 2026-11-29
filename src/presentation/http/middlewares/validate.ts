import type { RequestHandler } from 'express';
import type { ZodType } from 'zod';

export interface ValidationSchemas {
  readonly body?: ZodType;
  readonly params?: ZodType;
  readonly query?: ZodType;
}

export type ValidatedTarget = keyof ValidationSchemas;

/**
 * Validates request parts with Zod. Parsed values are stored in res.locals.validated
 * so controllers never read raw, unvalidated input. ZodErrors go to the error handler.
 */
export function validate(schemas: ValidationSchemas): RequestHandler {
  const targets: ValidatedTarget[] = ['body', 'params', 'query'];
  return (req, res, next) => {
    try {
      const validated: Partial<Record<ValidatedTarget, unknown>> = {};
      for (const target of targets) {
        const schema = schemas[target];
        if (schema) {
          validated[target] = schema.parse(req[target]);
        }
      }
      res.locals.validated = validated;
      next();
    } catch (error) {
      next(error);
    }
  };
}

/** Reads validated input in a controller. Throws if the route forgot to attach the validator. */
// The generic lets each controller declare the schema type it expects; the route guarantees the shape.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
export function validatedInput<T>(locals: Record<string, unknown>, target: ValidatedTarget): T {
  const bag = locals.validated as Partial<Record<ValidatedTarget, unknown>> | undefined;
  if (!bag || !(target in bag)) {
    throw new Error(`No validated "${target}" found; attach validate() to this route`);
  }
  return bag[target] as T;
}
