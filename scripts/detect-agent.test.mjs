import assert from 'node:assert/strict';
import test from 'node:test';
import { detectAgentContribution } from './detect-agent.mjs';

test('classifies a plain human PR as human', () => {
  const result = detectAgentContribution({
    actor: 'contributor',
    prBody: '## Summary\n\nFix a resolver edge case.\n\n## Testing\n- pnpm check',
    branch: 'fix/resolver-edge-case',
    commits: [
      {
        message: 'fix(resolver): handle empty mount list',
        authorName: 'Jane Doe',
        authorLogin: 'contributor',
      },
    ],
  });

  assert.equal(result.classification, 'human');
  assert.equal(result.isAgent, false);
  assert.equal(result.requiresHumanReview, false);
  assert.deepEqual(result.reasons, []);
});

test('detects checked agent disclosure and commit trailers', () => {
  const result = detectAgentContribution({
    actor: 'contributor',
    prBody:
      '- [x] AI/agent assistance used\nAgent/tool: Codex\nHuman accountable maintainer: @maintainer',
    branch: 'feature/agent-workspace',
    commits: [
      {
        message: 'feat: add resolver\ngit commit\nCo-authored-by: Claude <noreply@anthropic.com>',
        authorName: 'Jane Doe',
      },
    ],
  });

  assert.equal(result.classification, 'agent');
  assert.equal(result.isAgent, true);
  assert.equal(result.requiresHumanReview, true);
  assert.equal(result.disclosed, true);
  const codes = new Set(result.reasons.map((reason) => reason.code));
  assert.ok(codes.has('DISCLOSURE_CHECKBOX'));
  assert.ok(codes.has('AGENT_FIELD'));
  assert.ok(codes.has('AGENT_COMMIT_FOOTER'));
});

test('detects undisclosed agent work from branch prefix and generated-by metadata', () => {
  const branchResult = detectAgentContribution({
    actor: 'contributor',
    branch: 'codex/fix-resolver',
    commits: [],
  });
  assert.equal(branchResult.classification, 'agent');
  assert.equal(branchResult.disclosed, false);

  const generatedResult = detectAgentContribution({
    actor: 'contributor',
    prBody: 'Generated-by: internal coding agent\n',
    branch: 'feature/refactor',
    commits: [],
  });
  assert.equal(generatedResult.classification, 'agent');
  assert.equal(generatedResult.disclosed, true);
});

test('classifies known automation bots separately from agent-authored work', () => {
  const result = detectAgentContribution({
    actor: 'dependabot[bot]',
    prBody: 'Bumps fastify from 5.0.0 to 5.1.0.',
    branch: 'dependabot/npm_and_yarn/fastify-5.1.0',
    commits: [{ message: 'chore(deps): bump fastify', authorName: 'dependabot[bot]' }],
  });

  assert.equal(result.classification, 'automation');
  assert.equal(result.isAgent, false);
  assert.equal(result.requiresHumanReview, false);
});

test('does not treat ordinary discussion of AI as agent authorship', () => {
  const result = detectAgentContribution({
    actor: 'contributor',
    prBody: 'This PR adds documentation about AI safety and agent sandboxing.',
    branch: 'docs/security-notes',
    commits: [{ message: 'docs: add AI safety notes', authorName: 'Jane Doe' }],
  });

  assert.equal(result.classification, 'human');
});
