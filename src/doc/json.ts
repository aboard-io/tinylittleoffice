/**
 * The document as JSON: the kernel's own Doc, nothing added or renamed, for a program or an agent that would rather
 * hand over structure than write TLO (Paul, 2026-10-11: "The JSON export is a good idea"). Its contract is
 * packages/doc/schema/tlo.schema.json, written from model.ts's types by scripts/schema.ts; this checks a document
 * against it with a validator of its own, as small as the schema is (objects, arrays, enums, strings, numbers,
 * booleans, a union told apart by its `k`), not a library. A program's command says what it takes in the same small
 * schema, and `checked` holds what it is handed to it (src/doc-commands.ts).
 *
 * docJson writes a document with its keys in a stable order, the order the types name them (`k` first), and a head's
 * and attributes' keys in the document's own order, since that order is the text's; jsonDoc reads one back and throws
 * with the path of the first thing that does not fit ("blocks[2].runs[0].t is missing").
 */
import SCHEMA from '../../packages/doc/schema/tlo.schema.json' with { type: 'json' };
import type { Block, Column, Doc, Run } from './model.ts';
import { parse, withHead, write } from './tlo.ts';

interface Schema {
  $ref?: string;
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean';
  properties?: Record<string, Schema>;
  required?: string[];
  /** The other fields: none, what each must be, or (absent, as JSON Schema has it) anything. */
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

/** A value as a refusal says it: a long string by its start, and a thing of many by its kind. */
const say = (v: unknown) => {
  if (typeof v === 'string') return JSON.stringify(v.length > 60 ? `${v.slice(0, 60)}…` : v);
  return v === undefined ? 'missing' : v === null ? 'null' : Array.isArray(v) ? 'a list' : typeof v === 'object' ? 'an object' : String(v);
};
const at = (path: string) => path || 'the document';
const kind = (v: unknown) => (Array.isArray(v) ? 'array' : v === null ? 'null' : typeof v);

/** A fault, with the schema it is a fault against (what `checked` makes its example from). */
const misfit = (message: string, schema: Schema) => Object.assign(new Error(message), { schema });

/** The value as the schema has it (its keys in the schema's order, nothing undefined), or a throw naming the path where it does not fit; `defs`, what its $refs name. */
function fit(s: Schema, v: unknown, path: string, defs = DEFS): unknown {
  if (s.$ref) return fit(defs[s.$ref.replace('#/$defs/', '')], v, path, defs);
  if (s.oneOf) {
    // A union of objects is told apart by the field every branch fixes (a block's `k`): the one that matches is checked whole.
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

/** The least a schema takes: its own example, or one of each thing it must have. */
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
 * What a program was handed (its arguments, called `path`), held to the schema that says what it takes, an object with
 * the $defs it names: the value, or a throw a model can act on, with the path of the first fault, what belongs there
 * and an example of it, made from the schema.
 */
export function checked(schema: Record<string, unknown>, v: unknown, path: string): unknown {
  const defs = (schema.$defs ?? {}) as Defs;
  try {
    return fit(schema, v, path, defs);
  } catch (e) {
    throw new Error(`${(e as Error).message}. For example: ${JSON.stringify(sample((e as { schema: Schema }).schema, defs))}`);
  }
}

/** A block, some runs or a column as the schema has them, or a throw naming the fault: what the kernel asks of an op's content (ops.ts checkOp). */
const fitBlock = (v: unknown, path: string): Block => fit(DEFS.Block, v, path) as Block;
export const fitRuns = (v: unknown, path: string): Run[] => fit({ type: 'array', items: { $ref: '#/$defs/Run' } }, v, path) as Run[];
export const fitColumn = (v: unknown, path: string): Column => fit(DEFS.Column, v, path) as Column;

/* ---------- what the text keeps ---------- */

/** The deepest a list item may nest and the most rows a table may hold: bounds on what one block can ask of the writer, not an app's own limits (the Spreadsheet's ROWS). A table has one column to MAX_COLS (table.ts). */
export const MAX_DEPTH = 64;
export const MAX_ROWS = 100_000;
const MAX_COLS = 26;
const KEY = /^[a-z0-9_-]+$/;

/** A block of the schema's shape and within the bounds above, or a throw naming the fault: what an op may put in (ops.ts checkOp). */
export function checkBlock(b: Block, what: string): void {
  fitBlock(b, what);
  if (b.k === 'li' && !(Number.isInteger(b.depth) && b.depth >= 0 && b.depth <= MAX_DEPTH)) throw new RangeError(`${what}.depth is ${b.depth}, not a whole number up to ${MAX_DEPTH}`);
  if (b.k === 'table' && (b.cols.length < 1 || b.cols.length > MAX_COLS || b.rows.length > MAX_ROWS)) throw new RangeError(`${what} is a table of ${b.cols.length} columns and ${b.rows.length} rows`);
}

/** A head key and its value as the header keeps them, or a throw: lower-case letters, digits, "-" and "_" (as the reader reads a key), never "__proto__"; a string the header reads back as given. */
export function keptHead(key: unknown, value: unknown): void {
  if (typeof key !== 'string' || !KEY.test(key) || key === '__proto__') throw new RangeError(`${say(key)} is no head key`);
  if (value === undefined) return;
  if (typeof value !== 'string') throw new RangeError(`${key}'s value is ${say(value)}, not a string`);
  const back = parse(withHead('', { [key]: value })).head;
  if (Object.keys(back).length !== (value ? 1 : 0) || (value && back[key] !== value)) throw new RangeError(`the head does not keep ${say(value)} under ${key}`);
}

/**
 * A document as the text keeps it: written, read back and written the same, or a throw. The writer escapes what it
 * can; what it cannot keep (a heading of two lines, a fence named with a space, a list item deeper than the one
 * before it leads to) reads back as something else, and a replica holding it would part from one that read the text.
 * (What the writer changes and the reader keeps so, a quote in an attribute made an apostrophe, a cell's "<br>" made a
 * line break, writes the same from either, and is let be.) An editor's own edit may pass through such a block and settle
 * it before the edit is whole (kit/text/textops.ts), so this is asked of a document, not of an op: of a remote entry's
 * ops once applied (kit/core/element.ts applyRemote), and of a document from JSON (jsonDoc).
 */
export function keptDoc(doc: Doc): void {
  const text = write(doc);
  if (write(parse(text)) !== text) throw new RangeError('the document does not read back as it is written');
}

/** A document as JSON: stable key order, two-space indent, a line's end at the end. */
export const docJson = (doc: Doc): string => JSON.stringify(fit(ROOT, doc, ''), null, 2) + '\n';

/** JSON as a document; throws when it is not JSON, or not a document, naming the path of the fault. */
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
  // The schema says the shape; the text says the rest (a list's depth, a table's width, a head key's letters): each
  // block and head field as the text keeps it, then the document whole, since a list's depths are read together.
  try {
    for (const [k, v] of Object.entries(doc.head)) keptHead(k, v);
    doc.blocks.forEach((b, i) => checkBlock(b, `blocks[${i}]`));
    keptDoc(doc);
  } catch (e) {
    throw new Error(`Not a Tiny Little Office document: ${(e as Error).message}`);
  }
  return doc;
}
