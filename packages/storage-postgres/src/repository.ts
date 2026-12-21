import type {
  ArtifactRecord,
  ControlPlaneRepository,
  Employee,
  EmployeePatch,
  Project,
  ProjectPatch,
  RunPatch,
  RunRecord,
  SessionPatch,
  SessionRecord,
  Space,
  SpaceRevision,
  SpaceSourceRecord,
  WorkspaceTemplateRecord,
} from '@agent-fabric/control-plane';
import { eq } from 'drizzle-orm';
import type { FabricDatabase } from './db.js';
import {
  artifacts,
  employees,
  projects,
  runs,
  sessions,
  spaceRevisions,
  spaces,
  workspaceTemplates,
} from './schema.js';

function toIsoTimestamp(value: string): string {
  return new Date(value).toISOString();
}

function mapEmployee(row: typeof employees.$inferSelect): Employee {
  return { ...row, createdAt: toIsoTimestamp(row.createdAt) };
}

function mapProject(row: typeof projects.$inferSelect): Project {
  return { ...row, createdAt: toIsoTimestamp(row.createdAt) };
}

function mapSpace(row: typeof spaces.$inferSelect): Space {
  return { ...row, createdAt: toIsoTimestamp(row.createdAt) };
}

function mapTemplate(row: typeof workspaceTemplates.$inferSelect): WorkspaceTemplateRecord {
  return { ...row, createdAt: toIsoTimestamp(row.createdAt) };
}

function mapSession(row: typeof sessions.$inferSelect): SessionRecord {
  return { ...row, createdAt: toIsoTimestamp(row.createdAt) };
}

function mapRun(row: typeof runs.$inferSelect): RunRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    sessionId: row.sessionId,
    employeeId: row.employeeId,
    projectId: row.projectId,
    templateId: row.templateId,
    workspacePlan: row.workspacePlan,
    status: row.status,
    ...(row.message !== null ? { message: row.message } : {}),
    ...(row.outputSummary !== null ? { outputSummary: row.outputSummary } : {}),
    ...(row.outputText !== null ? { outputText: row.outputText } : {}),
    ...(row.error !== null ? { error: row.error } : {}),
    ...(row.artifactManifest !== null ? { artifactManifest: row.artifactManifest } : {}),
    createdAt: toIsoTimestamp(row.createdAt),
    ...(row.startedAt !== null ? { startedAt: toIsoTimestamp(row.startedAt) } : {}),
    ...(row.completedAt !== null ? { completedAt: toIsoTimestamp(row.completedAt) } : {}),
  };
}

function mapSpaceRevision(row: typeof spaceRevisions.$inferSelect): SpaceRevision {
  return {
    id: row.id,
    spaceId: row.spaceId,
    revision: row.revision,
    sourceKey: row.sourceKey,
    ...(row.label !== null ? { label: row.label } : {}),
    createdAt: toIsoTimestamp(row.createdAt),
  };
}

function mapArtifact(row: typeof artifacts.$inferSelect): ArtifactRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    runId: row.runId,
    sessionId: row.sessionId,
    employeeId: row.employeeId,
    projectId: row.projectId,
    manifest: row.manifest,
    files: row.fileRefs,
    createdAt: toIsoTimestamp(row.createdAt),
  };
}

export class DrizzleControlPlaneRepository implements ControlPlaneRepository {
  readonly #db: FabricDatabase;

  constructor(db: FabricDatabase) {
    this.#db = db;
  }

  async createEmployee(employee: Employee): Promise<void> {
    await this.#db.insert(employees).values(employee);
  }

  async getEmployee(id: string): Promise<Employee | undefined> {
    const [row] = await this.#db.select().from(employees).where(eq(employees.id, id)).limit(1);
    return row ? mapEmployee(row) : undefined;
  }

  async listEmployees(tenantId?: string): Promise<Employee[]> {
    if (tenantId) {
      return (
        await this.#db
          .select()
          .from(employees)
          .where(eq(employees.tenantId, tenantId))
          .orderBy(employees.createdAt, employees.id)
      ).map(mapEmployee);
    }
    return (await this.#db.select().from(employees).orderBy(employees.createdAt, employees.id)).map(
      mapEmployee,
    );
  }

  async updateEmployee(id: string, patch: EmployeePatch): Promise<Employee | undefined> {
    const values: Partial<typeof employees.$inferInsert> = {};
    if (patch.name !== undefined) values.name = patch.name;
    if (patch.role !== undefined) values.role = patch.role;
    if (patch.harnessProfileId !== undefined) {
      values.harnessProfileId = patch.harnessProfileId;
    }
    if (patch.status !== undefined) values.status = patch.status;

    if (Object.keys(values).length > 0) {
      await this.#db.update(employees).set(values).where(eq(employees.id, id));
    }
    return this.getEmployee(id);
  }

