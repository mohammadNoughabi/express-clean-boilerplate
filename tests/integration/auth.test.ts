import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, cookieValue, type TestApp } from '@tests/helpers/app.js';

const password = 'correct-horse-1';

describe('authentication and users', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.container.databases.shutdown();
  });

  it('rejects state-changing requests without a CSRF token', async () => {
    const response = await request(ctx.app)
      .post('/api/auth/register')
      .send({ email: 'nocsrf@example.com', name: 'No Csrf', password });
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('CSRF_TOKEN_INVALID');
  });

  it('registers a user when the CSRF token matches the cookie', async () => {
    const agent = request.agent(ctx.app);
    const token = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    const response = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', token)
      .send({ email: 'ada@example.com', name: 'Ada', password });
    expect(response.status).toBe(201);
    expect(response.body.data.user.role).toBe('regular');
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
  });

  it('rejects a client-supplied role during registration', async () => {
    const agent = request.agent(ctx.app);
    const token = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    const response = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', token)
      .send({ email: 'sneaky@example.com', name: 'Sneaky', password, role: 'admin' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('VALIDATION_ERROR');
  });

  it('validates password strength with consistent error shape', async () => {
    const agent = request.agent(ctx.app);
    const token = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    const response = await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', token)
      .send({ email: 'weak@example.com', name: 'Weak', password: 'short' });
    expect(response.status).toBe(400);
    expect(response.body.errors.length).toBeGreaterThan(0);
  });

  it('logs in, sets httpOnly cookies, and serves the current user', async () => {
    const agent = request.agent(ctx.app);
    const token = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', token)
      .send({ email: 'login@example.com', name: 'Login', password });

    const login = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', token)
      .send({ email: 'login@example.com', password });
    expect(login.status).toBe(200);

    const setCookie = login.headers['set-cookie'] as unknown as string[];
    expect(setCookie.some((c) => c.startsWith('access_token=') && c.includes('HttpOnly'))).toBe(
      true,
    );
    expect(
      setCookie.some((c) => c.startsWith('refresh_token=') && c.includes('Path=/api/auth')),
    ).toBe(true);

    const me = await agent.get('/api/users/me');
    expect(me.status).toBe(200);
    expect(me.body.data.user.email).toBe('login@example.com');
  });

  it('rotates refresh tokens and rejects a reused one', async () => {
    const agent = request.agent(ctx.app);
    const token = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', token)
      .send({ email: 'rotate@example.com', name: 'Rotate', password });
    const login = await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', token)
      .send({ email: 'rotate@example.com', password });
    const oldRefresh = cookieValue(
      login.headers['set-cookie'] as unknown as string[],
      'refresh_token',
    );
    expect(oldRefresh).toBeDefined();

    const refreshed = await agent.post('/api/auth/refresh').set('X-CSRF-Token', token);
    expect(refreshed.status).toBe(200);

    const replay = await request(ctx.app)
      .post('/api/auth/refresh')
      .set('Cookie', [`refresh_token=${oldRefresh ?? ''}`, `csrf_token=${token}`])
      .set('X-CSRF-Token', token);
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('REFRESH_TOKEN_REUSED');
  });

  it('logs out and invalidates the access cookie', async () => {
    const agent = request.agent(ctx.app);
    const token = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    await agent
      .post('/api/auth/register')
      .set('X-CSRF-Token', token)
      .send({ email: 'logout@example.com', name: 'Logout', password });
    await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', token)
      .send({ email: 'logout@example.com', password });

    const logout = await agent.post('/api/auth/logout').set('X-CSRF-Token', token);
    expect(logout.status).toBe(200);

    const me = await request(ctx.app).get('/api/users/me');
    expect(me.status).toBe(401);
  });

  it('enforces role-based access on the admin user list and paginates', async () => {
    await ctx.container.useCases.createUser.execute({
      email: 'boss@example.com',
      name: 'Boss',
      password,
      role: 'admin',
    });

    const userAgent = request.agent(ctx.app);
    const userCsrf = (await userAgent.get('/api/auth/csrf')).body.data.csrfToken as string;
    await userAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', userCsrf)
      .send({ email: 'ada@example.com', password });
    const forbidden = await userAgent.get('/api/users');
    expect(forbidden.status).toBe(403);

    const adminAgent = request.agent(ctx.app);
    const adminCsrf = (await adminAgent.get('/api/auth/csrf')).body.data.csrfToken as string;
    await adminAgent
      .post('/api/auth/login')
      .set('X-CSRF-Token', adminCsrf)
      .send({ email: 'boss@example.com', password });
    const list = await adminAgent.get('/api/users?page=1&limit=2');
    expect(list.status).toBe(200);
    expect(list.body.data).toHaveLength(2);
    expect(list.body.pagination).toMatchObject({ page: 1, limit: 2, hasPreviousPage: false });
  });

  it('prevents users from reading other profiles', async () => {
    const agent = request.agent(ctx.app);
    const csrfToken = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    await agent
      .post('/api/auth/login')
      .set('X-CSRF-Token', csrfToken)
      .send({ email: 'ada@example.com', password });
    const response = await agent.get('/api/users/not-my-id');
    expect(response.status).toBe(403);
  });
});
