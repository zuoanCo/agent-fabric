import {
  type ArtifactStoragePort,
  ControlPlaneError,
  type ControlPlaneService,
  WorkspaceConflictError,
} from '@agent-fabric/control-plane';
import { resolveWorkspaceRequestSchema, type WorkspacePlan } from '@agent-fabric/protocol';
import { explainPath, resolveWorkspace } from '@agent-fabric/workspace-resolver';
import Fastify, { type FastifyInstance } from 'fastify';
import { PlanStore } from './plan-store.js';
import { registerControlPlaneRoutes } from './routes/control-plane.js';

export interface CreateAppOptions {
  planStore?: PlanStore;
  logger?: boolean;
  controlPlane?: ControlPlaneService;
  artifactStorage?: ArtifactStoragePort;
}

interface PlanParams {
  planId: string;
}

interface ExplainQuery {
  path?: string;
}

export function createApp(options: CreateAppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false });
  const plans = options.planStore ?? new PlanStore();

  if (options.controlPlane && !options.artifactStorage) {
    throw new Error('artifactStorage is required when controlPlane routes are enabled');
  }

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ControlPlaneError) {
      const payload: {
        error: { code: string; message: string; details?: unknown };
        plan?: WorkspacePlan;
      } = {
        error: {
          code: error.code,
          message: error.message,
          ...(error.details !== undefined ? { details: error.details } : {}),
        },
      };
      if (error instanceof WorkspaceConflictError) {
        payload.plan = error.plan;
      }
      return reply.status(error.statusCode).send(payload);
    }

    app.log.error(error);
    return reply.status(500).send({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Unexpected server error',
      },
    });
  });

  app.setNotFoundHandler((_request, reply) => {
    return reply.status(404).send({
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Route was not found',
      },
    });
  });

  app.get('/healthz', async () => ({ status: 'ok' }));
  app.get('/readyz', async () => ({ status: 'ready' }));

  app.post('/v1/workspace-plans:resolve', async (request, reply) => {
    const parsed = resolveWorkspaceRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.status(400).send({
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Invalid resolve request',
          issues: parsed.error.issues,
        },
      });
    }

    const plan: WorkspacePlan = resolveWorkspace(parsed.data);
    plans.set(plan);

    if (!plan.valid) {
      return reply.status(422).send({
        error: {
          code: 'WORKSPACE_CONFLICT',
          message: 'Workspace plan has unresolved conflicts',
        },
        plan,
      });
    }

    return reply.status(200).send({ plan });
  });

  app.get<{ Params: PlanParams }>('/v1/workspace-plans/:planId', async (request, reply) => {
    const plan = plans.get(request.params.planId);
    if (!plan) {
      return reply.status(404).send({
        error: { code: 'PLAN_NOT_FOUND', message: 'Workspace plan was not found' },
      });
    }

    return reply.status(200).send({ plan });
  });

  app.get<{ Params: PlanParams; Querystring: ExplainQuery }>(
    '/v1/workspace-plans/:planId/explain',
    async (request, reply) => {
      const { path } = request.query;
      if (!path) {
        return reply.status(400).send({
          error: { code: 'PATH_REQUIRED', message: 'Query parameter path is required' },
        });
      }

      const plan = plans.get(request.params.planId);
      if (!plan) {
        return reply.status(404).send({
          error: { code: 'PLAN_NOT_FOUND', message: 'Workspace plan was not found' },
        });
      }

      return reply.status(200).send({ explanation: explainPath(plan, path) });
    },
  );

  if (options.controlPlane && options.artifactStorage) {
    registerControlPlaneRoutes(app, {
      service: options.controlPlane,
      artifactStorage: options.artifactStorage,
    });
  }

  return app;
}
