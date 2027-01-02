// command-graph: declare an application's Map as data. See README.md for usage.
export type Json = null | boolean | number | string | readonly Json[] | JsonObject;
/** Read-only JSON object indexed by property name. Missing keys return undefined. */
export type JsonObject = { readonly [key: string]: Json | undefined };

/** Subset of JSON Schema accepted by command inputs. Unlike standard JSON Schema,
 * unknown properties are rejected unless `additionalProperties: true` is set, and
 * omitted properties receive their `default` value when present. */
export interface Schema {
  type?: 'object' | 'array' | 'string' | 'number' | 'integer' | 'boolean' | 'null';
  description?: string;
  enum?: readonly Json[];
  default?: Json;
  properties?: Record<string, Schema>;
  required?: readonly string[];
  additionalProperties?: boolean;
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  exclusiveMinimum?: number;
}

/** TypeScript type inferred from a JSON Schema. When `Filled` is `false`, properties
 * with a `default` remain optional (representing caller input before defaults are applied). */
export type Given<S, Filled extends boolean = true> =
  S extends { readonly enum: readonly (infer V)[] } ? V
  : S extends { readonly type: 'string' } ? string
  : S extends { readonly type: 'number' | 'integer' } ? number
  : S extends { readonly type: 'boolean' } ? boolean
  : S extends { readonly type: 'null' } ? null
  : S extends { readonly type: 'array' } ? readonly (S extends { readonly items: infer I } ? Given<I, Filled> : Json)[]
  : S extends { readonly properties: infer P } ? Flat<{ readonly [K in Sure<S, P, Filled>]: Given<P[K], Filled> } & { readonly [K in Exclude<keyof P, Sure<S, P, Filled>>]?: Given<P[K], Filled> }>
  : S extends { readonly type: 'object' } ? JsonObject : Json;
/** Keys guaranteed by the schema, including defaulted properties when `Filled` is true. */
type Sure<S, P, Filled> = { [K in keyof P]: K extends (S extends { readonly required: readonly (infer R)[] } ? R : never) ? K : Filled extends true ? P[K] extends { readonly default: Json } ? K : never : never }[keyof P];
/** Flatten a mapped object type for cleaner IDE tooltips. */
type Flat<T> = { [K in keyof T]: T[K] };

/** A command invocation tuple. Short names work within the same part; cross-part calls use `part:command`. */
export type Call = readonly [command: string, args?: Json];

/** Frozen read-only context passed to `can` and `does`. Hosts may attach extra read-only fields via `sees`. */
export interface Context<S = unknown, W = unknown> {
  /** This part's own state slice. Other parts cannot access it directly. */
  readonly state: Readonly<S>;
  /** Epoch timestamp in milliseconds recorded in the log for deterministic replay. */
  readonly now: number;
  /** Read a setting declared on this part. */
  setting(name: string): unknown;
  /** External read-only host snapshot supplied by `world()`. Observations are recorded in the log for replay. */
  readonly world: W;
}

/** A command declaration. `can` and `does` must be pure and synchronous—no I/O, randomness, or system clock reads.
 * Type parameters: `S` part state, `A` normalized arguments, `C` context, `E` raw caller input, `I` schema type. */
export interface Command<S = unknown, A = unknown, C = Context<S>, E = A, I = Schema> {
  /** Full description shown in tooltips, help results, and agent tool sheets. */
  doc: string;
  /** Concise label (1–2 words, up to 40 chars) for buttons and menus. Falls back to `doc`. */
  label?: string;
  /** For toggle commands, returns whether the command is currently active. */
  pressed?(ctx: C): boolean;
  /** JSON Schema describing command arguments. Omit for zero-argument commands. */
  input?: I;
  /** Keyboard shortcut(s) such as `'R'` or `'Mod+Z'`. User overrides take precedence. */
  keys?: string | readonly string[];
  /** Placement hint for touch/UI chrome. `'inner'` hides the command from public lists and allows only internal or effect calls. */
  touch?: 'bar' | 'more' | 'tap' | 'view' | 'inner';
  /** Fully qualified ID of an existing command that this command overrides (e.g. `'cart:add'`). */
  replaces?: string;
  /** Optional role names permitted to run this command. Omit for unrestricted commands. */
  roles?: readonly string[];
  /** Guard returning `true` when the command is allowed, or a refusal reason string otherwise. */
  can?(ctx: C, args: A): true | string;
  /** Pure state transition returning updates, follow-up calls, messages, async effects, and undo instructions. */
  does(ctx: C, args: A): Done<S>;
  // ---- Optional help metadata (`createHelp`)
  /** Synonyms and search keywords used by `help.find()`. */
  words?: readonly string[];
  /** Valid example invocations with short descriptions. Checked against `input` at registration. */
  examples?: readonly Example<E>[];
  /** Prerequisite command calls to run first when `can()` returns a refusal reason. */
  needs?(ctx: C, args: A): readonly Call[];
  /** Suggested follow-up hints ordered from best to least relevant. */
  next?(ctx: C, args: A): readonly Hint[];
  /** Commands that this command supersedes in a single batch call (used by `help.friction()`). */
  spares?: readonly string[];
  /** Marks navigation-only commands (selection, focus, camera) that do not modify document data. */
  goes?: boolean;
}
export interface Example<A = unknown> { say: string; args: A }
/** Actionable suggestion returned by `help.next()`. `ask` names arguments the user must still provide. */
export interface Hint { command: string; args?: Json; why: string; ask?: readonly string[]; label?: string }
/** Record of a public command request, whether it succeeded or was refused. */
export interface Asked { command: string; args?: Json; ok: boolean; why?: string; said?: string; changed: boolean; back?: boolean }

/** Pure result returned by `command.does()`. Applied atomically—if any step fails, nothing changes. */
export interface Done<S = unknown> {
  /** Partial update merged into this part's state slice. */
  set?: Partial<S>;
  /** Nested commands to run in the same atomic transaction. A single refusal rolls back everything. */
  run?: readonly Call[];
  /** User-facing confirmation or status message. */
  say?: string;
  /** Async effects to dispatch after this command commits. */
  later?: readonly Later[];
  /** Inverse calls that undo this command. Required for data-mutating commands that participate in undo/redo. */
  back?: readonly Call[];
}

/** Declaration of an async effect to start after a command commits. */
export interface Later {
  /** Name of the effect defined on this part. */
  effect: string;
  input?: Json;
  /** Deduplication key: dispatching a newer effect with the same key cancels the in-flight one and drops late replies. */
  key?: string;
  /** Command invoked when the effect resolves, receiving `{ input, answer }`. */
  done?: string;
  /** Command invoked when the effect rejects, receiving `{ input, why }`. */
  failed?: string;
}

/** Payload passed to an effect's `done` command. */
export interface Answered<I = Json, O = Json> { input: I; answer: O }

/** Payload passed to an effect's `failed` command. */
export interface Failed<I = Json> { input: I; why: string }

/** Async operation (network request, file read, timer). Cannot mutate state directly; reports back via `done`/`failed` commands. */
export interface Effect<I = unknown, O = unknown, D = unknown> {
  doc: string;
  input?: Schema;
  does(input: I, q: { signal: AbortSignal; data: D }): Promise<O>;
}

/** External undo/redo history adapter. When provided by a host, the engine delegates undo/redo to it. */
export interface History {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  undo(): void;
  redo(): void;
}

/** Entry in the deterministic replay log. Refused commands are omitted.
 * `inner` marks internal commands. `id` is the 1-based effect counter; effect entries appear
 * when they settle, not when started, and cancelled effects are omitted. `did` records world observations. */
export type LogLine =
  | { at: number; command: string; args?: Json; group?: string; inner?: true; did?: Json }
  | { at: number; effect: string; id: number; input?: Json; key?: string; answer?: Json; why?: string; did?: Json };

/** Structured diagnostic describing a fault, where it occurred, expected shape, and suggested fix. */
export interface Fault {
  /** Stable machine-readable fault code (e.g. `key.twice`, `command.throws`). */
  code: string;
  /** Location in the registered definition (e.g. `cart commands.add`). */
  at: string;
  found: string;
  wanted: string;
  /** Suggested fix. */
  repair: string;
  /** Underlying error when an exception was thrown. */
  cause?: unknown;
  /** Optional host entity ID associated with the fault. */
  thing?: string;
}

