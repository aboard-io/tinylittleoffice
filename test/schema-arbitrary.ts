// What a JSON Schema of the registry's takes, made at random, and what it nearly takes: the inputs a fuzz of a
// program's commands is fed (test/doc-commands.test.ts), read from each command's own schema, so a command added is
// fuzzed by being declared. The subset is the one src/doc/json.ts reads; KEYWORDS names it.
import fc from 'fast-check';
import type { Schema } from '../src/kit/core/commands.ts';

type S = Schema & { type?: string; $ref?: string; properties?: Record<string, S>; required?: string[]; items?: S; enum?: unknown[]; const?: unknown; oneOf?: S[]; additionalProperties?: false | S };
type Defs = Record<string, S>;

/** The keywords src/doc/json.ts holds a value to, and the ones that only say something. */
export const KEYWORDS = ['type', 'properties', 'required', 'items', 'enum', 'const', 'oneOf', 'additionalProperties', '$ref', '$defs', 'description', 'examples'];

const deref = (s: S, defs: Defs): S => (s.$ref ? defs[s.$ref.replace('#/$defs/', '')] : s);
/** The field that tells a union's members apart. */
const tagOf = (s: S) => Object.keys(s.oneOf![0].properties!).find((k) => s.oneOf!.every((b) => b.properties![k]?.const !== undefined))!;
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Every schema inside one, itself among them. */
export const within = (s: S): S[] => [
  s,
  ...[...Object.values(s.properties ?? {}), ...Object.values((s.$defs as Defs) ?? {}), ...(s.oneOf ?? []), s.items, s.additionalProperties].filter(isObject).flatMap((x) => within(x as S)),
];

/** Values a schema takes; `named`, the values of the fields a test has a better idea of (a link, a text), by their names. */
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

/** Each way to put one thing wrong in a value a schema takes: the value with it wrong, and the path a refusal names. */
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
