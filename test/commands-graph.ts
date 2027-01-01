// Scope-chain rules and shortcut clash detection backed by `command-graph`.
import { clashes } from 'command-graph';
import { keyList, type Command } from '../src/kit/core/commands.ts';
import { allCommands, scopes } from '../scripts/commands.ts';

export { allCommands, scopes };

/** Normalized listener location for a command: its scope and optional sub-scope place (`''` = whole scope). */
const placeOf = (c: Command): string => (c.scope === 'text' ? 'words' : c.scope === 'rows' ? 'rows' : (c.at ?? ''));

/**
 * Returns true when a single keypress can reach both commands simultaneously.
 * Two native browser clipboard commands are handled by the browser target itself.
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

/** Check shortcut conflicts across all registered commands using `command-graph`'s `clashes()`. */
export function commandClashes(cmds: Command[] = allCommands(), known: Record<string, string> = {}) {
  const apps = new Set(
    scopes()
      .map((s) => s.id)
      .filter((s) => !['kit', 'text', 'rows'].includes(s)),
  );
  const keyed = cmds.filter((c) => c.keys).map((c) => ({ ...c, keys: keyList(c.keys) }));
  return clashes(keyed, {
    meets: (a, b) => {
      if (apps.has(a.scope) && apps.has(b.scope) && a.scope !== b.scope) return false;
      return overlap(a as unknown as Command, b as unknown as Command);
    },
    known,
  });
}
