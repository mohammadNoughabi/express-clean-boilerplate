import { describe, expect, it } from 'vitest';
import { createDatabaseManager } from '@infrastructure/database/create-providers.js';
import { createTestConfig, testLogger } from '@tests/helpers/app.js';

describe('createDatabaseManager', () => {
  it('registers nothing when no database is configured', async () => {
    const manager = createDatabaseManager(createTestConfig(), testLogger);
    expect(await manager.health()).toEqual([]);
  });

  it('registers every configured provider without connecting', async () => {
    const config = createTestConfig({
      MONGO_URI: 'mongodb://localhost/app',
      POSTGRES_URL: 'postgres://u:p@localhost/app',
      REDIS_URL: 'redis://localhost:6379',
      MONGO_REQUIRED: 'true',
    });
    const manager = createDatabaseManager(config, testLogger);
    const health = await manager.health();

    expect(health.map((h) => h.name)).toEqual(['mongo', 'postgres', 'redis']);
    expect(health.find((h) => h.name === 'mongo')?.status).toBe('down');
    expect(health.find((h) => h.name === 'postgres')?.status).toBe('disabled');
  });
});
