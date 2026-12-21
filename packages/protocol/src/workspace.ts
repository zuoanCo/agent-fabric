import { z } from 'zod';
import { digestSchema, targetPathSchema } from './common.js';

export const mergeStrategySchema = z.enum([
  'replace',
  'overlay',
  'union',
  'set',
  'json_merge',
  'append',
  'error',
  'isolate',
]);

export const mountModeSchema = z.enum(['ro', 'rw']);

export const predicateOperatorSchema = z.enum(['eq', 'neq', 'in', 'exists', 'prefix', 'contains']);

const predicateScalarSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);

export const predicateSchema = z
  .object({
    field: z.string().min(1).max(256),
    op: predicateOperatorSchema,
    value: z
      .union([predicateScalarSchema, z.array(z.union([z.string(), z.number(), z.boolean()]))])
      .optional(),
  })
  .strict()
  .superRefine((predicate, ctx) => {
    if (predicate.op !== 'exists' && predicate.value === undefined) {
      ctx.addIssue({
        code: 'custom',
        message: `Predicate operator '${predicate.op}' requires a value`,
      });
    }
  });

export const mountRuleSchema = z
  .object({
    id: z.string().min(1).max(128),
    source: z.string().min(1).max(512),
    target: targetPathSchema,
    mode: mountModeSchema,
    strategy: mergeStrategySchema,
    priority: z.number().int().min(0).max(1_000_000),
    when: z.array(predicateSchema).min(1).max(32).optional(),
    whenMode: z.enum(['all', 'any']).optional(),
    key: z.string().min(1).max(128).optional(),
    description: z.string().max(1024).optional(),
  })
  .strict();

export const workspaceTemplateSchema = z
  .object({
    apiVersion: z.literal('fabric/v1'),
    kind: z.literal('WorkspaceTemplate'),
    metadata: z
      .object({
        name: z.string().min(1).max(128),
        description: z.string().max(1024).optional(),
      })
      .strict(),
    spec: z
      .object({
        mounts: z.array(mountRuleSchema).min(1).max(256),
      })
      .strict(),
  })
  .strict();

export const spaceKindSchema = z.enum(['org', 'project', 'employee', 'session', 'run', 'external']);

export const spaceSnapshotSchema = z
  .object({
    spaceId: z.string().min(1).max(128),
    revision: digestSchema,
    kind: spaceKindSchema.optional(),
    label: z.string().max(256).optional(),
  })
  .strict();

export const spaceCatalogSchema = z.record(z.string(), spaceSnapshotSchema);

export const resolveWorkspaceRequestSchema = z
  .object({
    template: workspaceTemplateSchema,
    context: z.record(z.string(), z.unknown()),
    catalog: spaceCatalogSchema,
    options: z
      .object({
        allowConflicts: z.boolean().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

export const workspaceConflictCodeSchema = z.enum([
  'AMBIGUOUS_PRIORITY',
  'STRATEGY_MISMATCH',
  'ERROR_STRATEGY_MULTIPLE',
  'ISOLATE_MULTIPLE',
  'UNRESOLVED_SOURCE',
  'UNRESOLVED_VARIABLE',
  'DUPLICATE_RULE_ID',
]);

export const workspaceConflictSchema = z
  .object({
    code: workspaceConflictCodeSchema,
    target: targetPathSchema.optional(),
    ruleIds: z.array(z.string()),
    message: z.string().min(1),
  })
  .strict();

export const resolvedMountSourceSchema = z
  .object({
    ruleId: z.string(),
    source: z.string(),
    revision: digestSchema,
    priority: z.number().int(),
    mode: mountModeSchema,
    strategy: mergeStrategySchema,
  })
  .strict();

export const resolvedMountEffectiveSchema = z
  .object({
    strategy: mergeStrategySchema,
    mode: mountModeSchema,
    merged: z.boolean(),
    topRuleId: z.string().optional(),
    topSource: z.string().optional(),
    topRevision: digestSchema.optional(),
  })
  .strict();

export const resolvedMountSchema = z
  .object({
    target: targetPathSchema,
    strategy: mergeStrategySchema,
    mode: mountModeSchema,
    priority: z.number().int(),
    sources: z.array(resolvedMountSourceSchema).min(1),
    effective: resolvedMountEffectiveSchema,
  })
  .strict();

export const workspacePlanSchema = z
  .object({
    apiVersion: z.literal('fabric.workspace/v1'),
    planId: z.string().regex(/^wsp_[a-f0-9]{16}$/),
    digest: digestSchema,
    valid: z.boolean(),
    contextDigest: digestSchema,
    templateName: z.string(),
    mounts: z.array(resolvedMountSchema),
    conflicts: z.array(workspaceConflictSchema),
    warnings: z.array(z.string()),
  })
  .strict();

export type MergeStrategy = z.infer<typeof mergeStrategySchema>;
export type MountMode = z.infer<typeof mountModeSchema>;
export type Predicate = z.infer<typeof predicateSchema>;
export type MountRule = z.infer<typeof mountRuleSchema>;
export type WorkspaceTemplate = z.infer<typeof workspaceTemplateSchema>;
export type SpaceSnapshot = z.infer<typeof spaceSnapshotSchema>;
export type SpaceCatalog = z.infer<typeof spaceCatalogSchema>;
export type ResolveWorkspaceRequest = z.infer<typeof resolveWorkspaceRequestSchema>;
export type WorkspaceConflict = z.infer<typeof workspaceConflictSchema>;
export type ResolvedMountSource = z.infer<typeof resolvedMountSourceSchema>;
export type ResolvedMount = z.infer<typeof resolvedMountSchema>;
export type WorkspacePlan = z.infer<typeof workspacePlanSchema>;