/** Error thrown when engine registration fails validation. Contains all collected faults. */
export class FaultError extends Error {
  constructor(faults: readonly Fault[]);
  readonly faults: readonly Fault[];
}

/** A named module of state, commands, effects, and settings. Outside the part, command `add` is addressed as `cart:add`. */
export interface Part<S = unknown, N extends string = string> {
  name: N;
  /** Initial state as plain JSON. */
  state?: S;
  commands?: Record<string, Command<S>>;
  effects?: Record<string, Effect>;
  /** Configurable settings readable via `ctx.setting(name)`. */
  settings?: Record<string, Setting>;
  /** Scope shortcuts to when this part's UI has focus so they do not conflict globally. */
  local?: boolean;
  /** Treat state as ephemeral navigation state (camera, selection) excluded from undo/redo history. */
  passing?: boolean;
  /** Context-sensitive next-step hints independent of the previous command. */
  hints?(ctx: Context<S>): readonly Hint[];
}
/** Identity helper that infers command state and argument types directly from `state` and `input` schemas. */
export function part<S, const N extends string, const I extends Record<string, unknown>>(p: Omit<Part<S, N>, 'commands'> & {
  commands?: { [K in keyof I]: Command<S, Taken<I[K]>, Context<S>, Taken<I[K], false>, I[K]> & { input?: Schema } };
}): Part<S, N>;
/** Infer command arguments from a schema type, applying defaults unless `Filled` is false. */
type Taken<S, Filled extends boolean = true> = Schema extends S ? {} : Given<S, Filled>;

/** Schema for a configurable part setting. */
export type Setting = { doc: string; address?: boolean } & (
  | { type: 'boolean'; default: boolean }
  | { type: 'number'; default: number; least?: number; most?: number }
  | { type: 'text'; default: string }
  | { type: 'choice'; default: string; choices: readonly string[] });

/** Record mapping each part name to its read-only state slice. */
export type Slices<P extends readonly Part[] = readonly Part[]> = { readonly [Q in P[number] as Q['name']]: Q extends Part<infer S> ? Readonly<S> : never };
export type Ran = { ok: true; said?: string } | { ok: false; why: string };
export interface EngineOptions<P extends readonly Part[] = readonly Part[]> {
  parts: P;
  now?(): number;
  /** Host context object passed to effect handlers as `q.data`. */
  data?: unknown;
  /** External read-only snapshot exposed to commands via `ctx.world`. Observations are logged for deterministic replay. */
  world?(state: Slices<P>): unknown;
  /** Pure post-command hook invoked once per state-changing top-level command. Return fully qualified calls with `back` undo entries.
   * During proofs, `derive` is re-invoked on its own result; requesting further changes is reported as a fault. */
  derive?(before: Slices<P>, after: Slices<P>): readonly Call[];
  /** When true, runs every command twice and tests undo on a scratch copy to detect nondeterminism or broken undo. */
  check?: boolean;
  fault?(f: Fault): void;
  /** Maximum number of log entries retained. Defaults to 2,000. */
  log?: number;
}
/** Command with erased state/argument types (used to avoid `any` in JSDoc). */
export type AnyCommand = Command<unknown, unknown, Context<unknown, unknown>, unknown, Schema>;
/** Effect with erased input/output types. */
export type AnyEffect = Effect<unknown, unknown, unknown>;
/** Part with erased state type. */
export type AnyPart = Part<unknown, string>;
/** Execution context with erased state/world types. */
export type AnyContext = Context<unknown, unknown>;
/** Example with erased argument type. */
export type AnyExample = Example<unknown>;
/** Transition result with erased state type. */
export type AnyDone = Done<unknown>;
/** One leaf field difference produced by `engine.preview()` / `foretell()`. */
export interface FieldDiff {
  readonly part: string;
  /** JSON Pointer path within the part's state slice (e.g. `'/count'` or `'/items'`). */
  readonly path: string;
  readonly before: Json | undefined;
  readonly after: Json | undefined;
}
/** Speculative outcome of running a command without mutating the engine. */
export interface Foretold<P extends readonly Part[] = readonly Part[]> {
  /** What it would do in the world outside the stores (a sound, a file), and did not. Only `createLive` tells. */
  reached?: readonly string[];
  readonly ok: boolean;
  readonly why?: string;
  readonly said?: string;
  readonly slices: Slices<P>;
  readonly changes: readonly FieldDiff[];
  readonly calls: readonly Call[];
  readonly later: readonly Waits[];
  readonly canUndo: boolean;
  /** Zero-argument public commands that were unavailable before and become available after. */
  readonly enabled: readonly string[];
  /** Zero-argument public commands that were available before and become unavailable after. */
  readonly disabled: readonly string[];
}
export interface Entry { id: string; owner: string; name: string; command: Command; keys: readonly string[] }
export interface Engine<P extends readonly Part[] = readonly Part[]> {
  /** Execute a command atomically (`undo` and `redo` are built-in). Pass the same `group` across a drag to undo it in one step. */
  run(command: string, args?: Json, o?: { group?: string }): Ran;
  /** Check availability without mutating state. Returns `true` or a refusal reason. */
  can(command: string, args?: Json): true | string;
  /** Speculatively execute a command without mutating state, history, log, effects, or listeners. */
  preview(command: string, args?: Json): Foretold<P>;
  /** Execute a command on behalf of the host, including `touch: 'inner'` commands hidden from public callers. */
  inner(command: string, args?: Json): Ran;
  /** Return the toggle state from `command.pressed()`, or `null` for non-toggle commands. */
  pressed(command: string): boolean | null;
  readonly slices: Slices<P>;
  /** Registered commands keyed by full ID, and active shortcut bindings. */
  readonly registry: { readonly commands: ReadonlyMap<string, Entry>; readonly keys: ReadonlyMap<string, string> };
  readonly log: readonly LogLine[];
  /** Recent structural or runtime faults (capped at 500 entries). */
  readonly faults: readonly Fault[];
  readonly history: { readonly canUndo: boolean; readonly canRedo: boolean; undo(): void; redo(): void };
  /** Subscribe to committed state changes. Returns an unsubscribe function. */
  on(f: (e: Change<P>) => void): () => void;
  /** Subscribe to all public command requests, including refusals. Returns an unsubscribe function. */
  heard(f: (q: Asked) => void): () => void;
  readonly parts: readonly Part[];
  /** Current execution context for a named part. */
  context(part: string): Context;
  /** Speculatively execute a command on a forked copy without affecting this engine. Returns `null` if refused. */
  aside(command: string, args?: Json): HelpSource | null;
  close(): void;
}
/** Notification emitted after a command or effect commits a state change. */
export interface Change<P extends readonly Part[] = readonly Part[]> { command?: string; effect?: string; args?: Json; said: string; was: Slices<P>; now: Slices<P> }
export function createEngine<const P extends readonly Part[]>(o: EngineOptions<P>): Engine<P>;
/** Speculatively preview the full outcome of a command on an engine without mutating state. */
export function foretell<const P extends readonly Part[]>(engine: Pick<Engine<P>, 'preview'>, command: string, args?: Json): Foretold<P>;
/** Replay a recorded log from the initial state without executing effects. Throws if any line fails. */
export function replay<const P extends readonly Part[]>(o: EngineOptions<P>, log: readonly LogLine[]): Engine<P>;

