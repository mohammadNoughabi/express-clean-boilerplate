import { parseEnv, type Env } from '@config/env.js';
import { UPLOAD_EXTENSIONS } from '@shared/constants/index.js';

export interface DatabaseOption {
  readonly required: boolean;
}

export interface AppConfig {
  readonly env: Env['NODE_ENV'];
  readonly isProduction: boolean;
  readonly server: {
    readonly port: number;
    readonly shutdownTimeoutMs: number;
    readonly bodyLimit: string;
    readonly trustProxyHops: number;
  };
  readonly docs: { readonly enabled: boolean };
  readonly logging: { readonly level: Env['LOG_LEVEL'] };
  readonly cors: { readonly origins: readonly string[]; readonly credentials: boolean };
  readonly rateLimit: { readonly windowMs: number; readonly max: number };
  readonly jwt: {
    readonly accessSecret: string;
    readonly refreshSecret: string;
    readonly accessExpiresIn: string;
    readonly refreshExpiresIn: string;
  };
  readonly cookies: {
    readonly secure: boolean;
    readonly sameSite: 'strict' | 'lax' | 'none';
    readonly domain: string | undefined;
  };
  readonly databases: {
    readonly mongo: (DatabaseOption & { readonly uri: string }) | undefined;
    readonly postgres: (DatabaseOption & { readonly url: string }) | undefined;
    readonly redis: (DatabaseOption & { readonly url: string }) | undefined;
  };
  readonly upload: {
    readonly dir: string;
    readonly maxFileSize: number;
    readonly allowedMimeTypes: readonly string[];
  };
}

/** Maps validated env values into the typed application config. Only this module reads process.env. */
export function buildConfig(env: Env): AppConfig {
  const supportedMimeTypes = Object.keys(UPLOAD_EXTENSIONS);
  const requestedMimeTypes = env.UPLOAD_ALLOWED_MIME_TYPES.filter((type) =>
    supportedMimeTypes.includes(type),
  );

  return {
    env: env.NODE_ENV,
    isProduction: env.NODE_ENV === 'production',
    server: {
      port: env.PORT,
      shutdownTimeoutMs: env.SHUTDOWN_TIMEOUT_MS,
      bodyLimit: env.BODY_LIMIT,
      trustProxyHops: env.TRUST_PROXY,
    },
    docs: { enabled: env.API_DOCS_ENABLED },
    logging: { level: env.LOG_LEVEL },
    cors: { origins: env.CORS_ORIGINS, credentials: env.CORS_CREDENTIALS },
    rateLimit: { windowMs: env.RATE_LIMIT_WINDOW_MS, max: env.RATE_LIMIT_MAX },
    jwt: {
      accessSecret: env.JWT_ACCESS_SECRET,
      refreshSecret: env.JWT_REFRESH_SECRET,
      accessExpiresIn: env.JWT_ACCESS_EXPIRES_IN,
      refreshExpiresIn: env.JWT_REFRESH_EXPIRES_IN,
    },
    cookies: {
      secure: env.COOKIE_SECURE,
      sameSite: env.COOKIE_SAME_SITE,
      domain: env.COOKIE_DOMAIN || undefined,
    },
    databases: {
      mongo: env.MONGO_URI ? { uri: env.MONGO_URI, required: env.MONGO_REQUIRED } : undefined,
      postgres: env.POSTGRES_URL
        ? { url: env.POSTGRES_URL, required: env.POSTGRES_REQUIRED }
        : undefined,
      redis: env.REDIS_URL ? { url: env.REDIS_URL, required: env.REDIS_REQUIRED } : undefined,
    },
    upload: {
      dir: env.UPLOAD_DIR,
      maxFileSize: env.UPLOAD_MAX_FILE_SIZE,
      // Empty list means "allow every supported type".
      allowedMimeTypes: requestedMimeTypes.length > 0 ? requestedMimeTypes : supportedMimeTypes,
    },
  };
}

let cached: AppConfig | undefined;

/** Loads configuration once. Fails fast with a clear message when the environment is invalid. */
export function getConfig(): AppConfig {
  cached ??= buildConfig(parseEnv(process.env));
  return cached;
}

/** Test-only: clears the cached configuration. */
export function resetConfigForTests(): void {
  cached = undefined;
}
