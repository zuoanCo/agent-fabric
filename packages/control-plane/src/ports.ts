import type { ArtifactManifest, WorkspacePlan } from '@agent-fabric/protocol';
import type {
  ArtifactFileRef,
  ArtifactRecord,
  Employee,
  Project,
  RunRecord,
  SessionRecord,
  Space,
  SpaceRevision,
  SpaceSourceRecord,
  WorkspaceTemplateRecord,
} from './types.js';

export interface EmployeePatch {
  name?: string;
  role?: string;
  harnessProfileId?: string;
  status?: Employee['status'];
}

export interface ProjectPatch {
  name?: string;
  slug?: string;
  defaultTemplateId?: string | null;
  status?: Project['status'];
}

export interface SessionPatch {
  title?: string;
  status?: SessionRecord['status'];
}

export interface RunPatch {
  status?: RunRecord['status'];
  message?: string;
  outputSummary?: string;
  outputText?: string;
  error?: string | null;
  startedAt?: string;
  completedAt?: string;
  artifactManifest?: ArtifactManifest;
}

export interface ControlPlaneRepository {
  createEmployee(employee: Employee): Promise<void>;
  getEmployee(id: string): Promise<Employee | undefined>;
  listEmployees(tenantId?: string): Promise<Employee[]>;
  updateEmployee(id: string, patch: EmployeePatch): Promise<Employee | undefined>;

  createProject(project: Project): Promise<void>;
  getProject(id: string): Promise<Project | undefined>;
  listProjects(tenantId?: string): Promise<Project[]>;
  updateProject(id: string, patch: ProjectPatch): Promise<Project | undefined>;

  createSpace(space: Space): Promise<void>;
  getSpace(id: string): Promise<Space | undefined>;
  listSpaces(tenantId?: string): Promise<Space[]>;
  createSpaceRevision(revision: SpaceRevision): Promise<void>;
  updateSpaceCurrentRevision(spaceId: string, revisionId: string): Promise<void>;
  listSpaceRevisions(spaceId: string): Promise<SpaceRevision[]>;
  listCurrentSpaceSources(tenantId: string): Promise<SpaceSourceRecord[]>;

  createTemplate(template: WorkspaceTemplateRecord): Promise<void>;
  getTemplate(id: string): Promise<WorkspaceTemplateRecord | undefined>;
  listTemplates(tenantId?: string): Promise<WorkspaceTemplateRecord[]>;

  createSession(session: SessionRecord): Promise<void>;
  getSession(id: string): Promise<SessionRecord | undefined>;
  updateSession(id: string, patch: SessionPatch): Promise<SessionRecord | undefined>;
  listSessions(tenantId?: string): Promise<SessionRecord[]>;

  createRun(run: RunRecord): Promise<void>;
  getRun(id: string): Promise<RunRecord | undefined>;
  updateRun(id: string, patch: RunPatch): Promise<RunRecord | undefined>;
  listRunsBySession(sessionId: string): Promise<RunRecord[]>;

  createArtifactRecord(artifact: ArtifactRecord): Promise<void>;
  getArtifact(id: string): Promise<ArtifactRecord | undefined>;
  listArtifactsByRun(runId: string): Promise<ArtifactRecord[]>;
}

export interface MaterializeWorkspaceInput {
  runId: string;
  plan: WorkspacePlan;
  baseDir: string;
  contentRoots: Record<string, string>;
}

export interface MaterializedWorkspace {
  runRoot: string;
  workspaceDir: string;
  homeDir: string;
  outputDir: string;
}

export interface WorkspaceMaterializerPort {
  materialize(input: MaterializeWorkspaceInput): Promise<MaterializedWorkspace>;
  dispose(workspace: MaterializedWorkspace): Promise<void>;
}

export interface HarnessExecutionInput {
  run: RunRecord;
  plan: WorkspacePlan;
  workspace: MaterializedWorkspace;
  message: string;
}

export interface HarnessExecutionResult {
  success: boolean;
  outputText: string;
  summary?: string;
  error?: string;
}

export interface HarnessExecutorPort {
  execute(input: HarnessExecutionInput): Promise<HarnessExecutionResult>;
}

export interface ArtifactCollectionInput {
  run: RunRecord;
  plan: WorkspacePlan;
  workspace: MaterializedWorkspace;
}

export interface CollectedArtifact {
  manifest: ArtifactManifest;
  files: ArtifactFileRef[];
}

export interface ArtifactCollectorPort {
  collect(input: ArtifactCollectionInput): Promise<CollectedArtifact>;
}

export interface ArtifactStoragePutInput {
  path: string;
  digest: `sha256:${string}`;
  bytes: Uint8Array;
}

/**
 * Content-addressed artifact persistence. Implementations return an opaque storage key
 * and must support reading it back without exposing infrastructure details to the domain.
 */
export interface ArtifactStoragePort {
  put(input: ArtifactStoragePutInput): Promise<string>;
  read(storageKey: string): Promise<Uint8Array | undefined>;
}