  async createProject(project: Project): Promise<void> {
    await this.#db.insert(projects).values(project);
  }

  async getProject(id: string): Promise<Project | undefined> {
    const [row] = await this.#db.select().from(projects).where(eq(projects.id, id)).limit(1);
    return row ? mapProject(row) : undefined;
  }

  async listProjects(tenantId?: string): Promise<Project[]> {
    if (tenantId) {
      return (
        await this.#db
          .select()
          .from(projects)
          .where(eq(projects.tenantId, tenantId))
          .orderBy(projects.createdAt, projects.id)
      ).map(mapProject);
    }
    return (await this.#db.select().from(projects).orderBy(projects.createdAt, projects.id)).map(
      mapProject,
    );
  }

  async updateProject(id: string, patch: ProjectPatch): Promise<Project | undefined> {
    const values: Partial<typeof projects.$inferInsert> = {};
    if (patch.name !== undefined) values.name = patch.name;
    if (patch.slug !== undefined) values.slug = patch.slug;
    if (patch.defaultTemplateId !== undefined) {
      values.defaultTemplateId = patch.defaultTemplateId;
    }
    if (patch.status !== undefined) values.status = patch.status;

    if (Object.keys(values).length > 0) {
      await this.#db.update(projects).set(values).where(eq(projects.id, id));
    }
    return this.getProject(id);
  }

  async createSpace(space: Space): Promise<void> {
    await this.#db.insert(spaces).values(space);
  }

  async getSpace(id: string): Promise<Space | undefined> {
    const [row] = await this.#db.select().from(spaces).where(eq(spaces.id, id)).limit(1);
    return row ? mapSpace(row) : undefined;
  }

  async listSpaces(tenantId?: string): Promise<Space[]> {
    if (tenantId) {
      return (
        await this.#db
          .select()
          .from(spaces)
          .where(eq(spaces.tenantId, tenantId))
          .orderBy(spaces.createdAt, spaces.id)
      ).map(mapSpace);
    }
    return (await this.#db.select().from(spaces).orderBy(spaces.createdAt, spaces.id)).map(
      mapSpace,
    );
  }

