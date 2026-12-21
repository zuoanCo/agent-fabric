import { createHash } from 'node:crypto';
import { canonicalJson } from '@agent-fabric/protocol';

export function sha256Hex(input: string | Uint8Array): string {
  return createHash('sha256').update(input).digest('hex');
}

export function digestJson(value: unknown): `sha256:${string}` {
  return `sha256:${sha256Hex(canonicalJson(value))}`;
}
