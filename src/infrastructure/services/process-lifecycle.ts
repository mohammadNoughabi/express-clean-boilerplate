import type { Server } from 'node:http';
import type { Logger } from 'pino';
import type { DatabaseManager } from '@infrastructure/database/database-manager.js';

export interface LifecycleOptions {
  readonly server: Server;
  readonly databases: DatabaseManager;
  readonly logger: Logger;
  readonly shutdownTimeoutMs: number;
  /** Injectable for tests. Defaults to process.exit. */
  readonly exit?: (code: number) => void;
}

export type ShutdownFn = (reason: string, exitCode: number) => Promise<void>;

async function closeServer(server: Server, timeoutMs: number, logger: Logger): Promise<void> {
  const closed = new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
  server.closeIdleConnections();
  const timer = setTimeout(() => {
    logger.warn('Shutdown timeout reached; closing remaining connections');
    server.closeAllConnections();
  }, timeoutMs);
  timer.unref();
  try {
    await closed;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Wires SIGINT/SIGTERM and fatal process errors to one controlled shutdown.
 * Shutdown runs at most once; uncaught exceptions always exit non-zero.
 */
export function registerProcessLifecycle(options: LifecycleOptions): ShutdownFn {
  const { server, databases, logger, shutdownTimeoutMs } = options;
  const exit = options.exit ?? ((code: number) => process.exit(code));
  let inProgress: Promise<void> | undefined;

  const shutdown: ShutdownFn = (reason, exitCode) => {
    inProgress ??= (async () => {
      logger.info({ reason }, 'Starting graceful shutdown');
      // Hard deadline so a stuck dependency cannot keep the process alive forever.
      const deadline = setTimeout(() => {
        logger.error('Shutdown deadline exceeded; forcing exit');
        exit(1);
      }, shutdownTimeoutMs + 5_000);
      deadline.unref();

      let code = exitCode;
      try {
        await closeServer(server, shutdownTimeoutMs, logger);
        await databases.shutdown();
        logger.info('Graceful shutdown complete');
      } catch (error) {
        logger.error({ err: error }, 'Error during shutdown');
        code = 1;
      } finally {
        clearTimeout(deadline);
      }
      exit(code);
    })();
    return inProgress;
  };

  process.on('SIGINT', () => void shutdown('SIGINT', 0));
  process.on('SIGTERM', () => void shutdown('SIGTERM', 0));
  process.on('unhandledRejection', (reason) => {
    logger.fatal({ err: reason }, 'Unhandled promise rejection');
    void shutdown('unhandledRejection', 1);
  });
  process.on('uncaughtException', (error) => {
    logger.fatal({ err: error }, 'Uncaught exception; shutting down');
    void shutdown('uncaughtException', 1);
  });

  return shutdown;
}
