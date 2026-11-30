import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { JWT_ISSUER } from '@shared/constants/index.js';
import { createTestApp, TEST_ENV, type TestApp } from '@tests/helpers/app.js';
import { signedInAgent } from '@tests/helpers/session.js';

const password = 'branch-pass-1';

describe('authentication branches', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.container.databases.shutdown();
  });

  it('returns the CSRF token that matches the cookie', async () => {
    const agent = request.agent(ctx.app);
    const response = await agent.get('/api/auth/csrf');
    const token = response.body.data.csrfToken as string;
    expect(token.length).toBeGreaterThan(20);
    expect(response.headers['set-cookie'] as unknown as string[]).toEqual(
      expect.arrayContaining([expect.stringContaining(`csrf_token=${token}`)]),
    );
  });

  it('returns 401 for /me without a session', async () => {
    const response = await request(ctx.app).get('/api/users/me');
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('UNAUTHORIZED');
  });

  it('reports an expired access token distinctly', async () => {
    const expired = jwt.sign(
      { role: 'user', typ: 'access', exp: Math.floor(Date.now() / 1000) - 60 },
      TEST_ENV.JWT_ACCESS_SECRET ?? '',
      { issuer: JWT_ISSUER, subject: 'someone' },
    );
    const response = await request(ctx.app)
      .get('/api/users/me')
      .set('Cookie', [`access_token=${expired}`]);
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('TOKEN_EXPIRED');
  });

  it('returns 409 for a duplicate registration', async () => {
    const { agent, csrf } = await signedInAgent(ctx, 'dupe@example.com', password);
    const response = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'dupe@example.com', name: 'Again', password });
    expect(response.status).toBe(409);
    expect(response.body.code).toBe('CONFLICT');
  });

  it('returns 400 with field errors for an invalid email at registration', async () => {
    const agent = request.agent(ctx.app);
    const csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    const response = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'not-an-email', name: 'X', password });
    expect(response.status).toBe(400);
    expect(response.body.errors[0]).toMatchObject({ field: 'email' });
  });

  it('returns 401 INVALID_CREDENTIALS for an unknown account', async () => {
    const agent = request.agent(ctx.app);
    const csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    const response = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrf)
      .send({ email: 'ghost@example.com', password });
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('INVALID_CREDENTIALS');
  });

  it('returns 401 when refreshing without a refresh cookie', async () => {
    const agent = request.agent(ctx.app);
    const csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    const response = await agent.post('/api/auth/refresh').set('X-CSRF-Token', csrf);
    expect(response.status).toBe(401);
    expect(response.body.code).toBe('REFRESH_TOKEN_MISSING');
  });

  it('clears both auth cookies when the refresh cookie is invalid', async () => {
    const agent = request.agent(ctx.app);
    const csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    const response = await request(ctx.app)
      .post('/api/auth/refresh')
      .set('Cookie', [`refresh_token=garbage`, `csrf_token=${csrf}`])
      .set('X-CSRF-Token', csrf);

    expect(response.status).toBe(401);
    const cookies = response.headers['set-cookie'] as unknown as string[];
    expect(cookies.some((c) => c.startsWith('refresh_token=;'))).toBe(true);
    expect(cookies.some((c) => c.startsWith('access_token=;'))).toBe(true);
  });

  it('logs out successfully even without a refresh cookie', async () => {
    const agent = request.agent(ctx.app);
    const csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    const response = await agent.post('/api/auth/logout').set('X-CSRF-Token', csrf);
    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({ loggedOut: true });
  });

  it('lets an admin read another user profile', async () => {
    const other = await ctx.container.useCases.createUser.execute({
      email: 'target@example.com',
      name: 'Target',
      password,
    });
    const { agent } = await signedInAgent(ctx, 'root@example.com', password, 'admin');

    const response = await agent.get(`/api/users/${other.id}`);
    expect(response.status).toBe(200);
    expect(response.body.data.user.id).toBe(other.id);
  });

  it('returns 404 when an admin asks for an unknown user', async () => {
    const { agent } = await signedInAgent(ctx, 'root2@example.com', password, 'admin');
    const response = await agent.get('/api/users/00000000-0000-0000-0000-000000000000');
    expect(response.status).toBe(404);
  });
});
