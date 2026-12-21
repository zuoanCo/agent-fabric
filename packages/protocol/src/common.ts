import { z } from 'zod';

export const digestSchema = z.string().regex(/^sha256:[a-f0-9]{64}$/, 'Expected sha256:<64 hex>');
export const isoDateTimeSchema = z
  .string()
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Expected ISO date-time');

const segmentSchema = /^[A-Za-z0-9._@+-]+$/;

export function isValidTargetPath(value: string): boolean {
  if (!value.startsWith('/') || value === '/' || value.endsWith('/')) {
    return false;
  }

  if (value.includes('//') || value.includes('\\') || value.includes('\0')) {
    return false;
  }

  return value
    .slice(1)
    .split('/')
    .every((segment) => segment !== '.' && segment !== '..' && segmentSchema.test(segment));
}

export const targetPathSchema = z
  .string()
  .min(2)
  .max(512)
  .refine(isValidTargetPath, 'Target must be a normalized absolute workspace path');
