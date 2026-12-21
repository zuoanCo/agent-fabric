import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  ArtifactCollectionInput,
  HarnessExecutionInput,
  MaterializeWorkspaceInput,
  RunRecord,
  WorkspacePlan,
} from '@agent-fabric/control-plane';
import { afterEach, describe, expect, it } from 'vitest';
import {
  FakeHarnessExecutor,
  LocalArtifactCollector,
  LocalArtifactStore,
  LocalWorkspaceMaterializer,
} from '../src/index.js';

const digestA = `sha256:${'a'.repeat(64)}` as const;
const digestB = `sha256:${'b'.repeat(64)}` as const;
const digestC = `sha256:${'c'.repeat(64)}` as const;
const digestD = `sha256:${'d'.repeat(64)}` as const;
const digestE = `sha256:${'e'.repeat(64)}` as const;
const now = '2026-12-21T00:00:00.000Z';

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    await cleanups.pop()?.();
  }
});

function planWithMounts(): WorkspacePlan {
  return {
    apiVersion: 'fabric.workspace/v1',
    planId: `wsp_${'a'.repeat(16)}`,
    digest: `sha256:${'f'.repeat(64)}`,
    valid: true,
    contextDigest: digestA,
    templateName: 'local-runtime-test',
    mounts: [
      {
        target: '/home/agent/config.json',
        strategy: 'json_merge',
        mode: 'rw',
        priority: 100,
        sources: [
          {
            ruleId: 'config-a',
            source: 'org:config',
            revision: digestA,
            priority: 100,
            mode: 'ro',
            strategy: 'json_merge',
          },
          {
            ruleId: 'config-b',
            source: 'employee:config',
            revision: digestB,
            priority: 200,
            mode: 'ro',
            strategy: 'json_merge',
          },
        ],
        effective: {
          strategy: 'json_merge',
          mode: 'rw',
          merged: true,
          topRuleId: 'config-b',
          topSource: 'employee:config',
          topRevision: digestB,
        },
      },
      {
        target: '/home/agent/notes.txt',
        strategy: 'append',
        mode: 'rw',
        priority: 100,
        sources: [
          {
            ruleId: 'notes-a',
            source: 'org:notes',
            revision: digestC,
            priority: 100,
            mode: 'ro',
            strategy: 'append',
          },
          {
            ruleId: 'notes-b',
            source: 'employee:notes',
            revision: digestD,
            priority: 200,
            mode: 'ro',
            strategy: 'append',
          },
        ],
        effective: {
          strategy: 'append',
          mode: 'rw',
          merged: true,
          topRuleId: 'notes-b',
          topSource: 'employee:notes',
          topRevision: digestD,
        },
      },
      {
        target: '/workspace/project',
        strategy: 'overlay',
        mode: 'rw',
        priority: 100,
        sources: [
          {
            ruleId: 'project-base',
            source: 'project:base',
            revision: digestA,
            priority: 100,
            mode: 'rw',
            strategy: 'overlay',
          },
          {
            ruleId: 'project-overlay',
            source: 'project:overlay',
            revision: digestB,
            priority: 200,
            mode: 'rw',
            strategy: 'overlay',
          },
        ],
        effective: {
          strategy: 'overlay',
          mode: 'rw',
          merged: false,
          topRuleId: 'project-overlay',
          topSource: 'project:overlay',
          topRevision: digestB,
        },
      },
      {
        target: '/out',
        strategy: 'replace',
        mode: 'rw',
        priority: 1_000,
        sources: [
          {
            ruleId: 'output',
            source: 'run:run_1/out',
            revision: digestE,
            priority: 1_000,
            mode: 'rw',
            strategy: 'replace',
          },
        ],
        effective: {
          strategy: 'replace',
          mode: 'rw',
          merged: false,
          topRuleId: 'output',
          topSource: 'run:run_1/out',
          topRevision: digestE,
        },
      },
    ],
    conflicts: [],
    warnings: [],
  };
}

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), 'agent-fabric-local-'));
  cleanups.push(async () => {
    await rm(root, { recursive: true, force: true });
  });
  return root;
}

