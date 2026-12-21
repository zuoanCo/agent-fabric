import type {
  ResolveWorkspaceRequest,
  SpaceCatalog,
  WorkspaceTemplate,
} from '@agent-fabric/protocol';
import { describe, expect, it } from 'vitest';
import { explainPath, interpolateSource, resolveWorkspace } from '../src/index.js';

const sha = (char: string) => `sha256:${char.repeat(64)}`;

function createCatalog(): SpaceCatalog {
  return {
    'project:prj_01': { spaceId: 'prj_01', revision: sha('1'), kind: 'project' },
    'project:prj_02': { spaceId: 'prj_02', revision: sha('2'), kind: 'project' },
    'space:org-skills': { spaceId: 'org-skills', revision: sha('3'), kind: 'org' },
    'employee:emp_01/skills': { spaceId: 'emp_01-skills', revision: sha('4'), kind: 'employee' },
    'space:org-mcp': { spaceId: 'org-mcp', revision: sha('5'), kind: 'org' },
    'employee:emp_01/mcp.json': { spaceId: 'emp_01-mcp', revision: sha('6'), kind: 'employee' },
    'run:run_01/out': { spaceId: 'run_01-out', revision: sha('7'), kind: 'run' },
    'space:home-base': { spaceId: 'home-base', revision: sha('8'), kind: 'org' },
    'space:project-shadow': { spaceId: 'project-shadow', revision: sha('9'), kind: 'project' },
  };
}

function createTemplate(): WorkspaceTemplate {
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
          key: 'skill.name',
        },
        {
          id: 'employee-skills',
          when: [{ field: 'employee.id', op: 'exists' }],
          source: 'employee:${employee.id}/skills',
          target: '/home/agent/skills',
          mode: 'ro',
          strategy: 'set',
          priority: 300,
          key: 'skill.name',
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
          when: [{ field: 'employee.id', op: 'exists' }],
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
          priority: 1000,
        },
      ],
    },
  };
}

function createRequest(overrides: Partial<ResolveWorkspaceRequest> = {}): ResolveWorkspaceRequest {
  return {
    template: createTemplate(),
    context: {
      project: { id: 'prj_01' },
      employee: { id: 'emp_01', role: 'engineer' },
      session: { id: 'ses_01' },
      run: { id: 'run_01' },
    },
    catalog: createCatalog(),
    ...overrides,
  };
}

