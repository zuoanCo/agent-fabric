import { canonicalJson } from '@agent-fabric/protocol';
import { describe, expect, it } from 'vitest';
import { digestJson, sha256Hex } from '../src/index.js';

describe('digestJson', () => {
  it('is stable across object key order and omits undefined fields', () => {
    const left = { b: 1, a: { z: true, y: undefined, x: [3, { d: 4, c: 5 }] } };
    const right = { a: { x: [3, { c: 5, d: 4 }], z: true }, b: 1 };
    expect(canonicalJson(left)).toBe('{"a":{"x":[3,{"c":5,"d":4}],"z":true},"b":1}');
    expect(digestJson(left)).toBe(digestJson(right));
    expect(sha256Hex('agent-fabric')).toHaveLength(64);
  });

  it('rejects circular references and non-finite numbers', () => {
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(() => digestJson(circular)).toThrow(/circular/);
    expect(() => digestJson({ n: Number.NaN })).toThrow(/non-finite/);
  });
});
