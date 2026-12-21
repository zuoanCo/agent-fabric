# Contributing to Agent Fabric

Thanks for helping build Agent Fabric.

## Development

```powershell
pnpm install
pnpm check
```

`pnpm check` runs dependency boundary checks, Biome lint/format checks, builds all packages, and executes the Vitest suite.

## Architecture boundaries

Read `docs/architecture-principles.md` before adding a package or changing a public contract.

- `packages/*` must stay free of HTTP/database/message-bus SDKs.
- Only `@agent-fabric/protocol` is a shared contract package. Do not create a `common` or `utils` package.
- Add new workspace packages to the explicit policy in `scripts/check-boundaries.mjs`.
- Deep imports such as `@agent-fabric/protocol/src/...` are forbidden.
- Changes to `WorkspacePlan`, `RunSpec`, `Lease`, `ArtifactManifest`, or `EventEnvelope` require an ADR and contract tests.
- Harness-specific behavior belongs in `adapters/<name>`, never in control-plane domain packages.

## Design-first workflow

- Read `docs/product.md`, `docs/architecture.md`, and `docs/tasks.md`.
- Pick a task ID (for example `RES-004`) from `docs/tasks.md` or the matching GitHub issue.
- Open a focused PR whose title includes the task ID.
- Changes to `WorkspacePlan`, `RunSpec`, `Lease`, `ArtifactManifest`, or `EventEnvelope` require an ADR update in `docs/architecture.md`.

## Commit style

Use concise conventional commits:

```text
feat(resolver): add deterministic mount grouping
fix(api): return 422 for conflicting plans
docs(product): clarify artifact routing
```

## Pull request checklist

- [ ] Tests cover behavior and edge cases.
- [ ] `pnpm boundaries` reports zero violations.
- [ ] `pnpm check` passes.
- [ ] Public contracts are documented.
- [ ] No secrets or generated build artifacts are committed.
- [ ] Related issue is linked.

## Code of conduct

Be respectful, assume good intent, and focus reviews on the work. Harassment or discrimination is not acceptable.
