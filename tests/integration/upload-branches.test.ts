import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '@tests/helpers/app.js';
import { signedInAgent } from '@tests/helpers/session.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

describe('upload branches', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp();
  });

  afterAll(async () => {
    await ctx.container.databases.shutdown();
  });

  it('returns 400 when no files are sent', async () => {
    const { agent, csrf } = await signedInAgent(ctx, 'nofiles@example.com', 'upload-pass-1');
    const response = await agent.post('/api/uploads').set('X-CSRF-Token', csrf);
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('BAD_REQUEST');
  });

  it('rejects a file sent under an unexpected field name', async () => {
    const { agent, csrf } = await signedInAgent(ctx, 'field@example.com', 'upload-pass-1');
    const response = await agent
      .post('/api/uploads')
      .set('X-CSRF-Token', csrf)
      .attach('avatar', PNG, { filename: 'a.png', contentType: 'image/png' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('UPLOAD_LIMIT_EXCEEDED');
  });

  it('rejects more files than the per-request limit', async () => {
    const { agent, csrf } = await signedInAgent(ctx, 'many@example.com', 'upload-pass-1');
    let req = agent.post('/api/uploads').set('X-CSRF-Token', csrf);
    for (let i = 0; i < 6; i++) {
      req = req.attach('files', PNG, { filename: `f${String(i)}.png`, contentType: 'image/png' });
    }
    const response = await req;
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('UPLOAD_LIMIT_EXCEEDED');
  });

  it('rejects a PNG whose extension does not match its type', async () => {
    const { agent, csrf } = await signedInAgent(ctx, 'ext@example.com', 'upload-pass-1');
    const response = await agent
      .post('/api/uploads')
      .set('X-CSRF-Token', csrf)
      .attach('files', PNG, { filename: 'photo.jpg', contentType: 'image/png' });
    expect(response.status).toBe(400);
  });

  it('returns 404 when deleting a file that does not exist', async () => {
    const { agent, csrf } = await signedInAgent(ctx, 'del@example.com', 'upload-pass-1');
    const response = await agent
      .delete('/api/uploads/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png')
      .set('X-CSRF-Token', csrf);
    expect(response.status).toBe(404);
    expect(response.body.code).toBe('NOT_FOUND');
  });
});