  async createSpaceRevision(revision: SpaceRevision): Promise<void> {
    await this.#db.insert(spaceRevisions).values({
      ...revision,
      label: revision.label ?? null,
    });
  }

  async updateSpaceCurrentRevision(spaceId: string, revisionId: string): Promise<void> {
    await this.#db
      .update(spaces)
      .set({ currentRevisionId: revisionId })
      .where(eq(spaces.id, spaceId));
  }

  async listSpaceRevisions(spaceId: string): Promise<SpaceRevision[]> {
    const rows = await this.#db
      .select()
      .from(spaceRevisions)
      .where(eq(spaceRevisions.spaceId, spaceId))
      .orderBy(spaceRevisions.createdAt, spaceRevisions.id);
    return rows.map(mapSpaceRevision);
  }

  async listCurrentSpaceSources(tenantId: string): Promise<SpaceSourceRecord[]> {
    const rows = await this.#db
      .select({
        spaceId: spaces.id,
        kind: spaces.kind,
        revision: spaceRevisions.revision,
        sourceKey: spaceRevisions.sourceKey,
        label: spaceRevisions.label,
      })
      .from(spaces)
      .innerJoin(spaceRevisions, eq(spaces.currentRevisionId, spaceRevisions.id))
      .where(eq(spaces.tenantId, tenantId))
      .orderBy(spaces.id);

    return rows.map((row) => ({
      spaceId: row.spaceId,
      kind: row.kind,
      revision: row.revision,
      sourceKey: row.sourceKey,
      ...(row.label !== null ? { label: row.label } : {}),
    }));
  }

  async createTemplate(template: WorkspaceTemplateRecord): Promise<void> {
    await this.#db.insert(workspaceTemplates).values(template);
  }

  async getTemplate(id: string): Promise<WorkspaceTemplateRecord | undefined> {
    const [row] = await this.#db
      .select()
      .from(workspaceTemplates)
      .where(eq(workspaceTemplates.id, id))
      .limit(1);
    return row ? mapTemplate(row) : undefined;
  }

  async listTemplates(tenantId?: string): Promise<WorkspaceTemplateRecord[]> {
    if (tenantId) {
      return (
        await this.#db
          .select()
          .from(workspaceTemplates)
          .where(eq(workspaceTemplates.tenantId, tenantId))
          .orderBy(workspaceTemplates.createdAt, workspaceTemplates.id)
      ).map(mapTemplate);
    }
    return (
      await this.#db
        .select()
        .from(workspaceTemplates)
        .orderBy(workspaceTemplates.createdAt, workspaceTemplates.id)
    ).map(mapTemplate);
  }

  async createSession(session: SessionRecord): Promise<void> {
    await this.#db.insert(sessions).values(session);
  }

  async getSession(id: string): Promise<SessionRecord | undefined> {
    const [row] = await this.#db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
    return row ? mapSession(row) : undefined;
  }

  async updateSession(id: string, patch: SessionPatch): Promise<SessionRecord | undefined> {
    const values: Partial<typeof sessions.$inferInsert> = {};
    if (patch.title !== undefined) values.title = patch.title;
    if (patch.status !== undefined) values.status = patch.status;

    if (Object.keys(values).length > 0) {
      await this.#db.update(sessions).set(values).where(eq(sessions.id, id));
    }
    return this.getSession(id);
  }

  async listSessions(tenantId?: string): Promise<SessionRecord[]> {
    if (tenantId) {
      return (
        await this.#db
          .select()
          .from(sessions)
          .where(eq(sessions.tenantId, tenantId))
          .orderBy(sessions.createdAt, sessions.id)
      ).map(mapSession);
    }
    return (await this.#db.select().from(sessions).orderBy(sessions.createdAt, sessions.id)).map(
      mapSession,
    );
  }

  async createRun(run: RunRecord): Promise<void> {
    await this.#db.insert(runs).values({
      id: run.id,
      tenantId: run.tenantId,
      sessionId: run.sessionId,
      employeeId: run.employeeId,
      projectId: run.projectId,
      templateId: run.templateId,
      workspacePlan: run.workspacePlan,
      status: run.status,
      message: run.message ?? null,
      outputSummary: run.outputSummary ?? null,
      outputText: run.outputText ?? null,
      error: run.error ?? null,
      artifactManifest: run.artifactManifest ?? null,
      createdAt: run.createdAt,
      startedAt: run.startedAt ?? null,
      completedAt: run.completedAt ?? null,
    });
  }

  async getRun(id: string): Promise<RunRecord | undefined> {
    const [row] = await this.#db.select().from(runs).where(eq(runs.id, id)).limit(1);
    return row ? mapRun(row) : undefined;
  }

  async updateRun(id: string, patch: RunPatch): Promise<RunRecord | undefined> {
    const values: Partial<typeof runs.$inferInsert> = {};
    if (patch.status !== undefined) values.status = patch.status;
    if (patch.message !== undefined) values.message = patch.message;
    if (patch.outputSummary !== undefined) values.outputSummary = patch.outputSummary;
    if (patch.outputText !== undefined) values.outputText = patch.outputText;
    if (patch.error !== undefined) values.error = patch.error;
    if (patch.startedAt !== undefined) values.startedAt = patch.startedAt;
    if (patch.completedAt !== undefined) values.completedAt = patch.completedAt;
    if (patch.artifactManifest !== undefined) values.artifactManifest = patch.artifactManifest;

    if (Object.keys(values).length > 0) {
      await this.#db.update(runs).set(values).where(eq(runs.id, id));
    }
    return this.getRun(id);
  }

  async listRunsBySession(sessionId: string): Promise<RunRecord[]> {
    const rows = await this.#db
      .select()
      .from(runs)
      .where(eq(runs.sessionId, sessionId))
      .orderBy(runs.createdAt, runs.id);
    return rows.map(mapRun);
  }

  async createArtifactRecord(artifact: ArtifactRecord): Promise<void> {
    await this.#db.insert(artifacts).values({
      id: artifact.id,
      tenantId: artifact.tenantId,
      runId: artifact.runId,
      sessionId: artifact.sessionId,
      employeeId: artifact.employeeId,
      projectId: artifact.projectId,
      manifest: artifact.manifest,
      fileRefs: artifact.files,
      createdAt: artifact.createdAt,
    });
  }

  async getArtifact(id: string): Promise<ArtifactRecord | undefined> {
    const [row] = await this.#db.select().from(artifacts).where(eq(artifacts.id, id)).limit(1);
    return row ? mapArtifact(row) : undefined;
  }

  async listArtifactsByRun(runId: string): Promise<ArtifactRecord[]> {
    const rows = await this.#db
      .select()
      .from(artifacts)
      .where(eq(artifacts.runId, runId))
      .orderBy(artifacts.createdAt, artifacts.id);
    return rows.map(mapArtifact);
  }
}
