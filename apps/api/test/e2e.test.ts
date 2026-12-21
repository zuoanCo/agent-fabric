import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Clock, ControlPlaneService, type IdGenerator } from '@agent-fabric/control-plane';
import {
  FakeHarnessExecutor,
  LocalArtifactCollector,
  LocalArtifactStore,
  LocalWorkspaceMaterializer,
} from '@agent-fabric/local-runtime';
import {
  DrizzleControlPlaneRepository,
  initializeFabricDatabase,
} from '@agent-fabric/storage-postgres';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const digest = (character: string) => `sha256:${character.repeat(64)}`;

class SequentialIds implements IdGenerator {
  #next = 0;

  next(prefix: string): string {
    this.#next += 1;
    return `${prefix}_${String(this.#next).padStart(4, '0')}`;
  }
}

class FixedClock implements Clock {
  now(): string {
    return '2026-12-21T00:00:00.000Z';
  }
}

interface TestHarness {
  app: FastifyInstance;
  root: string;
  runtimeDir: string;
  artifactDir: string;
  artifactStorage: LocalArtifactStore;
  close: () => Promise<void>;
}

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    await cleanups.pop()?.();
  }
});

async function createHarness(): Promise<TestHarness> {
  const root = await mkdtemp(join(tmpdir(), 'agent-fabric-e2e-'));
  const runtimeDir = join(root, 'runs');
  const artifactDir = join(root, 'artifacts');
  const database = await initializeFabricDatabase({ dataDir: 'memory://' });
  const repository = new DrizzleControlPlaneRepository(database.db);
  const artifactStorage = new LocalArtifactStore(artifactDir);
  const service = new ControlPlaneService({
    repository,
    materializer: new LocalWorkspaceMaterializer(),
    executor: new FakeHarnessExecutor(),
    collector: new LocalArtifactCollector(artifactStorage),
    runtimeBaseDir: runtimeDir,
    ids: new SequentialIds(),
    clock: new FixedClock(),
  });
  const app = createApp({ controlPlane: service, artifactStorage });
  const close = async () => {
    await app.close();
    await database.client.close();
    await rm(root, { recursive: true, force: true });
  };
  cleanups.push(close);
  return { app, root, runtimeDir, artifactDir, artifactStorage, close };
}

function fullTemplate() {
  return {
    apiVersion: 'fabric/v1',
    kind: 'WorkspaceTemplate',
    metadata: { name: 'default-coding' },
    spec: {
      mounts: [
        {
          id: 'project',
          when: [{ field: 'project.id', op: 'exists' }],
          source: 'project:${project.id}',
          target: '/workspace/project',
          mode: 'rw',
          strategy: 'overlay',
          priority: 100,
        },
        {
          id: 'org-skills',
          source: 'space:org-skills',
          target: '/home/agent/skills',
          mode: 'ro',
          strategy: 'set',
          priority: 200,
        },
        {
          id: 'org-mcp',
          source: 'space:org-mcp',
          target: '/home/agent/mcp.json',
          mode: 'ro',
          strategy: 'json_merge',
          priority: 200,
        },
        {
          id: 'employee-mcp',
          source: 'employee:${employee.id}/mcp.json',
          target: '/home/agent/mcp.json',
          mode: 'ro',
          strategy: 'json_merge',
          priority: 300,
        },
        {
          id: 'output',
          source: 'run:${run.id}/out',
          target: '/out',
          mode: 'rw',
          strategy: 'replace',
          priority: 1_000,
        },
      ],
    },
  };
}

