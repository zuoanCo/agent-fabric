import { getField } from './predicates.js';

const VARIABLE_PATTERN = /\$\{([A-Za-z0-9_.-]+)\}/g;

export interface InterpolationResult {
  ok: boolean;
  value?: string;
  missingVariable?: string;
}

export function interpolateSource(
  template: string,
  context: Record<string, unknown>,
): InterpolationResult {
  let missingVariable: string | undefined;

  const value = template.replace(VARIABLE_PATTERN, (_match, variable: string) => {
    const resolved = getField(context, variable);
    if (
      typeof resolved !== 'string' &&
      typeof resolved !== 'number' &&
      typeof resolved !== 'boolean'
    ) {
      missingVariable = variable;
      return '';
    }
    return String(resolved);
  });

  if (missingVariable) {
    return { ok: false, missingVariable };
  }

  return { ok: true, value };
}
