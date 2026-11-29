import os from 'node:os';
import path from 'node:path';
import pino from 'pino';
import { createApp } from '../../src/app.js';
import { buildConfig, type AppConfig } from '../../src/config/config.js';
import { parseEnv } from '../../src/config/env.js';
import { createContainer, type AppContainer } from '../../src/container.js';
import { DatabaseManager } from '../../src/infrastructure/database/database-manager.js';

export const testLogger = pino({ level: 'silent' });

export const TEST_ENV: Record<string, string> = {
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  JWT_ACCESS_SECRET: 'test-access-secret-that-is-long-enough-1234',
  JWT_REFRESH_SECRET: 'test-refresh-secret-that-is-long-enough-5678',
  CORS_ORIGINS: 'http://localhost:3000',
  RATE_LIMIT_MAX: '10000',
  COOKIE_SECURE: 'false',
  UPLOAD_DIR: path.join(os.tmpdir(), `boilerplate-test-uploads-${String(process.pid)}`),
};

export function createTestConfig(overrides: Record<string, string> = {}): AppConfig {
  return buildConfig(parseEnv({ ...TEST_ENV, ...overrides }));
}

export interface TestApp {
  readonly app: ReturnType<typeof createApp>;
  readonly config: AppConfig;
  readonly container: AppContainer;
}

/** Builds the full application with no external databases, so tests never need infrastructure. */
export async function createTestApp(overrides: Record<string, string> = {}): Promise<TestApp> {
  const config = createTestConfig(overrides);
  const databases = new DatabaseManager(testLogger);
  await databases.initialize();
  const container = createContainer(config, databases);
  const app = createApp(config, container, testLogger);
  return { app, config, container };
}

/** Extracts a cookie value from a Set-Cookie header array. */
export function cookieValue(setCookie: string[] | undefined, name: string): string | undefined {
  const match = setCookie?.find((cookie) => cookie.startsWith(`${name}=`));
  return match?.split(';')[0]?.slice(name.length + 1);
}
