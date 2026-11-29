import { Router } from 'express';
import type { createAuthController } from '@presentation/http/controllers/auth.controller.js';
import { asyncHandler } from '@presentation/http/middlewares/async-handler.js';
import { validate } from '@presentation/http/middlewares/validate.js';
import {
  loginBodySchema,
  registerBodySchema,
} from '@presentation/http/validators/auth.validators.js';

type AuthController = ReturnType<typeof createAuthController>;

export function createAuthRouter(controller: AuthController): Router {
  const router = Router();
  router.get('/csrf', controller.csrf);
  router.post(
    '/register',
    validate({ body: registerBodySchema }),
    asyncHandler(controller.register),
  );
  router.post('/login', validate({ body: loginBodySchema }), asyncHandler(controller.login));
  router.post('/refresh', asyncHandler(controller.refresh));
  router.post('/logout', asyncHandler(controller.logout));
  return router;
}
