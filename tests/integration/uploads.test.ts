import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestApp, type TestApp } from '../helpers/app.js';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const password = 'upload-pass-1';

async function loggedInAgent(ctx: TestApp, email: string) {
  await ctx.container.useCases.createUser.execute({ email, name: 'Uploader', password });
  const agent = request.agent(ctx.app);
  const csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
  await agent.post('/api/auth/login').set('X-CSRF-Token', csrf).send({ email, password });
  return { agent, csrf };
}

describe('file uploads', () => {
  let ctx: TestApp;

  beforeAll(async () => {
    ctx = await createTestApp({ UPLOAD_MAX_FILE_SIZE: '1024' });
  });

  afterAll(async () => {
    await ctx.container.databases.shutdown();
  });

  it('requires authentication (after the CSRF check passes)', async () => {
    const agent = request.agent(ctx.app);
    const csrf = (await agent.get('/api/auth/csrf')).body.data.csrfToken as string;
    const response = await agent.post('/api/uploads').set('X-CSRF-Token', csrf);
    expect(response.status).toBe(401);
  });

  it('stores an allowed file under a generated key and deletes it', async () => {
    const { agent, csrf } = await loggedInAgent(ctx, 'files@example.com');

    const upload = await agent
      .post('/api/uploads')
      .set('X-CSRF-Token', csrf)
      .attach('files', PNG_BYTES, { filename: '../../evil name.png', contentType: 'image/png' });
    expect(upload.status).toBe(201);
    const [stored] = upload.body.data.files as Array<{ key: string; originalName: string }>;
    expect(stored?.key).toMatch(/^[0-9a-f-]{36}\.png$/);
    expect(stored?.originalName).not.toContain('/');

    const remove = await agent
      .delete(`/api/uploads/${stored?.key ?? ''}`)
      .set('X-CSRF-Token', csrf);
    expect(remove.status).toBe(200);
  });

  it('rejects disallowed types even when the MIME type is spoofed', async () => {
    const { agent, csrf } = await loggedInAgent(ctx, 'spoof@example.com');
    const response = await agent
      .post('/api/uploads')
      .set('X-CSRF-Token', csrf)
      .attach('files', Buffer.from('MZ'), { filename: 'malware.exe', contentType: 'image/png' });
    expect(response.status).toBe(400);
    expect(response.body.code).toBe('BAD_REQUEST');
  });

  it('rejects files larger than the configured limit', async () => {
    const { agent, csrf } = await loggedInAgent(ctx, 'big@example.com');
    const response = await agent
      .post('/api/uploads')
      .set('X-CSRF-Token', csrf)
      .attach('files', Buffer.alloc(4096, 1), { filename: 'big.png', contentType: 'image/png' });
    expect(response.status).toBe(413);
    expect(response.body.code).toBe('FILE_TOO_LARGE');
  });

  it('refuses path traversal in delete keys', async () => {
    const { agent, csrf } = await loggedInAgent(ctx, 'trav@example.com');
    const response = await agent
      .delete('/api/uploads/..%2F..%2Fetc%2Fpasswd')
      .set('X-CSRF-Token', csrf);
    expect(response.status).toBe(400);
  });
});
