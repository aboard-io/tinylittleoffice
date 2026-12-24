// The registry as a graph, for the lints (test/commands.test.ts) and the browser tests that walk it. Its nodes are the
// scopes, the commands and the keys; its edges, a scope to what is inside it (the page holds the apps, an app the words
// and the rows, each its commands), a menu's command to its items, and a key to the commands that bind it. `available`
// evaluates it where a person stands: which commands can be done there now. `collisions` reads which pairs of commands
// one key reaches at once.
import { keyList, live, type Command } from '../src/kit/core/commands.ts';
import { allCommands, scopes } from '../scripts/commands.ts';

export { allCommands, scopes };

/** Where a command's keys are heard: its scope, and its place in it ('' for everywhere in the scope). */
const placeOf = (c: Command): string => (c.scope === 'text' ? 'words' : c.scope === 'rows' ? 'rows' : (c.at ?? ''));

/**
 * Whether one key can reach both commands: the same scope at the same place (or one of them everywhere in it); the
 * page's everywhere; an app's commands everywhere in the app, or at the place the words' or the rows' are heard.
 * Two commands whose key is the browser's (Copy, Cut, Paste) are the browser's to route, to whatever has the focus.
 */
export function overlap(a: Command, b: Command): boolean {
  if (a.native && b.native) return false;
  const [pa, pb] = [placeOf(a), placeOf(b)];
  if (a.scope === b.scope) return pa === pb || !pa || !pb;
  if (a.scope === 'kit' || b.scope === 'kit') return true;
  const inner = (x: Command) => x.scope === 'text' || x.scope === 'rows';
  if (inner(a) && inner(b)) return false;
  const [app, kit] = inner(a) ? [b, a] : [a, b];
  const at = placeOf(app);
  return !at || at === placeOf(kit);
}

/** An edge: a scope's id to a scope or a command inside it, a menu's command to an item, a key to a command. */
export interface Edge {
  kind: 'scope' | 'menu' | 'key';
  from: string;
  to: string;
}
export interface Graph {
  scopes: string[];
  commands: Map<string, Command>;
  edges: Edge[];
}

/** The scopes heard inside every app's: the words typed in it, and its rows. */
const INNER = ['text', 'rows'];

/** The graph of some commands, drawn from what each declares and nothing else. */
export function graphOf(cmds: readonly Command[] = allCommands()): Graph {
  const scopes = [...new Set(['kit', ...cmds.map((c) => c.scope)])];
  const apps = scopes.filter((s) => s !== 'kit' && !INNER.includes(s));
  const edges: Edge[] = apps.flatMap((app) => [{ kind: 'scope', from: 'kit', to: app }, ...INNER.filter((s) => scopes.includes(s)).map((to) => ({ kind: 'scope', from: app, to }) as const)]);
  const openers = new Map(cmds.filter((c) => c.menu).map((c) => [`${c.scope} menu:${c.menu}`, c]));
  for (const c of cmds) {
    edges.push({ kind: 'scope', from: c.scope, to: c.id });
    for (const w of c.where) {
      const opener = openers.get(`${c.scope} ${w}`);
      if (opener) edges.push({ kind: 'menu', from: opener.id, to: c.id });
    }
    for (const key of keyList(c.keys)) edges.push({ kind: 'key', from: key, to: c.id });
  }
  return { scopes, commands: new Map(cmds.map((c) => [c.id, c])), edges };
}

/** The commands that open a menu a command is an item of. */
export const openersOf = (g: Graph, id: string): Command[] => g.edges.filter((e) => e.kind === 'menu' && e.to === id).map((e) => g.commands.get(e.from)!);

/** Whether a person comes to a command by itself: its keys, or a place it is drawn that no menu holds. */
export const onItsOwn = (c: Command): boolean => !!c.keys || c.where.some((w) => !w.startsWith('menu:') && w !== 'keys-only');

/**
 * The commands that can be done now, where each scope a person stands in has its context (the shell for 'kit', the
 * editor for its app, the <to-text>): in force and not dimmed, and come to by itself or through a menu that opens now.
 */
export function available(g: Graph, contexts: Record<string, unknown>): Set<string> {
  const can = (c: Command, seen: string[] = []): boolean =>
    Object.hasOwn(contexts, c.scope) && !seen.includes(c.id) && live(c, contexts[c.scope]) && (onItsOwn(c) || openersOf(g, c.id).some((m) => can(m, [...seen, c.id])));
  return new Set([...g.commands.values()].filter((c) => can(c)).map((c) => c.id));
}

/** Every pair of commands one key reaches at once: `a ~ b`, the ids in order, with the key. */
export function collisions(cmds: Command[] = allCommands()): { id: string; key: string; a: Command; b: Command }[] {
  const g = graphOf(cmds);
  const bound = new Map<string, Command[]>();
  for (const e of g.edges) if (e.kind === 'key') bound.set(e.from, [...(bound.get(e.from) ?? []), g.commands.get(e.to)!]);
  // Two apps never meet: each is in force only in its own editor.
  const apps = new Set(
    scopes()
      .map((s) => s.id)
      .filter((s) => s !== 'kit' && !INNER.includes(s)),
  );
  const out = new Map<string, { id: string; key: string; a: Command; b: Command }>();
  for (const [key, on] of bound)
    on.forEach((a, i) => {
      for (const b of on.slice(i + 1)) {
        const id = [a.id, b.id].sort().join(' ~ ');
        if (a === b || out.has(id) || !overlap(a, b) || (apps.has(a.scope) && apps.has(b.scope) && a.scope !== b.scope)) continue;
        out.set(id, { id, key, a, b });
      }
    });
  return [...out.values()];
}