async function createEmployeeProjectAndTemplate(
  app: FastifyInstance,
  root: string,
): Promise<{
  employeeId: string;
  projectId: string;
  templateId: string;
  projectSource: string;
  orgSkillsSource: string;
  orgMcpSource: string;
  employeeMcpSource: string;
}> {
  const projectSource = join(root, 'source-project');
  const orgSkillsSource = join(root, 'source-org-skills');
  const orgMcpSource = join(root, 'source-org-mcp.json');
  const employeeMcpSource = join(root, 'source-employee-mcp.json');
  await mkdir(join(projectSource, 'src'), { recursive: true });
  await mkdir(join(orgSkillsSource, 'demo'), { recursive: true });
  await writeFile(join(projectSource, 'README.md'), '# Apollo\n', 'utf8');
  await writeFile(join(projectSource, 'src', 'index.ts'), 'export const ok = true;\n', 'utf8');
  await writeFile(join(orgSkillsSource, 'demo', 'SKILL.md'), '# Skill\n', 'utf8');
  await writeFile(
    orgMcpSource,
    JSON.stringify({ mcpServers: { org: { command: 'org' } } }),
    'utf8',
  );
  await writeFile(
    employeeMcpSource,
    JSON.stringify({ mcpServers: { personal: { command: 'personal' } } }),
    'utf8',
  );

  const employeeResponse = await app.inject({
    method: 'POST',
    url: '/v1/employees',
    payload: { tenantId: 'tenant_1', name: 'Ada Lovelace', role: 'engineer' },
  });
  expect(employeeResponse.statusCode).toBe(201);
  const employeeId = employeeResponse.json().employee.id as string;

  const projectResponse = await app.inject({
    method: 'POST',
    url: '/v1/projects',
    payload: { tenantId: 'tenant_1', name: 'Apollo', slug: 'apollo' },
  });
  expect(projectResponse.statusCode).toBe(201);
  const projectId = projectResponse.json().project.id as string;

  const templateResponse = await app.inject({
    method: 'POST',
    url: '/v1/workspace-templates',
    payload: { tenantId: 'tenant_1', name: 'default-coding', template: fullTemplate() },
  });
  expect(templateResponse.statusCode).toBe(201);
  const templateId = templateResponse.json().template.id as string;

  const projectPatch = await app.inject({
    method: 'PATCH',
    url: `/v1/projects/${projectId}`,
    payload: { defaultTemplateId: templateId },
  });
  expect(projectPatch.statusCode).toBe(200);
  expect(projectPatch.json().project.defaultTemplateId).toBe(templateId);

  const spaces = [
    {
      kind: 'project',
      name: 'Apollo files',
      sourceKey: `project:${projectId}`,
      revision: digest('1'),
    },
    {
      kind: 'org',
      name: 'Org skills',
      sourceKey: 'space:org-skills',
      revision: digest('2'),
    },
    {
      kind: 'org',
      name: 'Org MCP',
      sourceKey: 'space:org-mcp',
      revision: digest('3'),
    },
    {
      kind: 'employee',
      name: 'Employee MCP',
      sourceKey: `employee:${employeeId}/mcp.json`,
      revision: digest('4'),
    },
  ];

  for (const space of spaces) {
    const created = await app.inject({
      method: 'POST',
      url: '/v1/spaces',
      payload: { tenantId: 'tenant_1', kind: space.kind, name: space.name },
    });
    expect(created.statusCode).toBe(201);
    const spaceId = created.json().space.id as string;
    const revision = await app.inject({
      method: 'POST',
      url: `/v1/spaces/${spaceId}/revisions`,
      payload: {
        revision: space.revision,
        sourceKey: space.sourceKey,
        label: `${space.name} v1`,
      },
    });
    expect(revision.statusCode).toBe(201);
  }

  return {
    employeeId,
    projectId,
    templateId,
    projectSource,
    orgSkillsSource,
    orgMcpSource,
    employeeMcpSource,
  };
}

