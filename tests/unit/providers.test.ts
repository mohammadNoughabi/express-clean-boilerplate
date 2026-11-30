import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MongoProvider } from '@infrastructure/database/providers/mongo-provider.js';
import { PostgresProvider } from '@infrastructure/database/providers/postgres-provider.js';
import { RedisProvider } from '@infrastructure/database/providers/redis-provider.js';

const mocks = vi.hoisted(() => ({
  pgQuery: vi.fn(async (..._args: unknown[]) => ({ rows: [] })),
  pgEnd: vi.fn(async () => undefined),
  redisConnect: vi.fn(async () => undefined),
  redisPing: vi.fn(async () => 'PONG'),
  redisQuit: vi.fn(async () => 'OK'),
  redisDisconnect: vi.fn(),
  mongoConnect: vi.fn(async (..._args: unknown[]) => undefined),
  mongoDisconnect: vi.fn(async () => undefined),
  mongoAdminPing: vi.fn(async () => ({ ok: 1 })),
  mongoState: {
    readyState: 1,
    db: undefined as
      | {
          admin: () => { ping: (...args: unknown[]) => Promise<{ ok: number }> };
        }
      | undefined,
  },
}));

vi.mock('pg', () => ({
  Pool: class {
    query = mocks.pgQuery;
    end = mocks.pgEnd;
  },
}));

vi.mock('ioredis', () => ({
  Redis: class {
    connect = mocks.redisConnect;
    ping = mocks.redisPing;
    quit = mocks.redisQuit;
    disconnect = mocks.redisDisconnect;
  },
}));

vi.mock('mongoose', () => ({
  default: {
    connect: mocks.mongoConnect,
    disconnect: mocks.mongoDisconnect,
    ConnectionStates: { connected: 1 },
    get connection() {
      return mocks.mongoState;
    },
  },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.mongoState.readyState = 1;
  mocks.mongoState.db = { admin: () => ({ ping: mocks.mongoAdminPing }) };
});

describe('PostgresProvider', () => {
  it('runs a probe query and the migrations on connect', async () => {
    const provider = new PostgresProvider('postgres://u:p@h/db', false);
    await provider.connect();

    expect(mocks.pgQuery).toHaveBeenCalledWith('SELECT 1');
    expect(mocks.pgQuery).toHaveBeenCalledWith(
      expect.stringContaining('CREATE TABLE IF NOT EXISTS users'),
    );
    expect(() => provider.getPool()).not.toThrow();
  });

  it('ends the pool and rethrows when connecting fails', async () => {
    mocks.pgQuery.mockRejectedValueOnce(new Error('auth failed'));
    const provider = new PostgresProvider('postgres://u:p@h/db', true);

    await expect(provider.connect()).rejects.toThrow('auth failed');
    expect(mocks.pgEnd).toHaveBeenCalled();
    expect(() => provider.getPool()).toThrow(/not connected/);
  });

  it('runs a health query once connected', async () => {
    const provider = new PostgresProvider('postgres://u:p@h/db', false);
    await provider.connect();
    mocks.pgQuery.mockClear();
    await provider.healthCheck();
    expect(mocks.pgQuery).toHaveBeenCalledWith('SELECT 1');
  });

  it('clears the pool on disconnect', async () => {
    const provider = new PostgresProvider('postgres://u:p@h/db', false);
    await provider.connect();
    await provider.disconnect();
    expect(mocks.pgEnd).toHaveBeenCalled();
    expect(() => provider.getPool()).toThrow(/not connected/);
  });
});

describe('RedisProvider', () => {
  it('connects and pings', async () => {
    const provider = new RedisProvider('redis://localhost:6379', false);
    await provider.connect();
    expect(mocks.redisConnect).toHaveBeenCalled();
    expect(mocks.redisPing).toHaveBeenCalled();
    expect(() => provider.getClient()).not.toThrow();
  });

  it('disconnects the client and rethrows when the connection fails', async () => {
    mocks.redisConnect.mockRejectedValueOnce(new Error('ECONNREFUSED'));
    const provider = new RedisProvider('redis://localhost:6379', true);

    await expect(provider.connect()).rejects.toThrow('ECONNREFUSED');
    expect(mocks.redisDisconnect).toHaveBeenCalled();
    expect(() => provider.getClient()).toThrow(/not connected/);
  });

  it('quits the client on disconnect', async () => {
    const provider = new RedisProvider('redis://localhost:6379', false);
    await provider.connect();
    await provider.disconnect();
    expect(mocks.redisQuit).toHaveBeenCalled();
  });

  it('does nothing on disconnect when never connected', async () => {
    await expect(new RedisProvider('redis://x', false).disconnect()).resolves.toBeUndefined();
  });

  it('propagates a failing health check', async () => {
    const provider = new RedisProvider('redis://localhost:6379', false);
    await provider.connect();
    mocks.redisPing.mockRejectedValueOnce(new Error('LOADING'));
    await expect(provider.healthCheck()).rejects.toThrow('LOADING');
  });
});

describe('MongoProvider', () => {
  it('connects with a server selection timeout', async () => {
    await new MongoProvider('mongodb://localhost/app', false).connect();
    expect(mocks.mongoConnect).toHaveBeenCalledWith('mongodb://localhost/app', {
      serverSelectionTimeoutMS: 5_000,
    });
  });

  it('disconnects through mongoose', async () => {
    await new MongoProvider('mongodb://localhost/app', false).disconnect();
    expect(mocks.mongoDisconnect).toHaveBeenCalled();
  });

  it('fails the health check when the connection is not ready', async () => {
    mocks.mongoState.readyState = 0;
    await expect(new MongoProvider('mongodb://x', false).healthCheck()).rejects.toThrow(
      /not ready/,
    );
  });

  it('pings the admin database when ready', async () => {
    await new MongoProvider('mongodb://x', false).healthCheck();
    expect(mocks.mongoAdminPing).toHaveBeenCalled();
  });

  it('fails the health check when the database handle is missing', async () => {
    mocks.mongoState.db = undefined;
    await expect(new MongoProvider('mongodb://x', false).healthCheck()).rejects.toThrow(
      /not ready/,
    );
  });
});
