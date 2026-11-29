import { z } from 'zod';

/** Parses 'true' | 'false' from env strings, using the fallback when the variable is unset. */
const booleanFromString = (fallback: boolean) =>
  z
    .enum(['true', 'false'])
    .optional()
    .transform((value) => (value === undefined ? fallback : value === 'true'));

const csvList = (value: string | undefined): string[] =>
  (value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(0).max(65535).default(3000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    SHUTDOWN_TIMEOUT_MS: z.coerce.number().int().positive().default(10_000),
    TRUST_PROXY: z.coerce.number().int().min(0).max(10).default(0),
    API_DOCS_ENABLED: booleanFromString(true),

    CORS_ORIGINS: z.string().optional().transform(csvList),
    CORS_CREDENTIALS: booleanFromString(true),

    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900_000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),

    BODY_LIMIT: z
      .string()
      .regex(/^\d+(kb|mb)$/, 'Use a size such as 100kb or 1mb')
      .default('100kb'),

    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
    JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
    JWT_ACCESS_EXPIRES_IN: z.string().default('15m'),
    JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),

    COOKIE_SECURE: booleanFromString(false),
    COOKIE_SAME_SITE: z.enum(['strict', 'lax', 'none']).default('lax'),
    COOKIE_DOMAIN: z.string().optional(),

    MONGO_URI: z.string().optional(),
    MONGO_REQUIRED: booleanFromString(false),
    POSTGRES_URL: z.string().optional(),
    POSTGRES_REQUIRED: booleanFromString(false),
    REDIS_URL: z.string().optional(),
    REDIS_REQUIRED: booleanFromString(false),

    UPLOAD_DIR: z.string().default('uploads'),
    UPLOAD_MAX_FILE_SIZE: z.coerce.number().int().positive().default(5_242_880),
    UPLOAD_ALLOWED_MIME_TYPES: z.string().optional().transform(csvList),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.COOKIE_SECURE) {
      ctx.addIssue({
        code: 'custom',
        path: ['COOKIE_SECURE'],
        message: 'COOKIE_SECURE must be true in production',
      });
    }
    if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
      ctx.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'JWT_REFRESH_SECRET must differ from JWT_ACCESS_SECRET',
      });
    }
  });

export type RawEnv = z.input<typeof envSchema>;
export type Env = z.output<typeof envSchema>;

/** Parses and validates an environment object. Throws a readable, multi-line error when invalid. */
export function parseEnv(source: NodeJS.ProcessEnv): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return result.data;
}
