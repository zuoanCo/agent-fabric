import { digestJson } from '@agent-fabric/digest';
import {
  type ArtifactManifest,
  type SpaceCatalog,
  type WorkspaceTemplate,
  workspaceTemplateSchema,
} from '@agent-fabric/protocol';
import { resolveWorkspace } from '@agent-fabric/workspace-resolver';
import {
  ConflictError,
  ControlPlaneError,
  NotFoundError,
  RunExecutionError,
  RunStateError,
  ValidationError,
  WorkspaceConflictError,
} from './errors.js';
import type {
  ArtifactCollectorPort,
  ControlPlaneRepository,
  HarnessExecutionResult,
  HarnessExecutorPort,
  WorkspaceMaterializerPort,
} from './ports.js';
import type {
  ArtifactRecord,
  Employee,
  Project,
  RunRecord,
  SessionRecord,
  Space,
  SpaceKind,
  SpaceRevision,
  WorkspaceTemplateRecord,
} from './types.js';

const DIGEST_PATTERN = /^sha256:[a-f0-9]{64}$/;
const RUN_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export interface IdGenerator {
  next(prefix: string): string;
}

export interface Clock {
  now(): string;
}

export interface ControlPlaneServiceDependencies {
  repository: ControlPlaneRepository;
  materializer: WorkspaceMaterializerPort;
  executor: HarnessExecutorPort;
  collector: ArtifactCollectorPort;
  runtimeBaseDir: string;
  ids: IdGenerator;
  clock: Clock;
}

export interface CreateEmployeeInput {
  tenantId: string;
  name: string;
  role?: string;
  harnessProfileId?: string;
}

export interface UpdateEmployeeInput {
  name?: string;
  role?: string;
  harnessProfileId?: string;
  status?: Employee['status'];
}

export interface CreateProjectInput {
  tenantId: string;
  name: string;
  slug?: string;
  defaultTemplateId?: string | null;
}

export interface UpdateProjectInput {
  name?: string;
  slug?: string;
  defaultTemplateId?: string | null;
  status?: Project['status'];
}

export interface CreateSpaceInput {
  tenantId: string;
  kind: SpaceKind;
  name: string;
}

export interface AddSpaceRevisionInput {
  spaceId: string;
  revision: string;
  sourceKey: string;
  label?: string;
}

export interface CreateTemplateInput {
  tenantId: string;
  name: string;
  template: WorkspaceTemplate;
}

export interface CreateSessionInput {
  tenantId: string;
  employeeId: string;
  projectId?: string | null;
  title?: string;
}

export interface CreateRunInput {
  sessionId: string;
  templateId?: string;
}

export interface ExecuteRunInput {
  message?: string;
  contentRoots?: Record<string, string>;
  retainWorkspace?: boolean;
}

export interface RunExecutionOutcome {
  run: RunRecord;
  artifact: ArtifactRecord;
  manifest: ArtifactManifest;
  execution: HarnessExecutionResult;
  workspaceRetained: boolean;
}

function requireText(value: string | undefined, field: string): string {
  const trimmed = value?.trim();
  if (!trimmed) {
    throw new ValidationError(`${field} is required`);
  }
  return trimmed;
}

function slugify(value: string): string {
  const slug = value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return slug || 'project';
}

export class ControlPlaneService {
  readonly #deps: ControlPlaneServiceDependencies;

  constructor(deps: ControlPlaneServiceDependencies) {
    this.#deps = deps;
  }

  async createEmployee(input: CreateEmployeeInput): Promise<Employee> {
    const employee: Employee = {
      id: this.#deps.ids.next('emp'),
      tenantId: requireText(input.tenantId, 'tenantId'),
      name: requireText(input.name, 'name'),
      role: input.role?.trim() || 'engineer',
      harnessProfileId: input.harnessProfileId?.trim() || 'default',
      status: 'active',
      createdAt: this.#deps.clock.now(),
    };
    await this.#deps.repository.createEmployee(employee);
    return employee;
  }

  async getEmployee(id: string): Promise<Employee> {
    const employee = await this.#deps.repository.getEmployee(id);
    if (!employee) {
      throw new NotFoundError('Employee', id);
    }
    return employee;
  }

  async listEmployees(tenantId?: string): Promise<Employee[]> {
    return this.#deps.repository.listEmployees(tenantId);
  }

