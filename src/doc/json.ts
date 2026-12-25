/**
 * The kernel's Doc as JSON, for programs that would rather hand over structure than write TLO. The contract is
 * packages/doc/schema/tlo.schema.json, which scripts/schema.ts writes from model.ts. The validator here covers the
 * parts of JSON Schema that file uses; `checked` applies it to a command's arguments (src/doc-commands.ts).
 *
 * docJson writes keys in the order the types declare them, and a head's or attributes' keys in the document's order.
 * jsonDoc reads one back, or throws with the path of the first fault ("blocks[2].runs[0].t is missing").
 */
import SCHEMA from '../../packages/doc/schema/tlo.schema.json' with { type: 'json' };
import type { Block, Column, Doc, Run } from './model.ts';
import { oneLine, parse, withHead, write } from './tlo.ts';

interface Schema {
  $ref?: string;
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  properties?: Record<string, Schema>;
  required?: string[];
  /** Other fields: none allowed (false), what each must be, or anything when absent. */
  additionalProperties?: false | Schema;
  items?: Schema;
  enum?: unknown[];
  const?: unknown;
  oneOf?: Schema[];
  examples?: unknown[];
}
type Defs = Record<string, Schema>;

const ROOT = SCHEMA as unknown as Schema & { $defs: Defs };
const DEFS = ROOT.$defs;

/** A value as an error message shows it: a long string by its start, an object or list by its kind. */
const say = (v: unknown) => {
  if (typeof v === 'string') return JSON.stringify(v.length > 60 ? `${v.slice(0, 60)}…` : v);
  return v === undefined ? 'missing' : v === null ? 'null' : Array.isArray(v) ? 'a list' : typeof v === 'object' ? 'an object' : String(v);
};
const at = (path: string) => path || 'the document';
const kind = (v: unknown) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);

/** An error carrying the schema that was not met; `checked` makes its example from that schema. */
const misfit = (message: string, schema: Schema) => Object.assign(new Error(message), { schema });

/** The value with its keys in the schema's order and nothing undefined. Throws with the path where it does not fit. `defs` holds the $refs. */
function fit(s: Schema, v: unknown, path: string, defs = DEFS): unknown {
  if (s.$ref) return fit(defs[s.$ref.replace('#/$defs/', '')], v, path, defs);
  if (s.oneOf) {
    // Branches of a union are told apart by the field each one fixes (a block's `k`). Only the matching branch is
    // checked.
    const key = Object.keys(s.oneOf[0].properties ?? {}).find((k) => s.oneOf!.every((b) => b.properties?.[k]?.const !== undefined));
    const o = (kind(v) === 'object' ? v : {}) as Record<string, unknown>;
    const match = key ? s.oneOf.filter((b) => o[key] === b.properties![key].const) : [];
    if (match.length === 1) return fit(match[0], v, path, defs);
    if (kind(v) === 'object' && key) throw misfit(`${at(path)}.${key} is ${say(o[key])}, not one of ${s.oneOf.map((b) => say(b.properties![key].const)).join(', ')}`, s);
    throw misfit(`${at(path)} is ${say(v)}, not ${key ? 'an object' : 'one of what it may be'}`, s);
  }
  if (s.const !== undefined && v !== s.const) throw misfit(`${at(path)} is ${say(v)}, not ${say(s.const)}`, s);
  if (s.enum && !s.enum.includes(v)) throw misfit(`${at(path)} is ${say(v)}, not one of ${s.enum.map(say).join(', ')}`, s);
  if (s.type) {
    const k = kind(v);
    const whole = s.type === 'integer';
    if (k !== (whole ? 'number' : s.type) || (k === 'number' && !(whole ? Number.isSafeInteger(v) : Number.isFinite(v))))
      throw misfit(`${at(path)} is ${say(v)}, not ${s.type === 'array' ? 'a list' : s.type === 'object' ? 'an object' : whole ? 'a whole number' : `a ${s.type}`}`, s);
  }
  if (Array.isArray(v)) return s.items ? v.map((x, i) => fit(s.items!, x, `${path}[${i}]`, defs)) : v;
  if (kind(v) !== 'object') return v;
  const o = v as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  const props = s.properties ?? {};
  for (const k of s.required ?? []) if (o[k] === undefined) throw misfit(`${path ? `${path}.` : ''}${k} is missing`, s);
  for (const [k, p] of Object.entries(props)) if (o[k] !== undefined) out[k] = fit(p, o[k], path ? `${path}.${k}` : k, defs);
  for (const [k, x] of Object.entries(o)) {
    if (Object.hasOwn(props, k) || x === undefined) continue;
    if (s.additionalProperties === false || k === '__proto__') throw misfit(`${path ? `${path}.` : ''}${k} is not a field ${path ? 'here' : 'of a document'}`, s);
    out[k] = fit(s.additionalProperties ?? {}, x, path ? `${path}.${k}` : k, defs);
  }
  return out;
}

