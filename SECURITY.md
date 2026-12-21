# Security Policy

Agent Fabric takes the security of tenant data, harness sandboxes, tool credentials, and the open-source supply chain seriously.

## Supported versions

| Version | Status | Security support |
| --- | --- | --- |
| `0.1.x` (P0 foundation) | Experimental | Best effort |
| `>= 1.0` | Stable (future) | Latest minor and previous minor |

Until v1.0, APIs and contracts may change; security fixes are applied to `main` and the latest published tag.

## Reporting a vulnerability

**Do not open a public issue, discussion, or pull request for a vulnerability.**

Use GitHub private vulnerability reporting:

https://github.com/zuoanCo/agent-fabric/security/advisories/new

Include:

- Affected component, version, or commit.
- Reproduction steps or a proof of concept.
- Impact and attack prerequisites.
- Suggested mitigation if known.
- Whether another party has been notified.

### Response targets

These are best-effort targets for an open-source project, not a commercial SLA:

- Acknowledge receipt within 3 business days.
- Initial triage within 7 business days.
- Coordinate a fix and disclosure timeline based on severity and exploitability.

## Scope

In scope:

- Tenant, employee, project, space, and artifact isolation boundaries.
- Sandbox, process, filesystem, and path traversal issues.
- Secret handling, credential injection, and log/event redaction.
- Workflow, CI, supply-chain, and privilege-escalation issues in this repository.
- Harness Adapter credential or environment leakage.
- Tool Gateway policy bypass or approval bypass.
- Artifact integrity, provenance, and manifest validation.
- Agent contribution detection bypass or privileged workflow injection.

Out of scope (unless directly affecting Agent Fabric):

- Vulnerabilities in third-party models or model providers without an Agent Fabric-specific impact.
- Denial of service requiring already-compromised maintainer credentials.
- Social engineering of maintainers.
- Issues in examples that cannot affect production deployments.

## Safe harbor

We welcome good-faith security research. We will not pursue action for research that avoids privacy violations, service disruption, extortion, and public disclosure before a fix is available. Give maintainers a reasonable opportunity to remediate.

## Security baseline

- Default-deny network egress.
- Exclusive Lease per Run Attempt by default.
- Secrets stay as references; real values are injected only at tool-call time.
- Harness Cluster never accesses business databases.
- Workspaces materialize from signed, content-addressed revisions.
- GitHub Actions run with least privilege; third-party actions are pinned to commit SHAs.
- PR code is never executed inside privileged `pull_request_target` workflows.
- Secret scanning push protection, Dependabot, CodeQL, and Dependency Review are enabled.

## Contributor and maintainer manual

Read [docs/security-manual.md](docs/security-manual.md) before changing:

- `.github/workflows/**`, `scripts/**`, or repository security settings;
- identity, tenant, sandbox, tool policy, or secret handling;
- dependencies, lockfiles, or release automation.

Agent and automation contributions are governed by [docs/agent-contributions.md](docs/agent-contributions.md).
