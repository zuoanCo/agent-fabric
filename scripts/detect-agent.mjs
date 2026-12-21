import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const AGENT_NAME_PATTERN =
  /(github\s+copilot|copilot|\bclaude\b|\bcodex\b|\bcursor\b|\bdevin\b|\baider\b|\bopenhands\b|swe-agent|anthropic|openai|\bgemini\b|\bwindsurf\b|\bcline\b|\broo code\b)/i;

const AGENT_BRANCH_PREFIX =
  /^(codex|claude|copilot|cursor|devin|aider|openhands|swe-agent|ai-agent)\//i;

const AUTOMATION_ACTOR_PATTERN =
  /^(dependabot(?:\[bot\])?|renovate(?:\[bot\])?|github-actions(?:\[bot\])?|codecov(?:\[bot\])?|snyk-bot(?:\[bot\])?|greenkeeper(?:\[bot\])?)$/i;

const FOOTER_PATTERN =
  /^\s*(co-authored-by|generated-by|ai-assisted|assisted-by)\s*:\s*(.+?)\s*$/gim;

function collectAgentReasons(input) {
  const reasons = [];
  const body = String(input.prBody ?? '');
  const branch = String(input.branch ?? '').trim();
  const commits = Array.isArray(input.commits) ? input.commits : [];

  const disclosureCheckbox =
    /-\s*\[[xX]\]\s*(?:this pr includes ai\/agent assistance|ai\/agent assistance used|agent assistance used|ai-assisted)/i;
  if (disclosureCheckbox.test(body)) {
    reasons.push({
      code: 'DISCLOSURE_CHECKBOX',
      source: 'pull_request_body',
      detail: 'AI/agent assistance disclosure checkbox is checked',
    });
  }

  if (/\bai-assisted\s*:\s*(?:yes|true)\b/i.test(body)) {
    reasons.push({
      code: 'AI_ASSISTED_FIELD',
      source: 'pull_request_body',
      detail: 'PR body declares AI assistance',
    });
  }

  if (/^\s*agent(?:\/tool)?\s*:\s*[^\s][^\n]*$/im.test(body)) {
    reasons.push({
      code: 'AGENT_FIELD',
      source: 'pull_request_body',
      detail: 'PR body declares an agent/tool',
    });
  }

  if (/\bgenerated\s+by\s*:\s*[^\s][^\n]*$/im.test(body)) {
    reasons.push({
      code: 'GENERATED_BY_FIELD',
      source: 'pull_request_body',
      detail: 'PR body declares generated-by metadata',
    });
  }

  if (
    /\b(?:generated|assisted|authored)\s+(?:with|by)\s+[^\n]*(?:copilot|claude|codex|cursor|devin|aider|openhands|ai|agent)/i.test(
      body,
    )
  ) {
    reasons.push({
      code: 'GENERATED_WITH_AGENT',
      source: 'pull_request_body',
      detail: 'PR body describes generation/assistance by an agent',
    });
  }

  const bodyFooters = [...body.matchAll(FOOTER_PATTERN)];
  for (const match of bodyFooters) {
    const key = (match[1] ?? '').toLowerCase();
    const value = match[2] ?? '';
    if (
      key === 'generated-by' ||
      key === 'ai-assisted' ||
      key === 'assisted-by' ||
      AGENT_NAME_PATTERN.test(value)
    ) {
      reasons.push({
        code: 'AGENT_FOOTER',
        source: 'pull_request_body',
        detail: `Footer '${key}' indicates agent involvement`,
      });
    }
  }

  for (const commit of commits) {
    const message = String(commit?.message ?? '');
    const authorName = String(commit?.authorName ?? '');
    const authorLogin = String(commit?.authorLogin ?? '');

    if (AGENT_NAME_PATTERN.test(authorName) || AGENT_NAME_PATTERN.test(authorLogin)) {
      reasons.push({
        code: 'AGENT_COMMIT_AUTHOR',
        source: 'commit_author',
        detail: `Commit author '${authorName || authorLogin}' matches an agent identity`,
      });
    }

    for (const match of message.matchAll(FOOTER_PATTERN)) {
      const key = (match[1] ?? '').toLowerCase();
      const value = match[2] ?? '';
      if (
        key === 'generated-by' ||
        key === 'ai-assisted' ||
        key === 'assisted-by' ||
        (key === 'co-authored-by' && AGENT_NAME_PATTERN.test(value))
      ) {
        reasons.push({
          code: 'AGENT_COMMIT_FOOTER',
          source: 'commit_message',
          detail: `Commit footer '${key}' indicates agent involvement`,
        });
      }
    }
  }

  if (AGENT_BRANCH_PREFIX.test(branch)) {
    reasons.push({
      code: 'AGENT_BRANCH_PREFIX',
      source: 'branch',
      detail: `Branch '${branch}' uses a recognized agent prefix`,
    });
  }

  return reasons;
}

export function detectAgentContribution(input = {}) {
  const actor = String(input.actor ?? '').trim();
  const reasons = collectAgentReasons(input);
  const uniqueReasons = reasons.filter(
    (reason, index, all) =>
      all.findIndex(
        (candidate) => candidate.code === reason.code && candidate.source === reason.source,
      ) === index,
  );

  const disclosed = uniqueReasons.some(
    (reason) =>
      reason.code === 'DISCLOSURE_CHECKBOX' ||
      reason.code === 'AI_ASSISTED_FIELD' ||
      reason.code === 'AGENT_FIELD' ||
      reason.code === 'GENERATED_BY_FIELD' ||
      reason.code === 'AGENT_FOOTER' ||
      reason.code === 'AGENT_COMMIT_FOOTER',
  );

  if (uniqueReasons.length > 0) {
    return {
      classification: 'agent',
      isAgent: true,
      requiresHumanReview: true,
      disclosed,
      reasons: uniqueReasons,
      summary:
        uniqueReasons.length > 0
          ? `Agent involvement detected (${uniqueReasons.map((reason) => reason.code).join(', ')})`
          : 'No agent markers detected',
    };
  }

  if (/\[bot\]$/i.test(actor) || AUTOMATION_ACTOR_PATTERN.test(actor)) {
    return {
      classification: 'automation',
      isAgent: false,
      requiresHumanReview: false,
      disclosed: true,
      reasons: [
        {
          code: 'AUTOMATION_ACTOR',
          source: 'actor',
          detail: `Actor '${actor}' is a recognized automation account`,
        },
      ],
      summary: `Automation account detected (${actor})`,
    };
  }

  return {
    classification: 'human',
    isAgent: false,
    requiresHumanReview: false,
    disclosed: true,
    reasons: [],
    summary: 'No agent or automation markers detected',
  };
}

function readArgument(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const isCli = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isCli) {
  const inputPath = readArgument('--input');
  if (!inputPath) {
    console.error(
      'Usage: node scripts/detect-agent.mjs --input <input.json> [--output <result.json>]',
    );
    process.exit(2);
  }

  const input = JSON.parse(readFileSync(inputPath, 'utf8'));
  const result = detectAgentContribution(input);
  const outputPath = readArgument('--output');

  if (outputPath) {
    writeFileSync(outputPath, JSON.stringify(result, null, 2));
  } else {
    console.log(JSON.stringify(result, null, 2));
  }
}
