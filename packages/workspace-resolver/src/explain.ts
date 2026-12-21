import { isValidTargetPath, type ResolvedMount, type WorkspacePlan } from '@agent-fabric/protocol';

export interface PathExplanation {
  path: string;
  matched: boolean;
  primaryTarget?: string;
  reason: string;
  mounts: ResolvedMount[];
}

function compareStrings(left: string, right: string): number {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

function mountCovers(mountTarget: string, path: string): boolean {
  return path === mountTarget || path.startsWith(`${mountTarget}/`);
}

export function explainPath(plan: WorkspacePlan, path: string): PathExplanation {
  if (!isValidTargetPath(path)) {
    return {
      path,
      matched: false,
      reason: 'Path is not a normalized absolute target path',
      mounts: [],
    };
  }

  const mounts = plan.mounts
    .filter((mount) => mountCovers(mount.target, path))
    .sort(
      (left, right) =>
        right.target.length - left.target.length || compareStrings(left.target, right.target),
    );

  const primary = mounts[0];
  if (!primary) {
    return {
      path,
      matched: false,
      reason: 'No mount covers this path',
      mounts: [],
    };
  }

  const sourceCount = primary.sources.length;
  let reason: string;

  if (primary.effective.merged) {
    reason = `Merged from ${sourceCount} sources using strategy '${primary.effective.strategy}'`;
  } else if (sourceCount > 1) {
    reason = `Rule '${primary.effective.topRuleId}' from source '${primary.effective.topSource}' wins over ${sourceCount - 1} lower-priority source(s) using strategy '${primary.effective.strategy}'`;
  } else {
    reason = `Single source '${primary.effective.topSource}' from rule '${primary.effective.topRuleId}'`;
  }

  return {
    path,
    matched: true,
    primaryTarget: primary.target,
    reason,
    mounts,
  };
}
