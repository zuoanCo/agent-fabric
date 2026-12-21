import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const example = JSON.parse(
  readFileSync(new URL('../../../examples/resolve-request.json', import.meta.url), 'utf8'),
);

describe('Agent Fabric API', () => {
  it('responds to health checks', async () => {
    const app = createApp();
    expect((await app.inject({ method: 'GET', url: '/healthz' })).json()).toEqual({
      status: 'ok',
    });
    expect((await app.inject({ method: 'GET', url: '/readyz' })).json()).toEqual({
      status: 'ready',
    });
    await app.close();
  });

  it('resolves, stores, and explains a workspace plan', async () => {
    const app = createApp();

    const resolved = await app.inject({
      method: 'POST',
      url: '/v1/workspace-plans:resolve',
      payload: example,
    });
    expect(resolved.statusCode).toBe(200);
    const body = resolved.json();
    expect(body.plan.valid).toBe(true);
    expect(body.plan.planId).toMatch(/^wsp_[a-f0-9]{16}$/);

    const fetched = await app.inject({
      method: 'GET',
      url: `/v1/workspace-plans/${body.plan.planId}`,
    });
    expect(fetched.statusCode).toBe(200);
    expect(fetched.json().plan.digest).toBe(body.plan.digest);

    const explained = await app.inject({
      method: 'GET',
      url: `/v1/workspace-plans/${body.plan.planId}/explain?path=${encodeURIComponent(
        '/home/agent/skills/demo/SKILL.md',
      )}`,
    });
    expect(explained.statusCode).toBe(200);
    expect(explained.json().explanation).toMatchObject({
      matched: true,
      primaryTarget: '/home/agent/skills',
    });

    await app.close();
  });

  it('returns 422 with a deterministic plan for conflicting mounts', async () => {
    const app = createApp();
    const conflictPayload = structuredClone(example);
    conflictPayload.template.spec.mounts.push({
      id: 'conflicting-project',
      source: 'project:prj_01',
      target: '/workspace/project',
      mode: 'rw',
      strategy: 'overlay',
      priority: 100,
    });

    const response = await app.inject({
      method: 'POST',
      url: '/v1/workspace-plans:resolve',
      payload: conflictPayload,
    });

    expect(response.statusCode).toBe(422);
    expect(response.json().error.code).toBe('WORKSPACE_CONFLICT');
    expect(response.json().plan.valid).toBe(false);
    expect(response.json().plan.conflicts[0].code).toBe('AMBIGUOUS_PRIORITY');
    await app.close();
  });

  it('validates requests and reports missing resources', async () => {
    const app = createApp();

    const invalid = await app.inject({
      method: 'POST',
      url: '/v1/workspace-plans:resolve',
      payload: { template: {} },
    });
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json().error.code).toBe('VALIDATION_ERROR');

    const missingPlan = await app.inject({
      method: 'GET',
      url: '/v1/workspace-plans/wsp_0000000000000000',
    });
    expect(missingPlan.statusCode).toBe(404);

    const resolved = await app.inject({
      method: 'POST',
      url: '/v1/workspace-plans:resolve',
      payload: example,
    });
    const planId = resolved.json().plan.planId;
    const missingPath = await app.inject({
      method: 'GET',
      url: `/v1/workspace-plans/${planId}/explain`,
    });
    expect(missingPath.statusCode).toBe(400);
    expect(missingPath.json().error.code).toBe('PATH_REQUIRED');

    await app.close();
  });
});