/** The least a schema accepts: its example, or one of each required field. */
function sample(s: Schema, defs: Defs): unknown {
  if (s.$ref) return sample(defs[s.$ref.replace('#/$defs/', '')], defs);
  if (s.examples) return s.examples[0];
  if (s.const !== undefined) return s.const;
  if (s.enum) return s.enum[0];
  if (s.oneOf) return sample(s.oneOf[0], defs);
  if (s.type === 'array') return [sample(s.items!, defs)];
  if (s.type === 'object') return Object.fromEntries((s.required ?? []).map((k) => [k, sample(s.properties![k], defs)]));
  return s.type === 'string' ? '…' : s.type === 'boolean' ? true : 0;
}

/**
 * Checks a program's arguments (called `path` in messages) against an object schema with its $defs. Returns the
 * value, or throws a message a model can act on: the path of the first fault, what belongs there, and an example.
 */
export function checked(schema: Record<string, unknown>, v: unknown, path: string): unknown {
  const defs = (schema.$defs ?? {}) as Defs;
  try {
    return fit(schema, v, path, defs);
  } catch (e) {
    throw new Error(`${(e as Error).message}. For example: ${JSON.stringify(sample((e as { schema: Schema }).schema, defs))}`);
  }
}

/** A block, some runs or a column checked against the schema. ops.ts checkOp calls these on what an op puts in. */
const fitBlock = (v: unknown, path: string): Block => fit(DEFS.Block, v, path) as Block;
export const fitRuns = (v: unknown, path: string): Run[] => fit({ type: 'array', items: { $ref: '#/$defs/Run' } }, v, path) as Run[];
export const fitColumn = (v: unknown, path: string): Column => fit(DEFS.Column, v, path) as Column;

/* ---------- what the text keeps ---------- */

/**
 * The deepest a list item may nest and the most rows a table may hold. They bound the work one block can cause; an
 * app may have lower limits (ROWS in table.ts). The most columns is MAX_COLS (table.ts).
 */
export const MAX_DEPTH = 64;
export const MAX_ROWS = 100_000;
const MAX_COLS = 26;
const KEY = /^[a-z0-9_-]+$/;

/** Throws unless a block fits the schema and the bounds above. ops.ts checkOp calls it on the blocks an op puts in. */
export function checkBlock(b: Block, what: string): void {
  fitBlock(b, what);
  if (b.k === 'li' && !(Number.isInteger(b.depth) && b.depth >= 0 && b.depth <= MAX_DEPTH)) throw new RangeError(`${what}.depth is ${b.depth}, not a whole number up to ${MAX_DEPTH}`);
  if (b.k === 'table' && (b.cols.length < 1 || b.cols.length > MAX_COLS || b.rows.length > MAX_ROWS)) throw new RangeError(`${what} is a table of ${b.cols.length} columns and ${b.rows.length} rows`);
}

/**
 * Throws unless the header would keep this key and value: a key of lower-case letters, digits, "-" and "_", not
 * "__proto__", and one line that reads back the same (U+2028 and U+2029 as a space, which `apply` writes).
 */
export function keptHead(key: unknown, value: unknown): void {
  if (typeof key !== 'string' || !KEY.test(key) || key === '__proto__') throw new RangeError(`${say(key)} is no head key`);
  if (value === undefined) return;
  if (typeof value !== 'string') throw new RangeError(`${key}'s value is ${say(value)}, not a string`);
  const back = parse(withHead('', { [key]: value })).head;
  if (/[\n\r]/.test(value) || Object.keys(back).length !== (value ? 1 : 0) || (value && back[key] !== oneLine(value))) throw new RangeError(`the head does not keep ${say(value)} under ${key}`);
}

/**
 * Throws unless a document's text reads back and writes the same. Some documents cannot be written: a heading of two
 * lines, a fence name with a space, a list item too deep for the one before it. A replica holding one would differ
 * from a replica that read the text. (Differences the reader keeps, such as a quote in an attribute written as an
 * apostrophe, write the same from either and pass.) An editor's edit may go through such a state before it settles
 * (kit/text/textops.ts), so this checks a document, not an op: after a remote entry's ops (kit/core/element.ts
 * applyRemote) and for JSON (jsonDoc).
 */
export function keptDoc(doc: Doc): void {
  const text = write(doc);
  if (write(parse(text)) !== text) throw new RangeError('the document does not read back as it is written');
}

/** A document as JSON: stable key order, two-space indent, a newline at the end. */
export const docJson = (doc: Doc): string => JSON.stringify(fit(ROOT, doc, ''), null, 2) + '\n';

/** JSON as a document. Throws with the path of the fault when it is not JSON or not a document. */
export function jsonDoc(json: string): Doc {
  let v: unknown;
  try {
    v = JSON.parse(json);
  } catch (e) {
    throw new Error(`Not JSON: ${(e as Error).message}`);
  }
  let doc: Doc;
  try {
    doc = fit(ROOT, v, '') as Doc;
  } catch (e) {
    throw new Error(`Not a Tiny Little Office document: ${(e as Error).message}`);
  }
  // The schema checks the shape. The text checks the rest, each block and head field first, then the whole document,
  // since a list item's depth depends on the item before it.
  try {
    for (const [k, v] of Object.entries(doc.head)) keptHead(k, v);
    doc.blocks.forEach((b, i) => checkBlock(b, `blocks[${i}]`));
    keptDoc(doc);
  } catch (e) {
    throw new Error(`Not a Tiny Little Office document: ${(e as Error).message}`);
  }
  return doc;
}
