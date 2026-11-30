import type { Logger } from 'pino';
import type { Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseManager } from '@infrastructure/database/database-manager.js';
import { registerProcessLifecycle } from '@infrastructure/services/process-lifecycle.js';

type CloseMode = 'ok' | 'error' | 'hang';

function fakeServer(mode: CloseMode = 'ok') {
  return {
    close: vi.fn((callback?: (error?: Error) => void) => {
      if (mode === 'ok') callback?.();
      if (mode === 'error') callback?.(new Error('close failed'));
    }),
    closeIdleConnections: vi.fn(),
    closeAllConnections: vi.fn(),
  };
}

function setup(options: { mode?: CloseMode; dbError?: Error } = {}) {
  // Stop the lifecycle from attaching real process listeners during tests.
  const onSpy = vi.spyOn(process, 'on').mockImplementation((() => process) as never);
  const exit = vi.fn();
  const server = fakeServer(options.mode);
  const databases = {
    shutdown: vi.fn(async () => {
      if (options.dbError) throw options.dbError;
    }),
  };
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), fatal: vi.fn() };

  const shutdown = registerProcessLifecycle({
    server: server as unknown as Server,
    databases: databases as unknown as DatabaseManager,
    logger: logger as unknown as Logger,
    shutdownTimeoutMs: 1_000,
    exit,
  });
  return { shutdown, exit, server, databases, onSpy };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('registerProcessLifecycle', () => {
  it('closes the server, disconnects databases, and exits 0', async () => {
    const { shutdown, exit, server, databases } = setup();
    await shutdown('test', 0);

    expect(server.close).toHaveBeenCalled();
    expect(databases.shutdown).toHaveBeenCalled();
    expect(exit).toHaveBeenCalledWith(0);
  });

  it('runs the shutdown work only once', async () => {
    const { shutdown, exit, databases } = setup();
    await Promise.all([shutdown('a', 0), shutdown('b', 0)]);

    expect(databases.shutdown).toHaveBeenCalledTimes(1);
    expect(exit).toHaveBeenCalledTimes(1);
  });

  it('exits 1 when a database fails to disconnect', async () => {
    const { shutdown, exit } = setup({ dbError: new Error('stuck') });
    await shutdown('test', 0);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('exits 1 when the server fails to close', async () => {
    const { shutdown, exit } = setup({ mode: 'error' });
    await shutdown('test', 0);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('keeps the original exit code when shutdown succeeds', async () => {
    const { shutdown, exit } = setup();
    await shutdown('uncaughtException', 1);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('forces open connections closed after the timeout, then exits 1 at the deadline', async () => {
    vi.useFakeTimers();
    const { shutdown, exit, server } = setup({ mode: 'hang' });
    void shutdown('test', 0);

    await vi.advanceTimersByTimeAsync(1_000);
    expect(server.closeAllConnections).toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5_000);
    expect(exit).toHaveBeenCalledWith(1);
  });

  it('shuts down on SIGTERM', async () => {
    const { exit, onSpy } = setup();
    const handler = onSpy.mock.calls.find(([event]) => event === 'SIGTERM')?.[1] as () => void;
    handler();
    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalledWith(0);
    });
  });

  it('exits 1 on an uncaught exception', async () => {
    const { exit, onSpy } = setup();
    const handler = onSpy.mock.calls.find(([event]) => event === 'uncaughtException')?.[1] as (
      error: Error,
    ) => void;
    handler(new Error('boom'));
    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalledWith(1);
    });
  });

  it('exits 1 on an unhandled rejection', async () => {
    const { exit, onSpy } = setup();
    const handler = onSpy.mock.calls.find(([event]) => event === 'unhandledRejection')?.[1] as (
      reason: unknown,
    ) => void;
    handler(new Error('nope'));
    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalledWith(1);
    });
  });
});
