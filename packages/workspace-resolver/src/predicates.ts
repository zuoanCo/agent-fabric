import type { Predicate } from '@agent-fabric/protocol';

function getField(context: Record<string, unknown>, field: string): unknown {
  let current: unknown = context;

  for (const segment of field.split('.')) {
    if (current === null || typeof current !== 'object' || Array.isArray(current)) {
      return undefined;
    }

    if (!Object.hasOwn(current, segment)) {
      return undefined;
    }

    current = (current as Record<string, unknown>)[segment];
  }

  return current;
}

function scalarEquals(left: unknown, right: unknown): boolean {
  if (left === null || right === null) {
    return left === right;
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }
    return left.every((item, index) => scalarEquals(item, right[index]));
  }

  if (typeof left === 'object' || typeof right === 'object') {
    if (typeof left !== 'object' || typeof right !== 'object') {
      return false;
    }

    const leftKeys = Object.keys(left as Record<string, unknown>).sort();
    const rightKeys = Object.keys(right as Record<string, unknown>).sort();
    if (leftKeys.length !== rightKeys.length) {
      return false;
    }

    return leftKeys.every(
      (key, index) =>
        key === rightKeys[index] &&
        scalarEquals(
          (left as Record<string, unknown>)[key],
          (right as Record<string, unknown>)[key],
        ),
    );
  }

  return left === right;
}

export function evaluatePredicate(predicate: Predicate, context: Record<string, unknown>): boolean {
  const actual = getField(context, predicate.field);

  switch (predicate.op) {
    case 'exists':
      return actual !== undefined && actual !== null;
    case 'eq':
      return actual !== undefined && scalarEquals(actual, predicate.value);
    case 'neq':
      return actual !== undefined && !scalarEquals(actual, predicate.value);
    case 'in':
      return (
        actual !== undefined &&
        Array.isArray(predicate.value) &&
        predicate.value.some((candidate) => scalarEquals(actual, candidate))
      );
    case 'prefix':
      return typeof actual === 'string' && typeof predicate.value === 'string'
        ? actual.startsWith(predicate.value)
        : false;
    case 'contains':
      if (typeof actual === 'string' && typeof predicate.value === 'string') {
        return actual.includes(predicate.value);
      }
      if (Array.isArray(actual) && predicate.value !== undefined) {
        return actual.some((item) => scalarEquals(item, predicate.value));
      }
      return false;
    default:
      return false;
  }
}

export function evaluateWhen(
  predicates: Predicate[] | undefined,
  mode: 'all' | 'any' = 'all',
  context: Record<string, unknown>,
): boolean {
  if (!predicates || predicates.length === 0) {
    return true;
  }

  return mode === 'any'
    ? predicates.some((predicate) => evaluatePredicate(predicate, context))
    : predicates.every((predicate) => evaluatePredicate(predicate, context));
}

export { getField };
