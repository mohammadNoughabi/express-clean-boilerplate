import type { Request, Response } from 'express';
import type { DatabaseManager } from '../../../infrastructure/database/database-manager.js';

export interface HealthControllerDeps {
  readonly databases: DatabaseManager;
  readonly startedAt: Date;
  readonly version: string;
  readonly environment: string;
}

export function createHealthController(deps: HealthControllerDeps) {
  const uptimeSeconds = (): number => Math.round(process.uptime());

  return {
    /** Liveness: the process is running and able to answer. Does not check dependencies. */
    live: (_req: Request, res: Response): void => {
      res
        .status(200)
        .json({ status: 'ok', uptime: uptimeSeconds(), timestamp: new Date().toISOString() });
    },

    /** Readiness: 503 when any required database is unreachable, so load balancers stop routing traffic. */
    ready: async (_req: Request, res: Response): Promise<void> => {
      const providers = await deps.databases.health();
      const ready = providers.every((provider) => !provider.required || provider.status === 'up');
      res.status(ready ? 200 : 503).json({
        status: ready ? 'ready' : 'not_ready',
        uptime: uptimeSeconds(),
        timestamp: new Date().toISOString(),
        databases: providers,
      });
    },

    /** Full report: application status, version, and database state. No secrets or connection strings. */
    report: async (_req: Request, res: Response): Promise<void> => {
      const providers = await deps.databases.health();
      const healthy = providers.every((provider) => !provider.required || provider.status === 'up');
      res.status(healthy ? 200 : 503).json({
        status: healthy ? 'ok' : 'degraded',
        application: {
          name: 'express-clean-boilerplate',
          version: deps.version,
          environment: deps.environment,
        },
        uptime: uptimeSeconds(),
        startedAt: deps.startedAt.toISOString(),
        timestamp: new Date().toISOString(),
        databases: providers,
      });
    },
  };
}
