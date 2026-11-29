import { BadRequestError } from '@domain/errors/app-error.js';

export type Email = string & { readonly __brand: 'Email' };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_EMAIL_LENGTH = 254;

/** Normalizes and validates an email address. Returns a branded value so raw strings cannot be passed by mistake. */
export function parseEmail(raw: string): Email {
  const normalized = raw.trim().toLowerCase();
  if (normalized.length > MAX_EMAIL_LENGTH || !EMAIL_PATTERN.test(normalized)) {
    throw new BadRequestError('Invalid email address', [
      { field: 'email', message: 'Invalid email address' },
    ]);
  }
  return normalized as Email;
}
