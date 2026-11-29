import { Router } from 'express';
import type { createUsersController } from '../controllers/users.controller.js';
import { authenticate, authorize } from '../middlewares/authenticate.js';
import { asyncHandler } from '../middlewares/async-handler.js';
import { validate } from '../middlewares/validate.js';
import type { TokenService } from '../../../application/interfaces/token-service.js';
import { idParamsSchema, paginationQuerySchema } from '../validators/common.js';

type UsersController = ReturnType<typeof createUsersController>;

export function createUsersRouter(controller: UsersController, tokens: TokenService): Router {
  const router = Router();
  router.use(authenticate(tokens));
  router.get('/me', asyncHandler(controller.me));
  router.get(
    '/',
    authorize('admin'),
    validate({ query: paginationQuerySchema }),
    asyncHandler(controller.list),
  );
  router.get('/:id', validate({ params: idParamsSchema }), asyncHandler(controller.getById));
  return router;
}