export interface WalkOptions<P extends readonly Part[] = readonly Part[]> {
  /** Additional engine options such as `world`. */
  engine?: Partial<Omit<EngineOptions<P>, 'parts' | 'check' | 'fault'>>;
  /** Representative input values keyed by property name. Without them, strings use `['a', 'b']` and wide numeric ranges are sampled (`whole: false`). */
  words?: Record<string, readonly (string | number)[]>;
  /** Fallback provider for input values not listed in `words`. */
  word?(name: string): readonly (string | number)[] | undefined;
  /** Simulated async effect answers keyed by full effect name. Failure is always explored as well. */
  answers?: Record<string, readonly Json[]>;
  /** Inner host commands that may arrive in a given state. Must not be refused. */
  outside?(state: Slices<P>): readonly Call[];
  /** Predicate restricting which commands (by full ID) are explored. Defaults to all. */
  only?(command: string): boolean;
  /** Invariant checked in every reachable state. Return `true`/`undefined` when valid, or an error string. */
  always?(state: Slices<P>, waits: readonly Waits[]): boolean | string | void;
  /** Rules about order. `explore` asks them of every way through the states it found, `fuzz` of the ways it walked. */
  trace?: readonly TraceRule[];
  /** Project a state into a node ID for `trace` invariants. Defaults to `JSON.stringify(state)`. */
  node?(state: Slices<P>): string;
  /** Projection used for state deduplication. Omitted fields must not affect explored command behavior. */
  see?(state: Slices<P>): unknown;
  /** Maximum number of states to explore. Defaults to 5,000. */
  most?: number;
}
/** Pending async effect waiting to settle. */
export interface Waits { readonly owner: string; readonly effect: string; readonly input: Json; readonly key?: string | undefined; readonly done?: string | undefined; readonly failed?: string | undefined }
/** Single transition in a state-space exploration path. */
export interface Step { command?: string; args?: Json; effect?: string; wait?: number; answer?: Json; why?: string; outside?: string }
/** Invariant failure along with the shortest path from the initial state. */
export interface Broken { why: string; way: readonly Step[] }
export interface Graph<P extends readonly Part[] = readonly Part[]> {
  states: readonly { id: number; state: Slices<P>; waits: number; by: Step | null }[];
  steps: readonly (Step & { from: number; to: number })[];
  /** Total number of refused transitions encountered. */
  refused: number;
  /** `true` only when every reachable state and every input domain was exhausted without sampling or hitting `most`. */
  whole: boolean;
  /** Inputs that were only sampled (e.g. `cart:add n`). Supply representative values in `words` or narrow the schema range. */
  some: readonly string[];
  /** First failing invariant and the shortest path to it, or `null` if none failed. */
  broken: Broken | null;
  /** Commands that were never valid in any explored state. */
  never: readonly string[];
  /** Dead-end state IDs with no outgoing transitions. */
  stuck: readonly number[];
}
/** Exhaustively explore reachable states via BFS. Choices and integer ranges up to 24 values are enumerated in full.
 * Each command is also checked for determinism and clean undo. */
export function explore<const P extends readonly Part[]>(parts: P, o?: WalkOptions<P>): Graph<P>;
export interface Fuzzed { tried: number; refused: number; broken: Broken | null }
/** Run seeded random walks over the command state machine: `walks` of them (default 1), of `steps` each, each from the start and with the next seed.
 * One long walk tries little of what comes first, so a rule about order wants many short ones where `explore` cannot be whole. On failure, shrinks the failing path to the minimal reproducer. */
export function fuzz<const P extends readonly Part[]>(parts: P, o?: WalkOptions<P> & { seed?: number; steps?: number; walks?: number }): Fuzzed;
/** Convert an explored state graph into Atlas items with `data.to` edges (renderable with `zoom-atlas/flow`). */
export function asItems(graph: Graph): { id: string; kind: string; name: string; note: string; data: { state: Slices; to: string[] } }[];

/** An action executed during a live `stroll` walk. */
export interface Act<R = unknown, A = unknown> {
  name: string;
  /** Relative selection weight. Defaults to 1. */
  often?: number;
  /** Generate JSON arguments using the provided seeded PRNG (`[0, 1)`). */
  make?(rnd: () => number, real: R): A | Promise<A>;
  /** Guard returning whether this action can run in the current state. */
  can?(real: R, args: A): boolean | Promise<boolean>;
  do(real: R, args: A): unknown;
}
export interface StrollOptions<R = unknown> {
  /** Create a fresh target instance (page, server, or model) for each run. */
  start(): R | Promise<R>;
  acts: readonly Act<R>[];
  /** Invariants checked after every step. Return an error string to report a failure. `note` persists across steps in one walk. */
  rules: Record<string, (real: R, step: { act: string; args: unknown }, note: Record<string, unknown>) => string | void | null | Promise<string | void | null>>;
  /** Optional hook to wait until async work settles after each step. */
  settle?(real: R): unknown;
  /** Return `true` to ignore a known failure and continue walking. */
  known?(broken: { rule: string; why: string }): boolean;
  seed?: number;
  /** Maximum steps per walk. Defaults to 100. */
  steps?: number;
  /** Maximum replay attempts used to shrink a failing trace. Defaults to 60. */
  shrink?: number;
}
export interface Strolled {
  tried: number; refused: number;
  /** Execution counts per action, and action names that never ran. */
  ran: Record<string, number>; never: string[];
  /** Failing rule, message, minimal shrunk steps, and whether the failure reproduced deterministically. */
  broken: { rule: string; why: string; way: { act: string; args: unknown }[]; again: boolean } | null;
}
/** Run a seeded random walk against a live page, server, or async program and shrink any invariant violation. */
export function stroll<R>(o: StrollOptions<R>): Promise<Strolled>;
/** Adapt an engine's registered commands into `Act` entries for `stroll`. */
export function acts(engine: Pick<Engine, 'registry' | 'can' | 'run'>, o?: { words?(name: string): readonly string[]; only?(command: string): boolean }): Act[];

/** Detect keyboard shortcut conflicts. `meets` tests whether two commands can be active at once.
 * `known` maps sorted `'a ~ b'` pairs to explanations for intentional overlaps. `stale` lists obsolete entries in `known`. */
export function clashes<C extends { id: string; keys?: string | readonly string[] }>(commands: Iterable<C, unknown, unknown>,
  o?: { meets?(a: C, b: C): boolean; known?: Record<string, string> }): { twice: { key: string; pair: string }[]; stale: string[] };
/** Normalize a KeyboardEvent into canonical shortcut notation (e.g. `'Mod+Shift+Z'`). `Mod` is Cmd on macOS and Ctrl elsewhere. */
export function keyOf(e: Pick<KeyboardEvent, 'key'> & Partial<Pick<KeyboardEvent, 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'getModifierState'>>): string;
/** Format a canonical shortcut string for human display (e.g. `'Command Shift Z'`). */
export function keyName(key: string, mac?: boolean): string;

/** A command as help and the checks read it: what it is, and not how it is done. */
export interface Listed extends Omit<Entry, 'keys' | 'command'> {
  keys?: readonly string[];
  command: Omit<Command, 'does' | 'can' | 'pressed' | 'needs' | 'next'> & { needs?(ctx: any, args: any): readonly Call[]; next?(ctx: any, args: any): readonly Hint[] };
}
/** Minimal interface required by `createHelp`. Satisfied by `Engine` and compatible host registries. */
export interface HelpSource {
  readonly registry: { readonly commands: ReadonlyMap<string, Listed> };
  can(command: string, args?: Json): true | string;
  context(part: string): Context;
  heard?(f: (q: Asked) => void): () => void;
  readonly parts?: readonly Pick<Part, 'name' | 'hints'>[];
  /** Snapshot used to detect visited states during prerequisite search. */
  readonly slices?: unknown;
  aside?(command: string, args?: Json): HelpSource | null;
  /** What a command would do here, so that `sweep` can hear one that only speaks or begins an effect. */
  preview?(command: string, args?: Json): Foretold;
}
export interface Found { id: string; label: string; doc: string; example?: Example }
export interface About {
  id: string; label: string; doc: string; keys: readonly string[];
  takes: { name: string; needed: boolean; says: string; takes: string; otherwise?: Json }[];
  examples: readonly Example[];
  can: boolean;
  /** Present when unavailable: refusal reason and prerequisite path (`null` if no path was found). */
  why?: string; way?: Call[] | null;
}
export interface Friction {
  /** Request counts: total, state-changing, navigation-only, refused, no-op, and undo. */
  asked: number; made: number; went: number; refused: number; nothing: number; back: number;
  /** Total scalar argument values supplied. */
  given: number;
  /** Frequency map of refusal reasons. */
  why: Record<string, number>;
  /** Repeated consecutive commands along with batch alternatives declared via `spares`. */
  again: { command: string; times: number; instead: string[] }[];
}
export interface Help {
  /** Search public commands by natural-language words, tolerating minor typos. */
  find(text: string, o?: { most?: number }): Found[];
  about(command: string, args?: Json): About | null;
  /** Compute prerequisite calls required to make a command valid (`[]` if valid now, `null` if no path found). */
  way(command: string, args?: Json): Call[] | null;
  /** Return currently valid next-step hints ordered by relevance. Pass `peek: true` to read without marking as seen. */
  next(o?: { most?: number; peek?: boolean }): Hint[];
  /** Summarize friction metrics for this session or an explicit list of `Asked` records. */
  friction(asked?: readonly Asked[]): Friction;
  readonly asked: readonly Asked[];
  hush(hint: Hint): void;
  clear(): void;
  close(): void;
}
export function createHelp(source: HelpSource, o?: { /** Hints offered before any command has run. */ start?(ctx: Context): readonly Hint[] }): Help;

