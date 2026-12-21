import { z } from 'zod';
import { digestSchema, isoDateTimeSchema, targetPathSchema } from './common.js';

export const harnessCapabilitiesSchema = z
  .object({
    streaming: z.boolean(),
    resume: z.boolean(),
    checkpoint: z.boolean(),
    mcp: z.boolean(),
    skills: z.boolean(),
    subagents: z.boolean(),
    approvals: z.boolean(),
    fileEvents: z.boolean(),
    usage: z.boolean(),
    artifactEvents: z.boolean(),
  })
  .strict();

export const modelConfigSchema = z
  .object({
    provider: z.string().min(1).max(128),
    name: z.string().min(1).max(256),
  })
  .strict();

export const runSpecSchema = z
  .object({
    apiVersion: z.literal('fabric.run/v1'),
    runId: z.string().min(1).max(128),
    attempt: z.number().int().min(1),
    tenantId: z.string().min(1).max(128),
    lease: z
      .object({
        pool: z.string().min(1).max(256),
        exclusive: z.boolean(),
        ttlSeconds: z.number().int().min(1).max(86_400),
        affinity: z.record(z.string(), z.string()).optional(),
      })
      .strict(),
    harness: z
      .object({
        adapter: z.string().min(1).max(128),
        version: z.string().min(1).max(128),
        model: modelConfigSchema,
        capabilities: z.array(z.string().min(1)).max(64),
      })
      .strict(),
    workspace: z
      .object({
        planDigest: digestSchema,
        materialization: z.enum(['overlay', 'copy']),
        root: targetPathSchema,
        home: targetPathSchema,
        output: targetPathSchema,
      })
      .strict(),
    config: z
      .object({
        bundleDigest: digestSchema,
        instructionDigests: z.array(digestSchema).max(256),
        mcpConfigDigest: digestSchema.nullable(),
        skillDigests: z.array(digestSchema).max(256),
        secretRefs: z.array(z.string().min(1).max(256)).max(256),
      })
      .strict(),
    tools: z
      .object({
        gatewayUrl: z.string().url(),
        policyContextDigest: digestSchema,
      })
      .strict(),
    io: z
      .object({
        eventSink: z.string().min(1).max(512),
        checkpointStore: z.string().min(1).max(512),
        artifactSink: z.string().min(1).max(512),
      })
      .strict(),
    limits: z
      .object({
        cpu: z.string().min(1).max(32),
        memory: z.string().min(1).max(32),
        timeoutSeconds: z.number().int().min(1).max(86_400),
      })
      .strict(),
    identity: z
      .object({
        token: z.string().min(1).max(8_192),
        audience: z.string().min(1).max(256),
      })
      .strict(),
  })
  .strict();

export const leaseStateSchema = z.enum(['reserved', 'active', 'draining', 'released', 'expired']);

export const leaseSchema = z
  .object({
    leaseId: z.string().min(1).max(128),
    runId: z.string().min(1).max(128),
    attempt: z.number().int().min(1),
    tenantId: z.string().min(1).max(128),
    pool: z.string().min(1).max(256),
    instanceId: z.string().min(1).max(256).optional(),
    state: leaseStateSchema,
    ttlSeconds: z.number().int().min(1).max(86_400),
    issuedAt: isoDateTimeSchema,
    expiresAt: isoDateTimeSchema,
    heartbeatAt: isoDateTimeSchema.optional(),
  })
  .strict();

export const harnessPoolSchema = z
  .object({
    pool: z.string().min(1).max(256),
    adapter: z.string().min(1).max(128),
    adapterVersion: z.string().min(1).max(128),
    capabilities: z.array(z.string().min(1)).max(64),
    capacity: z.number().int().min(0),
    warm: z.number().int().min(0),
    labels: z.record(z.string(), z.string()).optional(),
  })
  .strict();

export type HarnessCapabilities = z.infer<typeof harnessCapabilitiesSchema>;
export type ModelConfig = z.infer<typeof modelConfigSchema>;
export type RunSpec = z.infer<typeof runSpecSchema>;
export type LeaseState = z.infer<typeof leaseStateSchema>;
export type Lease = z.infer<typeof leaseSchema>;
export type HarnessPool = z.infer<typeof harnessPoolSchema>;
