import type {
  ArtifactFileRef,
  EmployeeStatus,
  ProjectStatus,
  RunStatus,
  SessionStatus,
  SpaceKind,
} from '@agent-fabric/control-plane';
import type { ArtifactManifest, WorkspacePlan, WorkspaceTemplate } from '@agent-fabric/protocol';
import { index, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

const createdAt = () => timestamp('created_at', { withTimezone: true, mode: 'string' }).notNull();

export const employees = pgTable(
  'employees',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    name: text('name').notNull(),
    role: text('role').notNull(),
    harnessProfileId: text('harness_profile_id').notNull(),
    status: text('status').$type<EmployeeStatus>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('employees_tenant_idx').on(table.tenantId)],
);

export const projects = pgTable(
  'projects',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    defaultTemplateId: text('default_template_id'),
    status: text('status').$type<ProjectStatus>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('projects_tenant_idx').on(table.tenantId)],
);

export const spaces = pgTable(
  'spaces',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    kind: text('kind').$type<SpaceKind>().notNull(),
    name: text('name').notNull(),
    currentRevisionId: text('current_revision_id'),
    createdAt: createdAt(),
  },
  (table) => [index('spaces_tenant_idx').on(table.tenantId)],
);

export const spaceRevisions = pgTable(
  'space_revisions',
  {
    id: text('id').primaryKey(),
    spaceId: text('space_id').notNull(),
    revision: text('revision').$type<`sha256:${string}`>().notNull(),
    sourceKey: text('source_key').notNull(),
    label: text('label'),
    createdAt: createdAt(),
  },
  (table) => [
    index('space_revisions_space_idx').on(table.spaceId),
    index('space_revisions_source_idx').on(table.sourceKey),
  ],
);

export const workspaceTemplates = pgTable(
  'workspace_templates',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    name: text('name').notNull(),
    template: jsonb('template').$type<WorkspaceTemplate>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('workspace_templates_tenant_idx').on(table.tenantId)],
);

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    employeeId: text('employee_id').notNull(),
    projectId: text('project_id'),
    title: text('title').notNull(),
    status: text('status').$type<SessionStatus>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('sessions_tenant_idx').on(table.tenantId)],
);

export const runs = pgTable(
  'runs',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    sessionId: text('session_id').notNull(),
    employeeId: text('employee_id').notNull(),
    projectId: text('project_id'),
    templateId: text('template_id').notNull(),
    workspacePlan: jsonb('workspace_plan').$type<WorkspacePlan>().notNull(),
    status: text('status').$type<RunStatus>().notNull(),
    message: text('message'),
    outputSummary: text('output_summary'),
    outputText: text('output_text'),
    error: text('error'),
    artifactManifest: jsonb('artifact_manifest').$type<ArtifactManifest>(),
    createdAt: createdAt(),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'string' }),
  },
  (table) => [index('runs_session_idx').on(table.sessionId)],
);

export const artifacts = pgTable(
  'artifacts',
  {
    id: text('id').primaryKey(),
    tenantId: text('tenant_id').notNull(),
    runId: text('run_id').notNull(),
    sessionId: text('session_id').notNull(),
    employeeId: text('employee_id').notNull(),
    projectId: text('project_id'),
    manifest: jsonb('manifest').$type<ArtifactManifest>().notNull(),
    fileRefs: jsonb('file_refs').$type<ArtifactFileRef[]>().notNull(),
    createdAt: createdAt(),
  },
  (table) => [index('artifacts_run_idx').on(table.runId)],
);
