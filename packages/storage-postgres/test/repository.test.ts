import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  ArtifactRecord,
  Employee,
  Project,
  RunRecord,
  SessionRecord,
  Space,
  SpaceRevision,
  WorkspaceTemplateRecord,
} from '@agent-fabric/control-plane';
import type { ArtifactManifest, WorkspacePlan, WorkspaceTemplate } from '@agent-fabric/protocol';
import { afterEach, describe, expect, it } from 'vitest';
import { DrizzleControlPlaneRepository, initializeFabricDatabase } from '../src/index.js';

const now = '2026-12-21T00:00:00.000Z';
const digestA = `sha256:${'a'.repeat(64)}` as const;
const digestB = `sha256:${'b'.repeat(64)}` as const;

const template: WorkspaceTemplate = {
  apiVersion: 'fabric/v1',
  kind: 'WorkspaceTemplate',
  metadata: { name: 'storage-test' },
  spec: {
    mounts: [
      {
        id: 'output',
        source: 'run:${run.id}/out',
        target: '/out',
        mode: 'rw',
        strategy: 'replace',
        priority: 100,
      },
    ],
  },
};

const plan: WorkspacePlan = {
  apiVersion: 'fabric.workspace/v1',
  planId: `wsp_${'1'.repeat(16)}`,
  digest: `sha256:${'1'.repeat(64)}`,
  valid: true,
  contextDigest: `sha256:${'2'.repeat(64)}`,
  templateName: 'storage-test',
  mounts: [],
  conflicts: [],
  warnings: [],
};

const manifest: ArtifactManifest = {
  apiVersion: 'fabric.artifact/v1',
  runId: 'run_1',
  sessionId: 'ses_1',
  employeeId: 'emp_1',
  projectId: 'prj_1',
  artifacts: [
    {
      path: '/out/result.md',
      digest: digestA,
      size: 3,
      mediaType: 'text/markdown',
      kind: 'report',
      route: { scope: 'project', projectId: 'prj_1' },
      provenance: { sourceRevisions: { workspacePlan: plan.digest } },
    },
  ],
  external: [],
};

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    await cleanups.pop()?.();
  }
});

