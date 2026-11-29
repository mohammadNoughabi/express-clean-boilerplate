import slugifyLib from 'slugify';

export interface SlugOptions {
  readonly separator?: string;
  readonly lowercase?: boolean;
  readonly maxLength?: number;
}

/** Produces a URL-friendly slug. Diacritics are folded and unsafe characters removed. */
export function slugify(input: string, options: SlugOptions = {}): string {
  const { separator = '-', lowercase = true, maxLength } = options;
  let slug = slugifyLib(input.normalize('NFKD'), {
    replacement: separator,
    lower: lowercase,
    strict: true,
    trim: true,
  });

  if (maxLength !== undefined && slug.length > maxLength) {
    slug = slug.slice(0, maxLength);
    while (separator.length > 0 && slug.endsWith(separator)) {
      slug = slug.slice(0, -separator.length);
    }
  }
  return slug;
}
