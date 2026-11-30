import request from 'supertest';
import type { TestApp } from '@tests/helpers/app.js';

/** Creates a user, logs them in over HTTP, and returns an agent that keeps cookies. */
export async function signedInAgent(
  ctx: TestApp,
  email: string,
  password: string,
  role: 'regular' | 'admin' = 'regular',
) {
  await ctx.container.useCases.createUser.execute({ email, name: 'Test User', password, role });
  const agent = request.agent(ctx.app);
  const csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
  await agent.post('/api/auth/login').set('X-CSRF-Token', csrf).send({ email, password });
  return { agent, csrf };
}
