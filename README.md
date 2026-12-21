# Agent Fabric

> **A composable harness runtime for multi-tenant cloud agents.**  
> 调用方只准备配置与上下文，Harness 集群按能力租用实例执行，产出物进入可追溯的 Artifact Store。

[![CI](https://github.com/zuoanCo/agent-fabric/actions/workflows/ci.yml/badge.svg)](https://github.com/zuoanCo/agent-fabric/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![CodeQL](https://github.com/zuoanCo/agent-fabric/actions/workflows/codeql.yml/badge.svg)](https://github.com/zuoanCo/agent-fabric/actions/workflows/codeql.yml)
[![Security Policy](https://img.shields.io/badge/security-policy-green)](SECURITY.md)
[![Status: P1](https://img.shields.io/badge/status-P1%20local%20MVP-blue)](docs/roadmap.md)

## Why

Today most Agent Harnesses (Codex, Claude Code, Pi, DSH, ...) are built as local tools plus a session process. Every Agent application has to rebuild sandboxing, workspace preparation, Skill/MCP configuration, tool policy, event streaming, checkpointing, and artifact archival.

Agent Fabric separates those concerns:

- **Control Plane** resolves Employee, Project, Space and Policy into an immutable `WorkspacePlan` and `RunSpec`.
- **Harness Cluster** leases an isolated Harness instance and executes the `RunSpec`. It never reads business databases.
- **Artifact Plane** turns `/out` into versioned, provenance-tracked artifacts.

```text
Client / SDK / CLI
  -> Control Plane
       Employee · Project · Session · Space · Policy
       Workspace Resolver · Run Orchestrator
  -> Harness Cluster
       Lease API · Pool Manager · Scheduler · Adapter Runtime · Sandbox
  -> Workspace / Tool / Artifact / Data Planes
```

## Current status

**P0 — Foundation (completed, CI green)**

**P1 — Local MVP (backend vertical slice implemented, in progress)**

Implemented in this repository:

- `@agent-fabric/protocol`: pure, browser-safe Zod contracts for workspace templates, plans, run specs, leases, artifacts, and events.
- `@agent-fabric/digest`: Node-only canonical JSON SHA-256 helpers.
- `@agent-fabric/adapter-sdk`: Harness Adapter interface and capability helpers.
- `@agent-fabric/workspace-resolver`: deterministic workspace resolution, conflict detection, `explainPath`.
- `@agent-fabric/control-plane`: Employee/Project/Space/Session/Run use cases and dependency-inversion ports.
- `@agent-fabric/storage-postgres`: Drizzle schema, migrations, and PGlite-backed control-plane repository.
- `@agent-fabric/local-runtime`: copy-based workspace materializer, deterministic Fake Harness executor, artifact collector, and content-addressed local artifact store.
- `apps/api`: Fastify composition root exposing control-plane CRUD, Run execution, artifact metadata/download, and workspace-plan APIs.
- Documentation: product design, architecture, roadmap, task breakdown, local MVP guide, and ADR.

The current P1 slice runs Employee/Project/Space -> Session -> Run -> materialize -> execute -> `/out` -> Artifact Manifest -> persisted file -> HTTP download. The remaining P1 work is tracked in [Tasks](docs/tasks.md). See [P1 local MVP](docs/local-mvp.md) for architecture, APIs, environment variables, and verification.

## Quickstart

Requirements: Node.js >= 22 and pnpm >= 10.

```powershell
pnpm install
pnpm check
pnpm dev:api
```

The API listens on `http://127.0.0.1:4310` by default. Local state is stored under `.agent-fabric/` (PGlite database, temporary runs, and content-addressed artifacts). Use `DATA_DIR=memory://` for an ephemeral database.

```powershell
curl.exe http://127.0.0.1:4310/healthz
```

See [Local MVP](docs/local-mvp.md) for the complete CRUD/run/artifact flow and environment variables.

Resolve a workspace plan:

```powershell
curl.exe -X POST http://127.0.0.1:4310/v1/workspace-plans:resolve `
  -H "content-type: application/json" `
  --data-binary "@examples/resolve-request.json"
```

## Repository layout

```text
apps/
  api/                     Fastify composition root
packages/
  protocol/                Pure, browser-safe contracts (no Node built-ins)
  digest/                  Node canonical JSON SHA-256 helpers
  workspace-resolver/      Deterministic plan resolution and explainability
  adapter-sdk/             Harness Adapter contract and capability helpers
  control-plane/           Domain use cases, models, and dependency-inversion ports
  local-runtime/           Local materializer, Fake Harness, collector, artifact store
  storage-postgres/        Drizzle + PGlite repository adapter and migrations
scripts/
  check-boundaries.mjs     Dependency/boundary guard (runs in CI)
docs/
  product.md               Overall product design
  architecture.md          System design baseline
  architecture-principles.md  Quality attributes, boundaries, anti-patterns
  roadmap.md               Phased roadmap
  tasks.md                 Task breakdown (P0-P4)
  local-mvp.md             P1 backend slice: data, run flow, APIs, artifacts
  adr/                     Architecture decision records
  charter.md               Project charter
  assets/                  Swimlane, use-case, and structure diagrams
```

## Core invariants

1. **Employee is identity, not a process.** Runs lease isolated instances.
2. **Workspace is a resolved view, not storage.** Same input and revisions produce the same plan digest.
3. **Artifacts are durable records.** `/out` is a boundary; the Artifact Store is the source of truth.
4. **Control resolves, cluster executes.** Harness Cluster only consumes signed `RunSpec`s.
5. **Capabilities are negotiated.** No assumption that every Harness supports the same features.

## Automation and security

- [Automation manual](docs/automation.md): CI, CodeQL, Dependency Review, Dependabot, PR labeler, and agent-contribution detection.
- [Security manual](docs/security-manual.md): threat model, secure contribution workflow, repository settings, secret handling, and incident response.
- [Agent contribution policy](docs/agent-contributions.md): disclosure requirements, human accountability, and detection heuristics.
- [Security policy](SECURITY.md): private vulnerability reporting and scope.

## Engineering principles

This project treats **easy to maintain, easy to integrate, general-purpose, low coupling, and high cohesion** as merge gates, not slogans:

- `packages/*` contain pure domain logic and public contracts; `apps/*` are composition roots.
- Dependencies are one-way and enforced by `pnpm boundaries` (no cycles, no deep imports, no infrastructure dependencies in domain packages).
- Stable contracts are versioned through `apiVersion`; external integration uses REST/SSE, OpenAPI/SDK, CLI, and the Adapter SDK.
- Harness, storage, sandbox, policy, event bus, and deployment are pluggable behind ports and adapters.
- One module owns one reason to change. No `common`/`utils` dumping ground.

See [Architecture principles](docs/architecture-principles.md) for full rules and the [task breakdown](docs/tasks.md) for the implementation plan.

## Documentation

- [Product design](docs/product.md)
- [Architecture](docs/architecture.md)
- [Architecture principles](docs/architecture-principles.md)
- [P1 Local MVP](docs/local-mvp.md)
- [ADR-0001: Local persistence and artifact store](docs/adr/0001-local-persistence-and-artifact-store.md)
- [Security manual](docs/security-manual.md)
- [Automation manual](docs/automation.md)
- [Agent contribution policy](docs/agent-contributions.md)
- [Roadmap](docs/roadmap.md)
- [Task breakdown](docs/tasks.md)
- [Project charter](docs/charter.md)
- [Design diagrams](docs/assets/diagrams.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

Apache-2.0 © Agent Fabric contributors
