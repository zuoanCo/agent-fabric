import type { WorkspacePlan } from '@agent-fabric/protocol';

export class ControlPlaneError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly details?: unknown;

  constructor(code: string, message: string, statusCode: number, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export class NotFoundError extends ControlPlaneError {
  constructor(resource: string, id: string) {
    super('NOT_FOUND', `${resource} '${id}' was not found`, 404);
  }
}

export class ValidationError extends ControlPlaneError {
  constructor(message: string, details?: unknown) {
    super('VALIDATION_ERROR', message, 400, details);
  }
}

export class ConflictError extends ControlPlaneError {
  constructor(message: string, details?: unknown) {
    super('CONFLICT', message, 409, details);
  }
}

export class WorkspaceConflictError extends ControlPlaneError {
  readonly plan: WorkspacePlan;

  constructor(plan: WorkspacePlan) {
    super('WORKSPACE_CONFLICT', 'Workspace plan has unresolved conflicts', 422, plan.conflicts);
    this.plan = plan;
  }
}

export class RunStateError extends ControlPlaneError {
  constructor(message: string) {
    super('RUN_STATE_ERROR', message, 409);
  }
}

export class RunExecutionError extends ControlPlaneError {
  constructor(runId: string, message: string, cause?: unknown) {
    super('RUN_EXECUTION_FAILED', `Run '${runId}' failed: ${message}`, 500, cause);
  }
}