  async updateEmployee(id: string, input: UpdateEmployeeInput): Promise<Employee> {
    await this.getEmployee(id);
    const patch: {
      name?: string;
      role?: string;
      harnessProfileId?: string;
      status?: Employee['status'];
    } = {};
    if (input.name !== undefined) patch.name = requireText(input.name, 'name');
    if (input.role !== undefined) patch.role = requireText(input.role, 'role');
    if (input.harnessProfileId !== undefined) {
      patch.harnessProfileId = requireText(input.harnessProfileId, 'harnessProfileId');
    }
    if (input.status !== undefined) patch.status = input.status;

    const updated = await this.#deps.repository.updateEmployee(id, patch);
    if (!updated) {
      throw new NotFoundError('Employee', id);
    }
    return updated;
  }

  async createProject(input: CreateProjectInput): Promise<Project> {
    const tenantId = requireText(input.tenantId, 'tenantId');
    const name = requireText(input.name, 'name');
    const defaultTemplateId = input.defaultTemplateId?.trim() || null;
    if (defaultTemplateId) {
      const template = await this.getTemplate(defaultTemplateId);
      if (template.tenantId !== tenantId) {
        throw new ValidationError('default template does not belong to tenant');
      }
    }

    const project: Project = {
      id: this.#deps.ids.next('prj'),
      tenantId,
      name,
      slug: input.slug?.trim() || slugify(name),
      defaultTemplateId,
      status: 'active',
      createdAt: this.#deps.clock.now(),
    };
    await this.#deps.repository.createProject(project);
    return project;
  }

  async getProject(id: string): Promise<Project> {
    const project = await this.#deps.repository.getProject(id);
    if (!project) {
      throw new NotFoundError('Project', id);
    }
    return project;
  }

  async listProjects(tenantId?: string): Promise<Project[]> {
    return this.#deps.repository.listProjects(tenantId);
  }

  async updateProject(id: string, input: UpdateProjectInput): Promise<Project> {
    const project = await this.getProject(id);
    const patch: {
      name?: string;
      slug?: string;
      defaultTemplateId?: string | null;
      status?: Project['status'];
    } = {};
    if (input.name !== undefined) patch.name = requireText(input.name, 'name');
    if (input.slug !== undefined) patch.slug = requireText(input.slug, 'slug');
    if (input.status !== undefined) patch.status = input.status;
    if (input.defaultTemplateId !== undefined) {
      if (input.defaultTemplateId === null) {
        patch.defaultTemplateId = null;
      } else {
        const template = await this.getTemplate(input.defaultTemplateId);
        if (template.tenantId !== project.tenantId) {
          throw new ValidationError('default template does not belong to tenant');
        }
        patch.defaultTemplateId = template.id;
      }
    }

    const updated = await this.#deps.repository.updateProject(id, patch);
    if (!updated) {
      throw new NotFoundError('Project', id);
    }
    return updated;
  }

  async createSpace(input: CreateSpaceInput): Promise<Space> {
    const space: Space = {
      id: this.#deps.ids.next('spc'),
      tenantId: requireText(input.tenantId, 'tenantId'),
      kind: input.kind,
      name: requireText(input.name, 'name'),
      currentRevisionId: null,
      createdAt: this.#deps.clock.now(),
    };
    await this.#deps.repository.createSpace(space);
    return space;
  }

  async getSpace(id: string): Promise<Space> {
    const space = await this.#deps.repository.getSpace(id);
    if (!space) {
      throw new NotFoundError('Space', id);
    }
    return space;
  }

  async listSpaces(tenantId?: string): Promise<Space[]> {
    return this.#deps.repository.listSpaces(tenantId);
  }

  async addSpaceRevision(input: AddSpaceRevisionInput): Promise<SpaceRevision> {
    await this.getSpace(input.spaceId);
    const revisionValue = requireText(input.revision, 'revision');
    if (!DIGEST_PATTERN.test(revisionValue)) {
      throw new ValidationError('revision must be a sha256 digest');
    }
    const sourceKey = requireText(input.sourceKey, 'sourceKey');
    const revision: SpaceRevision = {
      id: this.#deps.ids.next('srev'),
      spaceId: input.spaceId,
      revision: revisionValue as `sha256:${string}`,
      sourceKey,
      createdAt: this.#deps.clock.now(),
      ...(input.label?.trim() ? { label: input.label.trim() } : {}),
    };
    await this.#deps.repository.createSpaceRevision(revision);
    await this.#deps.repository.updateSpaceCurrentRevision(input.spaceId, revision.id);
    return revision;
  }

  async listSpaceRevisions(spaceId: string): Promise<SpaceRevision[]> {
    await this.getSpace(spaceId);
    return this.#deps.repository.listSpaceRevisions(spaceId);
  }

