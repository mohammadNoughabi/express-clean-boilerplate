import { describe, expect, it } from 'vitest';
import { ensureUniqueSlug } from '@application/services/unique-slug.js';
import { BadRequestError, ConflictError } from '@domain/errors/app-error.js';
import { parseDuration } from '@shared/utils/duration.js';
import { buildPaginationMeta, resolvePagination } from '@shared/utils/pagination.js';
import { slugify } from '@shared/utils/slug.js';

describe('parseDuration', () => {
  it('converts common duration strings', () => {
    expect(parseDuration('15m')).toBe(900_000);
    expect(parseDuration('7d')).toBe(604_800_000);
    expect(parseDuration('500ms')).toBe(500);
    expect(parseDuration('0ms')).toBe(0);
  });

  it.each(['15', '1h30m', ''])('rejects %j', (value) => {
    expect(() => parseDuration(value)).toThrow(/Invalid duration/);
  });
});

describe('slugify', () => {
  it('produces URL-friendly slugs and folds diacritics', () => {
    expect(slugify('Hello World! Café Crème')).toBe('hello-world-cafe-creme');
  });

  it('supports custom separators and maximum length', () => {
    expect(slugify('One Two Three Four', { separator: '_', maxLength: 8 })).toBe('one_two');
  });

  it('keeps case when lowercase is disabled', () => {
    expect(slugify('Hello World', { lowercase: false })).toBe('Hello-World');
  });
});

describe('pagination', () => {
  it('normalizes page and limit into safe bounds', () => {
    expect(resolvePagination({ page: 0, limit: 500 })).toEqual({ page: 1, limit: 100, offset: 0 });
    expect(resolvePagination({ page: 3, limit: 10 })).toEqual({ page: 3, limit: 10, offset: 20 });
    expect(resolvePagination({})).toEqual({ page: 1, limit: 10, offset: 0 });
  });

  it('builds navigation metadata', () => {
    expect(buildPaginationMeta({ page: 1, limit: 10, offset: 0 }, 100)).toEqual({
      page: 1,
      limit: 10,
      total: 100,
      totalPages: 10,
      hasNextPage: true,
      hasPreviousPage: false,
    });
  });

  it('reports zero pages when there are no records', () => {
    const meta = buildPaginationMeta({ page: 1, limit: 10, offset: 0 }, 0);
    expect(meta).toMatchObject({ totalPages: 0, hasNextPage: false, hasPreviousPage: false });
  });

  it('marks the last page correctly', () => {
    const meta = buildPaginationMeta({ page: 3, limit: 10, offset: 20 }, 25);
    expect(meta).toMatchObject({ totalPages: 3, hasNextPage: false, hasPreviousPage: true });
  });

  it('does not add an extra page for an exact multiple', () => {
    expect(buildPaginationMeta({ page: 1, limit: 10, offset: 0 }, 20).totalPages).toBe(2);
  });
});

describe('ensureUniqueSlug', () => {
  it('appends a numeric suffix when the slug is taken', async () => {
    const taken = new Set(['post', 'post-2']);
    expect(await ensureUniqueSlug('post', async (c) => taken.has(c))).toBe('post-3');
  });

  it('returns the base slug when it is free', async () => {
    expect(await ensureUniqueSlug('post', async () => false)).toBe('post');
  });

  it('rejects an empty base', async () => {
    await expect(ensureUniqueSlug('', async () => false)).rejects.toBeInstanceOf(BadRequestError);
  });

  it('gives up after the maximum number of attempts', async () => {
    await expect(ensureUniqueSlug('post', async () => true, 2)).rejects.toBeInstanceOf(
      ConflictError,
    );
  });
});
