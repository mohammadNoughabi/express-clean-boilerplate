import { Router } from 'express';
import type { createHealthController } from '../controllers/health.controller.js';
import { asyncHandler } from '../middlewares/async-handler.js';

type HealthController = ReturnType<typeof createHealthController>;

export function createHealthRouter(controller: HealthController): Router {
  const router = Router();
  router.get('/', asyncHandler(controller.report));
  router.get('/live', controller.live);
  router.get('/ready', asyncHandler(controller.ready));
  return router;
}