describe('DrizzleControlPlaneRepository', () => {
  it('persists and updates employees, projects, spaces, templates, sessions, runs, and artifacts', async () => {
    const database = await initializeFabricDatabase({ dataDir: 'memory://' });
    cleanups.push(async () => {
      await database.client.close();
    });
    const repository = new DrizzleControlPlaneRepository(database.db);

    const employee: Employee = {
      id: 'emp_1',
      tenantId: 'tenant_1',
      name: 'Ada',
      role: 'engineer',
      harnessProfileId: 'default',
      status: 'active',
      createdAt: now,
    };
    await repository.createEmployee(employee);
    expect(await repository.getEmployee('emp_1')).toEqual(employee);
    expect((await repository.listEmployees('tenant_1')).map((item) => item.id)).toEqual(['emp_1']);
    expect(await repository.updateEmployee('emp_1', { role: 'staff engineer' })).toMatchObject({
      role: 'staff engineer',
    });
    expect((await repository.listEmployees('other')).length).toBe(0);

    const templateRecord: WorkspaceTemplateRecord = {
      id: 'wst_1',
      tenantId: 'tenant_1',
      name: 'storage-test',
      template,
      createdAt: now,
    };
    await repository.createTemplate(templateRecord);
    expect(await repository.getTemplate('wst_1')).toEqual(templateRecord);

    const project: Project = {
      id: 'prj_1',
      tenantId: 'tenant_1',
      name: 'Agent Fabric',
      slug: 'agent-fabric',
      defaultTemplateId: 'wst_1',
      status: 'active',
      createdAt: now,
    };
    await repository.createProject(project);
    expect(await repository.getProject('prj_1')).toEqual(project);
    expect(await repository.updateProject('prj_1', { status: 'archived' })).toMatchObject({
      status: 'archived',
    });
    expect((await repository.listProjects('tenant_1')).map((item) => item.id)).toEqual(['prj_1']);

    const space: Space = {
      id: 'spc_1',
      tenantId: 'tenant_1',
      kind: 'project',
      name: 'Project files',
      currentRevisionId: null,
      createdAt: now,
    };
    await repository.createSpace(space);
    expect(await repository.getSpace('spc_1')).toEqual(space);

    const revision: SpaceRevision = {
      id: 'srev_1',
      spaceId: 'spc_1',
      revision: digestA,
      sourceKey: 'project:prj_1',
      label: 'initial',
      createdAt: now,
    };
    await repository.createSpaceRevision(revision);
    await repository.updateSpaceCurrentRevision('spc_1', 'srev_1');
    expect(await repository.listSpaceRevisions('spc_1')).toEqual([revision]);
    expect(await repository.listCurrentSpaceSources('tenant_1')).toEqual([
      {
        spaceId: 'spc_1',
        kind: 'project',
        revision: digestA,
        sourceKey: 'project:prj_1',
        label: 'initial',
      },
    ]);

    const session: SessionRecord = {
      id: 'ses_1',
      tenantId: 'tenant_1',
      employeeId: 'emp_1',
      projectId: 'prj_1',
      title: 'Initial session',
      status: 'active',
      createdAt: now,
    };
    await repository.createSession(session);
    expect(await repository.getSession('ses_1')).toEqual(session);
    expect(await repository.updateSession('ses_1', { status: 'closed' })).toMatchObject({
      status: 'closed',
    });
    expect((await repository.listSessions('tenant_1')).map((item) => item.id)).toEqual(['ses_1']);

    const run: RunRecord = {
      id: 'run_1',
      tenantId: 'tenant_1',
      sessionId: 'ses_1',
      employeeId: 'emp_1',
      projectId: 'prj_1',
      templateId: 'wst_1',
      workspacePlan: plan,
      status: 'pending',
      createdAt: now,
    };
    await repository.createRun(run);
    expect(await repository.getRun('run_1')).toEqual(run);
    expect(
      await repository.updateRun('run_1', {
        status: 'running',
        startedAt: now,
      }),
    ).toMatchObject({ status: 'running', startedAt: now });
    expect((await repository.listRunsBySession('ses_1')).map((item) => item.id)).toEqual(['run_1']);

    const artifact: ArtifactRecord = {
      id: 'art_1',
      tenantId: 'tenant_1',
      runId: 'run_1',
      sessionId: 'ses_1',
      employeeId: 'emp_1',
      projectId: 'prj_1',
      manifest,
      files: [
        {
          path: '/out/result.md',
          digest: digestA,
          storageKey: `sha256/aa/${'a'.repeat(64)}`,
          size: 3,
          mediaType: 'text/markdown',
        },
      ],
      createdAt: now,
    };
    await repository.createArtifactRecord(artifact);
    expect(await repository.getArtifact('art_1')).toEqual(artifact);
    expect((await repository.listArtifactsByRun('run_1')).map((item) => item.id)).toEqual([
      'art_1',
    ]);

    await repository.updateSpaceCurrentRevision('spc_1', 'srev_1');
    const secondRevision: SpaceRevision = {
      id: 'srev_2',
      spaceId: 'spc_1',
      revision: digestB,
      sourceKey: 'project:prj_1/v2',
      createdAt: now,
    };
    await repository.createSpaceRevision(secondRevision);
    await repository.updateSpaceCurrentRevision('spc_1', 'srev_2');
    expect((await repository.listCurrentSpaceSources('tenant_1'))[0]).toMatchObject({
      revision: digestB,
      sourceKey: 'project:prj_1/v2',
    });
  });

  it('persists data across a file-backed database reopen', async () => {
    const root = await mkdtemp(join(tmpdir(), 'agent-fabric-db-'));
    cleanups.push(async () => {
      await rm(root, { recursive: true, force: true });
    });
    const dataDir = join(root, 'pgdata');

    const first = await initializeFabricDatabase({ dataDir });
    const firstRepository = new DrizzleControlPlaneRepository(first.db);
    await firstRepository.createEmployee({
      id: 'emp_persisted',
      tenantId: 'tenant_1',
      name: 'Persisted',
      role: 'engineer',
      harnessProfileId: 'default',
      status: 'active',
      createdAt: now,
    });
    await first.client.close();

    const second = await initializeFabricDatabase({ dataDir });
    cleanups.push(async () => {
      await second.client.close();
    });
    const secondRepository = new DrizzleControlPlaneRepository(second.db);
    expect(await secondRepository.getEmployee('emp_persisted')).toMatchObject({
      id: 'emp_persisted',
      tenantId: 'tenant_1',
    });
  });
});
