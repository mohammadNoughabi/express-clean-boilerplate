import { createApp } from './app.js';
import { getConfig } from './config/config.js';
import { createContainer } from './container.js';
import { createDatabaseManager } from './infrastructure/database/create-providers.js';
import { getLogger } from './infrastructure/logging/logger.js';
import { registerProcessLifecycle } from './infrastructure/services/process-lifecycle.js';

/** Startup order: validate config, connect databases, compose dependencies, build the app, then listen. */
async function main(): Promise<void> {
  const config = getConfig();
  const logger = getLogger();

  const databases = createDatabaseManager(config, logger);
  await databases.initialize();

  const container = createContainer(config, databases);
  const app = createApp(config, container, logger);

  const server = app.listen(config.server.port, () => {
    logger.info({ port: config.server.port, env: config.env }, 'HTTP server listening');
  });

  registerProcessLifecycle({
    server,
    databases,
    logger,
    shutdownTimeoutMs: config.server.shutdownTimeoutMs,
  });
}

main().catch((error: unknown) => {
  // Logger may not exist if configuration failed, so fall back to stderr.
  console.error('Failed to start application:', error);
  process.exit(1);
});
