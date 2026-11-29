import { z } from 'zod';

export const fileKeyParamsSchema = z.strictObject({
  key: z.string().regex(/^[\w-]+\.[a-z0-9]{2,4}$/, 'Invalid file key'),
});
