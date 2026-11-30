import { describe, expect, it, vi } from 'vitest';
import { createContainer } from '@/container.js';
import { DatabaseManager } from '@infrastructure/database/database-manager.js';
import { createTestConfig, testLogger } from '@tests/helpers/app.js';

describe('createContainer', () => {
  it('refuses to start in production without a user database', () => {
    const config = createTestConfig({ NODE_ENV: 'production', COOKIE_SECURE: 'true' });
    expect(() => createContainer(config, new DatabaseManager(testLogger))).toThrow(
      /Production requires a user database/,
    );
  });

  it('falls back to in-memory storage in development', async () => {
    const container = createContainer(createTestConfig(), new DatabaseManager(testLogger));
    const user = await container.useCases.createUser.execute({
      email: 'dev@example.com',
      name: 'Dev',
      password: 'abcdefg1',
    });
    expect(user.email).toBe('dev@example.com');
  });

  it('asks for the Postgres provider when Postgres is connected', () => {
    const get = vi.fn(() => ({ getPool: () => ({}) }));
    const manager = {
      isConnected: (name: string) => name === 'postgres',
      get,
    } as unknown as DatabaseManager;

    createContainer(createTestConfig(), manager);
    expect(get).toHaveBeenCalledWith('postgres');
  });

  it('uses Mongo for users when only Mongo is connected', () => {
    const get = vi.fn();
    const manager = {
      isConnected: (name: string) => name === 'mongo',
      get,
    } as unknown as DatabaseManager;

    createContainer(createTestConfig(), manager);
    expect(get).not.toHaveBeenCalledWith('postgres');
  });

  it('uses Redis for refresh sessions when Redis is connected', () => {
    const get = vi.fn(() => ({ getClient: () => ({}) }));
    const manager = {
      isConnected: (name: string) => name === 'redis',
      get,
    } as unknown as DatabaseManager;

    createContainer(createTestConfig(), manager);
    expect(get).toHaveBeenCalledWith('redis');
  });
});
