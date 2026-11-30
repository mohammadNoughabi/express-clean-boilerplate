import type { Logger } from 'pino';
import { describe, expect, it, vi } from 'vitest';
import { DatabaseManager } from '@infrastructure/database/database-manager.js';
import type { DatabaseProvider } from '@infrastructure/database/types.js';

interface ProviderOptions {
  required?: boolean;
  connectError?: Error;
  healthError?: Error;
  disconnectError?: Error;
}

function fakeProvider(name: string, options: ProviderOptions = {}) {
  return {
    name,
    required: options.required ?? false,
    connect: vi.fn(async () => {
      if (options.connectError) throw options.connectError;
    }),
    disconnect: vi.fn(async () => {
      if (options.disconnectError) throw options.disconnectError;
    }),
    healthCheck: vi.fn(async () => {
      if (options.healthError) throw options.healthError;
    }),
  };
}

function fakeLogger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn(), fatal: vi.fn() };
}

function build() {
  const logger = fakeLogger();
  const manager = new DatabaseManager(logger as unknown as Logger);
  return { logger, manager };
}

describe('DatabaseManager registration and lookup', () => {
  it('rejects duplicate provider names', () => {
    const { manager } = build();
    manager.register(fakeProvider('db'));
    expect(() => manager.register(fakeProvider('db') as unknown as DatabaseProvider)).toThrow(
      /already registered/,
    );
  });

  it('connects providers and exposes them by name', async () => {
    const { manager } = build();
    const db = fakeProvider('db');
    manager.register(db);
    await manager.initialize();

    expect(manager.isConnected('db')).toBe(true);
    expect(manager.get('db')).toBe(db);
  });

  it('throws when asking for a provider that is not connected', async () => {
    const { manager } = build();
    manager.register(fakeProvider('db'));
    expect(() => manager.get('db')).toThrow(/not connected/);
    expect(() => manager.get('unknown')).toThrow(/not connected/);
  });
});

describe('DatabaseManager startup', () => {
  it('logs and continues when an optional provider is unavailable', async () => {
    const { manager, logger } = build();
    manager.register(fakeProvider('cache', { connectError: new Error('refused') }));
    await expect(manager.initialize()).resolves.toBeUndefined();

    expect(manager.isConnected('cache')).toBe(false);
    expect(logger.warn).toHaveBeenCalled();
  });

  it('aborts startup and disconnects healthy providers when a required one fails', async () => {
    const { manager, logger } = build();
    const healthy = fakeProvider('cache');
    manager.register(healthy);
    manager.register(
      fakeProvider('db', { required: true, connectError: new Error('auth failed') }),
    );

    await expect(manager.initialize()).rejects.toThrow(/Required database "db"/);
    expect(healthy.disconnect).toHaveBeenCalled();
    expect(logger.fatal).toHaveBeenCalled();
  });
});

describe('DatabaseManager health', () => {
  it('reports up with latency for a healthy provider', async () => {
    const { manager } = build();
    manager.register(fakeProvider('db'));
    await manager.initialize();

    const [report] = await manager.health();
    expect(report).toMatchObject({ name: 'db', status: 'up' });
    expect(typeof report?.latencyMs).toBe('number');
  });

  it('reports down, and logs, when a health check fails', async () => {
    const { manager, logger } = build();
    manager.register(fakeProvider('db', { healthError: new Error('timeout') }));
    await manager.initialize();

    const [report] = await manager.health();
    expect(report?.status).toBe('down');
    expect(logger.warn).toHaveBeenCalled();
  });

  it('reports disabled for an unconnected optional provider and down for a required one', async () => {
    const { manager } = build();
    manager.register(fakeProvider('cache'));
    manager.register(fakeProvider('db', { required: true, connectError: new Error('x') }));
    await manager.initialize().catch(() => undefined);

    const health = await manager.health();
    expect(health.find((h) => h.name === 'cache')?.status).toBe('disabled');
    expect(health.find((h) => h.name === 'db')?.status).toBe('down');
  });
});

describe('DatabaseManager shutdown', () => {
  it('logs disconnect errors without stopping the other providers', async () => {
    const { manager, logger } = build();
    const broken = fakeProvider('a', { disconnectError: new Error('boom') });
    const fine = fakeProvider('b');
    manager.register(broken);
    manager.register(fine);
    await manager.initialize();

    await manager.shutdown();
    expect(fine.disconnect).toHaveBeenCalled();
    expect(logger.error).toHaveBeenCalled();
    expect(manager.isConnected('b')).toBe(false);
  });

  it('does not disconnect twice on repeated shutdowns', async () => {
    const { manager } = build();
    const db = fakeProvider('db');
    manager.register(db);
    await manager.initialize();

    await manager.shutdown();
    await manager.shutdown();
    expect(db.disconnect).toHaveBeenCalledTimes(1);
  });
});