describe('Agent Fabric P1 API end-to-end', () => {
  it('runs an employee/project workspace, persists artifacts, and downloads output', async () => {
    const harness = await createHarness();
    const { app, runtimeDir } = harness;
    const fixture = await createEmployeeProjectAndTemplate(app, harness.root);

    const employee = await app.inject({
      method: 'GET',
      url: `/v1/employees/${fixture.employeeId}`,
    });
    expect(employee.statusCode).toBe(200);
    expect(employee.json().employee.name).toBe('Ada Lovelace');

    const employeePatch = await app.inject({
      method: 'PATCH',
      url: `/v1/employees/${fixture.employeeId}`,
      payload: { role: 'staff engineer' },
    });
    expect(employeePatch.statusCode).toBe(200);
    expect(employeePatch.json().employee.role).toBe('staff engineer');

    const employees = await app.inject({ method: 'GET', url: '/v1/employees?tenantId=tenant_1' });
    expect(employees.statusCode).toBe(200);
    expect(employees.json().employees).toHaveLength(1);

    const spaces = await app.inject({ method: 'GET', url: '/v1/spaces?tenantId=tenant_1' });
    expect(spaces.statusCode).toBe(200);
    expect(spaces.json().spaces).toHaveLength(4);

    const templates = await app.inject({
      method: 'GET',
      url: '/v1/workspace-templates?tenantId=tenant_1',
    });
    expect(templates.statusCode).toBe(200);
    expect(templates.json().templates).toHaveLength(1);

    const projects = await app.inject({ method: 'GET', url: '/v1/projects?tenantId=tenant_1' });
    expect(projects.statusCode).toBe(200);
    expect(projects.json().projects[0].slug).toBe('apollo');

    const invalidProject = await app.inject({
      method: 'POST',
      url: '/v1/projects',
      payload: { tenantId: '', name: '' },
    });
    expect(invalidProject.statusCode).toBe(400);
    expect(invalidProject.json().error.code).toBe('VALIDATION_ERROR');

    const missingProject = await app.inject({
      method: 'GET',
      url: '/v1/projects/prj_missing',
    });
    expect(missingProject.statusCode).toBe(404);
    expect(missingProject.json().error.code).toBe('NOT_FOUND');

    const renameProject = await app.inject({
      method: 'PATCH',
      url: `/v1/projects/${fixture.projectId}`,
      payload: { name: 'Apollo Mission' },
    });
    expect(renameProject.statusCode).toBe(200);
    expect(renameProject.json().project.name).toBe('Apollo Mission');

    const sessionResponse = await app.inject({
      method: 'POST',
      url: '/v1/sessions',
      payload: {
        tenantId: 'tenant_1',
        employeeId: fixture.employeeId,
        projectId: fixture.projectId,
        title: 'Build the feature',
      },
    });
    expect(sessionResponse.statusCode).toBe(201);
    const sessionId = sessionResponse.json().session.id as string;

    const sessionPatch = await app.inject({
      method: 'PATCH',
      url: `/v1/sessions/${sessionId}`,
      payload: { title: 'Implement the feature' },
    });
    expect(sessionPatch.statusCode).toBe(200);
    expect(sessionPatch.json().session.title).toBe('Implement the feature');

    const sessions = await app.inject({ method: 'GET', url: '/v1/sessions?tenantId=tenant_1' });
    expect(sessions.statusCode).toBe(200);
    expect(sessions.json().sessions).toHaveLength(1);

    const runResponse = await app.inject({
      method: 'POST',
      url: '/v1/runs',
      payload: { sessionId },
    });
    expect(runResponse.statusCode).toBe(201);
    const run = runResponse.json().run;
    expect(run.status).toBe('pending');
    expect(run.templateId).toBe(fixture.templateId);
    expect(run.workspacePlan.valid).toBe(true);
    expect(run.workspacePlan.digest).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(run.workspacePlan.mounts.map((mount: { target: string }) => mount.target)).toEqual(
      expect.arrayContaining([
        '/workspace/project',
        '/home/agent/skills',
        '/home/agent/mcp.json',
        '/out',
      ]),
    );

    const executeResponse = await app.inject({
      method: 'POST',
      url: `/v1/runs/${run.id}/execute`,
      payload: {
        message: 'Implement the requested feature',
        retainWorkspace: true,
        contentRoots: {
          [`project:${fixture.projectId}`]: fixture.projectSource,
          'space:org-skills': fixture.orgSkillsSource,
          'space:org-mcp': fixture.orgMcpSource,
          [`employee:${fixture.employeeId}/mcp.json`]: fixture.employeeMcpSource,
        },
      },
    });
    expect(executeResponse.statusCode).toBe(200);
    const outcome = executeResponse.json();
    expect(outcome.run.status).toBe('completed');
    expect(outcome.workspaceRetained).toBe(true);
    expect(outcome.execution.success).toBe(true);
    expect(outcome.artifact.manifest.artifacts).toHaveLength(1);
    expect(outcome.artifact.manifest.artifacts[0]).toMatchObject({
      path: '/out/result.md',
      kind: 'report',
      route: { scope: 'project', projectId: fixture.projectId },
    });
    expect(outcome.artifact.files[0].storageKey).toMatch(/^sha256\/[a-f0-9]{2}\/[a-f0-9]{64}$/);

    const runRoot = join(runtimeDir, run.id);
    expect(await readFile(join(runRoot, 'workspace', 'project', 'README.md'), 'utf8')).toBe(
      '# Apollo\n',
    );
    expect(
      await readFile(join(runRoot, 'home', 'agent', 'skills', 'demo', 'SKILL.md'), 'utf8'),
    ).toBe('# Skill\n');
    const mcp = JSON.parse(await readFile(join(runRoot, 'home', 'agent', 'mcp.json'), 'utf8'));
    expect(mcp).toEqual({
      mcpServers: {
        org: { command: 'org' },
        personal: { command: 'personal' },
      },
    });

    const artifactId = outcome.artifact.id as string;
    const runArtifacts = await app.inject({
      method: 'GET',
      url: `/v1/runs/${run.id}/artifacts`,
    });
    expect(runArtifacts.statusCode).toBe(200);
    expect(runArtifacts.json().artifacts).toHaveLength(1);

    const artifactResponse = await app.inject({
      method: 'GET',
      url: `/v1/artifacts/${artifactId}`,
    });
    expect(artifactResponse.statusCode).toBe(200);
    expect(artifactResponse.json().artifact.manifest.artifacts[0].path).toBe('/out/result.md');

    const downloadResponse = await app.inject({
      method: 'GET',
      url: `/v1/artifacts/${artifactId}/files?path=${encodeURIComponent('/out/result.md')}`,
    });
    expect(downloadResponse.statusCode).toBe(200);
    expect(downloadResponse.headers['content-type']).toContain('text/markdown');
    expect(downloadResponse.body).toContain('# Fake Harness Result');
    expect(downloadResponse.body).toContain('Implement the requested feature');

    const storedBytes = await harness.artifactStorage.read(
      outcome.artifact.files[0].storageKey as string,
    );
    expect(Buffer.from(storedBytes ?? []).toString('utf8')).toBe(downloadResponse.body);

    const rerun = await app.inject({
      method: 'POST',
      url: `/v1/runs/${run.id}/execute`,
      payload: { message: 'again' },
    });
    expect(rerun.statusCode).toBe(409);
    expect(rerun.json().error.code).toBe('RUN_STATE_ERROR');

    const closeSession = await app.inject({
      method: 'PATCH',
      url: `/v1/sessions/${sessionId}`,
      payload: { status: 'closed' },
    });
    expect(closeSession.statusCode).toBe(200);
    expect(closeSession.json().session.status).toBe('closed');
  });

  it('routes project-less artifacts to the employee and reports validation/conflict failures', async () => {
    const harness = await createHarness();
    const { app } = harness;

    const invalid = await app.inject({
      method: 'POST',
      url: '/v1/employees',
      payload: { tenantId: '', name: '' },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe('VALIDATION_ERROR');

    const missing = await app.inject({ method: 'GET', url: '/v1/employees/emp_missing' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json().error.code).toBe('NOT_FOUND');

    const missingEmployeeSession = await app.inject({
      method: 'POST',
      url: '/v1/sessions',
      payload: { tenantId: 'tenant_1', employeeId: 'emp_missing' },
    });
    expect(missingEmployeeSession.statusCode).toBe(404);
    expect(missingEmployeeSession.json().error.code).toBe('NOT_FOUND');

    const employee = await app.inject({
      method: 'POST',
      url: '/v1/employees',
      payload: { tenantId: 'tenant_1', name: 'Grace Hopper' },
    });
    const employeeId = employee.json().employee.id as string;

    const missingProjectSession = await app.inject({
      method: 'POST',
      url: '/v1/sessions',
      payload: { tenantId: 'tenant_1', employeeId, projectId: 'prj_missing' },
    });
    expect(missingProjectSession.statusCode).toBe(404);
    expect(missingProjectSession.json().error.code).toBe('NOT_FOUND');

    const simpleTemplate = await app.inject({
      method: 'POST',
      url: '/v1/workspace-templates',
      payload: {
        tenantId: 'tenant_1',
        name: 'employee-draft',
        template: {
          apiVersion: 'fabric/v1',
          kind: 'WorkspaceTemplate',
          metadata: { name: 'employee-draft' },
          spec: {
            mounts: [
              {
                id: 'output',
                source: 'run:${run.id}/out',
                target: '/out',
                mode: 'rw',
                strategy: 'replace',
                priority: 1_000,
              },
            ],
          },
        },
      },
    });
    expect(simpleTemplate.statusCode).toBe(201);
    const simpleTemplateId = simpleTemplate.json().template.id as string;

    const session = await app.inject({
      method: 'POST',
      url: '/v1/sessions',
      payload: { tenantId: 'tenant_1', employeeId, title: 'Employee draft' },
    });
    expect(session.statusCode).toBe(201);
    const sessionId = session.json().session.id as string;

    const run = await app.inject({
      method: 'POST',
      url: '/v1/runs',
      payload: { sessionId, templateId: simpleTemplateId },
    });
    expect(run.statusCode).toBe(201);
    const runId = run.json().run.id as string;

    const executed = await app.inject({
      method: 'POST',
      url: `/v1/runs/${runId}/execute`,
      payload: { message: 'produce a draft' },
    });
    expect(executed.statusCode).toBe(200);
    expect(executed.json().artifact.manifest.artifacts[0].route).toEqual({
      scope: 'employee',
      employeeId,
    });

    const failedRun = await app.inject({
      method: 'POST',
      url: '/v1/runs',
      payload: { sessionId, templateId: simpleTemplateId },
    });
    const failedRunId = failedRun.json().run.id as string;
    const failed = await app.inject({
      method: 'POST',
      url: `/v1/runs/${failedRunId}/execute`,
      payload: { message: '[fail] simulated' },
    });
    expect(failed.statusCode).toBe(200);
    expect(failed.json().run.status).toBe('failed');
    expect(failed.json().artifact.manifest.artifacts).toEqual([]);

    const project = await app.inject({
      method: 'POST',
      url: '/v1/projects',
      payload: { tenantId: 'tenant_1', name: 'Missing Space' },
    });
    const projectId = project.json().project.id as string;
    const conflictTemplate = await app.inject({
      method: 'POST',
      url: '/v1/workspace-templates',
      payload: {
        tenantId: 'tenant_1',
        name: 'requires-project-space',
        template: {
          apiVersion: 'fabric/v1',
          kind: 'WorkspaceTemplate',
          metadata: { name: 'requires-project-space' },
          spec: {
            mounts: [
              {
                id: 'project',
                source: 'project:${project.id}',
                target: '/workspace/project',
                mode: 'rw',
                strategy: 'replace',
                priority: 100,
              },
            ],
          },
        },
      },
    });
    const conflictTemplateId = conflictTemplate.json().template.id as string;
    const projectSession = await app.inject({
      method: 'POST',
      url: '/v1/sessions',
      payload: { tenantId: 'tenant_1', employeeId, projectId },
    });
    const conflictRun = await app.inject({
      method: 'POST',
      url: '/v1/runs',
      payload: { sessionId: projectSession.json().session.id, templateId: conflictTemplateId },
    });
    expect(conflictRun.statusCode).toBe(422);
    expect(conflictRun.json().error.code).toBe('WORKSPACE_CONFLICT');
    expect(conflictRun.json().plan.valid).toBe(false);
    expect(conflictRun.json().plan.conflicts[0].code).toBe('UNRESOLVED_SOURCE');
  });
});
