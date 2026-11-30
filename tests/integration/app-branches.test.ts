import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createTestApp } from '@tests/helpers/app.js';

describe('application-level behavior', () => {
  it('serves the OpenAPI document when docs are enabled', async () => {
    const { app } = await createTestApp();
    const response = await request(app).get('/api-docs.json');
    expect(response.status).toBe(200);
    expect(response.body.openapi).toBe('3.0.3');
  });

  it('hides the docs when API_DOCS_ENABLED is false', async () => {
    const { app } = await createTestApp({ API_DOCS_ENABLED: 'false' });
    expect((await request(app).get('/api-docs.json')).status).toBe(404);
    expect((await request(app).get('/api-docs/')).status).toBe(404);
  });

  it('rejects requests from origins outside the allowlist', async () => {
    const { app } = await createTestApp();
    const response = await request(app).get('/health/live').set('Origin', 'https://evil.example');
    expect(response.status).toBe(403);
    expect(response.body.code).toBe('FORBIDDEN');
  });

  it('echoes CORS headers for an allowed origin', async () => {
    const { app } = await createTestApp();
    const response = await request(app).get('/health/live').set('Origin', 'http://localhost:3000');
    expect(response.headers['access-control-allow-origin']).toBe('http://localhost:3000');
  });

  it('rate limits after the configured maximum', async () => {
    const { app } = await createTestApp({ RATE_LIMIT_MAX: '2' });
    const statuses = [];
    for (let i = 0; i < 3; i++) {
      statuses.push((await request(app).get('/health/live')).status);
    }
    expect(statuses).toEqual([200, 200, 429]);
  });

  it('rejects bodies over the configured limit', async () => {
    const { app } = await createTestApp({ BODY_LIMIT: '1kb' });
    const response = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ email: 'x'.repeat(2048) }));
    expect(response.status).toBe(413);
    expect(response.body.code).toBe('PAYLOAD_TOO_LARGE');
  });

  it('rejects Mongo operator keys in the query string', async () => {
    const { app } = await createTestApp();
    const response = await request(app).get('/api/users?$where=1');
    expect(response.status).toBe(400);
  });

  it('rejects input nested too deeply to inspect', async () => {
    const { app } = await createTestApp();
    let nested: Record<string, unknown> = { ok: 1 };
    for (let i = 0; i < 12; i++) nested = { next: nested };

    const response = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify(nested));
    expect(response.status).toBe(400);
  });

  it('echoes a safe incoming request ID', async () => {
    const { app } = await createTestApp();
    const response = await request(app).get('/health/live').set('X-Request-Id', 'trace-42');
    expect(response.headers['x-request-id']).toBe('trace-42');
  });

  it('replaces an unsafe incoming request ID with a generated one', async () => {
    const { app } = await createTestApp();
    const response = await request(app).get('/health/live').set('X-Request-Id', 'a'.repeat(200));
    expect(response.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('returns a consistent 404 body for unknown routes', async () => {
    const { app } = await createTestApp();
    const response = await request(app).get('/nope');
    expect(response.status).toBe(404);
    expect(response.body).toMatchObject({ success: false, code: 'ROUTE_NOT_FOUND' });
  });
});
