import { digestJson } from '@agent-fabric/digest';
import type {
  MountRule,
  ResolvedMount,
  ResolveWorkspaceRequest,
  SpaceSnapshot,
  WorkspaceConflict,
  WorkspacePlan,
} from '@agent-fabric/protocol';
import { interpolateSource } from './interpolate.js';
import { evaluateWhen } from './predicates.js';

interface Candidate {
  rule: MountRule;
  source: string;
  snapshot: SpaceSnapshot;
}

const COMBINING_STRATEGIES = new Set(['set', 'union', 'json_merge', 'append']);

function compareStrings(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

function compareCandidates(left: Candidate, right: Candidate): number {
  return (
    left.rule.priority - right.rule.priority ||
    compareStrings(left.rule.id, right.rule.id) ||
    compareStrings(left.source, right.source) ||
    compareStrings(left.snapshot.revision, right.snapshot.revision)
  );
}

function compareConflicts(left: WorkspaceConflict, right: WorkspaceConflict): number {
  return (
    compareStrings(left.target ?? '', right.target ?? '') ||
    compareStrings(left.code, right.code) ||
    compareStrings(left.ruleIds.join(','), right.ruleIds.join(',')) ||
    compareStrings(left.message, right.message)
  );
}

export function resolveWorkspace(request: ResolveWorkspaceRequest): WorkspacePlan {
  const { template, context, catalog } = request;
  const conflicts: WorkspaceConflict[] = [];
  const warnings: string[] = [];
  const contextDigest = digestJson(context);

  const rulesById = new Map<string, MountRule[]>();
  for (const rule of template.spec.mounts) {
    const existing = rulesById.get(rule.id) ?? [];
    existing.push(rule);
    rulesById.set(rule.id, existing);
  }

  for (const [ruleId, rules] of [...rulesById.entries()].sort(([left], [right]) =>
    compareStrings(left, right),
  )) {
    if (rules.length > 1) {
      conflicts.push({
        code: 'DUPLICATE_RULE_ID',
        ruleIds: [ruleId],
        message: `Mount rule id '${ruleId}' is declared ${rules.length} times`,
      });
    }
  }

  const candidates: Candidate[] = [];

  for (const rule of template.spec.mounts) {
    if (!evaluateWhen(rule.when, rule.whenMode, context)) {
      continue;
    }

    const interpolation = interpolateSource(rule.source, context);
    if (!interpolation.ok) {
      conflicts.push({
        code: 'UNRESOLVED_VARIABLE',
        target: rule.target,
        ruleIds: [rule.id],
        message: `Variable '${interpolation.missingVariable}' in source '${rule.source}' is not available in context`,
      });
      continue;
    }

    const source = interpolation.value ?? '';
    const snapshot = catalog[source];
    if (!snapshot) {
      conflicts.push({
        code: 'UNRESOLVED_SOURCE',
        target: rule.target,
        ruleIds: [rule.id],
        message: `Source '${source}' is not present in the catalog`,
      });
      continue;
    }

    candidates.push({ rule, source, snapshot });
  }

  const groups = new Map<string, Candidate[]>();
  for (const candidate of candidates) {
    const existing = groups.get(candidate.rule.target) ?? [];
    existing.push(candidate);
    groups.set(candidate.rule.target, existing);
  }

  const mounts: ResolvedMount[] = [];

  for (const target of [...groups.keys()].sort(compareStrings)) {
    const group = [...(groups.get(target) ?? [])].sort(compareCandidates);
    const ruleIds = [...new Set(group.map((candidate) => candidate.rule.id))].sort(compareStrings);

    const priorities = new Map<number, Candidate[]>();
    for (const candidate of group) {
      const existing = priorities.get(candidate.rule.priority) ?? [];
      existing.push(candidate);
      priorities.set(candidate.rule.priority, existing);
    }

    for (const [priority, samePriority] of [...priorities.entries()].sort(([a], [b]) => a - b)) {
      if (samePriority.length > 1) {
        conflicts.push({
          code: 'AMBIGUOUS_PRIORITY',
          target,
          ruleIds: samePriority.map((candidate) => candidate.rule.id).sort(compareStrings),
          message: `Multiple rules at '${target}' share priority ${priority} without a deterministic winner`,
        });
      }
    }

    const strategies = [...new Set(group.map((candidate) => candidate.rule.strategy))].sort(
      compareStrings,
    );
    if (strategies.length > 1) {
      conflicts.push({
        code: 'STRATEGY_MISMATCH',
        target,
        ruleIds,
        message: `Mount rules at '${target}' use incompatible strategies: ${strategies.join(', ')}`,
      });
    }

    const top = group[group.length - 1];
    if (!top) {
      continue;
    }

    const strategy = top.rule.strategy;
    if (strategy === 'error' && group.length > 1) {
      conflicts.push({
        code: 'ERROR_STRATEGY_MULTIPLE',
        target,
        ruleIds,
        message: `Target '${target}' uses the error strategy with ${group.length} sources`,
      });
    }

    if (strategy === 'isolate' && group.length > 1) {
      conflicts.push({
        code: 'ISOLATE_MULTIPLE',
        target,
        ruleIds,
        message: `Target '${target}' uses the isolate strategy with ${group.length} sources`,
      });
    }

    const merged = COMBINING_STRATEGIES.has(strategy) && group.length > 1;

    mounts.push({
      target,
      strategy,
      mode: top.rule.mode,
      priority: top.rule.priority,
      sources: group.map((candidate) => ({
        ruleId: candidate.rule.id,
        source: candidate.source,
        revision: candidate.snapshot.revision,
        priority: candidate.rule.priority,
        mode: candidate.rule.mode,
        strategy: candidate.rule.strategy,
      })),
      effective: {
        strategy,
        mode: top.rule.mode,
        merged,
        topRuleId: top.rule.id,
        topSource: top.source,
        topRevision: top.snapshot.revision,
      },
    });

    if (!merged && (strategy === 'overlay' || strategy === 'replace') && group.length > 1) {
      warnings.push(
        `Mount '${target}': rule '${top.rule.id}' shadows ${group.length - 1} lower-priority source(s)`,
      );
    }
  }

  conflicts.sort(compareConflicts);
  warnings.sort(compareStrings);

  const payload = {
    apiVersion: 'fabric.workspace/v1' as const,
    valid: conflicts.length === 0,
    contextDigest,
    templateName: template.metadata.name,
    mounts,
    conflicts,
    warnings,
  };

  const digest = digestJson(payload);
  const planId = `wsp_${digest.slice('sha256:'.length, 'sha256:'.length + 16)}`;

  return {
    apiVersion: payload.apiVersion,
    planId,
    digest,
    valid: payload.valid,
    contextDigest,
    templateName: payload.templateName,
    mounts,
    conflicts,
    warnings,
  };
}
