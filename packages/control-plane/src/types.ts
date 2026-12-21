import type { ArtifactManifest, WorkspacePlan, WorkspaceTemplate } from '@agent-fabric/protocol';

export type EmployeeStatus = 'active' | 'suspended';

export interface Employee {
  id: string;
  tenantId: string;
  name: string;
  role: string;
  harnessProfileId: string;
  status: EmployeeStatus;
  createdAt: string;
}

export type ProjectStatus = 'active' | 'archived';

export interface Project {
  id: string;
  tenantId: string;
  name: string;
  slug: string;
  defaultTemplateId: string | null;
  status: ProjectStatus;
  createdAt: string;
}

export type SpaceKind = 'org' | 'project' | 'employee' | 'session' | 'run' | 'external';

export interface Space {
  id: string;
  tenantId: string;
  kind: SpaceKind;
  name: string;
  currentRevisionId: string | null;
  createdAt: string;
}

export interface SpaceRevision {
  id: string;
  spaceId: string;
  revision: `sha256:${string}`;
  sourceKey: string;
  label?: string;
  createdAt: string;
}

export interface SpaceSourceRecord {
  spaceId: string;
  kind: SpaceKind;
  revision: `sha256:${string}`;
  sourceKey: string;
  label?: string;
}

export interface WorkspaceTemplateRecord {
  id: string;
  tenantId: string;
  name: string;
  template: WorkspaceTemplate;
  createdAt: string;
}

export type SessionStatus = 'active' | 'closed';

export interface SessionRecord {
  id: string;
  tenantId: string;
  employeeId: string;
  projectId: string | null;
  title: string;
  status: SessionStatus;
  createdAt: string;
}

export type RunStatus = 'pending' | 'running' | 'completed' | 'failed' | 'cancelled';

export interface RunRecord {
  id: string;
  tenantId: string;
  sessionId: string;
  employeeId: string;
  projectId: string | null;
  templateId: string;
  workspacePlan: WorkspacePlan;
  status: RunStatus;
  message?: string;
  outputSummary?: string;
  outputText?: string;
  error?: string;
  artifactManifest?: ArtifactManifest;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
}

export interface ArtifactFileRef {
  path: string;
  digest: `sha256:${string}`;
  storageKey: string;
  size: number;
  mediaType: string;
}

export interface ArtifactRecord {
  id: string;
  tenantId: string;
  runId: string;
  sessionId: string;
  employeeId: string;
  projectId: string | null;
  manifest: ArtifactManifest;
  files: ArtifactFileRef[];
  createdAt: string;
}