// ---- Pointer simulation (`createHand`)
export interface HandKeys { shift?: boolean; alt?: boolean; /** Cmd on macOS, Ctrl elsewhere. */ own?: boolean; touch?: boolean }
/** Interactive surface registered with `createHand`. Coordinates are local to the surface box; places use domain JSON (e.g. `{ bar, pitch }`). */
export interface HandSurface<P = Json> {
  /** Bounding box of the surface in page coordinates. */
  box(): { x: number; y: number; w: number; h: number };
  /** Convert a domain place to local coordinates, or `null` if absent. Omit for single-target surfaces such as buttons. */
  point?(place: P): { x: number; y: number } | null;
  place?(p: { x: number; y: number }): P;
  down?(e: HandEvent): void; move?(e: HandEvent): void; up?(e: HandEvent): void; over?(e: HandEvent): void; twice?(e: HandEvent): void; menu?(e: HandEvent): void;
  scroll?(x: number, y: number): void;
  pinch?(by: number, p: { x: number; y: number }): void;
}
/** Synthetic pointer event passed to `HandSurface` callbacks. `x` and `y` are local to the surface. */
export interface HandEvent {
  readonly x: number; readonly y: number; readonly clientX: number; readonly clientY: number;
  readonly pointerId: number; readonly pointerType: 'mouse' | 'touch'; readonly isPrimary: boolean; readonly button: number;
  readonly shiftKey: boolean; readonly altKey: boolean; readonly metaKey: boolean; readonly ctrlKey: boolean;
  preventDefault(): void; stopPropagation(): void;
}
/** Input description for a pointer motion. `at`/`to`/`via` are domain places; `by` is scroll delta (px) or pinch factor. */
export interface Motion { hand: 'over' | 'press' | 'twice' | 'drag' | 'rest' | 'scroll' | 'pinch'; on: string; at?: Json; to?: Json; via?: readonly Json[]; by?: number | { x?: number; y?: number }; keys?: HandKeys }
/** Recorded pointer motion. `did` lists commands triggered by it; `travel` is pointer distance in px. */
export interface HandLine extends Motion { ok: boolean; travel: number; did: string[]; why?: string }
export interface HandFriction {
  /** Motion counts: total, state-changing, navigation-only, no-op, and refused. */
  motions: number; made: number; about: number; idle: number; refused: number;
  /** Number of times the pointer moved from one named surface to another. */
  between: number; scrolls: number; travel: number;
  /** Navigation-only commands ranked by frequency. */
  goings: [string, number][];
}
export interface Hand {
  put<P extends Json>(name: string, s: HandSurface<P>): () => void;
  readonly things: string[];
  over(on: string, at?: Json, keys?: HandKeys): HandLine;
  press(on: string, at?: Json, keys?: HandKeys): HandLine;
  twice(on: string, at?: Json, keys?: HandKeys): HandLine;
  /** Long-press or right-click to open a context menu. */
  rest(on: string, at?: Json, keys?: HandKeys): HandLine;
  drag(on: string, from: Json, to: Json, keys?: HandKeys, via?: readonly Json[]): HandLine;
  scroll(on: string, by: { x?: number; y?: number }): HandLine;
  pinch(on: string, by: number, at?: Json): HandLine;
  /** Scroll a surface until `place` is visible. Returns `null` if it is already visible. */
  reach(on: string, place?: Json, edge?: number): HandLine | null;
  /** Record a live browser pointer gesture executed by `fn` in the same log format. */
  saw<T>(m: Motion & { travel?: number }, f: () => T): T;
  /** Begin tracking a multi-event live gesture (such as a drag). Commands fired before `end()` are grouped into one log entry. */
  begin(m: Motion): { end(more?: Partial<Motion> & { travel?: number }): HandLine | null; drop(): void } | null;
  /** Run `fn` without attributing its commands (or late replies) to the last pointer motion (for keys, scripts, or agents). */
  apart<T>(f: () => T): T;
  readonly log: HandLine[];
  clear(): void;
  play(log: readonly Motion[]): HandLine[];
  friction(log?: readonly HandLine[]): HandFriction;
  close(): void;
}
export function createHand(o?: { heard?(f: (q: Asked) => void): unknown; /** Predicate identifying navigation-only commands. */ goes?(command: string): boolean; /** Maximum number of log entries retained. */ log?: number }): Hand;
/** Verify help metadata across all reachable states: hints must be valid where offered, `needs` must enable the command, and examples must work somewhere. */
export function vouch<const P extends readonly Part[]>(parts: P, o?: WalkOptions<P>): { whole: boolean; wrong: string[] };

// ---- Control state-machine tours
/** Finite state machine for a control: `{ rest: { down: 'held' }, held: { up: 'rest' } }`. */
export interface Machine { start: string; states: Record<string, Record<string, string>> }
export interface TourStep { from: string; by: string; to: string }
/** `ways` lists transition paths from `start` covering every edge; `never` lists unreachable states. */
export interface Tour { ways: TourStep[][]; never: string[] }
/** Compute minimal gesture paths covering every reachable transition of a control state machine. */
export function tour(machine: Machine): Tour;
/** Generate test cases covering every pair of parameter values (pairwise combinatorial testing). */
export function pairs<const T extends Record<string, readonly unknown[]>>(of: T, can?: (c: { [K in keyof T]: T[K][number] }) => boolean): { [K in keyof T]: T[K][number] }[];
export interface Walk<R = unknown> {
  machine: Machine;
  /** Create a fresh control instance for each path. */ start(): R | Promise<R>;
  /** Action handlers keyed by transition event name. */ does: Record<string, (real: R, step: TourStep) => unknown>;
  /** Assertion hook called after each step; return an error string on failure. */ look(real: R, step: TourStep): string | null | undefined | Promise<string | null | undefined>;
}
export interface Walked { ways: number; steps: number; never: string[]; broken: { way: string[]; state: string; why: string }[] }
/** Execute a control's generated `tour()` against a real implementation. */
export function follow<R>(o: Walk<R>): Promise<Walked>;

// ---- Rehearsals: evaluating Goals and Paths on fresh stages
type Registry = HelpSource['registry'];
export type CommandList = Registry | { readonly registry: Registry };
/** Format public commands, their schemas (`?` denotes optional args), and examples as plain text for guest players. */
export function sheet(graph: CommandList): string;

