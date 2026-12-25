// Random values for a command's JSON Schema, valid and nearly valid, to fuzz the commands in test/doc-commands.test.ts.
// They are made from each command's own schema, so a new command is fuzzed without more work. KEYWORDS lists the subset
// of JSON Schema that src/doc/json.ts reads.
import fc from 'fast-check';
import type { Schema } from '../src/kit/core/commands.ts';

type S = Schema & { type?: string; $ref?: string; properties?: Record<string, S>; required?: string[]; items?: S; enum?: unknown[]; const?: unknown; oneOf?: S[]; additionalProperties?: false | S };
type Defs = Record<string, S>;

/** The keywords that src/doc/json.ts checks, and those that are only descriptive. */
export const KEYWORDS = ['type', 'properties', 'required', 'items', 'enum', 'const', 'oneOf', 'additionalProperties', '$ref', '$defs', 'description', 'examples'];

const deref = (s: S, defs: Defs): S => (s.$ref ? defs[s.$ref.replace('#/$defs/', '')] : s);
/** The field that distinguishes the members of a union. */
const tagOf = (s: S) => Object.keys(s.oneOf![0].properties!).find((k) => s.oneOf!.every((b) => b.properties![k]?.const !== undefined))!;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The schemas inside a schema, and itself. */
export const within = (s: S): S[] => [
  s,
  ...[...Object.values(s.properties ?? {}), ...Object.values((s.$defs as Defs) ?? {}), ...(s.oneOf ?? []), s.items, s.additionalProperties].filter(isObject).flatMap((x) => within(x as S)),
];

/** Values that a schema accepts. `named` gives better values for fields by their name, such as a link or a text. */
export function arbitraryOf(schema: S, named: Record<string, fc.Arbitrary<unknown>> = {}, defs = (schema.$defs ?? {}) as Defs): fc.Arbitrary<unknown> {
  const s = deref(schema, defs);
  if (s.const !== undefined) return fc.constant(s.const);
  if (s.enum) return fc.constantFrom(...s.enum);
  if (s.oneOf) return fc.oneof(...s.oneOf.map((x) => arbitraryOf(x, named, defs)));
  if (s.type === 'array') return fc.array(arbitraryOf(s.items!, named, defs), { maxLength: 3 });
  if (s.type === 'boolean') return fc.boolean();
  if (s.type === 'number') return fc.oneof({ weight: 8, arbitrary: fc.nat(3) }, fc.double({ noNaN: true, noDefaultInfinity: true }));
  if (s.type === 'integer') return fc.oneof({ weight: 8, arbitrary: fc.nat(6) }, fc.maxSafeInteger());
  if (s.type === 'string') return fc.oneof(fc.string({ maxLength: 12 }), fc.string({ unit: 'binary', maxLength: 6 }), fc.constantFrom('', 'a', '1', '=A1', '---', '__proto__'));
  if (!s.properties)
    return s.additionalProperties ? fc.dictionary(fc.string({ maxLength: 6 }), arbitraryOf(s.additionalProperties, named, defs), { noNullPrototype: true, maxKeys: 3 }) : fc.constant({});
  return fc.record(Object.fromEntries(Object.entries(s.properties).map(([k, p]) => [k, named[k] ?? arbitraryOf(p, named, defs)])), { requiredKeys: s.required ?? [], noNullPrototype: true });
}

/** The ways to make one error in a valid value: the changed value, and the path that a refusal must name. */
export function brokenOf(schema: S, v: unknown, path: string, defs = (schema.$defs ?? {}) as Defs): { value: unknown; path: string }[] {
  const s = deref(schema, defs);
  if (s.oneOf) {
    const tag = tagOf(s);
    const o = v as Record<string, unknown>;
    const branch = s.oneOf.find((b) => b.properties![tag].const === o[tag])!;
    const inside = brokenOf(branch, v, path, defs).filter((b) => b.path !== `${path}.${tag}`);
    return [{ value: { ...o, [tag]: 'zap' }, path: `${path}.${tag}` }, ...inside];
  }
  const other = s.type === 'string' ? 7 : 'zap';
  const out: { value: unknown; path: string }[] = [{ value: s.const === undefined ? other : 'zap', path }];
  if (Array.isArray(v)) v.forEach((x, i) => out.push(...brokenOf(s.items!, x, `${path}[${i}]`, defs).map((b) => ({ ...b, value: v.map((y, j) => (i === j ? b.value : y)) }))));
  if (isObject(v) && s.properties) {
    if (s.additionalProperties === false) out.push(...['zap', 'constructor'].map((k) => ({ value: { ...v, [k]: 1 }, path: `${path}.${k}` })));
    for (const k of s.required ?? []) out.push({ value: Object.fromEntries(Object.entries(v).filter(([x]) => x !== k)), path: `${path}.${k}` });
    for (const [k, p] of Object.entries(s.properties)) if (v[k] !== undefined) out.push(...brokenOf(p, v[k], `${path}.${k}`, defs).map((b) => ({ ...b, value: { ...v, [k]: b.value } })));
  }
  return out;
}
