import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../helpers/app.js';

describe('health endpoints', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.container.databases.shutdown();
  });

  it('GET /health/live reports the process is alive', async () => {
    const response = await request(ctx.app).get('/health/live');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ok');
    expect(typeof response.body.uptime).toBe('number');
  });

  it('GET /health/ready is ready when no required database is configured', async () => {
    const response = await request(ctx.app).get('/health/ready');
    expect(response.status).toBe(200);
    expect(response.body.status).toBe('ready');
  });

  it('GET /health exposes application info without secrets or connection strings', async () => {
    const response = await request(ctx.app).get('/health');
    expect(response.status).toBe(200);
    expect(response.body.application.name).toBe('express-clean-boilerplate');
    expect(JSON.stringify(response.body)).not.toMatch(/secret|mongodb:\/\/|postgres:\/\//i);
  });

  it('sets security headers from Helmet and a request ID', async () => {
    const response = await request(ctx.app).get('/health/live');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['x-request-id']).toBeDefined();
  });
});
