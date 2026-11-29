import type { Request, Response } from 'express';
import type { GetUserUseCase } from '@application/use-cases/get-user.js';
import type { ListUsersUseCase } from '@application/use-cases/list-users.js';
import { sendPaginated, sendSuccess } from '@presentation/http/response.js';
import { getAuth } from '@presentation/http/middlewares/authenticate.js';
import { validatedInput } from '@presentation/http/middlewares/validate.js';
import type { PaginationQuery } from '@presentation/http/validators/users.validators.js';
import type { z } from 'zod';
import type { idParamsSchema } from '@presentation/http/validators/common.js';

export interface UsersControllerDeps {
  readonly getUser: GetUserUseCase;
  readonly listUsers: ListUsersUseCase;
}

type IdParams = z.infer<typeof idParamsSchema>;

export function createUsersController(deps: UsersControllerDeps) {
  return {
    me: async (_req: Request, res: Response): Promise<void> => {
      const principal = getAuth(res);
      const user = await deps.getUser.execute(principal.userId, principal);
      sendSuccess(res, 200, { user });
    },

    getById: async (_req: Request, res: Response): Promise<void> => {
      const { id } = validatedInput<IdParams>(res.locals, 'params');
      const user = await deps.getUser.execute(id, getAuth(res));
      sendSuccess(res, 200, { user });
    },

    list: async (_req: Request, res: Response): Promise<void> => {
      const query = validatedInput<PaginationQuery>(res.locals, 'query');
      const result = await deps.listUsers.execute(query);
      sendPaginated(res, result.items, result.pagination);
    },
  };
}