  async createTemplate(input: CreateTemplateInput): Promise<WorkspaceTemplateRecord> {
    const parsedTemplate = workspaceTemplateSchema.safeParse(input.template);
    if (!parsedTemplate.success) {
      throw new ValidationError('Invalid workspace template', parsedTemplate.error.issues);
    }

    const record: WorkspaceTemplateRecord = {
      id: this.#deps.ids.next('wst'),
      tenantId: requireText(input.tenantId, 'tenantId'),
      name: requireText(input.name, 'name'),
      template: parsedTemplate.data,
      createdAt: this.#deps.clock.now(),
    };
    await this.#deps.repository.createTemplate(record);
    return record;
  }

  async getTemplate(id: string): Promise<WorkspaceTemplateRecord> {
    const template = await this.#deps.repository.getTemplate(id);
    if (!template) {
      throw new NotFoundError('WorkspaceTemplate', id);
    }
    return template;
  }

  async listTemplates(tenantId?: string): Promise<WorkspaceTemplateRecord[]> {
    return this.#deps.repository.listTemplates(tenantId);
  }

  async createSession(input: CreateSessionInput): Promise<SessionRecord> {
    const tenantId = requireText(input.tenantId, 'tenantId');
    const employee = await this.getEmployee(input.employeeId);
    if (employee.tenantId !== tenantId) {
      throw new ValidationError('employee does not belong to tenant');
    }

    let projectId: string | null = null;
    if (input.projectId) {
      const project = await this.getProject(input.projectId);
      if (project.tenantId !== tenantId) {
        throw new ValidationError('project does not belong to tenant');
      }
      projectId = project.id;
    }

    const session: SessionRecord = {
      id: this.#deps.ids.next('ses'),
      tenantId,
      employeeId: employee.id,
      projectId,
      title: input.title?.trim() || 'Untitled session',
      status: 'active',
      createdAt: this.#deps.clock.now(),
    };
    await this.#deps.repository.createSession(session);
    return session;
  }

  async getSession(id: string): Promise<SessionRecord> {
    const session = await this.#deps.repository.getSession(id);
    if (!session) {
      throw new NotFoundError('Session', id);
    }
    return session;
  }

  async listSessions(tenantId?: string): Promise<SessionRecord[]> {
    return this.#deps.repository.listSessions(tenantId);
  }

  async updateSession(
    id: string,
    input: { title?: string; status?: SessionRecord['status'] },
  ): Promise<SessionRecord> {
    await this.getSession(id);
    const patch: { title?: string; status?: SessionRecord['status'] } = {};
    if (input.title !== undefined) patch.title = requireText(input.title, 'title');
    if (input.status !== undefined) patch.status = input.status;

    const updated = await this.#deps.repository.updateSession(id, patch);
    if (!updated) {
      throw new NotFoundError('Session', id);
    }
    return updated;
  }

  async createRun(input: CreateRunInput): Promise<RunRecord> {
    const session = await this.getSession(input.sessionId);
    const employee = await this.getEmployee(session.employeeId);
    const project = session.projectId ? await this.getProject(session.projectId) : undefined;
    const templateId = input.templateId?.trim() || project?.defaultTemplateId;
    if (!templateId) {
      throw new ValidationError('templateId is required when the project has no defaultTemplateId');
    }
    const template = await this.getTemplate(templateId);

    if (template.tenantId !== session.tenantId) {
      throw new ValidationError('workspace template does not belong to session tenant');
    }

    const runId = this.#deps.ids.next('run');
    if (!RUN_ID_PATTERN.test(runId)) {
      throw new ValidationError('generated run id contains unsupported characters');
    }

    const catalogEntries = await this.#deps.repository.listCurrentSpaceSources(session.tenantId);
    const catalog: SpaceCatalog = {};
    for (const entry of catalogEntries) {
      const existing = catalog[entry.sourceKey];
      if (existing && existing.spaceId !== entry.spaceId) {
        throw new ConflictError(
          `Multiple current spaces publish source '${entry.sourceKey}': '${existing.spaceId}' and '${entry.spaceId}'`,
        );
      }
      catalog[entry.sourceKey] = {
        spaceId: entry.spaceId,
        revision: entry.revision,
        kind: entry.kind,
        ...(entry.label ? { label: entry.label } : {}),
      };
    }

    // A run output directory is an ephemeral workspace view. Its synthetic snapshot
    // makes dynamic /out mounts resolvable without requiring callers to pre-create a
    // database row for a run id that does not exist yet.
    const outputSource = `run:${runId}/out`;
    if (!catalog[outputSource]) {
      catalog[outputSource] = {
        spaceId: `${runId}-out`,
        revision: digestJson({ runId, output: '/out', kind: 'run-output' }),
        kind: 'run',
        label: 'run output',
      };
    }

    const context: Record<string, unknown> = {
      tenant: { id: session.tenantId },
      employee: {
        id: employee.id,
        role: employee.role,
        harnessProfileId: employee.harnessProfileId,
      },
      session: { id: session.id },
      run: { id: runId },
    };
    if (project) {
      context.project = { id: project.id, name: project.name, slug: project.slug };
    }

    const plan = resolveWorkspace({ template: template.template, context, catalog });
    if (!plan.valid) {
      throw new WorkspaceConflictError(plan);
    }

    const run: RunRecord = {
      id: runId,
      tenantId: session.tenantId,
      sessionId: session.id,
      employeeId: employee.id,
      projectId: project?.id ?? null,
      templateId: template.id,
      workspacePlan: plan,
      status: 'pending',
      createdAt: this.#deps.clock.now(),
    };
    await this.#deps.repository.createRun(run);
    return run;
  }

