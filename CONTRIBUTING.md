# Contributing to Agent Fabric

Thanks for helping build Agent Fabric.

## Development

```powershell
pnpm install
pnpm check
```

`pnpm check` runs Biome lint/format checks, builds all packages, and executes the Vitest suite.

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
- [ ] `pnpm check` passes.
- [ ] Public contracts are documented.
- [ ] No secrets or generated build artifacts are committed.
- [ ] Related issue is linked.

## Code of conduct

Be respectful, assume good intent, and focus reviews on the work. Harassment or discrimination is not acceptable.