describe('LocalWorkspaceMaterializer', () => {
  it('materializes overlay, json_merge, and append mounts then cleans up', async () => {
    const root = await tempRoot();
    const base = join(root, 'base');
    const overlay = join(root, 'overlay');
    const configA = join(root, 'config-a');
    const configB = join(root, 'config-b');
    const notesA = join(root, 'notes-a');
    const notesB = join(root, 'notes-b');
    for (const directory of [base, overlay, configA, configB, notesA, notesB]) {
      await mkdir(directory, { recursive: true });
    }

    await writeFile(join(base, 'shared.txt'), 'base');
    await writeFile(join(base, 'only-base.txt'), 'base-only');
    await writeFile(join(overlay, 'shared.txt'), 'overlay');
    await writeFile(join(overlay, 'new.txt'), 'new');
    await writeFile(join(configA, 'config.json'), JSON.stringify({ alpha: 1, nested: { a: 1 } }));
    await writeFile(join(configB, 'config.json'), JSON.stringify({ beta: 2, nested: { b: 2 } }));
    await writeFile(join(notesA, 'notes.txt'), 'first\n');
    await writeFile(join(notesB, 'notes.txt'), 'second\n');

    const materializer = new LocalWorkspaceMaterializer();
    const input: MaterializeWorkspaceInput = {
      runId: 'run_1',
      plan: planWithMounts(),
      baseDir: join(root, 'runs'),
      contentRoots: {
        'project:base': base,
        'project:overlay': overlay,
        'org:config': configA,
        'employee:config': configB,
        'org:notes': notesA,
        'employee:notes': notesB,
      },
    };

    const workspace = await materializer.materialize(input);
    expect(await readFile(join(workspace.workspaceDir, 'project', 'shared.txt'), 'utf8')).toBe(
      'overlay',
    );
    expect(await readFile(join(workspace.workspaceDir, 'project', 'only-base.txt'), 'utf8')).toBe(
      'base-only',
    );
    expect(await readFile(join(workspace.workspaceDir, 'project', 'new.txt'), 'utf8')).toBe('new');

    const merged = JSON.parse(
      await readFile(join(workspace.homeDir, 'config.json'), 'utf8'),
    ) as Record<string, unknown>;
    expect(merged).toEqual({ alpha: 1, beta: 2, nested: { a: 1, b: 2 } });
    expect(await readFile(join(workspace.homeDir, 'notes.txt'), 'utf8')).toBe('first\nsecond\n');

    await materializer.dispose(workspace);
    await expect(readFile(join(workspace.runRoot, 'out', 'placeholder'))).rejects.toThrow();
  });

  it('rejects unsafe run ids before creating a run directory', async () => {
    const root = await tempRoot();
    const materializer = new LocalWorkspaceMaterializer();
    await expect(
      materializer.materialize({
        runId: '../escape',
        plan: planWithMounts(),
        baseDir: join(root, 'runs'),
        contentRoots: {},
      }),
    ).rejects.toThrow(/Unsupported run id/);
  });

  it('rejects symlinked source roots', async () => {
    const root = await tempRoot();
    const real = join(root, 'real');
    const link = join(root, 'link');
    await mkdir(real, { recursive: true });
    try {
      const { symlink } = await import('node:fs/promises');
      await symlink(real, link, 'dir');
    } catch {
      return;
    }

    const materializer = new LocalWorkspaceMaterializer();
    await expect(
      materializer.materialize({
        runId: 'run_symlink',
        plan: planWithMounts(),
        baseDir: join(root, 'runs'),
        contentRoots: {
          'project:base': link,
          'project:overlay': real,
          'org:config': real,
          'employee:config': real,
          'org:notes': real,
          'employee:notes': real,
        },
      }),
    ).rejects.toThrow(/Symbolic links are not allowed/);
  });
});

