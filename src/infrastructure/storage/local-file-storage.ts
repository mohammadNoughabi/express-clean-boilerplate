import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type {
  FileInput,
  FileStorage,
  StoredFile,
} from '../../application/interfaces/file-storage.js';
import { BadRequestError, NotFoundError } from '../../domain/errors/app-error.js';
import { UPLOAD_EXTENSIONS } from '../../shared/constants/index.js';

/** Generated keys look like "<uuid>.<ext>". Anything else is rejected before touching the filesystem. */
const KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[a-z]{2,4}$/;

/** Keeps only safe characters from the client's file name. It is stored as metadata, never used as a path. */
export function sanitizeOriginalName(name: string): string {
  return path
    .basename(name)
    .replace(/[^\w.\- ]/g, '_')
    .slice(0, 255);
}

export class LocalFileStorage implements FileStorage {
  private readonly root: string;

  constructor(directory: string) {
    this.root = path.resolve(directory);
  }

  async save(input: FileInput): Promise<StoredFile> {
    const extension = UPLOAD_EXTENSIONS[input.mimeType]?.[0];
    if (!extension) {
      throw new BadRequestError(`Unsupported file type: ${input.mimeType}`);
    }

    await mkdir(this.root, { recursive: true });
    const key = `${randomUUID()}${extension}`;
    await writeFile(this.resolveKey(key), input.buffer, { flag: 'wx' });

    return {
      key,
      mimeType: input.mimeType,
      size: input.buffer.byteLength,
      originalName: sanitizeOriginalName(input.originalName),
    };
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.resolveKey(key));
    } catch (error) {
      if (
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        throw new NotFoundError('File not found');
      }
      throw error;
    }
  }

  private resolveKey(key: string): string {
    if (!KEY_PATTERN.test(key)) {
      throw new BadRequestError('Invalid file key');
    }
    const target = path.resolve(this.root, key);
    if (!target.startsWith(this.root + path.sep)) {
      throw new BadRequestError('Invalid file key');
    }
    return target;
  }
}
