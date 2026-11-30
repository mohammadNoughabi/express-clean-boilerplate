import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildConfig, getConfig, resetConfigForTests } from '@config/config.js';
import { parseEnv } from '@config/env.js';

const SECRETS = {
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

describe('buildConfig', () => {
  it('maps database URLs and required flags', () => {
    const config = buildConfig(
      parseEnv({
        ...SECRETS,
        MONGO_URI: 'mongodb://localhost/app',
        MONGO_REQUIRED: 'true',
        POSTGRES_URL: 'postgres://u:p@localhost/app',
        REDIS_URL: 'redis://localhost:6379',
      }),
    );
    expect(config.databases.mongo).toEqual({ uri: 'mongodb://localhost/app', required: true });
    expect(config.databases.postgres).toEqual({
      url: 'postgres://u:p@localhost/app',
      required: false,
    });
    expect(config.databases.redis).toEqual({ url: 'redis://localhost:6379', required: false });
  });

  it('leaves unconfigured databases undefined', () => {
    const config = buildConfig(parseEnv({ ...SECRETS }));
    expect(config.databases).toEqual({ mongo: undefined, postgres: undefined, redis: undefined });
  });

  it('treats an empty COOKIE_DOMAIN as undefined', () => {
    const config = buildConfig(parseEnv({ ...SECRETS, COOKIE_DOMAIN: '' }));
    expect(config.cookies.domain).toBeUndefined();
  });

  it('keeps only supported upload MIME types', () => {
    const config = buildConfig(
      parseEnv({ ...SECRETS, UPLOAD_ALLOWED_MIME_TYPES: 'image/png,application/x-msdownload' }),
    );
    expect(config.upload.allowedMimeTypes).toEqual(['image/png']);
  });

  it('allows every supported type when the list is empty', () => {
    const config = buildConfig(parseEnv({ ...SECRETS }));
    expect(config.upload.allowedMimeTypes).toEqual(
      expect.arrayContaining(['image/png', 'image/jpeg', 'application/pdf']),
    );
  });

  it('exposes the production and docs flags', () => {
    const config = buildConfig(
      parseEnv({
        ...SECRETS,
        NODE_ENV: 'production',
        COOKIE_SECURE: 'true',
        API_DOCS_ENABLED: 'false',
      }),
    );
    expect(config.isProduction).toBe(true);
    expect(config.docs.enabled).toBe(false);
  });
});

describe('getConfig', () => {
  const original = { ...process.env };

  beforeEach(() => {
    resetConfigForTests();
    Object.assign(process.env, SECRETS);
  });

  afterEach(() => {
    resetConfigForTests();
    for (const key of Object.keys(process.env)) {
      if (!(key in original)) Reflect.deleteProperty(process.env, key);
    }
    Object.assign(process.env, original);
  });

  it('returns the same cached object on repeated calls', () => {
    expect(getConfig()).toBe(getConfig());
  });

  it('throws when the environment is invalid', () => {
    resetConfigForTests();
    delete process.env.JWT_ACCESS_SECRET;
    expect(() => getConfig()).toThrow(/JWT_ACCESS_SECRET/);
  });
});
