import type { HarnessCapabilities } from '@agent-fabric/protocol';
import { describe, expect, it } from 'vitest';
import {
  defineHarnessAdapter,
  missingCapabilities,
  supportsAllCapabilities,
} from '../src/index.js';

const capabilities: HarnessCapabilities = {
  streaming: true,
  resume: false,
  checkpoint: false,
  mcp: true,
  skills: false,
  subagents: false,
  approvals: true,
  fileEvents: true,
  usage: true,
  artifactEvents: false,
};

describe('adapter capability helpers', () => {
  it('reports missing capabilities without surprising boolean behavior', () => {
    expect(missingCapabilities(capabilities, ['streaming', 'mcp', 'checkpoint'])).toEqual([
      'checkpoint',
    ]);
    expect(supportsAllCapabilities(capabilities, ['streaming', 'mcp'])).toBe(true);
  });

  it('preserves adapter identity through defineHarnessAdapter', () => {
    const adapter = defineHarnessAdapter({
      descriptor: {
        id: 'example',
        version: '0.1.0',
        protocols: ['stdio'],
        capabilities,
      },
      async prepare() {
        return { command: 'example', args: [], env: {}, mounts: [], configFiles: [] };
      },
      async start() {
        return { id: 'handle_1', instanceId: 'instance_1' };
      },
      async *events() {
        yield { type: 'run.completed' };
      },
      async cancel() {},
      async collect() {
        return {
          apiVersion: 'fabric.artifact/v1',
          runId: 'run_1',
          sessionId: 'session_1',
          employeeId: 'employee_1',
          projectId: null,
          artifacts: [],
          external: [],
        };
      },
      async dispose() {},
    });
    expect(adapter.descriptor.id).toBe('example');
  });
});
