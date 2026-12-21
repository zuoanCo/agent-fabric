import { ValidationError } from '@agent-fabric/control-plane';
import type { z } from 'zod';

export function parseInput<T>(schema: z.ZodType<T>, value: unknown, label = 'request body'): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new ValidationError(`Invalid ${label}`, parsed.error.issues);
  }
  return parsed.data;
}
