import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

const base = {
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
};

describe('environment validation', () => {
  it('applies defaults when optional variables are missing', () => {
    const env = parseEnv({ ...base });
    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(3000);
    expect(env.CORS_ORIGINS).toEqual([]);
    expect(env.COOKIE_SECURE).toBe(false);
    expect(env.API_DOCS_ENABLED).toBe(true);
  });

  it('parses comma-separated origins and boolean strings', () => {
    const env = parseEnv({
      ...base,
      CORS_ORIGINS: 'https://a.example.com, https://b.example.com',
      CORS_CREDENTIALS: 'false',
    });
    expect(env.CORS_ORIGINS).toEqual(['https://a.example.com', 'https://b.example.com']);
    expect(env.CORS_CREDENTIALS).toBe(false);
  });

  it('fails fast and names the missing secret', () => {
    expect(() => parseEnv({ JWT_REFRESH_SECRET: 'b'.repeat(32) })).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('rejects short secrets', () => {
    expect(() => parseEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(/at least 32/);
  });

  it('requires secure cookies in production', () => {
    expect(() => parseEnv({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'false' })).toThrow(
      /COOKIE_SECURE must be true/,
    );
    expect(() =>
      parseEnv({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'true' }),
    ).not.toThrow();
  });

  it('rejects identical access and refresh secrets', () => {
    expect(() =>
      parseEnv({ JWT_ACCESS_SECRET: 'c'.repeat(32), JWT_REFRESH_SECRET: 'c'.repeat(32) }),
    ).toThrow(/must differ/);
  });
});