describe('resolveWorkspace', () => {
  it('produces the same digest and plan id for identical input', () => {
    const first = resolveWorkspace(createRequest());
    const second = resolveWorkspace(createRequest());

    expect(first.valid).toBe(true);
    expect(first.conflicts).toEqual([]);
    expect(first.digest).toMatch(/^sha256:[a-f0-9]{64}$/);
    expect(first.planId).toMatch(/^wsp_[a-f0-9]{16}$/);
    expect(second.digest).toBe(first.digest);
    expect(second.planId).toBe(first.planId);
    expect(first.mounts.map((mount) => mount.target)).toEqual([
      '/home/agent/mcp.json',
      '/home/agent/skills',
      '/out',
      '/workspace/project',
    ]);
  });

  it('merges set and json_merge layers in ascending priority order', () => {
    const plan = resolveWorkspace(createRequest());

    const skills = plan.mounts.find((mount) => mount.target === '/home/agent/skills');
    expect(skills?.sources.map((source) => source.ruleId)).toEqual([
      'org-skills',
      'employee-skills',
    ]);
    expect(skills?.effective.merged).toBe(true);
    expect(skills?.effective.topRuleId).toBe('employee-skills');

    const mcp = plan.mounts.find((mount) => mount.target === '/home/agent/mcp.json');
    expect(mcp?.sources.map((source) => source.ruleId)).toEqual(['org-mcp', 'employee-mcp']);
    expect(mcp?.effective.merged).toBe(true);
    expect(mcp?.effective.strategy).toBe('json_merge');
  });

  it('skips conditional mounts and changes the plan when project is absent', () => {
    const withProject = resolveWorkspace(createRequest());
    const withoutProject = resolveWorkspace(
      createRequest({
        context: {
          employee: { id: 'emp_01', role: 'engineer' },
          run: { id: 'run_01' },
        },
      }),
    );

    expect(withoutProject.valid).toBe(true);
    expect(withoutProject.mounts.map((mount) => mount.target)).toEqual([
      '/home/agent/mcp.json',
      '/home/agent/skills',
      '/out',
    ]);
    expect(withoutProject.digest).not.toBe(withProject.digest);
  });

  it('lets a higher-priority overlay rule win and emits a shadow warning', () => {
    const template: WorkspaceTemplate = {
      apiVersion: 'fabric/v1',
      kind: 'WorkspaceTemplate',
      metadata: { name: 'overlay-test' },
      spec: {
        mounts: [
          {
            id: 'low',
            source: 'space:org-skills',
            target: '/workspace/project',
            mode: 'ro',
            strategy: 'overlay',
            priority: 100,
          },
          {
            id: 'high',
            source: 'project:prj_01',
            target: '/workspace/project',
            mode: 'rw',
            strategy: 'overlay',
            priority: 200,
          },
        ],
      },
    };
    const plan = resolveWorkspace(createRequest({ template }));

    expect(plan.valid).toBe(true);
    expect(plan.mounts[0]?.sources.map((source) => source.ruleId)).toEqual(['low', 'high']);
    expect(plan.mounts[0]?.effective).toMatchObject({
      merged: false,
      topRuleId: 'high',
      mode: 'rw',
    });
    expect(plan.warnings[0]).toContain('shadows 1 lower-priority source');
  });

  it('detects ambiguous priorities, strategy mismatches, and error/isolate misuse', () => {
    const base = {
      source: 'space:org-skills',
      mode: 'ro' as const,
    };
    const template: WorkspaceTemplate = {
      apiVersion: 'fabric/v1',
      kind: 'WorkspaceTemplate',
      metadata: { name: 'conflicts' },
      spec: {
        mounts: [
          {
            ...base,
            id: 'a1',
            target: '/a',
            strategy: 'overlay',
            priority: 10,
          },
          {
            ...base,
            id: 'a2',
            target: '/a',
            strategy: 'overlay',
            priority: 10,
          },
          {
            ...base,
            id: 'b1',
            target: '/b',
            strategy: 'overlay',
            priority: 10,
          },
          {
            ...base,
            id: 'b2',
            target: '/b',
            strategy: 'append',
            priority: 20,
          },
          {
            ...base,
            id: 'c1',
            target: '/c',
            strategy: 'error',
            priority: 10,
          },
          {
            ...base,
            id: 'c2',
            target: '/c',
            strategy: 'error',
            priority: 20,
          },
          {
            ...base,
            id: 'd1',
            target: '/d',
            strategy: 'isolate',
            priority: 10,
          },
          {
            ...base,
            id: 'd2',
            target: '/d',
            strategy: 'isolate',
            priority: 20,
          },
        ],
      },
    };

    const plan = resolveWorkspace(createRequest({ template }));
    expect(plan.valid).toBe(false);
    const codes = new Set(plan.conflicts.map((conflict) => conflict.code));
    expect(codes.has('AMBIGUOUS_PRIORITY')).toBe(true);
    expect(codes.has('STRATEGY_MISMATCH')).toBe(true);
    expect(codes.has('ERROR_STRATEGY_MULTIPLE')).toBe(true);
    expect(codes.has('ISOLATE_MULTIPLE')).toBe(true);
  });

  it('reports unresolved variables, unresolved sources, and duplicate ids', () => {
    const template: WorkspaceTemplate = {
      apiVersion: 'fabric/v1',
      kind: 'WorkspaceTemplate',
      metadata: { name: 'invalid' },
      spec: {
        mounts: [
          {
            id: 'missing-variable',
            source: 'project:${project.id}',
            target: '/workspace/project',
            mode: 'rw',
            strategy: 'overlay',
            priority: 100,
          },
          {
            id: 'missing-source',
            source: 'space:does-not-exist',
            target: '/workspace/unknown',
            mode: 'ro',
            strategy: 'overlay',
            priority: 100,
          },
          {
            id: 'duplicate',
            source: 'space:org-skills',
            target: '/dup-a',
            mode: 'ro',
            strategy: 'overlay',
            priority: 100,
          },
          {
            id: 'duplicate',
            source: 'space:org-skills',
            target: '/dup-b',
            mode: 'ro',
            strategy: 'overlay',
            priority: 100,
          },
        ],
      },
    };

    const plan = resolveWorkspace(
      createRequest({ template, context: { employee: { id: 'emp_01' } } }),
    );
    const codes = plan.conflicts.map((conflict) => conflict.code);
    expect(codes).toContain('UNRESOLVED_VARIABLE');
    expect(codes).toContain('UNRESOLVED_SOURCE');
    expect(codes).toContain('DUPLICATE_RULE_ID');
  });
});

describe('explainPath', () => {
  it('selects the most specific mount and explains a merged chain', () => {
    const template = createTemplate();
    template.spec.mounts.push({
      id: 'home-base',
      source: 'space:home-base',
      target: '/home/agent',
      mode: 'ro',
      strategy: 'overlay',
      priority: 10,
    });
    const plan = resolveWorkspace(createRequest({ template }));

    const skills = explainPath(plan, '/home/agent/skills/my-skill/SKILL.md');
    expect(skills.matched).toBe(true);
    expect(skills.primaryTarget).toBe('/home/agent/skills');
    expect(skills.mounts).toHaveLength(2);
    expect(skills.reason).toContain("Merged from 2 sources using strategy 'set'");

    const output = explainPath(plan, '/out/report.pdf');
    expect(output.primaryTarget).toBe('/out');
    expect(output.reason).toContain("Single source 'run:run_01/out'");
  });

  it('returns a stable miss for unmatched or invalid paths', () => {
    const plan = resolveWorkspace(createRequest());

    expect(explainPath(plan, '/unknown/file.txt')).toMatchObject({
      matched: false,
      reason: 'No mount covers this path',
    });
    expect(explainPath(plan, '/workspace/../etc/passwd')).toMatchObject({
      matched: false,
      reason: 'Path is not a normalized absolute target path',
    });
  });
});

describe('interpolateSource', () => {
  it('reports the first missing variable without executing expressions', () => {
    expect(interpolateSource('project:${project.id}', { project: { id: 'prj_01' } })).toEqual({
      ok: true,
      value: 'project:prj_01',
    });
    expect(interpolateSource('project:${project.id}', {})).toEqual({
      ok: false,
      missingVariable: 'project.id',
    });
  });
});
