import { z } from 'zod';
import { digestSchema } from './common.js';

export const artifactKindSchema = z.enum([
  'deliverable',
  'patch',
  'dataset',
  'report',
  'build',
  'other',
]);

export const artifactScopeSchema = z.enum(['project', 'employee', 'org', 'session', 'run']);

export const artifactRouteSchema = z
  .object({
    scope: artifactScopeSchema,
    projectId: z.string().min(1).max(128).optional(),
    employeeId: z.string().min(1).max(128).optional(),
    ttlSeconds: z.number().int().min(1).max(31_536_000).optional(),
  })
  .strict();

export const artifactProvenanceSchema = z
  .object({
    sourceRevisions: z.record(z.string(), digestSchema),
    parentRunId: z.string().min(1).max(128).optional(),
  })
  .strict();

export const artifactEntrySchema = z
  .object({
    path: z.string().min(1).max(1024),
    digest: digestSchema,
    size: z.number().int().min(0),
    mediaType: z.string().min(1).max(256),
    kind: artifactKindSchema,
    route: artifactRouteSchema,
    provenance: artifactProvenanceSchema,
  })
  .strict();

export const externalArtifactReferenceSchema = z
  .object({
    type: z.enum(['pull_request', 'issue', 'deployment', 'webhook', 'other']),
    url: z.string().url(),
    digest: digestSchema.optional(),
  })
  .strict();

export const artifactManifestSchema = z
  .object({
    apiVersion: z.literal('fabric.artifact/v1'),
    runId: z.string().min(1).max(128),
    sessionId: z.string().min(1).max(128),
    employeeId: z.string().min(1).max(128),
    projectId: z.string().min(1).max(128).nullable(),
    artifacts: z.array(artifactEntrySchema).max(10_000),
    external: z.array(externalArtifactReferenceSchema).max(1_000),
  })
  .strict();

export type ArtifactEntry = z.infer<typeof artifactEntrySchema>;
export type ArtifactManifest = z.infer<typeof artifactManifestSchema>;
export type ExternalArtifactReference = z.infer<typeof externalArtifactReferenceSchema>;
