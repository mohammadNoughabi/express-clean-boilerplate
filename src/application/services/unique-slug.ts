import { ConflictError, BadRequestError } from '../../domain/errors/app-error.js';

/**
 * Returns a slug that is not yet taken by appending -2, -3, ... as needed.
 * The uniqueness check is supplied by the caller (usually a repository query).
 */
export async function ensureUniqueSlug(
  base: string,
  isTaken: (slug: string) => Promise<boolean>,
  maxAttempts = 100,
): Promise<string> {
  if (base.length === 0) {
    throw new BadRequestError('Cannot build a slug from empty input');
  }
  let candidate = base;
  let suffix = 2;
  while (await isTaken(candidate)) {
    if (suffix > maxAttempts) {
      throw new ConflictError('Could not allocate a unique slug');
    }
    candidate = `${base}-${String(suffix)}`;
    suffix += 1;
  }
  return candidate;
}
