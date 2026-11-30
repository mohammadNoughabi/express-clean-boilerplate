import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLoggerOptions, REDACT_PATHS } from '@infrastructure/logging/logger.js';
import {
  LocalFileStorage,
  sanitizeOriginalName,
} from '@infrastructure/storage/local-file-storage.js';
import { BadRequestError, NotFoundError } from '@domain/errors/app-error.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47]);
let dir: string;

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'storage-test-'));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('LocalFileStorage', () => {
  it('saves a file under a generated key and returns metadata', async () => {
    const storage = new LocalFileStorage(dir);
    const stored = await storage.save({
      originalName: 'avatar.png',
      mimeType: 'image/png',
      buffer: PNG,
    });

    expect(stored.key).toMatch(/^[0-9a-f-]{36}\.png$/);
    expect(stored).toMatchObject({
      mimeType: 'image/png',
      size: PNG.byteLength,
      originalName: 'avatar.png',
    });
    expect(await readFile(path.join(dir, stored.key))).toEqual(PNG);
  });

  it('rejects a MIME type it cannot store', async () => {
    const storage = new LocalFileStorage(dir);
    await expect(
      storage.save({ originalName: 'x.exe', mimeType: 'application/x-msdownload', buffer: PNG }),
    ).rejects.toBeInstanceOf(BadRequestError);
  });

  it('deletes an existing file', async () => {
    const storage = new LocalFileStorage(dir);
    const { key } = await storage.save({
      originalName: 'a.png',
      mimeType: 'image/png',
      buffer: PNG,
    });
    await storage.delete(key);
    expect(await readdir(dir)).toEqual([]);
  });

  it('returns NotFound when deleting a missing file', async () => {
    const storage = new LocalFileStorage(dir);
    await expect(storage.delete('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png')).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it.each(['../../etc/passwd', 'x.png', 'not-a-key.exe', '/abs/file.png'])(
    'rejects the invalid key %j',
    async (key) => {
      const storage = new LocalFileStorage(dir);
      await expect(storage.delete(key)).rejects.toBeInstanceOf(BadRequestError);
    },
  );
});

describe('sanitizeOriginalName', () => {
  it('strips directory segments', () => {
    expect(sanitizeOriginalName('../../evil name.png')).toBe('evil name.png');
  });

  it('replaces characters outside the safe set', () => {
    expect(sanitizeOriginalName('a<b>.png')).toBe('a_b_.png');
  });

  it('caps the length at 255 characters', () => {
    expect(sanitizeOriginalName(`${'x'.repeat(300)}.png`)).toHaveLength(255);
  });
});

describe('createLoggerOptions', () => {
  it('redacts secrets by path', () => {
    expect(REDACT_PATHS).toEqual(
      expect.arrayContaining(['password', '*.password', 'refreshToken', '*.refreshToken']),
    );
    expect(createLoggerOptions('info', false).redact).toMatchObject({ censor: '[REDACTED]' });
  });

  it('uses JSON output (no transport) when pretty is false', () => {
    expect(createLoggerOptions('info', false)).not.toHaveProperty('transport');
  });

  it('uses pino-pretty when pretty is true', () => {
    expect(createLoggerOptions('debug', true).transport).toMatchObject({ target: 'pino-pretty' });
  });

  it('tags every log line with the service name', () => {
    expect(createLoggerOptions('info', false).base).toEqual({
      service: 'express-clean-boilerplate',
    });
  });
});
