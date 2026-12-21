# Security Policy

## Reporting a vulnerability

Please do not open a public issue for security vulnerabilities. Use GitHub's private vulnerability reporting for `zuoanCo/agent-fabric`, or contact the maintainers privately.

Include:

- Affected component and version.
- Reproduction steps or proof of concept.
- Impact assessment.
- Suggested mitigation if known.

## Scope

Security-sensitive areas include:

- Tenant and workspace isolation.
- Sandbox and process boundaries.
- Secret handling and injection.
- Tool Gateway and policy enforcement.
- Path traversal and symlink escape.
- Artifact integrity and provenance.
- Harness Cluster lease and workload identity.

## Design baseline

- Default-deny network egress.
- Exclusive Lease per Run Attempt by default.
- Secrets stay as references; real values are injected only at tool-call time.
- Harness Cluster never accesses business databases.
- Workspaces are materialized from signed, content-addressed revisions.
