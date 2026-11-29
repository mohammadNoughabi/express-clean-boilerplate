import type { Request, Response } from 'express';
import type { AppConfig } from '../../../config/config.js';
import type { CreateUserUseCase } from '../../../application/use-cases/create-user.js';
import type { LoginUserUseCase } from '../../../application/use-cases/login-user.js';
import type { RefreshSessionUseCase } from '../../../application/use-cases/refresh-session.js';
import type { LogoutUserUseCase } from '../../../application/use-cases/logout-user.js';
import { UnauthorizedError } from '../../../domain/errors/app-error.js';
import { REFRESH_TOKEN_COOKIE } from '../../../shared/constants/index.js';
import { clearAuthCookies, readCookie, setAuthCookies } from '../cookies.js';
import { sendSuccess } from '../response.js';
import { validatedInput } from '../middlewares/validate.js';
import type { LoginBody, RegisterBody } from '../validators/auth.validators.js';

export interface AuthControllerDeps {
  readonly config: AppConfig;
  readonly register: CreateUserUseCase;
  readonly login: LoginUserUseCase;
  readonly refresh: RefreshSessionUseCase;
  readonly logout: LogoutUserUseCase;
}

export function createAuthController(deps: AuthControllerDeps) {
  return {
    csrf: (_req: Request, res: Response): void => {
      sendSuccess(res, 200, { csrfToken: res.locals.csrfToken as string });
    },

    register: async (_req: Request, res: Response): Promise<void> => {
      const body = validatedInput<RegisterBody>(res.locals, 'body');
      const user = await deps.register.execute(body);
      sendSuccess(res, 201, { user });
    },

    login: async (_req: Request, res: Response): Promise<void> => {
      const body = validatedInput<LoginBody>(res.locals, 'body');
      const result = await deps.login.execute(body);
      setAuthCookies(res, deps.config, result.tokens);
      sendSuccess(res, 200, { user: result.user });
    },

    refresh: async (req: Request, res: Response): Promise<void> => {
      const token = readCookie(req, REFRESH_TOKEN_COOKIE);
      if (!token) {
        clearAuthCookies(res, deps.config);
        throw new UnauthorizedError('Refresh token is missing', 'REFRESH_TOKEN_MISSING');
      }
      try {
        const result = await deps.refresh.execute(token);
        setAuthCookies(res, deps.config, result.tokens);
        sendSuccess(res, 200, { user: result.user });
      } catch (error) {
        clearAuthCookies(res, deps.config);
        throw error;
      }
    },

    logout: async (req: Request, res: Response): Promise<void> => {
      await deps.logout.execute(readCookie(req, REFRESH_TOKEN_COOKIE));
      clearAuthCookies(res, deps.config);
      sendSuccess(res, 200, { loggedOut: true });
    },
  };
}
