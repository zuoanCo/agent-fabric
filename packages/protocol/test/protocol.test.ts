import { describe, expect, it } from 'vitest';
import {
  artifactManifestSchema,
  canonicalJson,
  digestJson,
  eventEnvelopeSchema,
  mountRuleSchema,
  resolveWorkspaceRequestSchema,
  runSpecSchema,
  workspacePlanSchema,
  workspaceTemplateSchema,
} from '../src/index.js';

const sha = (char: string) => `sha256:${char.repeat(64)}`;

describe('canonicalJson and digestJson', () => {
  it('sorts object keys recursively and omits undefined fields', () => {
    const value = { b: 1, a: { z: true, y: undefined, x: [3, { d: 4, c: 5 }] } };
    expect(canonicalJson(value)).toBe('{"a":{"x":[3,{"c":5,"d":4}],"z":true},"b":1}');
    expect(digestJson(value)).toBe(digestJson({ a: { z: true, x: [3, { c: 5, d: 4 }] }, b: 1 }));
  });

  it('rejects circular references and non-finite numbers', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => canonicalJson(circular)).toThrow(/circular/);
    expect(() => canonicalJson({ n: Number.NaN })).toThrow(/non-finite/);
  });
});

describe('workspace contracts', () => {
  it('accepts a valid template and rejects unsafe target paths', () => {
    const template = {
      apiVersion: 'fabric/v1',
      kind: 'WorkspaceTemplate',
      metadata: { name: 'default' },
      spec: {
        mounts: [
          {
            id: 'project',
            source: 'project:${project.id}',
            target: '/workspace/project',
            mode: 'rw',
            strategy: 'overlay',
            priority: 100,
            when: [{ field: 'project.id', op: 'exists' }],
          },
        ],
      },
    };
    expect(workspaceTemplateSchema.safeParse(template).success).toBe(true);
    expect(
      mountRuleSchema.safeParse({ ...template.spec.mounts[0], target: '/workspace/../etc' })
        .success,
    ).toBe(false);
    expect(
      mountRuleSchema.safeParse({ ...template.spec.mounts[0], target: '/workspace//project' })
        .success,
    ).toBe(false);
  });

  it('requires a value for non-exists predicates', () => {
    const result = mountRuleSchema.safeParse({
      id: 'bad',
      source: 'space:x',
      target: '/workspace/x',
      mode: 'ro',
      strategy: 'overlay',
      priority: 1,
      when: [{ field: 'project.id', op: 'eq' }],
    });
    expect(result.success).toBe(false);
  });

  it('accepts a complete resolve request and plan', () => {
    const request = resolveWorkspaceRequestSchema.parse({
      template: {
        apiVersion: 'fabric/v1',
        kind: 'WorkspaceTemplate',
        metadata: { name: 'default' },
        spec: {
          mounts: [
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
      },
      context: { run: { id: 'run_01' } },
      catalog: {
        'run:run_01/out': { spaceId: 'run_01', revision: sha('a'), kind: 'run' },
      },
    });
    expect(request.context.run).toEqual({ id: 'run_01' });

    const plan = workspacePlanSchema.parse({
      apiVersion: 'fabric.workspace/v1',
      planId: `wsp_${'b'.repeat(16)}`,
      digest: sha('c'),
      valid: true,
      contextDigest: sha('d'),
      templateName: 'default',
      mounts: [],
      conflicts: [],
      warnings: [],
    });
    expect(plan.valid).toBe(true);
  });
});

describe('runtime, artifact, and event contracts', () => {
  it('accepts a complete RunSpec', () => {
    const result = runSpecSchema.safeParse({
      apiVersion: 'fabric.run/v1',
      runId: 'run_01',
      attempt: 1,
      tenantId: 'ten_01',
      lease: { pool: 'pi-1.6-linux-amd64', exclusive: true, ttlSeconds: 3600 },
      harness: {
        adapter: 'pi',
        version: '1.6.x',
        model: { provider: 'model-gateway', name: 'configured-model' },
        capabilities: ['streaming', 'tools', 'mcp'],
      },
      workspace: {
        planDigest: sha('1'),
        materialization: 'overlay',
        root: '/workspace',
        home: '/home/agent',
        output: '/out',
      },
      config: {
        bundleDigest: sha('2'),
        instructionDigests: [sha('3')],
        mcpConfigDigest: sha('4'),
        skillDigests: [sha('5')],
        secretRefs: ['secret:github/pat'],
      },
      tools: { gatewayUrl: 'https://tool-gateway.internal', policyContextDigest: sha('6') },
      io: {
        eventSink: 'nats:run.events',
        checkpointStore: 's3://checkpoints/ten_01/run_01',
        artifactSink: 's3://artifacts/ten_01/run_01',
      },
      limits: { cpu: '2', memory: '4Gi', timeoutSeconds: 1800 },
      identity: { token: 'workload-token', audience: 'harness-runtime' },
    });
    expect(result.success).toBe(true);
  });

  it('accepts an artifact manifest and normalized event', () => {
    const manifest = artifactManifestSchema.safeParse({
      apiVersion: 'fabric.artifact/v1',
      runId: 'run_01',
      sessionId: 'ses_01',
      employeeId: 'emp_01',
      projectId: 'prj_01',
      artifacts: [
        {
          path: '/out/report.pdf',
          digest: sha('7'),
          size: 182344,
          mediaType: 'application/pdf',
          kind: 'deliverable',
          route: { scope: 'project', projectId: 'prj_01' },
          provenance: { sourceRevisions: { project: sha('8') } },
        },
      ],
      external: [],
    });
    expect(manifest.success).toBe(true);

    const event = eventEnvelopeSchema.safeParse({
      apiVersion: 'fabric.event/v1',
      runId: 'run_01',
      attempt: 1,
      seq: 0,
      type: 'run.started',
      payload: { pool: 'pi-1.6-linux-amd64' },
      timestamp: '2026-12-18T00:00:00.000Z',
    });
    expect(event.success).toBe(true);
  });
});
