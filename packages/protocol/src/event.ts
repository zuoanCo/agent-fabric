import { z } from 'zod';
import { isoDateTimeSchema } from './common.js';

export const normalizedEventTypeSchema = z.enum([
  'run.started',
  'run.status',
  'message.delta',
  'reasoning.delta',
  'tool.started',
  'tool.updated',
  'tool.result',
  'file.changed',
  'approval.requested',
  'approval.resolved',
  'usage.updated',
  'artifact.declared',
  'checkpoint.created',
  'run.completed',
  'run.failed',
  'run.cancelled',
]);

export const eventEnvelopeSchema = z
  .object({
    apiVersion: z.literal('fabric.event/v1'),
    runId: z.string().min(1).max(128),
    attempt: z.number().int().min(1),
    seq: z.number().int().min(0),
    type: normalizedEventTypeSchema,
    payload: z.unknown().optional(),
    rawRef: z.string().min(1).max(1024).optional(),
    timestamp: isoDateTimeSchema,
  })
  .strict();

export type NormalizedEventType = z.infer<typeof normalizedEventTypeSchema>;
export type EventEnvelope = z.infer<typeof eventEnvelopeSchema>;
