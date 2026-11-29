import { describe, expect, it } from 'vitest';
import { ensureUniqueSlug } from '../../src/application/services/unique-slug.js';
import { parseDuration } from '../../src/shared/utils/duration.js';
import { buildPaginationMeta, resolvePagination } from '../../src/shared/utils/pagination.js';
import { slugify } from '../../src/shared/utils/slug.js';

describe('parseDuration', () => {
  it('converts common duration strings', () => {
    expect(parseDuration('15m')).toBe(900_000);
    expect(parseDuration('7d')).toBe(604_800_000);
    expect(parseDuration('500ms')).toBe(500);
  });

  it('throws on invalid input', () => {
    expect(() => parseDuration('soon')).toThrow(/Invalid duration/);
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
  });

  it('builds navigation metadata', () => {
    const meta = buildPaginationMeta({ page: 1, limit: 10, offset: 0 }, 100);
    expect(meta).toEqual({
      page: 1,
      limit: 10,
      total: 100,
      totalPages: 10,
      hasNextPage: true,
      hasPreviousPage: false,
    });
  });
});

describe('ensureUniqueSlug', () => {
  it('appends a numeric suffix when the slug is taken', async () => {
    const taken = new Set(['post', 'post-2']);
    const slug = await ensureUniqueSlug('post', async (candidate) => taken.has(candidate));
    expect(slug).toBe('post-3');
  });

  it('returns the base slug when free', async () => {
    expect(await ensureUniqueSlug('post', async () => false)).toBe('post');
  });
});