describe('LocalArtifactCollector and LocalArtifactStore', () => {
  it('stores content-addressed bytes and returns a validated manifest', async () => {
    const root = await tempRoot();
    const outputDir = join(root, 'out');
    await mkdir(join(outputDir, 'nested'), { recursive: true });
    await writeFile(join(outputDir, 'result.md'), '# Result\n', 'utf8');
    await writeFile(join(outputDir, 'nested', 'data.csv'), 'a,b\n1,2\n', 'utf8');

    const store = new LocalArtifactStore(join(root, 'store'));
    const collector = new LocalArtifactCollector(store);
    const run: RunRecord = {
      id: 'run_1',
      tenantId: 'tenant_1',
      sessionId: 'ses_1',
      employeeId: 'emp_1',
      projectId: 'prj_1',
      templateId: 'wst_1',
      workspacePlan: planWithMounts(),
      status: 'running',
      createdAt: now,
    };
    const input: ArtifactCollectionInput = {
      run,
      plan: planWithMounts(),
      workspace: {
        runRoot: root,
        workspaceDir: join(root, 'workspace'),
        homeDir: join(root, 'home'),
        outputDir,
      },
    };

    const collected = await collector.collect(input);
    expect(collected.manifest.artifacts.map((artifact) => artifact.path)).toEqual([
      '/out/nested/data.csv',
      '/out/result.md',
    ]);
    expect(collected.manifest.artifacts[0]).toMatchObject({
      kind: 'dataset',
      mediaType: 'text/csv',
      route: { scope: 'project', projectId: 'prj_1' },
    });
    expect(collected.files).toHaveLength(2);
    const resultRef = collected.files.find((file) => file.path === '/out/result.md');
    expect(resultRef).toBeDefined();
    const stored = await store.read(resultRef?.storageKey ?? '');
    expect(Buffer.from(stored ?? []).toString('utf8')).toBe('# Result\n');
  });

  it('returns an empty manifest when the output directory is missing', async () => {
    const root = await tempRoot();
    const store = new LocalArtifactStore(join(root, 'store'));
    const collector = new LocalArtifactCollector(store);
    const plan = planWithMounts();
    const run: RunRecord = {
      id: 'run_empty',
      tenantId: 'tenant_1',
      sessionId: 'ses_1',
      employeeId: 'emp_1',
      projectId: null,
      templateId: 'wst_1',
      workspacePlan: plan,
      status: 'running',
      createdAt: now,
    };

    const collected = await collector.collect({
      run,
      plan,
      workspace: {
        runRoot: root,
        workspaceDir: join(root, 'workspace'),
        homeDir: join(root, 'home'),
        outputDir: join(root, 'missing-out'),
      },
    });
    expect(collected.manifest.artifacts).toEqual([]);
    expect(collected.files).toEqual([]);
  });
});

describe('FakeHarnessExecutor', () => {
  it('writes a deterministic result and simulates failures', async () => {
    const root = await tempRoot();
    const outputDir = join(root, 'out');
    await mkdir(outputDir, { recursive: true });
    const plan = planWithMounts();
    const run: RunRecord = {
      id: 'run_1',
      tenantId: 'tenant_1',
      sessionId: 'ses_1',
      employeeId: 'emp_1',
      projectId: null,
      templateId: 'wst_1',
      workspacePlan: plan,
      status: 'running',
      createdAt: now,
    };
    const input: HarnessExecutionInput = {
      run,
      plan,
      message: 'build it',
      workspace: {
        runRoot: root,
        workspaceDir: join(root, 'workspace'),
        homeDir: join(root, 'home'),
        outputDir,
      },
    };

    const executor = new FakeHarnessExecutor();
    const result = await executor.execute(input);
    expect(result.success).toBe(true);
    expect(await readFile(join(outputDir, 'result.md'), 'utf8')).toContain('- Run: run_1');

    const failed = await executor.execute({ ...input, message: '[fail] please' });
    expect(failed).toMatchObject({ success: false, error: 'Fake Harness simulated a failure' });
  });
});