  async getRun(id: string): Promise<RunRecord> {
    const run = await this.#deps.repository.getRun(id);
    if (!run) {
      throw new NotFoundError('Run', id);
    }
    return run;
  }

  async listRunsBySession(sessionId: string): Promise<RunRecord[]> {
    await this.getSession(sessionId);
    return this.#deps.repository.listRunsBySession(sessionId);
  }

  async getArtifact(id: string): Promise<ArtifactRecord> {
    const artifact = await this.#deps.repository.getArtifact(id);
    if (!artifact) {
      throw new NotFoundError('Artifact', id);
    }
    return artifact;
  }

  async listArtifactsByRun(runId: string): Promise<ArtifactRecord[]> {
    await this.getRun(runId);
    return this.#deps.repository.listArtifactsByRun(runId);
  }

  async executeRun(runId: string, input: ExecuteRunInput = {}): Promise<RunExecutionOutcome> {
    const run = await this.getRun(runId);
    if (run.status !== 'pending' && run.status !== 'failed') {
      throw new RunStateError(`Run '${run.id}' is ${run.status} and cannot be executed again`);
    }

    const startedAt = this.#deps.clock.now();
    const running = (await this.#deps.repository.updateRun(run.id, {
      status: 'running',
      startedAt,
      error: null,
    })) ?? { ...run, status: 'running' as const, startedAt };
    const message = input.message ?? '';
    let workspace: Awaited<ReturnType<WorkspaceMaterializerPort['materialize']>> | undefined;

    try {
      workspace = await this.#deps.materializer.materialize({
        runId: run.id,
        plan: run.workspacePlan,
        baseDir: this.#deps.runtimeBaseDir,
        contentRoots: input.contentRoots ?? {},
      });

      if (message) {
        running.message = message;
      }

      const execution = await this.#deps.executor.execute({
        run: running,
        plan: run.workspacePlan,
        workspace,
        message,
      });

      const collected = await this.#deps.collector.collect({
        run: running,
        plan: run.workspacePlan,
        workspace,
      });
      const { manifest, files } = collected;

      const artifact: ArtifactRecord = {
        id: this.#deps.ids.next('art'),
        tenantId: run.tenantId,
        runId: run.id,
        sessionId: run.sessionId,
        employeeId: run.employeeId,
        projectId: run.projectId,
        manifest,
        files,
        createdAt: this.#deps.clock.now(),
      };
      await this.#deps.repository.createArtifactRecord(artifact);

      const updated = await this.#deps.repository.updateRun(run.id, {
        status: execution.success ? 'completed' : 'failed',
        message,
        outputText: execution.outputText,
        outputSummary: execution.summary ?? execution.outputText.slice(0, 200),
        error: execution.error ?? null,
        artifactManifest: manifest,
        completedAt: this.#deps.clock.now(),
      });

      if (!updated) {
        throw new RunStateError(`Run '${run.id}' disappeared during execution`);
      }

      return {
        run: updated,
        artifact,
        manifest,
        execution,
        workspaceRetained: Boolean(input.retainWorkspace),
      };
    } catch (error) {
      const messageText = error instanceof Error ? error.message : String(error);
      await this.#deps.repository
        .updateRun(run.id, {
          status: 'failed',
          error: messageText,
          completedAt: this.#deps.clock.now(),
        })
        .catch(() => undefined);

      if (error instanceof ControlPlaneError) {
        throw error;
      }
      throw new RunExecutionError(run.id, messageText, error);
    } finally {
      if (workspace && !input.retainWorkspace) {
        try {
          await this.#deps.materializer.dispose(workspace);
        } catch {
          // Cleanup failure must not hide the execution outcome.
        }
      }
    }
  }
}
