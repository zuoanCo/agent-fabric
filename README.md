# Agent Fabric

> **A composable harness runtime for multi-tenant cloud agents.**  
> 调用方只准备配置与上下文，Harness 集群按能力租用实例执行，产出物进入可追溯的 Artifact Store。

[![CI](https://github.com/zuoanCo/agent-fabric/actions/workflows/ci.yml/badge.svg)](https://github.com/zuoanCo/agent-fabric/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/License-Apache_2.0-blue.svg)](LICENSE)
[![Status: P0](https://img.shields.io/badge/status-P0%20foundation-blue)](docs/roadmap.md)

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

**P0 — Foundation (in progress)**

Implemented in this repository:

- `@agent-fabric/protocol`: Zod contracts for workspace templates, plans, run specs, leases, artifacts, and events.
- `@agent-fabric/workspace-resolver`: deterministic workspace resolution, conflict detection, `explainPath`.
- `apps/api`: Fastify API for resolving, retrieving, and explaining workspace plans.
- Documentation: product design, architecture, roadmap, and task breakdown.

Next milestones: local end-to-end MVP, then Harness Cluster. See [Roadmap](docs/roadmap.md).

## Quickstart

Requirements: Node.js >= 22 and pnpm >= 10.

```powershell
pnpm install
pnpm check
pnpm dev:api
```

The API listens on `http://127.0.0.1:4310` by default.

```powershell
curl.exe http://127.0.0.1:4310/healthz
```

Resolve a workspace plan:

```powershell
curl.exe -X POST http://127.0.0.1:4310/v1/workspace-plans:resolve `
  -H "content-type: application/json" `
  --data-binary "@examples/resolve-request.json"
```

## Repository layout

```text
apps/
  api/                     Fastify control-plane API (P0)
packages/
  protocol/                Shared contracts and deterministic digest helpers
  workspace-resolver/      Workspace plan resolution and explainability
docs/
  product.md               Overall product design
  architecture.md          System design baseline
  roadmap.md               Phased roadmap
  tasks.md                 Task breakdown (P0-P4)
  charter.md               Project charter
  assets/                  Swimlane, use-case, and structure diagrams
```

## Core invariants

1. **Employee is identity, not a process.** Runs lease isolated instances.
2. **Workspace is a resolved view, not storage.** Same input and revisions produce the same plan digest.
3. **Artifacts are durable records.** `/out` is a boundary; the Artifact Store is the source of truth.
4. **Control resolves, cluster executes.** Harness Cluster only consumes signed `RunSpec`s.
5. **Capabilities are negotiated.** No assumption that every Harness supports the same features.

## Documentation

- [Product design](docs/product.md)
- [Architecture](docs/architecture.md)
- [Roadmap](docs/roadmap.md)
- [Task breakdown](docs/tasks.md)
- [Project charter](docs/charter.md)
- [Design diagrams](docs/assets/diagrams.md)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

## License

Apache-2.0 © Agent Fabric contributors