/** Headless stage wrapping an engine (or a custom `{ registry, heard }` pair) plus optional hand and help instances. */
export type Stage = ({ graph: Pick<Engine, 'heard'> & { registry: Registry } } |
  { registry: Registry; heard: Engine['heard'] }) & {
  hand?: Hand;
  help?: Pick<Help, 'next'>;
  /** Subscribe to async settle events so hints are re-evaluated once pending work completes. Returns an unsubscribe function. */
  settled?(f: () => void): () => void;
  world(): unknown;
  close?(): void | Promise<void>;
};
export interface Task<W = unknown> {
  name: string;
  ask: string;
  /** Return `true` when the Goal is met, or a string describing what is missing. */
  done(world: W): true | string;
  /** Exclude this task's effort metrics from `compare()` while still verifying pass/fail. */
  held?: boolean;
}
export interface Wish { step: number; wish: string }
type Wishes = { wishes: readonly Wish[] };
export interface Player<S extends Stage = Stage> {
  name: string;
  play(task: Pick<Task, 'name' | 'ask'>, stage: S): void | Wishes | Promise<void | Wishes>;
}
export interface RehearsalOptions<S extends Stage> {
  stage(): S | Promise<S>;
  tasks: readonly Task<ReturnType<S['world']>>[];
  players: readonly Player<S>[];
}
interface Pair { task: string; player: string }
export interface Take extends Pair {
  held: boolean;
  done: boolean;
  missing?: string;
  /** Recorded command requests in order, annotated with active help suggestions. Step numbers are 1-based. */
  steps: (Asked & { next?: Hint[] })[];
  /** Recorded pointer motions, including motions that fired no commands. */
  log?: HandLine[];
  friction?: HandFriction;
  refused: { command: string; why: string; answered: boolean }[];
  /** 1-based step numbers after which help offered no suggestions. */
  silent: number[];
  /** 1-based step numbers not predicted by the preceding step's hints. */
  unsaid: number[];
  wishes?: readonly Wish[];
  error?: string;
}
export interface TakeRow extends Pair {
  held: boolean; done: boolean;
  steps: number; refused: number; silent?: number; unsaid?: number;
  motions?: number; travel?: number; scrolls?: number; between?: number; about?: number; idle?: number;
  /** Refused pointer motions. */
  missed?: number;
}
export type Measure = Exclude<keyof TakeRow, keyof Pair | 'held' | 'done'>;
export interface Rehearsal { takes: Take[]; table: TakeRow[] }
/** Run every task with every player on a fresh stage and collect results and metrics. */
export function rehearse<S extends Stage>(o: RehearsalOptions<S>): Promise<Rehearsal>;
/** Metric delta for one task/player pair between baseline and candidate runs. */
interface Moved extends Pair { measure: Measure; before: number; after: number }
export interface Comparison {
  shorter: Moved[]; longer: Moved[];
  lost: Pair[]; gained: Pair[];
  /** `true` if any previously passing task/player pair now fails, regardless of effort savings. */
  worse: boolean;
}
export function compare(before: Pick<Rehearsal, 'table'>, after: Pick<Rehearsal, 'table'>): Comparison;

/** Return lines containing `undefined`, `NaN`, `null`, or `[object Object]`. */
export function smells(text: string): string[];
/** Enforce a non-increasing budget: fails if `now > kept`, otherwise returns the new lower ceiling. */
export function ratchet(name: string, now: number, kept: number): { ok: boolean; say: string; kept: number };
/** Return JSON Pointer paths where two values differ (empty array means exact match after a command and its inverse). */
export function residue(before: Json | undefined, after: Json | undefined): string[];
/** Replace exactly one literal occurrence in `source`. Throws if absent, ambiguous, or unchanged. */
export function planted(source: string, from: string, to: string): string;

/** Result of `mentions`. `like` is the nearest command that exists. */
export interface Mentions { unknown: { id: string; file: string; line: number; like?: string }[]; absent: string[] }
/** Find command names in docs or UI code that no longer exist, and public commands that no text names. Full names only (`part:command`). */
export function mentions(graph: CommandList, texts: Readonly<Record<string, string>>, o?: { ignore?: readonly string[] }): Mentions;

/** Domain predicate paired with an optional command check. */
export interface Relation<T> {
  says(thing: T): boolean;
  /** Returning `null`/`undefined` leaves the pair in `unasked`. */
  ask?(thing: T): Call | null | undefined;
}
/** Truth value asserted for a named relation on one domain item. */
export interface Claim<T> { thing: T; relation: string; says: boolean }
/** Verify domain predicates against `can()`. `differ` reports mismatches; `unasked` lists untested pairs. */
export function agree<T>(things: readonly T[], relations: Record<string, Relation<T>>,
  can: (command: string, args?: Json) => true | string | null | undefined): {
    differ: (Claim<T> & { call: Call; can: true | string })[];
    unasked: Claim<T>[];
  };
/** Blind A/B judgment from choices made in A/B order and reversed B/A order (`null` means tie). */
export function verdict(ab: 1 | 2 | null, ba: 1 | 2 | null): 'A' | 'B' | 'no difference';

// ---- Portable projection of public commands into View items
/** One editable input field exposed by a projected command control. */
export interface MapField {
  name: string; label: string; kind: 'choice' | 'number' | 'text' | 'boolean' | 'json';
  value?: Json; choices?: readonly { value: Json; label: string }[];
  min?: number; max?: number; step?: number; required?: boolean;
}
/** Placement of a command inside a Map projection, optionally binding fixed arguments. */
export interface MapPlacement {
  key: string; command: string; bind?: JsonObject; group?: string; label?: string; tip?: string;
  meta?: Json; fields?: readonly MapField[];
}
/** Live snapshot of a command placement including computed availability, refusal reason, and editable fields. */
export interface MapItem extends MapPlacement {
  group: string; bind: JsonObject; label: string; tip: string; fields: readonly MapField[];
  enabled: boolean; why: string; pressed?: boolean; roles?: readonly string[];
}
/** Options for `createCommandMap`. Omit `placements` to expose every public command once. */
export interface CommandMapOptions {
  placements?: readonly MapPlacement[] | (() => readonly MapPlacement[]);
  /** Scope visible and runnable commands to this actor role or role set (`'*'` matches any role). */
  actor?: string | readonly string[];
}
/** Host adapter interface read by `createCommandMap`. Implemented natively by `Engine`. */
export interface CommandMapSource {
  readonly history?: History;
  registry: { commands: Pick<ReadonlyMap<string, {
    id: string; owner: string; command: Pick<Command, 'doc' | 'label' | 'input' | 'touch' | 'roles'>;
  }>, 'get' | 'values'> };
  can(command: string, args?: Json): true | string;
  run(command: string, args?: Json, options?: { group?: string }): Ran | Promise<Ran>;
  /** Recompute fields whose choices or bounds depend on bound arguments. Overridden by explicit `placement.fields`. */
  fields?(command: string, bind: JsonObject): readonly MapField[] | undefined;
  pressed?(command: string, bind: JsonObject): boolean | null;
  on?(fn: () => void): () => void;
  heard?(fn: (q: Asked) => void): () => void;
}
/** Live projection of public commands: read snapshots, invoke by placement key, and subscribe to changes. */
export interface CommandMap {
  readonly history?: History;
  read(): MapItem[];
  run(key: string, values?: JsonObject, options?: { group?: string }): Ran | Promise<Ran>;
  subscribe(fn: () => void): () => void;
}
/** Create a live command Map projection for UI renderers, Views, or headless tests. */
export function createCommandMap(source: CommandMapSource, options?: CommandMapOptions): CommandMap;
/** Check whether an actor role or role set is permitted for a command's declared `roles`. */
export function roleAllowed(roles: readonly string[] | undefined, actor: string | readonly string[] | undefined): boolean;
/** Return a scoped live View over a `CommandMap`, preserving order, subscriptions, and shared undo history. */
export function selectCommands(map: CommandMap, select: readonly string[] | ((item: MapItem) => boolean)): CommandMap;

// ---- First-class Goals and weighted multi-path routing
/** Directed transition edge used by `findPaths`. */
export interface PathEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly weight?: number;
  readonly roles?: readonly string[];
  readonly anyone?: boolean;
  readonly auto?: boolean;
  readonly can?: boolean;
  readonly label?: string;
}
/** Options for `findPaths`. */
export interface FindPathsOptions<E extends PathEdge = PathEdge> {
  readonly from: string;
  readonly goal: string | readonly string[] | ((edge: E, to: string) => boolean);
  /** Maximum number of simple paths to return. Defaults to 1. */
  readonly most?: number;
  /** Maximum edges per path. Defaults to 32. */
  readonly maxSteps?: number;
  /** Optional actor role(s) used to flag blocked edges or forbid handoffs. */
  readonly actor?: string | readonly string[];
  /** When `false` and `actor` is set, only edges allowed for `actor` (plus `auto`/`anyone`) are traversed. Defaults to `true`. */
  readonly allowHandoffs?: boolean;
  /** Require at least one edge even when `from` matches a vertex `goal`. Defaults to `false`. */
  readonly nonEmpty?: boolean;
  /** Custom non-negative edge cost function receiving the edge and its 0-based outgoing index from `edge.from`. */
  weight?(edge: E, index: number): number;
}
/** One weighted route computed by `findPaths`. */
export interface Route<E extends PathEdge = PathEdge> {
  readonly vertices: readonly string[];
  readonly edges: readonly E[];
  readonly cost: number;
  readonly handoffs: number;
  readonly blocked: readonly string[];
}
/** Find up to `most` shortest simple paths through a directed Map of edges. */
export function findPaths<E extends PathEdge = PathEdge>(edges: readonly E[], options: FindPathsOptions<E>): Route<E>[];

