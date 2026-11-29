import { Router } from 'express';
import type { AppContainer } from '@/container.js';
import type { AppConfig } from '@config/config.js';
import { createAuthController } from '@presentation/http/controllers/auth.controller.js';
import { createHealthController } from '@presentation/http/controllers/health.controller.js';
import { createUploadsController } from '@presentation/http/controllers/uploads.controller.js';
import { createUsersController } from '@presentation/http/controllers/users.controller.js';
import { createAuthRouter } from '@presentation/http/routes/auth.routes.js';
import { createHealthRouter } from '@presentation/http/routes/health.routes.js';
import { createUploadsRouter } from '@presentation/http/routes/uploads.routes.js';
import { createUsersRouter } from '@presentation/http/routes/users.routes.js';

/** Builds the API router. Controllers receive only use cases, never infrastructure. */
export function createApiRouter(container: AppContainer, config: AppConfig): Router {
  const router = Router();

  router.use(
    '/health',
    createHealthRouter(
      createHealthController({
        databases: container.databases,
        startedAt: container.startedAt,
        version: container.version,
        environment: config.env,
      }),
    ),
  );

  router.use(
    '/api/auth',
    createAuthRouter(
      createAuthController({
        config,
        register: container.useCases.createUser,
        login: container.useCases.login,
        refresh: container.useCases.refresh,
        logout: container.useCases.logout,
      }),
    ),
  );

  router.use(
    '/api/users',
    createUsersRouter(
      createUsersController({
        getUser: container.useCases.getUser,
        listUsers: container.useCases.listUsers,
      }),
      container.tokens,
    ),
  );

  router.use(
    '/api/uploads',
    createUploadsRouter(
      createUploadsController({
        uploadFiles: container.useCases.uploadFiles,
        deleteFile: container.useCases.deleteFile,
      }),
      container.tokens,
      config,
    ),
  );

  return router;
}
