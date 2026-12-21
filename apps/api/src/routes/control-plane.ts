import { basename } from 'node:path';
import {
  type ArtifactStoragePort,
  ControlPlaneError,
  type ControlPlaneService,
} from '@agent-fabric/control-plane';
import type { FastifyInstance } from 'fastify';
import { parseInput } from '../http.js';
import {
  addSpaceRevisionBodySchema,
  artifactFileQuerySchema,
  createEmployeeBodySchema,
  createProjectBodySchema,
  createRunBodySchema,
  createSessionBodySchema,
  createSpaceBodySchema,
  createTemplateBodySchema,
  executeRunBodySchema,
  tenantQuerySchema,
  updateEmployeeBodySchema,
  updateProjectBodySchema,
  updateSessionBodySchema,
} from '../schemas.js';

export interface ControlPlaneRouteOptions {
  service: ControlPlaneService;
  artifactStorage: ArtifactStoragePort;
}

interface IdParams {
  employeeId: string;
}

interface ProjectParams {
  projectId: string;
}

interface SpaceParams {
  spaceId: string;
}

interface TemplateParams {
  templateId: string;
}

interface SessionParams {
  sessionId: string;
}

interface RunParams {
  runId: string;
}

interface ArtifactParams {
  artifactId: string;
}

function contentDisposition(path: string): string {
  const original = basename(path);
  const fallback = original.replace(/[^A-Za-z0-9._-]/g, '_') || 'artifact';
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(original)}`;
}

export function registerControlPlaneRoutes(
  app: FastifyInstance,
  options: ControlPlaneRouteOptions,
): void {
  const { service, artifactStorage } = options;

  app.post('/v1/employees', async (request, reply) => {
    const body = parseInput(createEmployeeBodySchema, request.body);
    const employee = await service.createEmployee(body);
    return reply.status(201).send({ employee });
  });

  app.get<{ Querystring: { tenantId?: string } }>('/v1/employees', async (request) => {
    const query = parseInput(tenantQuerySchema, request.query, 'query');
    return { employees: await service.listEmployees(query.tenantId) };
  });

  app.get<{ Params: IdParams }>('/v1/employees/:employeeId', async (request) => {
    return { employee: await service.getEmployee(request.params.employeeId) };
  });

  app.patch<{ Params: IdParams }>('/v1/employees/:employeeId', async (request) => {
    const body = parseInput(updateEmployeeBodySchema, request.body);
    return { employee: await service.updateEmployee(request.params.employeeId, body) };
  });

  app.post('/v1/projects', async (request, reply) => {
    const body = parseInput(createProjectBodySchema, request.body);
    const project = await service.createProject(body);
    return reply.status(201).send({ project });
  });

  app.get<{ Querystring: { tenantId?: string } }>('/v1/projects', async (request) => {
    const query = parseInput(tenantQuerySchema, request.query, 'query');
    return { projects: await service.listProjects(query.tenantId) };
  });

  app.get<{ Params: ProjectParams }>('/v1/projects/:projectId', async (request) => {
    return { project: await service.getProject(request.params.projectId) };
  });

  app.patch<{ Params: ProjectParams }>('/v1/projects/:projectId', async (request) => {
    const body = parseInput(updateProjectBodySchema, request.body);
    return { project: await service.updateProject(request.params.projectId, body) };
  });

  app.post('/v1/spaces', async (request, reply) => {
    const body = parseInput(createSpaceBodySchema, request.body);
    const space = await service.createSpace(body);
    return reply.status(201).send({ space });
  });

  app.get<{ Querystring: { tenantId?: string } }>('/v1/spaces', async (request) => {
    const query = parseInput(tenantQuerySchema, request.query, 'query');
    return { spaces: await service.listSpaces(query.tenantId) };
  });

  app.get<{ Params: SpaceParams }>('/v1/spaces/:spaceId', async (request) => {
    return { space: await service.getSpace(request.params.spaceId) };
  });

  app.post<{ Params: SpaceParams }>('/v1/spaces/:spaceId/revisions', async (request, reply) => {
    const body = parseInput(addSpaceRevisionBodySchema, request.body);
    const revision = await service.addSpaceRevision({
      spaceId: request.params.spaceId,
      ...body,
    });
    return reply.status(201).send({ revision });
  });

  app.get<{ Params: SpaceParams }>('/v1/spaces/:spaceId/revisions', async (request) => {
    return { revisions: await service.listSpaceRevisions(request.params.spaceId) };
  });

  app.post('/v1/workspace-templates', async (request, reply) => {
    const body = parseInput(createTemplateBodySchema, request.body);
    const template = await service.createTemplate(body);
    return reply.status(201).send({ template });
  });

  app.get<{ Querystring: { tenantId?: string } }>('/v1/workspace-templates', async (request) => {
    const query = parseInput(tenantQuerySchema, request.query, 'query');
    return { templates: await service.listTemplates(query.tenantId) };
  });

  app.get<{ Params: TemplateParams }>('/v1/workspace-templates/:templateId', async (request) => {
    return { template: await service.getTemplate(request.params.templateId) };
  });

  app.post('/v1/sessions', async (request, reply) => {
    const body = parseInput(createSessionBodySchema, request.body);
    const session = await service.createSession(body);
    return reply.status(201).send({ session });
  });

  app.get<{ Querystring: { tenantId?: string } }>('/v1/sessions', async (request) => {
    const query = parseInput(tenantQuerySchema, request.query, 'query');
    return { sessions: await service.listSessions(query.tenantId) };
  });

  app.get<{ Params: SessionParams }>('/v1/sessions/:sessionId', async (request) => {
    return { session: await service.getSession(request.params.sessionId) };
  });

  app.patch<{ Params: SessionParams }>('/v1/sessions/:sessionId', async (request) => {
    const body = parseInput(updateSessionBodySchema, request.body);
    return { session: await service.updateSession(request.params.sessionId, body) };
  });

  app.post('/v1/runs', async (request, reply) => {
    const body = parseInput(createRunBodySchema, request.body);
    const run = await service.createRun(body);
    return reply.status(201).send({ run });
  });

  app.get<{ Params: RunParams }>('/v1/runs/:runId', async (request) => {
    return { run: await service.getRun(request.params.runId) };
  });

  app.get<{ Params: SessionParams }>('/v1/sessions/:sessionId/runs', async (request) => {
    return { runs: await service.listRunsBySession(request.params.sessionId) };
  });

  app.post<{ Params: RunParams }>('/v1/runs/:runId/execute', async (request) => {
    const body = parseInput(executeRunBodySchema, request.body ?? {});
    return service.executeRun(request.params.runId, body);
  });

  app.get<{ Params: RunParams }>('/v1/runs/:runId/artifacts', async (request) => {
    return { artifacts: await service.listArtifactsByRun(request.params.runId) };
  });

  app.get<{ Params: ArtifactParams }>('/v1/artifacts/:artifactId', async (request) => {
    return { artifact: await service.getArtifact(request.params.artifactId) };
  });

  app.get<{ Params: ArtifactParams; Querystring: { path?: string } }>(
    '/v1/artifacts/:artifactId/files',
    async (request, reply) => {
      const query = parseInput(artifactFileQuerySchema, request.query, 'query');
      const artifact = await service.getArtifact(request.params.artifactId);
      const entry = artifact.manifest.artifacts.find((candidate) => candidate.path === query.path);
      if (!entry) {
        throw new ControlPlaneError(
          'ARTIFACT_FILE_NOT_FOUND',
          `Artifact file '${query.path}' was not found in artifact '${artifact.id}'`,
          404,
        );
      }

      const file = artifact.files.find((candidate) => candidate.path === entry.path);
      if (!file) {
        throw new ControlPlaneError(
          'ARTIFACT_CONTENT_NOT_FOUND',
          `No stored content reference exists for '${entry.path}'`,
          404,
        );
      }

      const bytes = await artifactStorage.read(file.storageKey);
      if (!bytes) {
        throw new ControlPlaneError(
          'ARTIFACT_CONTENT_NOT_FOUND',
          `Stored content for '${entry.path}' is unavailable`,
          404,
        );
      }

      return reply
        .header('content-type', entry.mediaType)
        .header('content-length', String(bytes.byteLength))
        .header('content-disposition', contentDisposition(entry.path))
        .send(Buffer.from(bytes));
    },
  );
}