/** A named Goal that users or agents want to accomplish. */
export interface Goal {
  readonly id: string;
  readonly name: string;
  readonly words?: readonly string[];
  done?(slices: Readonly<Record<string, JsonObject>>): boolean;
}
/** How far `goalPaths` looks, as whom, and what a call costs. */
export interface GoalPathsOptions {
  readonly most?: number;
  readonly maxStates?: number;
  readonly maxDepth?: number;
  readonly actor?: string | readonly string[];
  weight?(call: Call): number;
  /** Calls to try besides the commands' own examples, such as those in a real log. */
  readonly calls?: readonly Call[];
}
/** One command sequence reaching a Goal from the current engine state. */
export interface GoalPath {
  readonly steps: readonly Call[];
  readonly cost: number;
  readonly slices: Readonly<Record<string, JsonObject>>;
}
/** Find shortest valid command paths on a live engine/source to satisfy a Goal predicate without mutating state.
 * A command is tried with its examples, or with some inputs its schema has where it has none. A path that is another with idle steps added is left out. */
export function goalPaths(source: HelpSource, goal: Goal | ((slices: Readonly<Record<string, JsonObject>>) => boolean), options?: GoalPathsOptions): GoalPath[];
/** Rank declared Goals against a natural-language query using stemming and synonym normalization. */
export function matchGoals<G extends Goal = Goal>(goals: readonly G[], query: string, options?: { most?: number; synonyms?: Record<string, string> }): { goal: G; score: number }[];

// ---- Structural Map health metrics
/** A place that is measured. */
export interface MeasureVertex {
  readonly id: string;
  readonly entry?: boolean;
  readonly goal?: boolean;
}
/** A way from one place to another, and who may take it. */
export interface MeasureEdge {
  readonly id: string;
  readonly from: string;
  readonly to: string;
  readonly roles?: readonly string[];
  readonly anyone?: boolean;
  readonly auto?: boolean;
  readonly actor?: boolean;
}
/** The places and ways that are measured. */
export interface MeasureGraph {
  readonly vertices: readonly (string | MeasureVertex)[];
  readonly edges: readonly MeasureEdge[];
  readonly entries?: readonly string[];
  readonly goals?: readonly string[];
}
/** The size and shape of a Map, and the places in it that cannot be reached or finished. */
export interface MapMetrics {
  readonly vertices: number;
  readonly edges: number;
  readonly entries: number;
  readonly cyclomatic: number;
  readonly unreachable: readonly string[];
  readonly unfinishable: readonly string[];
  readonly deadEnds: readonly string[];
  readonly cycles: readonly (readonly string[])[];
  readonly bridges: readonly string[];
  readonly depth: number;
  readonly handoffs: number;
  readonly byActor: Readonly<Record<string, { readonly edges: number; readonly vertices: number }>>;
}
/** Strongly connected components via iterative Tarjan's algorithm (reverse topological order). */
export function components(graph: MeasureGraph | Graph): string[][];
/** Compute structural health metrics (reachability, finishability, dead ends, cycles, bridges, depth, handoffs). */
export function measure(graph: MeasureGraph | Graph): MapMetrics;

// ---- Temporal / trace invariants
/** One step of a trace: where it went, and by what. */
export interface TraceStep {
  readonly to: string;
  readonly by?: string;
}
/** A rule about the order of steps. */
export type TraceRule =
  | { readonly id?: string; readonly kind: 'before'; readonly step: string; readonly by: string }
  | { readonly id?: string; readonly kind: 'never'; readonly step: string; readonly forbidden: string }
  | { readonly id?: string; readonly kind: 'within'; readonly step: string; readonly targets: readonly string[]; readonly within: number }
  | { readonly id?: string; readonly kind: 'eventually'; readonly step: string; readonly targets: readonly string[] };
/** Whether a rule held, and the steps that show it. */
export interface TraceResult {
  readonly status: 'violation' | 'observed' | 'pending' | 'untested';
  readonly index: number;
  readonly witness: readonly TraceStep[];
}
/** Evaluate one temporal rule (`before`, `never`, `within`, `eventually`) over an ordered trace. */
export function checkTrace(rule: TraceRule, trace: readonly TraceStep[], ended?: boolean): TraceResult;
/** Evaluate a list of temporal rules over an ordered trace. */
export function auditTrace(rules: readonly TraceRule[], trace: readonly TraceStep[], ended?: boolean): (TraceResult & { id?: string })[];

// ---- Prerequisite-chaining coverage sweep
/** What a sweep tries, how far it goes, and as whom. */
export interface SweepOptions {
  readonly words?: Record<string, readonly (string | number)[]>;
  only?(command: string): boolean;
  readonly maxStates?: number;
  readonly maxDepth?: number;
  readonly actor?: string | readonly string[];
  /** Further engine options, such as `world` or `derive`, when `target` is a list of parts. */
  readonly engine?: Partial<Omit<EngineOptions, 'parts' | 'check' | 'fault'>>;
}
/** A command that fails when it is tried, and the calls that lead to it. */
export interface SweepDefect {
  readonly command: string;
  /** `crash`: it throws, or breaks what the engine proves of each command (found only when `target` is a list of parts, since a live
   * engine reports a throw as a refusal). `offered-refused`: a host adapter's `can` says yes to what it then refuses (an `Engine` never does).
   * `silent`: it succeeds and changes, says and starts nothing. */
  readonly kind: 'crash' | 'offered-refused' | 'silent';
  readonly why: string;
  readonly way: readonly Call[];
}
/** What a sweep reached, what it did not, and what was wrong. */
export interface SweepReport {
  readonly total: number;
  readonly reached: readonly string[];
  readonly unreached: readonly string[];
  readonly defects: readonly SweepDefect[];
  readonly statesVisited: number;
}
/** Sweep a command Map or live engine using bounded BFS and `needs()` chaining to reach every reachable public command. */
export function sweep(target: readonly Part[] | HelpSource, options?: SweepOptions): SweepReport;

// ---- Insight: questions asked of an explored graph and of real logs
/** One line of work: from `engine.log`, or as `engine.heard` tells it (which has the refusals too). */
export type Logged = LogLine | (Pick<Asked, 'command' | 'args' | 'ok'> & Partial<Asked>);
/** A weighted tie between two commands. */
export interface Link { readonly from: string; readonly to: string; readonly weight: number }
/** Turn an explored graph into the form `measure`, `components` and `findPaths` read, with Goals and roles marked.
 * `node` folds states that mean the same into one named vertex. Omit it when looking for traps: a folded vertex can hide one. */
