## Summary

Describe what changed and why.

## Linked issue

Closes #

## Agent disclosure

<!-- agent-disclosure:start -->
- [ ] This PR is human-authored only
- [ ] This PR includes AI/agent assistance

Agent/tool:
Human accountable maintainer: @
<!-- agent-disclosure:end -->

If AI/agent assistance was used, read `docs/agent-contributions.md` and name a human who understands and owns every line of the change.

## Security checklist

- [ ] No secrets, tokens, private prompts, private URLs, or personal data are included.
- [ ] New dependencies are necessary, maintained, and reviewed for install scripts and license compatibility.
- [ ] Workflow or automation changes use least-privilege permissions and pinned actions.
- [ ] Security-sensitive changes follow `docs/security-manual.md`.
- [ ] The change does not broaden tenant, sandbox, filesystem, network, or secret access.

## Architecture and testing

- [ ] `pnpm boundaries` reports zero violations.
- [ ] `pnpm check` passes locally or in CI.
- [ ] Tests cover behavior and edge cases.
- [ ] Public contract or dependency-direction changes include an ADR.
- [ ] Harness-specific behavior stays in an adapter and does not modify the control plane.
