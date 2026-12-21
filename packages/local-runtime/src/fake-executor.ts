import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
  HarnessExecutionInput,
  HarnessExecutionResult,
  HarnessExecutorPort,
} from '@agent-fabric/control-plane';

export class FakeHarnessExecutor implements HarnessExecutorPort {
  async execute(input: HarnessExecutionInput): Promise<HarnessExecutionResult> {
    if (input.message.includes('[fail]')) {
      return {
        success: false,
        outputText: '',
        summary: 'Fake Harness failed on request',
        error: 'Fake Harness simulated a failure',
      };
    }

    await mkdir(input.workspace.outputDir, { recursive: true });
    const lines = [
      '# Fake Harness Result',
      '',
      `- Run: ${input.run.id}`,
      `- Employee: ${input.run.employeeId}`,
      `- Project: ${input.run.projectId ?? 'none'}`,
      `- Workspace plan: ${input.plan.digest}`,
      `- Message: ${input.message || '(empty)'}`,
      '',
    ];
    const outputText = lines.join('\n');
    await writeFile(join(input.workspace.outputDir, 'result.md'), outputText, 'utf8');

    return {
      success: true,
      outputText,
      summary: `Fake Harness completed run ${input.run.id}`,
    };
  }
}
