// The command registry as a graph, for the lints (test/commands.test.ts) and the browser walks. The nodes are scopes,
// commands and keys. The edges go from a scope to what is inside it (the page has the apps, an app has the text and the
// rows, and each has its commands), from a menu's command to its items, and from a key to its commands. `available`
// gives the commands that can be run in a context, and `collisions` the pairs of commands with the same key.
import { keyList, live, type Command } from '../src/kit/core/commands.ts';
import { allCommands, scopes } from '../scripts/commands.ts';

export { allCommands, scopes };

/** Where a command's keys work: its scope, and its place in the scope ('' for all of it). */
const placeOf = (c: Command): string => (c.scope === 'text' ? 'words' : c.scope === 'rows' ? 'rows' : (c.at ?? ''));

/**
 * Whether one key can reach both commands. That is so in the same scope at the same place (or if one works in all of
 * it), for the page's commands everywhere, and for an app's commands together with those of the text or the rows inside
 * it. Copy, Cut and Paste are left out, because the browser sends them to whatever has the focus.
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

/**
 * An edge from a scope to a scope or command inside it, from a menu's command to an item, or from a key to a command.
 */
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

/** The scopes inside all apps: the text and the rows. */
const INNER = ['text', 'rows'];

/** Builds the graph of some commands from what each declares. */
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

/** The commands that open a menu with this command in it. */
export const openersOf = (g: Graph, id: string): Command[] => g.edges.filter((e) => e.kind === 'menu' && e.to === id).map((e) => g.commands.get(e.from)!);

/** Whether a command can be reached without a menu: by its keys, or because it is drawn outside menus. */
export const onItsOwn = (c: Command): boolean => !!c.keys || c.where.some((w) => !w.startsWith('menu:') && w !== 'keys-only');

/**
 * The commands that can be run now, given a context for each current scope (the shell for 'kit', the editor for its
 * app, the <to-text>). A command counts if it is live and enabled, and can be reached directly or through a menu that
 * is available.
 */
export function available(g: Graph, contexts: Record<string, unknown>): Set<string> {
  const can = (c: Command, seen: string[] = []): boolean =>
    Object.hasOwn(contexts, c.scope) && !seen.includes(c.id) && live(c, contexts[c.scope]) && (onItsOwn(c) || openersOf(g, c.id).some((m) => can(m, [...seen, c.id])));
  return new Set([...g.commands.values()].filter((c) => can(c)).map((c) => c.id));
}

/** All pairs of commands that share a key at one place: `a ~ b`, with the ids in order, and the key. */
export function collisions(cmds: Command[] = allCommands()): { id: string; key: string; a: Command; b: Command }[] {
  const g = graphOf(cmds);
  const bound = new Map<string, Command[]>();
  for (const e of g.edges) if (e.kind === 'key') bound.set(e.from, [...(bound.get(e.from) ?? []), g.commands.get(e.to)!]);
  // Two apps never share a context, since each works only in its own editor.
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
