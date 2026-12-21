import { spaceKindSchema, workspaceTemplateSchema } from '@agent-fabric/protocol';
import { z } from 'zod';

const identifier = z.string().trim().min(1).max(128);
const displayName = z.string().trim().min(1).max(256);
const slug = z
  .string()
  .trim()
  .min(1)
  .max(128)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'slug must use lowercase letters, digits, and hyphens');
const digest = z.string().regex(/^sha256:[a-f0-9]{64}$/, 'must be a sha256 digest');

export const employeeStatusSchema = z.enum(['active', 'suspended']);
export const projectStatusSchema = z.enum(['active', 'archived']);
export const sessionStatusSchema = z.enum(['active', 'closed']);

export const tenantQuerySchema = z.object({
  tenantId: identifier.optional(),
});

export const createEmployeeBodySchema = z
  .object({
    tenantId: identifier,
    name: displayName,
    role: displayName.optional(),
    harnessProfileId: identifier.optional(),
  })
  .strict();

export const updateEmployeeBodySchema = z
  .object({
    name: displayName.optional(),
    role: displayName.optional(),
    harnessProfileId: identifier.optional(),
    status: employeeStatusSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');

export const createProjectBodySchema = z
  .object({
    tenantId: identifier,
    name: displayName,
    slug: slug.optional(),
    defaultTemplateId: identifier.nullable().optional(),
  })
  .strict();

export const updateProjectBodySchema = z
  .object({
    name: displayName.optional(),
    slug: slug.optional(),
    defaultTemplateId: identifier.nullable().optional(),
    status: projectStatusSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');

export const createSpaceBodySchema = z
  .object({
    tenantId: identifier,
    kind: spaceKindSchema,
    name: displayName,
  })
  .strict();

export const addSpaceRevisionBodySchema = z
  .object({
    revision: digest,
    sourceKey: identifier,
    label: displayName.optional(),
  })
  .strict();

export const createTemplateBodySchema = z
  .object({
    tenantId: identifier,
    name: displayName,
    template: workspaceTemplateSchema,
  })
  .strict();

export const createSessionBodySchema = z
  .object({
    tenantId: identifier,
    employeeId: identifier,
    projectId: identifier.nullable().optional(),
    title: displayName.optional(),
  })
  .strict();

export const updateSessionBodySchema = z
  .object({
    title: displayName.optional(),
    status: sessionStatusSchema.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'at least one field is required');

export const createRunBodySchema = z
  .object({
    sessionId: identifier,
    templateId: identifier.optional(),
  })
  .strict();

export const executeRunBodySchema = z
  .object({
    message: z.string().max(1_000_000).optional(),
    contentRoots: z.record(identifier, z.string().trim().min(1).max(4_096)).optional(),
    retainWorkspace: z.boolean().optional(),
  })
  .strict();

export const artifactFileQuerySchema = z.object({
  path: z.string().min(1).max(1_024),
});