export function structure(graph: Graph, o?: {
  node?: (state: Readonly<Record<string, JsonObject>>) => string;
  goals?: readonly Goal[];
  roles?: (command: string) => readonly string[] | undefined;
}): MeasureGraph;
/** IDs of states from which no Goal can be reached any more without undo. */
export function traps(graph: Graph, goals: readonly Goal[]): number[];
/** Which commands open or close which others. `weight` is the share (0 to 1) of the first one's moves that change whether the second can be done. */
export function coupling(graph: Graph): Link[];
/** How often each command was used across sessions, and which was done right after which. `skip` leaves out commands such as navigation. */
export function habits(logs: readonly (readonly Logged[])[], o?: { skip?: (command: string) => boolean }): { used: Record<string, number>; links: Link[] };
/** Result of `regroup`. */
export interface Regrouped {
  /** Commands that belong together by their links. */
  groups: string[][];
  modularity: number;
  /** Commands tied more to another group than to their own, strongest first. */
  strays: { command: string; group: string; toward: string; pull: number; own: number }[];
}
/** Compare the present grouping of commands (their part, by default) with the one their links suggest. */
export function regroup(links: readonly Link[], o?: { group?: (command: string) => string }): Regrouped;
/** Result of `detour`. `extra` is `null` when the Goal was not reached or no way to it was found. */
export interface Detour {
  reached: boolean;
  /** Public requests up to the Goal, including refused ones and undo. */
  taken: number; refused: number; undone: number;
  shortest: number | null; extra: number | null; way: readonly Call[] | null;
}
/** Measure how much longer a real log's Path to a Goal was than the shortest one. Replays without running effects. */
export function detour(options: EngineOptions, log: readonly Logged[], goal: Goal | ((slices: Readonly<Record<string, JsonObject>>) => boolean), o?: GoalPathsOptions): Detour;
/** The shape of an app as plain JSON, to commit and compare with `drift`. */
export interface Outline {
  whole: boolean;
  commands: string[];
  never: string[];
  /** Fewest commands to each Goal, or `null` when it was not reached. */
  goals: Record<string, number | null>;
  /** Named states and the moves between them. Present when `node` was given. */
  nodes?: string[]; moves?: string[];
  /** Totals suited to `ratchet`. `stuck` leaves out states where a Goal is met. */
  counts: { states: number; never: number; stuck: number; trapped: number };
}
export function outline(graph: Graph, o?: { goals?: readonly Goal[]; node?: (state: Readonly<Record<string, JsonObject>>) => string }): Outline;
interface DriftSide { commands: string[]; nodes: string[]; moves: string[] }
/** What differs between two outlines: what came, what went, and how far each goal is now. */
export interface Drift {
  same: boolean;
  added: DriftSide; removed: DriftSide;
  goals: { id: string; before: number | null; after: number | null }[];
  /** What a user loses, in words. Empty when nothing is lost. */
  worse: string[];
}
/** Compare two outlines, such as the committed one and the one a pull request makes. */
export function drift(before: Outline, after: Outline): Drift;

// ---- Checkup: every check that the parts alone can answer, and what to check next
/** What `checkup` is told of the app besides its parts. */
export interface CheckupOptions<P extends readonly Part[] = readonly Part[]> extends WalkOptions<P> {
  /** What people come to do. Each needs `done` to be checked. */
  goals?: readonly Goal[];
  /** Real sessions, as `engine.heard` tells them. */
  logs?: readonly (readonly Logged[])[];
  /** The committed `outline` to compare with. */
  saved?: Outline;
  /** Seed, length and number of random walks made when the graph is too big to explore whole. */
  seed?: number; steps?: number; walks?: number;
}
/** `bug`: wrong whatever the app is for. `look`: a person must judge. `way` is the shortest known way there. */
export interface Finding { level: 'bug' | 'look'; check: string; what: string; way?: string[] }
/** What `checkup` found, and what to check next. */
export interface Checkup {
  /** `true` when no finding is a `bug`. */
  ok: boolean;
  /** `false` when only part of the graph was seen, so that nothing found does not mean nothing there. */
  whole: boolean;
  findings: Finding[];
  /** Checks to add, each with the reason this app needs it. */
  next: { check: string; why: string }[];
  outline: Outline;
  /** Structural metrics over the named states. Present when `node` was given. */
  shape?: MapMetrics;
}
/** Run every check that needs only the parts, and say what to check next. Start a test strategy here. */
export function checkup<const P extends readonly Part[]>(parts: P, o?: CheckupOptions<P>): Checkup;

// ---- Compiler hooks for declarative Studio View plans (data only; renderers attach externally)
/** Declarative View specification pairing a stable key and label with command groups and an optional renderer role. */
export interface MapViewPlan {
  readonly key: string;
  readonly label: string;
  readonly tip?: string;
  /** Omit to include the entire projection. An empty array selects no commands. */
  readonly groups?: readonly string[];
  /** Optional host-defined renderer role name, independent of the View key. */
  readonly role?: string;
}
/** Compiler specification mapping current source state to command placements and stable Views. */
export interface MapCompiler {
  /** Pure projection of current source state. Must not invoke commands. */
  project(): readonly MapPlacement[];
  /** Stable Views for this Studio mount. Defaults to one View per initial public group. */
  views?: readonly MapViewPlan[];
}
/** A live `CommandMap` paired with its frozen declarative `viewPlan`. */
export interface CompiledMap extends CommandMap { readonly viewPlan: readonly MapViewPlan[] }
/** Compile a command source into a live Map with a frozen View plan. */
export function compileMap(source: CommandMapSource | ((options: CommandMapOptions) => CommandMap), spec: MapCompiler): CompiledMap;
/** Serialized latest-wins async preview queue. */
export interface Preview<Input> {
  request(input: Input): Promise<void>;
  cancel(): void;
  /** Resolves once all queued requests (including skipped ones) have settled. */
  settled(): Promise<void>;
}
/** Create a serialized async preview builder that drops superseded requests and ignores cancelled replies. */
export function createPreview<Input, Output>(hooks: {
  build(input: Input): Output | Promise<Output>;
  publish(output: Output, input: Input): void;
  failed(error: unknown, input: Input): void;
}): Preview<Input>;

export type { Cluster, ClusterEdge, ClusterResult, ClusterVertex } from './clusters.js';
export { clusterMap, connectedComponents } from './clusters.js';
export type { CpmDep, CpmResult, CpmTask, DepKind, ScheduledTask } from './cpm.js';
export { schedule } from './cpm.js';

// ---- An app that has its own stores

