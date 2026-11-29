import cookieParser from 'cookie-parser';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import swaggerUi from 'swagger-ui-express';
import type { AppConfig } from './config/config.js';
import type { AppContainer } from './container.js';
import { openApiSpec } from './presentation/docs/openapi.js';
import { createApiRouter } from './presentation/http/routes/index.js';
import {
  createErrorHandler,
  notFoundHandler,
} from './presentation/http/middlewares/error-handler.js';
import { csrfProtection } from './presentation/http/middlewares/csrf.js';
import { requestContext } from './presentation/http/middlewares/request-context.js';
import {
  corsMiddleware,
  helmetMiddleware,
  jsonBodyParser,
  rateLimitMiddleware,
  rejectOperatorKeys,
} from './presentation/http/middlewares/security.js';

/**
 * Builds the Express application. It does not listen on a port, so tests can mount it directly.
 * Middleware order matters: logging and docs first, then security, parsing, CSRF, routes, and errors last.
 */
export function createApp(config: AppConfig, container: AppContainer, logger: Logger): Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.server.trustProxyHops);

  app.use(requestContext(logger));

  if (config.docs.enabled) {
    // Swagger UI needs inline scripts, so its CSP is relaxed on this path only.
    app.use(
      '/api-docs',
      helmet({ contentSecurityPolicy: false }),
      swaggerUi.serve,
      swaggerUi.setup(openApiSpec),
    );
    app.get('/api-docs.json', (_req, res) => {
      res.json(openApiSpec);
    });
  }

  app.use(helmetMiddleware());
  app.use(corsMiddleware(config));
  app.use(rateLimitMiddleware(config));
  app.use(jsonBodyParser(config));
  app.use(rejectOperatorKeys());
  app.use(cookieParser());
  app.use(csrfProtection(config));

  app.use(createApiRouter(container, config));

  app.use(notFoundHandler());
  app.use(createErrorHandler(logger));
  return app;
}
