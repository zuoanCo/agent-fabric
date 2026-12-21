# Contributing to Agent Fabric

Thanks for helping build Agent Fabric.

## Development

```powershell
pnpm install
pnpm check
```

`pnpm check` runs dependency boundary checks, Biome lint/format checks, builds all packages, executes the Vitest suite, and runs script tests.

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

## Security and automation contributions

- Read `docs/security-manual.md` before changing workflows, scripts, dependencies, secrets, or security-sensitive domain code.
- Read `docs/agent-contributions.md` when using AI/agent assistance. Complete the **Agent disclosure** section in the PR template and name a human accountable maintainer.
- Do not report vulnerabilities in public issues. Use the private advisory link in `SECURITY.md`.
- Workflow changes must use least-privilege `permissions`, `timeout-minutes`, `concurrency`, and Actions pinned to full commit SHAs.
- Never execute PR code inside a privileged `pull_request_target` workflow.
- New dependencies must be justified, pass Dependency Review, and be checked for install scripts and license compatibility.
- Automation behavior is documented in `docs/automation.md`. Run `pnpm test:scripts` to test local repository scripts.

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
- [ ] Agent disclosure is completed if AI/agent assistance was used.
- [ ] Security checklist in the PR template is completed.
- [ ] Workflow changes use least privilege and pinned actions.
- [ ] Public contracts are documented.
- [ ] No secrets or generated build artifacts are committed.
- [ ] Related issue is linked.

## Code of conduct

Be respectful, assume good intent, and focus reviews on the work. Harassment or discrimination is not acceptable.