/** One store that the app has. `get` gives plain JSON, and the same object as long as nothing changed. */
export interface Hold<T = Json> {
  get(): T;
  /** Put this state in its place, as when something that was only tried is taken back. */
  put(state: T): void;
  /** It says where one is (a selection, a page), and not what was made. */
  passing?: boolean;
  /** A cheap value that is another one when the state is another. Defaults to `get()`. */
  mark?(): unknown;
}
/** A command that acts on the app's own stores. The texts may be getters: they are read when they are needed. */
export interface LiveCommand {
  doc: string;
  label?: string;
  pressed?(ctx: any, args: any): unknown;
  input?: Schema;
  keys?: string | readonly string[];
  /** Its keys work on this page, before those of everywhere. Omit for everywhere. */
  page?: string;
  /** Commands of everywhere whose key this one takes on its page, and is meant to. */
  shadows?: readonly string[];
  touch?: 'bar' | 'more' | 'tap' | 'view' | 'inner';
  roles?: readonly string[];
  /** `true`, or why not. */
  can?(ctx: any, args: any): true | string;
  /** Do it. A list is given to the engine's `write`, `false` is a refusal, and a promise is waited for. */
  acts(ctx: any, args: any, how: LiveHow): unknown;
  /** What must be asked of a person first, or nothing. Given to the engine's `ask`. */
  asks?(ctx: any, args: any, how: LiveHow): unknown;
  /** Why it cannot be only tried: what it reaches that cannot be put back (a file, a sound, a network). */
  outside?: string;
  words?: readonly string[];
  examples?: readonly Example<any>[];
  needs?(ctx: any, args: any): readonly Call[];
  next?(ctx: any, args: any): readonly Hint[];
  spares?: readonly string[];
  goes?: boolean;
  /** What the app itself keeps with it. The library does not look at it. */
  own?: any;
}
export interface LiveEntry { id: string; owner: string; name: string; command: LiveCommand; keys: readonly string[]; page: string }
/** How it is run. An app adds its own, which reach `around`, `write` and `acts`. */
export interface LiveHow {
  /** What is asked first has been answered. */
  confirmed?: boolean;
  /** Not something that was asked for: it is not heard, counted or held against the rules. */
  quiet?: boolean;
  /** What it would change must be this, or nothing is done. */
  expect?(gave: readonly unknown[]): boolean;
  /** Set by the engine when it is only asked whether it can be done. */
  asking?: boolean;
  [own: string]: unknown;
}
export type LiveRan = ({ ok: true; said?: string; why?: never } | { ok: false; why: string; said?: string }) & LiveMore;
export interface LiveMore {
  /** Something that was made is another now. */
  changed: boolean;
  /** What the command gave back. */
  gave?: unknown;
  /** A person was asked first, and it has not been done yet. */
  asked?: boolean;
  /** `how.expect` said no. */
  unlike?: boolean;
  /** What was thrown. */
  cause?: unknown;
  /** It goes on. This is what comes of it. */
  waits?: Promise<LiveRan>;
}
export interface LiveOptions {
  /** The app's stores by name. They are the engine's `slices`. */
  holds: Readonly<Record<string, Hold<any>>>;
  /** What a command of a part is given. */
  context(owner: string): unknown;
  /** Between a part's name and a command's. Defaults to `':'`. */
  join?: string;
  /** What is run is run inside this: for a command that acts somewhere else than where one is. */
  around?(f: () => unknown, how: LiveHow, e: LiveEntry, args: unknown): unknown;
  /** Why nothing but some commands can be done now, or ''. */
  refuse?(e: LiveEntry, args: unknown, how: LiveHow): string | undefined;
  /** Is told when `can` said no to something that was asked for. */
  refused?(e: LiveEntry, args: unknown, why: string, how: LiveHow): void;
  /** What it is given, made the app's own. */
  read?(args: unknown): unknown;
  /** What is wrong with what it was given, or ''. Without it, or for `undefined`, `input` decides. */
  wrong?(e: LiveEntry, args: unknown, how: LiveHow): string | undefined;
  /** Put what a command gave back in the app's document. Gives why it was not taken, or ''. False: it was not, and what was said is why. */
  write?(changes: readonly unknown[], o: { entry: LiveEntry; args: unknown; how: LiveHow; ctx: unknown; late: boolean }): string | false;
  /** A door that is no loss while a command is only tried (a note is not heard). Using any other, a command must say so (`outside`). */
  light?(what: string): boolean;
  /** Put a question to a person, and `go` on with the answer. */
  ask?(question: unknown, go: (args?: unknown, how?: LiveHow) => LiveRan): void;
  /** Is told just before a command acts. */
  began?(e: LiveEntry, args: unknown, how: LiveHow): void;
  /** Is told what a command threw. Gives what to say to a person. */
  fell?(cause: unknown, e: LiveEntry, args: unknown, changed: boolean): string | undefined;
  /** What those who listen are to know of how it stood before. */
  note?(e: LiveEntry, args: unknown, how: LiveHow): object;
  /** The same, when it is done. */
  noted?(more: any): object;
  /** Commands that are not themselves what is asked for, such as the movement of a pointer. */
  quiet?(e: LiveEntry, how: LiveHow): boolean;
  /** Run `f` with everything put back after it. Without it, each store is put back. */
  aside?(f: () => unknown): unknown;
  /** The order of the commands. */
  rank?(id: string): number;
  /** `steps`: how many can be undone. With it `trial` undoes and redoes. */
  history?: History & { steps?(): number };
  /** The command that takes back, so that those who listen know it. */
  undo?: string;
  parts?(): readonly Pick<Part, 'name' | 'hints'>[];
  /** What must be so after every command, held against each with `check`. */
  rules?: readonly Rule[];
  check?: boolean;
  fault?(f: Fault): void;
  now?(): number;
  /** How many of the last commands are kept. Defaults to 400. */
  log?: number;
  /** Going about: a command says all that the ones named after it said, so only the last of a row of them stays in the log. */
  moves?: Record<string, readonly string[]>;
}
export interface Live extends HelpSource {
  readonly registry: { readonly commands: ReadonlyMap<string, LiveEntry> };
  /** More commands of a part, at any time. `again`: each takes the place of one that is there. */
  add(owner: string, commands: Readonly<Record<string, LiveCommand>>, o?: { again?: boolean }): LiveEntry[];
  /** One more store, which a part brings when its file is read. Rules see it, and what is only tried puts it back. */
  hold(name: string, store: Hold<any>): void;
  ordered(): LiveEntry[];
  run(id: string, args?: unknown, how?: LiveHow): LiveRan;
  can(id: string, args?: any, how?: LiveHow): true | string;
  pressed(id: string, args?: unknown): boolean | null;
  /** What it would do, done aside. A command with `outside`, or one that waits, is refused. */
  preview(id: string, args?: any): Foretold;
  aside(id: string, args?: any): HelpSource | null;
  /** The command done aside, undone, redone, and (`again`) run once more, for rules to look at. Null when it reaches outside, waits or asks. */
  trial(id: string, args?: any, o?: { again?: boolean }): RuleStep | null;
  /** The rules that it breaks, with why. Nothing stays of it. */
  check(id: string, args?: any, o?: { again?: boolean }): { id: string; why: string }[];
  /** Run `f` and put everything back. Nothing in it is heard. */
  apart<T>(f: () => T): T;
  from(slices: Readonly<Record<string, Json>>): HelpSource;
  readonly slices: Readonly<Record<string, Json>>;
  /** The command that a key runs on a page, now. */
  forKey(key: string, page?: string, fits?: (e: LiveEntry) => boolean): LiveEntry | null;
  /** Each door to the world outside the stores asks this first. True: it is only being tried, so do nothing. */
  reaches(what: string): boolean;
  /** Words said to a person now are the answer of the command that runs. */
  said(text: string): boolean;
  heard(f: (q: Asked, more: any) => void): () => void;
  /** All that is wrong with the commands as they are written. For a test. */
  lint(): Fault[];
  /** Only its keys: two commands for one on a page, or one that hides an everywhere key without saying so. */
  clashes(): Fault[];
  readonly log: readonly { at: number; command: string; args: unknown; how: LiveHow }[];
  /** How often each was run. */
  readonly times: ReadonlyMap<string, number>;
  readonly faults: readonly Fault[];
  /** What broke a rule, with `check`. */
  readonly broken: readonly { command: string; args: unknown; rule: string; why: string }[];
  blame(f: Fault): void;
  readonly history?: History;
  readonly trying: boolean;
  readonly running: boolean;
  close(): void;
}
/** An engine for an app that keeps its own stores. Its commands `act` on them. What is only tried is done and put back. */
export function createLive(o: LiveOptions): Live;
/** A store of one frozen JSON value, for an app that has none. */
export function store<T>(first: T): { get(): T; put(state: T): void };

// ---- Rules as data
export interface RuleStep {
  command: string; args: unknown;
  /** What can() said before it. */
  can: true | string;
  ok: boolean; why?: string | undefined; said?: string | undefined; gave?: unknown;
  changed: boolean; goes: boolean; outside: string;
  /** The names of the slices that only say where one is. */
  passing: readonly string[];
  before: Readonly<Record<string, any>>; after: Readonly<Record<string, any>>;
  /** What the app keeps with the command (`own`). */
  own?: any;
  /** For rules about how a command is `written`: the command. Then there is no step. */
  entry?: LiveEntry;
  // From `trial` only:
  /** The light doors that it asked, where it would have gone had it not been only tried. */
  reached?: readonly string[];
  /** How long it took. */
  ms?: number;
  /** Whether its arguments were left as they were. */
  kept?: boolean;
  /** What it threw. */
  threw?: string;
  /** How many steps of undo it made, and the state when they are undone, and redone. */
  steps?: number; undone?: Readonly<Record<string, any>>; redone?: Readonly<Record<string, any>>;
  /** What came of the same command once more. */
  again?: { ok: boolean; why?: string | undefined; after: Readonly<Record<string, any>> };
}
export interface Rule {
  id: string;
  /** What must be so, for a person. */
  says: string;
  /** Of every state. `true` or nothing when it is so, `false` or why not when it is not. */
  always?(slices: Readonly<Record<string, any>>): boolean | string | void;
  /** Of every step. */
  each?(step: RuleStep): boolean | string | void;
  /** Of every command, as it is written. `lint()` asks it. Its `breaks` are `{ entry }`. */
  written?(entry: LiveEntry): boolean | string | void;
  /** Cases that break it, so that a rule that cannot fail is found. */
  breaks?: readonly Partial<RuleStep>[];
  /** Cases that are right, and that it must let be. */
  fits?: readonly Partial<RuleStep>[];
}
/** The rules that a step breaks, each with why. */
export function judge(rules: readonly Rule[], step: RuleStep): { id: string; why: string }[];
/** The rules that do not see their own `breaks`, or find fault with their `fits`. None is right. */
export function idle(rules: readonly Rule[]): { id: string; why: string }[];
/** A whole step from the part that a test cares about. */
export function stepOf(step: Partial<RuleStep>): RuleStep;
/** What is owed to whoever asks, in any app. */
export const manners: readonly Rule[];
/** What undo owes, in any app whose `history` tells its `steps`. */
export const undoing: readonly Rule[];
